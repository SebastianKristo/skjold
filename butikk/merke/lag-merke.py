#!/usr/bin/env python3
"""Lager merket til Skjold Torget: et gullskjold med en pil ned mot en hylle («hent appen»).

    python3 butikk/merke/lag-merke.py

Skriver
  butikk/merke/skjold-torget-ikon.svg        appikonet (mørk bakgrunn)
  butikk/merke/skjold-torget-merke.svg       bare skjoldet (gjennomsiktig)
  butikk/merke/skjold-torget-1024.png        appikonet som PNG (trenger Pillow)
  butikk/ikoner/torget.png                   192 px, til katalogen
  butikk/android/app/src/main/res/drawable/ic_ikon_*.xml og ic_merke.xml

Geometrien er i en boks på 100 x 100. Pila og hylla er hull i skjoldet (evenOdd), så de viser bakgrunnen.
"""
from pathlib import Path

HER = Path(__file__).resolve().parent
BUTIKK = HER.parent
RES = BUTIKK / "android/app/src/main/res/drawable"

GULL_LYS = "#F0C46A"
GULL = "#D9A441"
GULL_MORK = "#B8862F"
BAKGRUNN_TOPP = "#1C1A17"
BAKGRUNN = "#0B0B0C"

# Skjoldet (kubiske kurver), pila og hylla.
SKJOLD = "M50,8 C62,14 74,16 86,16 L86,46 C86,70 70,86 50,94 C30,86 14,70 14,46 L14,16 C26,16 38,14 50,8 Z"
PIL = "M44,26 L56,26 L56,50 L68,50 L50,68 L32,50 L44,50 Z"
HYLLE = "M34,73 L66,73 L66,79 L34,79 Z"
HELE = f"{SKJOLD} {PIL} {HYLLE}"

KOMMENTAR = "Laget av butikk/merke/lag-merke.py. Ikke rediger for hånd."


def svg_ikon() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">
  <!-- Skjold Torget. {KOMMENTAR} -->
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="{BAKGRUNN_TOPP}"/><stop offset="1" stop-color="{BAKGRUNN}"/>
    </linearGradient>
    <linearGradient id="gull" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="{GULL_LYS}"/><stop offset="0.6" stop-color="{GULL}"/><stop offset="1" stop-color="{GULL_MORK}"/>
    </linearGradient>
  </defs>
  <rect width="100" height="100" fill="url(#bg)"/>
  <g transform="translate(19 19) scale(0.62)">
    <path d="{HELE}" fill="url(#gull)" fill-rule="evenodd"/>
  </g>
</svg>
"""


def svg_merke() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="512" height="512">
  <!-- Skjold Torget, merket uten bakgrunn. {KOMMENTAR} -->
  <defs>
    <linearGradient id="gull" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="{GULL_LYS}"/><stop offset="0.6" stop-color="{GULL}"/><stop offset="1" stop-color="{GULL_MORK}"/>
    </linearGradient>
  </defs>
  <path d="{HELE}" fill="url(#gull)" fill-rule="evenodd"/>
</svg>
"""


def gradient_attr(y0: float, y1: float) -> str:
    return (
        '<aapt:attr name="android:fillColor"><gradient android:type="linear" '
        f'android:startX="50" android:startY="{y0}" android:endX="50" android:endY="{y1}">'
        f'<item android:offset="0" android:color="#FF{GULL_LYS[1:]}" />'
        f'<item android:offset="0.6" android:color="#FF{GULL[1:]}" />'
        f'<item android:offset="1" android:color="#FF{GULL_MORK[1:]}" /></gradient></aapt:attr>'
    )


def vektor(innhold: str, storrelse: int = 108, viewport: int = 108) -> str:
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        f"<!-- {KOMMENTAR} -->\n"
        '<vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt"\n'
        f'    android:width="{storrelse}dp" android:height="{storrelse}dp" '
        f'android:viewportWidth="{viewport}" android:viewportHeight="{viewport}">\n'
        f"{innhold}\n</vector>\n"
    )


