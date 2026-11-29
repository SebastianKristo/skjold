import json

import numpy as np
import pytest
from PIL import Image

from skjold_ml.clip import ClipModell, Tokeniserer, forbered_bilde, velg_stikkord
from skjold_ml.stikkord import NAVN, SETNINGER, STIKKORD

CFG = {
    "size": [224, 224],
    "mean": [0.48145466, 0.4578275, 0.40821073],
    "std": [0.26862954, 0.26130258, 0.27577711],
    "interpolation": "bicubic",
    "resize_mode": "shortest",
}


def test_forbered_bilde_skjaerer_midten():
    # 600x300: midten (150..450) er grønn, kantene røde
    bilde = Image.new("RGB", (600, 300), (255, 0, 0))
    bilde.paste((0, 255, 0), (150, 0, 450, 300))
    x = forbered_bilde(bilde, CFG)
    assert x.shape == (1, 3, 224, 224) and x.dtype == np.float32
    # Etter skjæringen skal hele bildet være grønt
    gronn = (1.0 - CFG["mean"][1]) / CFG["std"][1]
    rod = (0.0 - CFG["mean"][0]) / CFG["std"][0]
    assert np.allclose(x[0, 1, 5:-5, 5:-5], gronn, atol=0.05)
    assert np.allclose(x[0, 0, 5:-5, 5:-5], rod, atol=0.05)


def test_forbered_bilde_lite_bilde_skaleres_opp():
    x = forbered_bilde(Image.new("RGB", (50, 80)), CFG)
    assert x.shape == (1, 3, 224, 224)


def test_stikkordlisten():
    assert len(NAVN) == len(set(NAVN)) == len(SETNINGER) == len(STIKKORD)
    for ord_ in ["strand", "fjell", "snø", "solnedgang", "hund", "katt", "mat", "bursdag", "kontor", "båt"]:
        assert ord_ in NAVN


def test_velg_stikkord():
    tekst = np.eye(4, dtype=np.float32)
    vektor = np.array([0.1, 0.9, 0.3, 0.0], dtype=np.float32)
    vektor /= np.linalg.norm(vektor)
    ut = velg_stikkord(vektor, tekst, ["a", "b", "c", "d"], top_k=2, min_score=0.0)
    assert [u["label"] for u in ut] == ["b", "c"]
    assert ut[0]["score"] > ut[1]["score"]
    assert 0 <= ut[0]["score"] <= 1
    # Terskelen tar bort de svake
    assert [u["label"] for u in velg_stikkord(vektor, tekst, ["a", "b", "c", "d"], top_k=3, min_score=0.5)] == ["b"]


@pytest.fixture
def liten_tokenizer(tmp_path):
    """En liten WordLevel-tokeniserer med <s> … </s> rundt teksten, som XLM-R."""
    from tokenizers import Tokenizer, models, pre_tokenizers, processors

    vokab = {"<s>": 0, "<pad>": 1, "</s>": 2, "<unk>": 3, "hund": 4, "på": 5, "stranden": 6}
    tok = Tokenizer(models.WordLevel(vokab, unk_token="<unk>"))
    tok.pre_tokenizer = pre_tokenizers.Whitespace()
    tok.post_processor = processors.TemplateProcessing(
        single="<s> $A </s>", special_tokens=[("<s>", 0), ("</s>", 2)]
    )
    sti = tmp_path / "tokenizer.json"
    tok.save(str(sti))
    return sti


def test_tokeniserer_fyller_ut_med_pad(liten_tokenizer):
    tok = Tokeniserer(liten_tokenizer, kontekst=8, pad_id=1)
    ids = tok("hund på stranden")
    assert ids.shape == (1, 8)
    assert ids[0].tolist() == [0, 4, 5, 6, 2, 1, 1, 1]


def test_tokeniserer_kutter_lang_tekst(liten_tokenizer):
    tok = Tokeniserer(liten_tokenizer, kontekst=5, pad_id=1)
    ids = tok("hund " * 20)
    assert ids.shape == (1, 5)
    assert ids[0, -1] == 2  # slutt-tokenet beholdes


class _Okt:
    def __init__(self, navn, shape, type_, ut):
        self._navn, self._shape, self._type, self.ut = navn, shape, type_, ut
        self.sist = None

    def get_inputs(self):
        okt = self

        class Inn:
            name = okt._navn
            shape = okt._shape
            type = okt._type

        return [Inn()]

    def run(self, _navn, inn):
        self.sist = inn[self._navn]
        return [self.ut]


def test_clipmodell_normaliserer_og_bruker_riktig_heltallstype(liten_tokenizer):
    visuell = _Okt("image", [1, 3, 224, 224], "tensor(float)", np.full((1, 512), 2.0, np.float32))
    tekstlig = _Okt("text", [1, 8], "tensor(int32)", np.arange(512, dtype=np.float32)[None])
    m = ClipModell(visuell, tekstlig, Tokeniserer(liten_tokenizer, 8, 1), CFG, 512)
    v = m.bilde(Image.new("RGB", (300, 300)))
    assert v.shape == (512,) and np.isclose(np.linalg.norm(v), 1.0)
    t = m.tekst("hund")
    assert np.isclose(np.linalg.norm(t), 1.0)
    assert tekstlig.sist.dtype == np.int32


def test_clipmodell_fra_mappe_leser_oppsettet(tmp_path, liten_tokenizer, monkeypatch):
    (tmp_path / "visual").mkdir()
    (tmp_path / "textual").mkdir()
    (tmp_path / "config.json").write_text(json.dumps({"embed_dim": 512, "text_cfg": {"hf_tokenizer_name": "xlm-roberta-base"}}))
    (tmp_path / "visual" / "preprocess_cfg.json").write_text(json.dumps(CFG))
    (tmp_path / "textual" / "tokenizer.json").write_bytes(liten_tokenizer.read_bytes())
    (tmp_path / "textual" / "tokenizer_config.json").write_text(
        json.dumps({"pad_token": "<pad>", "added_tokens_decoder": {"1": {"content": "<pad>"}}})
    )

    def falsk_okt(sti, device, threads):
        if "textual" in str(sti):
            return _Okt("text", [1, 77], "tensor(int32)", np.ones((1, 512), np.float32))
        return _Okt("image", [1, 3, 224, 224], "tensor(float)", np.ones((1, 512), np.float32))

    monkeypatch.setattr("skjold_ml.kjoring.lag_okt", falsk_okt)
    m = ClipModell.fra_mappe(tmp_path, "cpu", 0)
    assert m.dim == 512 and m.tok.kontekst == 77 and m.tok.pad_id == 1
