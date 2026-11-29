import io

import pytest
from PIL import Image

from skjold_ml.bilde import BildeFeil, les_bilde


def _jpeg_med_orientering(orientering: int) -> bytes:
    # Bredt bilde: venstre halvdel rød, høyre blå
    bilde = Image.new("RGB", (200, 100), (0, 0, 255))
    bilde.paste((255, 0, 0), (0, 0, 100, 100))
    exif = Image.Exif()
    exif[274] = orientering
    ut = io.BytesIO()
    bilde.save(ut, "JPEG", exif=exif, quality=95)
    return ut.getvalue()


def test_exif_orientering_6_roteres():
    # 6 = må roteres 90° med klokka for å stå riktig
    bilde = les_bilde(_jpeg_med_orientering(6))
    assert bilde.size == (100, 200)
    r, _, b = bilde.getpixel((50, 20))
    assert r > 200 and b < 60  # rødt øverst etter rotasjon


def test_exif_orientering_1_uendret():
    bilde = les_bilde(_jpeg_med_orientering(1))
    assert bilde.size == (200, 100)


def test_png_med_gjennomsiktighet_blir_rgb_med_hvit_bakgrunn():
    bilde = Image.new("RGBA", (10, 10), (0, 0, 0, 0))
    ut = io.BytesIO()
    bilde.save(ut, "PNG")
    lest = les_bilde(ut.getvalue())
    assert lest.mode == "RGB" and lest.getpixel((5, 5)) == (255, 255, 255)


def test_webp():
    ut = io.BytesIO()
    Image.new("RGB", (30, 20), (0, 128, 0)).save(ut, "WEBP")
    assert les_bilde(ut.getvalue()).size == (30, 20)


def test_heic():
    pillow_heif = pytest.importorskip("pillow_heif")
    ut = io.BytesIO()
    try:
        Image.new("RGB", (64, 48), (200, 10, 10)).save(ut, "HEIF")
    except (KeyError, OSError, ValueError) as feil:  # pragma: no cover
        pytest.skip(f"pillow-heif kan ikke skrive HEIC her: {feil}")
    assert pillow_heif is not None
    lest = les_bilde(ut.getvalue())
    assert lest.size == (64, 48) and lest.mode == "RGB"


def test_gråtone_blir_rgb():
    ut = io.BytesIO()
    Image.new("L", (8, 8), 100).save(ut, "PNG")
    assert les_bilde(ut.getvalue()).mode == "RGB"


@pytest.mark.parametrize("data", [b"", b"ikke et bilde"])
def test_ugyldig_bilde(data):
    with pytest.raises(BildeFeil):
        les_bilde(data)