def android():
    RES.mkdir(parents=True, exist_ok=True)
    # Forgrunnen i den trygge sonen (66 dp av 108): 100-boksen skaleres til 62 og flyttes til midten.
    gruppe = '<group android:scaleX="0.62" android:scaleY="0.62" android:translateX="23" android:translateY="23">'
    (RES / "ic_ikon_forgrunn.xml").write_text(vektor(
        f'    {gruppe}<path android:pathData="{HELE}" android:fillType="evenOdd">{gradient_attr(8, 94)}</path></group>'
    ))
    (RES / "ic_ikon_bakgrunn.xml").write_text(vektor(
        '    <path android:pathData="M0,0h108v108h-108z"><aapt:attr name="android:fillColor"><gradient android:type="linear" '
        'android:startX="54" android:startY="0" android:endX="54" android:endY="108">'
        f'<item android:offset="0" android:color="#FF{BAKGRUNN_TOPP[1:]}" />'
        f'<item android:offset="1" android:color="#FF{BAKGRUNN[1:]}" /></gradient></aapt:attr></path>'
    ))
    (RES / "ic_ikon_mono.xml").write_text(vektor(
        f'    {gruppe}<path android:pathData="{HELE}" android:fillType="evenOdd" android:fillColor="#FFFFFFFF" /></group>'
    ))
    # Merket i appen (toppfeltet og varselet).
    (RES / "ic_merke.xml").write_text(vektor(
        f'    <path android:pathData="{HELE}" android:fillType="evenOdd">{gradient_attr(8, 94)}</path>', 24, 100
    ))
    (RES / "ic_varsel.xml").write_text(vektor(
        f'    <path android:pathData="{HELE}" android:fillType="evenOdd" android:fillColor="#FFFFFFFF" />', 24, 100
    ))


def kurve(p0, p1, p2, p3, n=48):
    ut = []
    for i in range(1, n + 1):
        t = i / n
        a = (1 - t) ** 3
        b = 3 * (1 - t) ** 2 * t
        c = 3 * (1 - t) * t ** 2
        d = t ** 3
        ut.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return ut


def polygon(sti: str):
    """Gjør en enkel sti (M, L, C, Z med absolutte tall) om til punkter."""
    import re

    tokens = re.findall(r"[MLCZ]|-?\d+(?:\.\d+)?", sti)
    punkter, i, cur = [], 0, None
    kommando = None
    while i < len(tokens):
        t = tokens[i]
        if t in ("M", "L", "C", "Z"):
            kommando = t
            i += 1
            if t == "Z":
                continue
        if kommando in ("M", "L"):
            cur = (float(tokens[i]), float(tokens[i + 1]))
            punkter.append(cur)
            i += 2
        elif kommando == "C":
            p1 = (float(tokens[i]), float(tokens[i + 1]))
            p2 = (float(tokens[i + 2]), float(tokens[i + 3]))
            p3 = (float(tokens[i + 4]), float(tokens[i + 5]))
            punkter.extend(kurve(cur, p1, p2, p3))
            cur = p3
            i += 6
    return punkter


def png(storrelse: int, fil: Path):
    from PIL import Image, ImageDraw

    s = 4  # tegn større og skaler ned (kantutjevning)
    n = storrelse * s

    def farge(h):
        return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

    def loddrett(a, b, mid=None):
        g = Image.new("RGB", (1, n))
        for y in range(n):
            t = y / (n - 1)
            if mid:
                f0, f1, tt = (a, mid, t / 0.6) if t < 0.6 else (mid, b, (t - 0.6) / 0.4)
            else:
                f0, f1, tt = a, b, t
            g.putpixel((0, y), tuple(round(f0[k] + (f1[k] - f0[k]) * tt) for k in range(3)))
        return g.resize((n, n))

    bilde = loddrett(farge(BAKGRUNN_TOPP), farge(BAKGRUNN))
    maske = Image.new("L", (n, n), 0)
    d = ImageDraw.Draw(maske)

    def til(p):  # 100-boksen → bildet (som i SVG-en: translate 19, scale 0.62)
        return ((19 + p[0] * 0.62) / 100 * n, (19 + p[1] * 0.62) / 100 * n)

    d.polygon([til(p) for p in polygon(SKJOLD)], fill=255)
    d.polygon([til(p) for p in polygon(PIL)], fill=0)
    d.polygon([til(p) for p in polygon(HYLLE)], fill=0)
    # Gullet går fra toppen til bunnen av skjoldet, ikke hele bildet.
    gull = loddrett(farge(GULL_LYS), farge(GULL_MORK), farge(GULL))
    topp, bunn = til((0, 8))[1], til((0, 94))[1]
    gull = gull.resize((n, int(bunn - topp))).crop((0, 0, n, int(bunn - topp)))
    lag = Image.new("RGB", (n, n))
    lag.paste(gull, (0, int(topp)))
    bilde.paste(lag, (0, 0), maske)
    fil.parent.mkdir(parents=True, exist_ok=True)
    bilde.resize((storrelse, storrelse), Image.LANCZOS).save(fil, optimize=True)


if __name__ == "__main__":
    (HER / "skjold-torget-ikon.svg").write_text(svg_ikon())
    (HER / "skjold-torget-merke.svg").write_text(svg_merke())
    android()
    try:
        png(1024, HER / "skjold-torget-1024.png")
        png(192, BUTIKK / "ikoner" / "torget.png")
    except ImportError:
        print("Pillow mangler: hopper over PNG-ene (pip install pillow).")
    print("Ferdig.")
