import hashlib

import pytest

from skjold_ml import modeller, nedlasting
from skjold_ml.modeller import Fil, Modell


def _modell(kilde, sha, storrelse=None):
    return Modell(
        navn="test", type="faces", lisens="MIT", kilde="lokal",
        filer=(Fil("a/model.onnx", kilde.as_uri(), sha, storrelse),),
    )


def test_laster_ned_og_sjekker_sha(tmp_path):
    kilde = tmp_path / "kilde.bin"
    kilde.write_bytes(b"modell" * 1000)
    sha = hashlib.sha256(kilde.read_bytes()).hexdigest()
    cache = tmp_path / "cache"
    mappe = nedlasting.sikre_filer(_modell(kilde, sha, 6000), cache)
    fil = mappe / "a" / "model.onnx"
    assert fil.read_bytes() == kilde.read_bytes()
    assert (mappe / "a" / "model.onnx.sha256").read_text().strip() == sha
    # Andre gang lastes ingenting ned (kilden kan til og med være borte)
    kilde.unlink()
    assert nedlasting.sikre_filer(_modell(kilde, sha, 6000), cache) == mappe


def test_feil_sha_avvises_og_etterlater_ingenting(tmp_path):
    kilde = tmp_path / "kilde.bin"
    kilde.write_bytes(b"feil innhold")
    cache = tmp_path / "cache"
    with pytest.raises(nedlasting.NedlastingsFeil, match="SHA-256"):
        nedlasting.sikre_filer(_modell(kilde, "0" * 64), cache)
    assert not any(p.is_file() for p in cache.rglob("*"))


def test_odelagt_fil_lastes_ned_paa_nytt(tmp_path):
    kilde = tmp_path / "kilde.bin"
    kilde.write_bytes(b"riktig")
    sha = hashlib.sha256(b"riktig").hexdigest()
    cache = tmp_path / "cache"
    mappe = nedlasting.modellmappe(cache, _modell(kilde, sha))
    (mappe / "a").mkdir(parents=True)
    (mappe / "a" / "model.onnx").write_bytes(b"halv")
    nedlasting.sikre_filer(_modell(kilde, sha), cache)
    assert (mappe / "a" / "model.onnx").read_bytes() == b"riktig"


def test_manglende_kilde_gir_tydelig_feil(tmp_path):
    with pytest.raises(nedlasting.NedlastingsFeil, match="Klarte ikke"):
        nedlasting.sikre_filer(_modell(tmp_path / "finnes-ikke", None), tmp_path / "cache")


def test_modellregisteret():
    for type_, alle in modeller.ALLE.items():
        for navn, m in alle.items():
            assert m.navn == navn and m.type == type_ and m.lisens and m.filer
            for f in m.filer:
                assert f.url.startswith(("{hf}/", "https://"))
                assert f.sha256 is None or len(f.sha256) == 64
    # Standardmodellene skal ha SHA-256 på alle filer
    for type_, navn in [("faces", "buffalo_l"), ("objects", "yolox_s"), ("clip", "XLM-Roberta-Base-ViT-B-32__laion5b_s13b_b90k")]:
        assert all(f.sha256 for f in modeller.finn(type_, navn).filer), navn
    with pytest.raises(ValueError, match="Ukjent"):
        modeller.finn("clip", "finnes-ikke")
