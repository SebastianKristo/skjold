#!/usr/bin/env python3
"""Lager oppstartslogoen (pi/touch/oppstart*.png) til Plymouth-skjermen på Touch og S1.

Skjold-logoen: fem avrundede stolper som henger fra samme topplinje (høyde 22/33/42/33/22, bredde 4,6, mellomrom 3,4 –
samme mål som appikonet i skjold/app/tools/make_icons.py), den lange midtstolpen gyllen. Til høyre «SKJOLD» i hvitt og
«LAB» i lys gull, med luft mellom bokstavene. Gjennomsiktig bakgrunn; -90/-180/-270 er dreid for paneler på høykant.

Lager også bildene til det animerte Plymouth-temaet (pi/touch/oppstart/, se pi/skjold_splash.py og
pi/install_splash.sh): stolpene hver for seg, ordmerket «SKJOLD», gløden, prikken og tekstene for omstart, avslutning og
oppdatering. Målene gjelder en skjerm på 1024 × 600; bildene tegnes dobbelt så store (gløden i 1:1) og skaleres ned på
enheten til panelet.

Kjør fra repoet:  python3 pi/touch/lag_oppstart.py   (trenger Pillow og fontTools[woff2]; skriftene er Sora og
IBM Plex Mono fra skjold/app/node_modules/@fontsource)
"""
import io
import os

from PIL import Image, ImageDraw, ImageFont

HER = os.path.dirname(os.path.abspath(__file__))
FONTSOURCE = os.path.join(HER, "..", "..", "skjold", "app", "node_modules", "@fontsource")
SORA = os.path.join(FONTSOURCE, "sora", "files")
PLEX = os.path.join(FONTSOURCE, "ibm-plex-mono", "files")
HVIT, GULL, LYS_GULL = (242, 242, 238, 255), (217, 164, 65, 255), (220, 205, 170, 255)
HOYDER, BREDDE, MELLOM = (22, 33, 42, 33, 22), 4.6, 3.4
SS = 4   # tegnes større og skaleres ned, så kantene blir myke


def sora(vekt: int, px: int, mappe: str = SORA, navn: str = "sora") -> ImageFont.FreeTypeFont:
    from fontTools.ttLib import TTFont
    f = TTFont(os.path.join(mappe, f"{navn}-latin-{vekt}-normal.woff2"))
    f.flavor = None
    buf = io.BytesIO(); f.save(buf); buf.seek(0)
    return ImageFont.truetype(buf, px)


def sperret(d: ImageDraw.ImageDraw, x: float, y: float, tekst: str, font, farge, sperr: float) -> float:
    """Tekst med ekstra luft mellom bokstavene. Returnerer x etter siste bokstav."""
    for i, c in enumerate(tekst):
        d.text((x, y), c, font=font, fill=farge)
        x += d.textlength(c, font=font) + (sperr if i < len(tekst) - 1 else 0)
    return x


