"""Leser bilder (JPEG, PNG, WebP, HEIC/HEIF, AVIF) og retter opp EXIF-orienteringen."""

from __future__ import annotations

import io

from PIL import Image, ImageOps, UnidentifiedImageError

try:  # HEIC/HEIF fra iPhone. AVIF støttes også av pillow-heif eller Pillow selv.
    import pillow_heif

    pillow_heif.register_heif_opener()
    HEIF = True
except ImportError:  # pragma: no cover - pillow-heif står i requirements.txt
    HEIF = False

# Store panoramaer skal ikke stoppe tjenesten, men vi vil heller ikke ta imot bomber.
Image.MAX_IMAGE_PIXELS = 200_000_000


class BildeFeil(ValueError):
    pass


def les_bilde(data: bytes) -> Image.Image:
    """Gir et RGB-bilde som står riktig vei."""
    if not data:
        raise BildeFeil("Tomt bilde")
    try:
        bilde = Image.open(io.BytesIO(data))
        bilde.load()
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError) as feil:
        raise BildeFeil(f"Klarte ikke å lese bildet: {feil}") from feil
    # Vend og roter etter EXIF-taggen (274), og fjern taggen.
    bilde = ImageOps.exif_transpose(bilde)
    if bilde.mode != "RGB":
        if bilde.mode in ("RGBA", "LA", "PA") or (bilde.mode == "P" and "transparency" in bilde.info):
            # Gjennomsiktig blir hvitt, ikke svart.
            bakgrunn = Image.new("RGB", bilde.size, (255, 255, 255))
            bakgrunn.paste(bilde.convert("RGBA"), mask=bilde.convert("RGBA").split()[-1])
            bilde = bakgrunn
        else:
            bilde = bilde.convert("RGB")
    return bilde
