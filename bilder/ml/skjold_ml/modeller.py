"""Oversikt over modellene vi kan bruke: hvor de hentes, versjon og SHA-256.

Hver modell er en liste med filer. Filene lastes ned første gang til
MODEL_CACHE/<type>/<navn>/ og sjekkes mot SHA-256 før de tas i bruk.
Hugging Face-filene er låst til en bestemt commit («revision»), så
innholdet ikke kan endre seg under oss.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Fil:
    sti: str  # sti lokalt (og i repoet på Hugging Face)
    url: str  # full adresse, {hf} byttes med HF_ENDPOINT
    sha256: str | None
    storrelse: int | None = None


@dataclass(frozen=True)
class Modell:
    navn: str
    type: str  # faces, objects eller clip
    lisens: str
    kilde: str
    filer: tuple[Fil, ...]
    # Ekstra opplysninger modellkoden trenger
    detaljer: dict = field(default_factory=dict)


def _hf(repo: str, rev: str, sti: str, sha: str | None, storrelse: int | None = None) -> Fil:
    return Fil(sti=sti, url=f"{{hf}}/{repo}/resolve/{rev}/{sti}", sha256=sha, storrelse=storrelse)


# ---------------------------------------------------------------- ansikter
# InsightFace buffalo_l: SCRFD-10GF (deteksjon med fem punkter) + ArcFace
# ResNet50 trent på WebFace600K (512-d). Vi henter ONNX-filene fra
# immich-app på Hugging Face, som er de samme filene som i InsightFace-pakken.
_BUFFALO_L_REV = "d09715916a0778919a770c343533641e250b8699"
_BUFFALO_S_REV = "0ff1751885575e62e084dff70549ce24a11fa5dc"
_INSIGHTFACE_LISENS = (
    "InsightFace-modellene (buffalo_*): bare ikke-kommersiell bruk (forskning og privat bruk). "
    "Kommersiell bruk krever lisens fra InsightFace. Koden til InsightFace er MIT."
)

ANSIKT_MODELLER = {
    "buffalo_l": Modell(
        navn="buffalo_l",
        type="faces",
        lisens=_INSIGHTFACE_LISENS,
        kilde="https://huggingface.co/immich-app/buffalo_l (fra github.com/deepinsight/insightface)",
        filer=(
            _hf("immich-app/buffalo_l", _BUFFALO_L_REV, "detection/model.onnx",
                "5838f7fe053675b1c7a08b633df49e7af5495cee0493c7dcf6697200b85b5b91", 16923827),
            _hf("immich-app/buffalo_l", _BUFFALO_L_REV, "recognition/model.onnx",
                "4c06341c33c2ca1f86781dab0e829f88ad5b64be9fba56e56bc9ebdefc619e43", 174383860),
        ),
        detaljer={"det_size": 640, "dim": 512},
    ),
    "buffalo_s": Modell(
        navn="buffalo_s",
        type="faces",
        lisens=_INSIGHTFACE_LISENS,
        kilde="https://huggingface.co/immich-app/buffalo_s (fra github.com/deepinsight/insightface)",
        filer=(
            _hf("immich-app/buffalo_s", _BUFFALO_S_REV, "detection/model.onnx",
                "5e4447f50245bbd7966bd6c0fa52938c61474a04ec7def48753668a9d8b4ea3a", 2524817),
            _hf("immich-app/buffalo_s", _BUFFALO_S_REV, "recognition/model.onnx",
                "9cc6e4a75f0e2bf0b1aed94578f144d15175f357bdc05e815e5c4a02b319eb4f", 13616099),
        ),
        detaljer={"det_size": 640, "dim": 512},
    ),
}

# ---------------------------------------------------------------- objekter
# YOLOX (Megvii, Apache-2.0). ONNX-filene ligger som vedlegg til
# utgivelsen 0.1.1rc0 på GitHub. Vi valgte YOLOX i stedet for Ultralytics
# YOLOv8/11 fordi de er AGPL-3.0, mens YOLOX er Apache-2.0.
_YOLOX = "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0"
_YOLOX_LISENS = "Apache-2.0 (YOLOX, Megvii). Trent på COCO 2017."

OBJEKT_MODELLER = {
    "yolox_s": Modell(
        navn="yolox_s",
        type="objects",
        lisens=_YOLOX_LISENS,
        kilde=f"{_YOLOX}/yolox_s.onnx",
        filer=(Fil("yolox_s.onnx", f"{_YOLOX}/yolox_s.onnx",
                   "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063", 35858002),),
        detaljer={"format": "yolox", "input": 640},
    ),
    "yolox_tiny": Modell(
        navn="yolox_tiny",
        type="objects",
        lisens=_YOLOX_LISENS,
        kilde=f"{_YOLOX}/yolox_tiny.onnx",
        filer=(Fil("yolox_tiny.onnx", f"{_YOLOX}/yolox_tiny.onnx",
                   "427cc366d34e27ff7a03e2899b5e3671425c262ea2291f88bb942bc1cc70b0f7", 20219662),),
        detaljer={"format": "yolox", "input": 416},
    ),
    "yolox_m": Modell(
        navn="yolox_m",
        type="objects",
        lisens=_YOLOX_LISENS,
        kilde=f"{_YOLOX}/yolox_m.onnx",
        filer=(Fil("yolox_m.onnx", f"{_YOLOX}/yolox_m.onnx",
                   "21ff6cfdeb53b013bac2249599e55f00bff3cfdfdab37ed7a4620818c1d15b3f", 101259744),),
        detaljer={"format": "yolox", "input": 640},
    ),
}

# ---------------------------------------------------------------- CLIP
# OpenCLIP xlm-roberta-base-ViT-B-32 (laion5b_s13b_b90k): bildedelen er
# ViT-B/32, tekstdelen er XLM-RoBERTa base, trent sammen på LAION-5B
# (flerspråklig). Felles rom, 512 dimensjoner. ONNX-eksport fra immich-app.
_XLMR_B32_REV = "111f6ddca817bb6cd8343c3e3dc5ce39d9ba54b0"
_XLMR_B32 = "immich-app/XLM-Roberta-Base-ViT-B-32__laion5b_s13b_b90k"
_OPENAI_B32_REV = "a857c8de2c07bbcfa6646adfcf31b798845afa1e"
_OPENAI_B32 = "immich-app/ViT-B-32__openai"

CLIP_MODELLER = {
    "XLM-Roberta-Base-ViT-B-32__laion5b_s13b_b90k": Modell(
        navn="XLM-Roberta-Base-ViT-B-32__laion5b_s13b_b90k",
        type="clip",
        lisens="MIT (OpenCLIP-vektene fra LAION). XLM-RoBERTa er MIT. Treningsdata: LAION-5B.",
        kilde=f"https://huggingface.co/{_XLMR_B32} (fra OpenCLIP, github.com/mlfoundations/open_clip)",
        filer=(
            _hf(_XLMR_B32, _XLMR_B32_REV, "config.json",
                "4c5ef0682678c2179823f113907a6d5f3fc1a23e3a2d7b33e6b8ab1061c6064e", 224),
            _hf(_XLMR_B32, _XLMR_B32_REV, "visual/model.onnx",
                "07a431b489757821d9e7460d5e98ecc03aa682f47ffb364b99879e1d6613a54b", 351613724),
            _hf(_XLMR_B32, _XLMR_B32_REV, "visual/preprocess_cfg.json",
                "c4fd008cd177c58a8fe107b099bac98913eaa6be6114dd59a4b45145c3c7673f", 197),
            _hf(_XLMR_B32, _XLMR_B32_REV, "textual/model.onnx",
                "ca4a815f14666700479ced66ee21cf7ab8878715ba71d144f18bc9571ef152cd", 1113269728),
            _hf(_XLMR_B32, _XLMR_B32_REV, "textual/tokenizer.json",
                "3a56def25aa40facc030ea8b0b87f3688e4b3c39eb8b45d5702b3a1300fe2a20", 17082734),
            _hf(_XLMR_B32, _XLMR_B32_REV, "textual/tokenizer_config.json",
                "ccf223ba3d5b3cc7fa6c3bf451f3bb40557a5c92b0aa33f63d17802ff1a96fd9", 1178),
        ),
        detaljer={"dim": 512, "flerspraklig": True},
    ),
    "ViT-B-32__openai": Modell(
        navn="ViT-B-32__openai",
        type="clip",
        lisens="MIT (OpenAI CLIP). Bare engelsk tekst.",
        kilde=f"https://huggingface.co/{_OPENAI_B32} (fra github.com/openai/CLIP)",
        filer=(
            _hf(_OPENAI_B32, _OPENAI_B32_REV, "config.json",
                "59a182a6dce0adeb303f3d72d73758d68ba29516d928dd92740465f498290409", 196),
            _hf(_OPENAI_B32, _OPENAI_B32_REV, "visual/model.onnx",
                "33a3df41ceef21acdf371af00f6dd0456ec1f9eba24d03a7720f9c3734e40859", 351613724),
            _hf(_OPENAI_B32, _OPENAI_B32_REV, "visual/preprocess_cfg.json",
                "c4fd008cd177c58a8fe107b099bac98913eaa6be6114dd59a4b45145c3c7673f", 197),
            _hf(_OPENAI_B32, _OPENAI_B32_REV, "textual/model.onnx",
                "b80cf0af751533a6712d92247f0ddc0c95208748bc59a1a27f33e67be6864e3b", 254193396),
            _hf(_OPENAI_B32, _OPENAI_B32_REV, "textual/tokenizer.json",
                "6d9109cc838977f3ca94a379eec36aecc7c807e1785cd729660ca2fc0171fb35", 3642073),
            _hf(_OPENAI_B32, _OPENAI_B32_REV, "textual/tokenizer_config.json",
                "39bae5313c2da6467866dee758e754d69f0e302a875027b142531cb9c51c7c28", 736),
        ),
        detaljer={"dim": 512, "flerspraklig": False},
    ),
}

ALLE = {"faces": ANSIKT_MODELLER, "objects": OBJEKT_MODELLER, "clip": CLIP_MODELLER}


def finn(type_: str, navn: str) -> Modell:
    try:
        return ALLE[type_][navn]
    except KeyError:
        kjente = ", ".join(sorted(ALLE.get(type_, {})))
        raise ValueError(f"Ukjent {type_}-modell «{navn}». Kjente modeller: {kjente}") from None


_NB_REV = "e9bb5cb83cb74c96239fd506163aa97cff2fce4c"
_NB_FILER = {
    "config.json": "51c48f695e0d9f23d5651fb3c41d9e21b97efcdd58140032965f3026144a21cd",
    "generation_config.json": "f3706d319620c1bb7e787b810b14cc4fda7de0d150272abfe733c089e728a17b",
    "preprocessor_config.json": "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d",
    "special_tokens_map.json": "4679897a50cc1aea98b7d63b8c928b407f252683d3248add11d091e66cf0d5f1",
    "tokenizer.json": "87b38f7a654dbbda293bcdda048d2fb18af241fdd41c62496f8e732209610ec1",
    "tokenizer_config.json": "348e80c42b59d4e005fdc7a68ad0244ed339e30eaaabcf805e8e28ef73e7d1e8",
    "model.safetensors": "72eabc8b35e1a08f19d49554daddc30d98ea11d1eee22c87186fcf4168c86dfe",
}
NB_WHISPER = Modell(
    navn="nb-whisper-small", type="tale", lisens="Apache-2.0",
    kilde="https://huggingface.co/NbAiLab/nb-whisper-small",
    filer=tuple(_hf("NbAiLab/nb-whisper-small", _NB_REV, k, v) for k, v in _NB_FILER.items()),
)