def lag(enhet: float = 2.6) -> Image.Image:
    """enhet: piksler per logo-enhet i ferdig bilde (2,6 → stolpene er 109 px høye)."""
    u = enhet * SS
    logo_b, logo_h = (5 * BREDDE + 4 * MELLOM) * u, max(HOYDER) * u
    cap = 19 * u                      # versalhøyde for teksten
    f_fet, f_lett = sora(600, int(cap * 1.38)), sora(300, int(cap * 1.38))
    sperr, rom = 0.32 * cap, 0.55 * cap
    tmp = Image.new("RGBA", (10, 10)); td = ImageDraw.Draw(tmp)
    b_skjold = sum(td.textlength(c, font=f_fet) for c in "SKJOLD") + 5 * sperr
    b_lab = sum(td.textlength(c, font=f_lett) for c in "LAB") + 2 * sperr
    luft = 11 * u
    W = int(logo_b + luft + b_skjold + rom + b_lab + 2 * u)
    H = int(logo_h + 2 * u)
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    top = u
    for i, h in enumerate(HOYDER):
        x = u + i * (BREDDE + MELLOM) * u
        d.rounded_rectangle((x, top, x + BREDDE * u, top + h * u), radius=BREDDE * u / 2, fill=GULL if i == 2 else HVIT)
    # teksten står midt på de korte stolpene (der øyet leser logoen), som i Skjold Lab-merket
    midt = top + HOYDER[0] * u * 0.62
    bb = f_fet.getbbox("SKJOLD")
    ty = midt - (bb[1] + bb[3]) / 2
    x = u + logo_b + luft
    x = sperret(d, x, ty, "SKJOLD", f_fet, HVIT, sperr) + rom
    sperret(d, x, ty, "LAB", f_lett, LYS_GULL, sperr)
    return im.resize((W // SS, H // SS), Image.LANCZOS)


# ---------- det animerte temaet ----------
# Samme mål som skjold_splash.py (ENHET, STOLPE_B osv.) og skjold.script. Alt tegnes i skala 2 (1024 × 600 → 2048 × 1200).
GULL_RGB = GULL[:3]


def _stolpe(h: float, farge, k: float) -> Image.Image:
    import skjold_splash as sp
    u = sp.ENHET * k * SS
    w, hh = sp.STOLPE_B * u, h * u
    im = Image.new("RGBA", (round(w), round(hh)), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, w - 1, hh - 1), radius=w / 2, fill=farge)
    return im.resize((max(1, round(w / SS)), max(1, round(hh / SS))), Image.LANCZOS)


def _tekst(tekst: str, font, farge, sperr: float) -> Image.Image:
    """Tekst med luft mellom bokstavene, beskåret til blekket (pluss litt luft) og med høyden fra versalene."""
    tmp = ImageDraw.Draw(Image.new("RGBA", (4, 4)))
    b = sum(tmp.textlength(c, font=font) for c in tekst) + sperr * (len(tekst) - 1)
    asc, desc = font.getmetrics()
    im = Image.new("RGBA", (int(b + 8), asc + desc + 8), (0, 0, 0, 0))
    sperret(ImageDraw.Draw(im), 4, 4, tekst, font, farge, sperr)
    x0, y0, x1, y1 = im.getbbox()
    return im.crop((max(0, x0 - 2), max(0, y0 - 2), min(im.width, x1 + 2), min(im.height, y1 + 2)))


def _glod(w: int, h: int, styrke: float) -> Image.Image:
    """Myk, gylden glød (elliptisk, gaussisk), med litt støy i alfa så den ikke får trapper på 6-bits paneler."""
    import random
    rnd = random.Random(7)
    a = Image.new("L", (w, h))
    px = a.load()
    cx, cy = (w - 1) / 2, (h - 1) / 2
    import math
    for y in range(h):
        dy = (y - cy) / (h / 2)
        for x in range(w):
            dx = (x - cx) / (w / 2)
            r2 = dx * dx + dy * dy
            v = styrke * 255 * (math.exp(-r2 * 4.2) * 0.8 + math.exp(-r2 * 12) * 0.35) if r2 < 1 else 0.0
            v *= max(0.0, min(1.0, (1 - r2) * 6))   # helt null ved kanten
            px[x, y] = max(0, min(255, int(v + rnd.random())))
    im = Image.new("RGBA", (w, h), GULL_RGB + (0,))
    im.putalpha(a)
    return im


def lag_tema(mappe: str) -> None:
    import sys
    sys.path.insert(0, os.path.join(HER, ".."))
    import skjold_splash as sp
    k = sp.TEMA_SKALA["stolpe"]
    os.makedirs(mappe, exist_ok=True)
    lagre = lambda im, n: im.save(os.path.join(mappe, n), optimize=True)
    for h in sorted(set(HOYDER)):
        lagre(_stolpe(h, HVIT, k), f"stolpe-{h}.png")
    lagre(_stolpe(max(HOYDER), GULL, k), "stolpe-gull.png")
    # ordmerket: Sora SemiBold, versalhøyde sp.ORD_CAP, med god luft mellom bokstavene
    cap = sp.ORD_CAP * k
    lagre(_tekst("SKJOLD", sora(600, round(cap * 1.38)), HVIT, cap * 0.42), "ordmerke.png")
    # tekstene for omstart, avslutning og oppdatering (IBM Plex Mono, vises i stedet for enhetsnavnet)
    f = sora(400, round(sp.TEKST_PX * k), PLEX, "ibm-plex-mono")
    for n, t in sp.MODUS_TEKST.items():
        lagre(_tekst(t, f, HVIT, sp.TEKST_PX * k * 0.06), n)
    d = round(sp.PRIKK * k)
    p = Image.new("RGBA", (d * SS, d * SS), (0, 0, 0, 0))
    ImageDraw.Draw(p).ellipse((0, 0, d * SS - 1, d * SS - 1), fill=GULL)
    lagre(p.resize((d, d), Image.LANCZOS), "prikk.png")
    kg = sp.TEMA_SKALA["glod"]
    lagre(_glod(round(sp.GLOD_B * kg), round(sp.GLOD_H * kg), 0.28), "glod.png")
    lagre(_glod(round(sp.HALO * kg), round(sp.HALO * kg), 0.55), "halo.png")
    print("Laget temaet i", mappe, sorted(os.listdir(mappe)))


def main():
    lag_tema(os.path.join(HER, "oppstart"))
    im = lag()
    im.save(os.path.join(HER, "oppstart.png"), optimize=True)
    for n in (90, 180, 270):
        im.rotate(-n, expand=True).save(os.path.join(HER, f"oppstart-{n}.png"), optimize=True)
    print("Laget oppstart.png", im.size, "og dreide utgaver")


if __name__ == "__main__":
    main()
