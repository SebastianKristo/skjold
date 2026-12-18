#!/usr/bin/env python3
"""Snur fargene i oppstartsskjermen (Plymouth-temaet), for S1-skjermer som viser et negativt bilde.

    python3 pi/tools/snu_splash.py <temamappe>

Brukes av install_splash.sh når SKJOLD_UI_INVERTER=1 står i /etc/ki-amp.env (samme valg som snur skjold-ui).
Bakgrunnsfargen i skjold.script blir 1 − verdien, og fargene (ikke gjennomsiktigheten) i alle PNG-ene snus.
Fordi «over»-blanding er lineær, blir hele bildet på skjermen nøyaktig snudd, også når bildene tones inn og ut.
Uten Pillow snus bare bakgrunnen (skriver en advarsel). Kjøres på en ny, ferdig laget temamappe; ikke to ganger.
"""
import os
import re
import sys

FARGE = re.compile(r"(Window\.SetBackground(?:Top|Bottom)Color\()\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*(\))")


def snu_script(tekst: str) -> str:
    """Bytter bakgrunnsfargene i et Plymouth-script med de motsatte (1 − verdi)."""
    def bytt(m):
        r, g, b = (round(1 - float(v), 3) for v in m.group(2, 3, 4))
        return f"{m.group(1)}{r}, {g}, {b}{m.group(5)}"
    return FARGE.sub(bytt, tekst)


def snu_bilde(fil: str) -> None:
    from PIL import Image, ImageChops
    im = Image.open(fil).convert("RGBA")
    r, g, b, a = im.split()
    rgb = ImageChops.invert(Image.merge("RGB", (r, g, b)))
    Image.merge("RGBA", (*rgb.split(), a)).save(fil, optimize=True)


def snu_tema(mappe: str) -> bool:
    """Snur temaet i <mappe>. Returnerer False når bildene ikke kunne snus (mangler Pillow)."""
    for fil in os.listdir(mappe):
        if fil.endswith(".script"):
            sti = os.path.join(mappe, fil)
            with open(sti, encoding="utf-8") as fh:
                tekst = fh.read()
            with open(sti, "w", encoding="utf-8") as fh:
                fh.write(snu_script(tekst))
    try:
        import PIL  # noqa: F401
    except ImportError:
        return False
    for fil in os.listdir(mappe):
        if fil.endswith(".png"):
            snu_bilde(os.path.join(mappe, fil))
    return True


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    if not snu_tema(sys.argv[1]):
        print("snu_splash: mangler Pillow, bare bakgrunnen er snudd", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
