#!/usr/bin/env python3
"""Oppstartsskjermen (Plymouth) på Skjold Touch og S1.

Det animerte temaet (brukes av install_splash.sh):

    python3 skjold_splash.py tema <kilde> <temamappe> [--navn "Skjold Touch"] [--rot 90] [--skjerm 800x480]

Henter bildene i <kilde> (pi/touch/oppstart, laget av pi/touch/lag_oppstart.py), skalerer dem til panelet og dreier
dem likt med skjermen, skriver enhetsnavnet (navn.png, IBM Plex Mono) og lager skjold.script fra pi/touch/skjold.script.
Panelets størrelse leses fra /sys/class/drm når --skjerm mangler; finnes den ikke, skalerer Plymouth-scriptet selv.

Stillbildet (eldre måte, reserve):

    python3 skjold_splash.py <logo.png> <ut.png> [--navn "Skjold S1"] [--rot 90] [--bredde 900]

Målene under er de samme som i skjold.script og oppstarten i skjold/app/touch.html. De gjelder en skjerm på
1024 × 600 og ganges med s = min(bredde / 1024, høyde / 600).
"""
from __future__ import annotations

import argparse
import glob
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

HER = os.path.dirname(os.path.abspath(__file__))

# ---------- mål (1024 × 600) ----------
ENHET = 3.0                       # piksler per logo-enhet: stolpene er 4,6 × 22/33/42/33/22 enheter
STOLPE_B, MELLOM, HOYDER = 4.6, 3.4, (22, 33, 42, 33, 22)
LOGO_TOPP = -112                  # topplinja, målt fra midten av skjermen
ORD_Y, NAVN_Y, GLOD_Y = 62, 104, -44   # midten av ordmerket, navnet og gløden, fra midten av skjermen
ORD_CAP = 24                      # versalhøyden i «SKJOLD»
NAVN_PX, TEKST_PX = 13, 15        # enhetsnavnet og tekstene for omstart/avslutning (IBM Plex Mono)
PRIKK, PRIKK_AVSTAND = 6, 16
GLOD_B, GLOD_H, HALO = 980, 640, 220
TEMA_SKALA = {"stolpe": 2, "glod": 1}   # bildene i pi/touch/oppstart er tegnet i denne skalaen
START = (0.30, 0.60, 0.90, 0.75, 0.45)  # når hver stolpe begynner å vokse (s); midtstolpen sist
MODUS_TEKST = {"tekst-omstart.png": "Starter på nytt …", "tekst-av.png": "Slår av …", "tekst-oppdaterer.png": "Oppdaterer …"}
MODUS_FIL = {"boot": "navn.png", "reboot": "tekst-omstart.png", "shutdown": "tekst-av.png", "updates": "tekst-oppdaterer.png"}
HVIT, GRA = (242, 242, 238, 255), (201, 201, 196, 255)
BAKGRUNN = (11, 11, 12)

MONO = ("/usr/share/fonts/opentype/ibm-plex/IBMPlexMono-Regular.otf",
        "/usr/share/fonts/truetype/ibm-plex/IBMPlexMono-Regular.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf")
FONTER = ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
          "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
          "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf")


def font(px, liste=FONTER):
    for f in liste:
        if os.path.exists(f):
            return ImageFont.truetype(f, px)
    return ImageFont.load_default(px)


def skala(bredde: int, hoyde: int) -> float:
    return min(bredde / 1024, hoyde / 600)


def rydd_navn(navn: str) -> str:
    return " ".join((navn or "").split())[:32]


# ---------- det animerte temaet ----------
def navn_bilde(navn: str, s: float) -> Image.Image | None:
    """Enhetsnavnet i versaler med luft mellom bokstavene (IBM Plex Mono, ellers en annen monospace)."""
    navn = rydd_navn(navn).upper()
    if not navn:
        return None
    px = max(9, round(NAVN_PX * s))
    f = font(px, MONO)
    sperr = px * 0.3
    tmp = ImageDraw.Draw(Image.new("RGBA", (4, 4)))
    b = sum(tmp.textlength(c, font=f) for c in navn) + sperr * (len(navn) - 1)
    asc, desc = f.getmetrics()
    im = Image.new("RGBA", (int(b + 8), asc + desc + 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x = 4.0
    for c in navn:
        d.text((x, 4), c, font=f, fill=GRA)
        x += d.textlength(c, font=f) + sperr
    bb = im.getbbox()
    return im.crop((max(0, bb[0] - 2), max(0, bb[1] - 2), min(im.width, bb[2] + 2), min(im.height, bb[3] + 2))) if bb else None


def finn_skjerm() -> tuple[int, int] | None:
    """Første tilkoblede panel (DSI før HDMI) fra /sys/class/drm, som (bredde, høyde) slik panelet melder det."""
    kandidater = sorted(glob.glob("/sys/class/drm/card*-*"), key=lambda p: (0 if "DSI" in p else 1, p))
    for k in kandidater:
        try:
            if open(os.path.join(k, "status")).read().strip() != "connected":
                continue
            m = open(os.path.join(k, "modes")).readline().strip()
            w, h = m.split("x")[:2]
            return int(w), int("".join(c for c in h if c.isdigit()))
        except (OSError, ValueError):
            continue
    return None


def tema_skala(skjerm: tuple[int, int] | None, rot: int) -> float:
    """Skalaen bildene lages i: panelets logiske størrelse (dreid) mot 1024 × 600. 1 når panelet er ukjent."""
    if not skjerm:
        return 1.0
    w, h = skjerm
    if rot in (90, 270):
        w, h = h, w
    return round(max(0.3, min(2.0, skala(w, h))), 3)


def lag_tema(kilde: str, ut: str, rot: int = 0, navn: str = "", skjerm: tuple[int, int] | None = None) -> float:
    """Skriv bildene og skjold.script til <ut>. Returnerer skalaen bildene er laget i."""
    rot = rot if rot in (90, 180, 270) else 0
    s = tema_skala(skjerm, rot)
    os.makedirs(ut, exist_ok=True)

    def lagre(im: Image.Image, fil: str) -> None:
        if rot:
            im = im.rotate(-rot, expand=True)   # PIL dreier mot klokka; panelet er dreid med klokka
        im.save(os.path.join(ut, fil), optimize=True)

    for fil in sorted(os.listdir(kilde)):
        if not fil.endswith(".png"):
            continue
        im = Image.open(os.path.join(kilde, fil)).convert("RGBA")
        k = s / TEMA_SKALA["glod" if fil in ("glod.png", "halo.png") else "stolpe"]
        if abs(k - 1) > 0.005:
            im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
        lagre(im, fil)
    nb = navn_bilde(navn, s)
    if nb is not None:
        lagre(nb, "navn.png")
    elif os.path.exists(os.path.join(ut, "navn.png")):
        os.remove(os.path.join(ut, "navn.png"))
    mal = open(os.path.join(HER, "touch", "skjold.script"), encoding="utf-8").read()
    with open(os.path.join(ut, "skjold.script"), "w", encoding="utf-8") as fh:
        fh.write(mal.replace("@ROT@", str(rot)).replace("@SKALA@", repr(s)))
    return s


# ---------- forhåndsvisning: samme tidslinje som skjold.script ----------
def _klemt(v: float) -> float:
    return max(0.0, min(1.0, v))


def _inn(t: float, a: float, b: float) -> float:
    q = 1 - _klemt((t - a) / (b - a))
    return 1 - q * q * q


def tidslinje(t: float, modus: str = "boot") -> dict:
    """Synligheten til hver del ved tiden t (sekunder), akkurat som refresh() i skjold.script."""
    m = 1.0
    if modus != "boot":
        m, t = _inn(t, 0, 0.5), t + 3
    g = _inn(t, 0, 1.4) if t <= 1.4 else 0.8 + 0.2 * math.cos(2 * math.pi * (t - 1.4) / 4.2)
    h = 0.0
    if t > 1.35:
        h = _klemt((t - 1.35) / 0.4)
    if t > 1.75:
        d = _inn(t, 1.75, 2.7)
        h = (1 - d) + d * 0.35 * g
    o = _inn(t, 1.55, 2.2)
    pf = _inn(t, 2.3, 2.9)
    return {
        "m": m, "glod": g * m, "halo": h * m, "gull": _inn(t, 1.35, 1.8) * m,
        "stolper": [_inn(t, START[i], START[i] + 0.5) for i in range(5)],
        "ord": o * m, "ord_dy": (1 - o) * 10,
        "tekst": _inn(t, 1.95, 2.6) * (0.5 if modus == "boot" else 0.78) * m,
        "prikker": [(0.18 + 0.82 * (0.5 + 0.5 * math.sin(2 * math.pi * t / 1.5 - i * 0.9))) * pf * m for i in range(3)],
    }


def ramme(tema: str, bredde: int, hoyde: int, t: float, modus: str = "boot", bilde_skala: float | None = None) -> Image.Image:
    """Tegn skjermen ved tiden t med bildene i <tema> (laget med rot=0), med samme plassering som skjold.script."""
    s = skala(bredde, hoyde)
    k = s / (bilde_skala or s)
    last = {}

    def b(fil):
        if fil not in last:
            p = os.path.join(tema, fil)
            im = Image.open(p).convert("RGBA") if os.path.exists(p) else None
            if im is not None and abs(k - 1) > 0.03:
                im = im.resize((round(im.width * k), round(im.height * k)), Image.BILINEAR)
            last[fil] = im
        return last[fil]

    lerret = Image.new("RGBA", (bredde, hoyde), BAKGRUNN + (255,))
    tl = tidslinje(t, modus)

    def legg(im, x, y, op):
        if im is None or op <= 0.002:
            return
        if op < 1:
            im = im.copy()
            im.putalpha(im.getchannel("A").point(lambda a: round(a * op)))
        lerret.alpha_composite(im, (int(x), int(y)))

    def midt(im, cx, cy, op):
        if im is not None:
            legg(im, cx - im.width / 2, cy - im.height / 2, op)

    u = ENHET * s
    pitch = (STOLPE_B + MELLOM) * u
    x0 = bredde / 2 - (5 * STOLPE_B + 4 * MELLOM) * u / 2
    topp = hoyde / 2 + LOGO_TOPP * s
    midt(b("glod.png"), bredde / 2, hoyde / 2 + GLOD_Y * s, tl["glod"])
    g = b("stolpe-gull.png")
    midt(b("halo.png"), x0 + 2 * pitch + g.width / 2, topp + g.height * 0.55, tl["halo"])
    filer = ["stolpe-22.png", "stolpe-33.png", "stolpe-42.png", "stolpe-33.png", "stolpe-22.png"]
    for i, fil in enumerate(filer):
        p = tl["stolper"][i]
        if p <= 0:
            continue
        full = b(fil)
        j = min(14, max(1, int(p * 14 + 0.5)))
        im = full if j == 14 else full.resize((full.width, max(1, round(full.height * j / 14))), Image.BILINEAR)
        legg(im, x0 + i * pitch, topp, min(1.0, p * 1.8) * tl["m"])
    legg(g, x0 + 2 * pitch, topp, tl["gull"])
    o = b("ordmerke.png")
    legg(o, bredde / 2 - o.width / 2, hoyde / 2 + ORD_Y * s - o.height / 2 + tl["ord_dy"] * s, tl["ord"])
    midt(b(MODUS_FIL.get(modus, "navn.png")), bredde / 2, hoyde / 2 + NAVN_Y * s, tl["tekst"])
    py = hoyde - max(52 * s, hoyde * 0.12)
    for i in range(3):
        midt(b("prikk.png"), bredde / 2 + (i - 1) * PRIKK_AVSTAND * s, py, tl["prikker"][i])
    return lerret.convert("RGB")


# ---------- stillbildet (reserve) ----------
def lag(logo_fil, navn="", rot=0, bredde=900):
    logo = Image.open(logo_fil).convert("RGBA")
    k = bredde / logo.width
    logo = logo.resize((bredde, round(logo.height * k)), Image.LANCZOS)
    navn = rydd_navn(navn)
    if not navn:
        bilde = logo
    else:
        px = max(24, round(logo.height * 0.34))
        f = font(px)
        sperre = round(px * 0.12)   # litt bokstavavstand, som ordmerket
        tekst = navn.upper()
        bredder = [f.getlength(c) for c in tekst]
        tw = round(sum(bredder) + sperre * (len(tekst) - 1))
        while tw > bredde and px > 16:   # langt navn: mindre skrift
            px -= 2; f = font(px); sperre = round(px * 0.12)
            bredder = [f.getlength(c) for c in tekst]; tw = round(sum(bredder) + sperre * (len(tekst) - 1))
        asc, desc = f.getmetrics()
        mellom = round(logo.height * 0.38)
        bilde = Image.new("RGBA", (bredde, logo.height + mellom + asc + desc), (0, 0, 0, 0))
        bilde.alpha_composite(logo, (0, 0))
        d = ImageDraw.Draw(bilde)
        x = (bredde - tw) / 2
        for c, w in zip(tekst, bredder):
            d.text((x, logo.height + mellom), c, font=f, fill=(201, 201, 196, 255))
            x += w + sperre
    if rot in (90, 180, 270):
        bilde = bilde.rotate(-rot, expand=True)   # PIL dreier mot klokka; oppstart-90.png er dreid med klokka
    return bilde


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "tema":
        a = argparse.ArgumentParser(prog="skjold_splash.py tema")
        a.add_argument("kilde"); a.add_argument("ut")
        a.add_argument("--navn", default=""); a.add_argument("--rot", type=int, default=0)
        a.add_argument("--skjerm", default="", help="BREDDExHØYDE slik panelet melder det (ellers fra /sys/class/drm)")
        o = a.parse_args(sys.argv[2:])
        skjerm = None
        if o.skjerm:
            w, h = o.skjerm.lower().split("x")
            skjerm = (int(w), int(h))
        else:
            skjerm = finn_skjerm()
        s = lag_tema(o.kilde, o.ut, o.rot, o.navn, skjerm)
        print(f"skala {s}")
        return
    a = argparse.ArgumentParser()
    a.add_argument("logo"); a.add_argument("ut")
    a.add_argument("--navn", default=""); a.add_argument("--rot", type=int, default=0); a.add_argument("--bredde", type=int, default=900)
    o = a.parse_args()
    lag(o.logo, o.navn, o.rot, o.bredde).save(o.ut)


if __name__ == "__main__":
    main()
