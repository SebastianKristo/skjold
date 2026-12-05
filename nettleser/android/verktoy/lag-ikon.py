#!/usr/bin/env python3
"""Lager det adaptive app-ikonet (Android 8+) fra nettleser/merke/merke.svg (ikonet «Peiling»).

Kjør fra repoets rot:  python3 nettleser/android/verktoy/lag-ikon.py
Skriver app/src/main/res/drawable/ic_ikon_forgrunn.xml, ic_ikon_bakgrunn.xml, ic_ikon_mono.xml og ic_merke.xml.
Bare standardbiblioteket. Leser elementene som finnes i merke.svg (circle, line, path i en rotert gruppe).
"""
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROT = Path(__file__).resolve().parents[1]
SVG = ROT.parent / "merke" / "merke.svg"
UT = ROT / "app" / "src" / "main" / "res" / "drawable"
NS = {"s": "http://www.w3.org/2000/svg"}

tre = ET.parse(SVG).getroot()
grad = {}
for g in tre.iter("{http://www.w3.org/2000/svg}radialGradient"):
    grad[g.get("id")] = [(float(s.get("offset")), s.get("stop-color")) for s in g]


def farge(hex_, opasitet="1"):
    a = round(float(opasitet) * 255)
    h = hex_.lstrip("#").upper()
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return "#%02X%s" % (a, h)


def linje_sti(l):
    return "M%s,%s L%s,%s" % (l.get("x1"), l.get("y1"), l.get("x2"), l.get("y2"))


def sirkel_sti(cx, cy, r):
    return "M%s,%s m-%s,0 a%s,%s 0 1,0 %s,0 a%s,%s 0 1,0 -%s,0" % (cx, cy, r, r, r, 2 * r, r, r, 2 * r)


def tegn(mono=False):
    """Barna til <group> i forgrunnen. Ikonet har sentrum i (50,50) og radius 38."""
    ut = []
    for el in tre:
        tag = el.tag.split("}")[1]
        if tag == "circle":
            cx, cy, r = (float(el.get(k)) for k in ("cx", "cy", "r"))
            fyll = el.get("fill")
            m = re.match(r"url\(#(.+)\)", fyll or "")
            if m:
                if mono:
                    # Skiven som ring, så nålen synes i temaikonet.
                    ut.append('<path android:pathData="%s" android:strokeColor="#FFFFFFFF" android:strokeWidth="3" />' % sirkel_sti(cx, cy, r - 1.5))
                    continue
                stopp = grad[m.group(1)]
                g = tre.find(".//s:radialGradient[@id='%s']" % m.group(1), NS)
                gx = 50 - r + float(g.get("cx")) * 2 * r
                gy = 50 - r + float(g.get("cy")) * 2 * r
                gr = float(g.get("r")) * 2 * r
                items = "".join('<item android:offset="%s" android:color="%s" />' % (o, farge(c)) for o, c in stopp)
                ut.append(
                    '<path android:pathData="%s"><aapt:attr name="android:fillColor">'
                    '<gradient android:type="radial" android:centerX="%.2f" android:centerY="%.2f" android:gradientRadius="%.2f">%s</gradient>'
                    "</aapt:attr></path>" % (sirkel_sti(cx, cy, r), gx, gy, gr, items)
                )
            elif not mono:
                ut.append('<path android:pathData="%s" android:fillColor="%s" />' % (sirkel_sti(cx, cy, r), farge(fyll)))
        elif tag == "line":
            ut.append(
                '<path android:pathData="%s" android:strokeColor="%s" android:strokeWidth="%s" android:strokeLineCap="round" />'
                % (linje_sti(el), "#FFFFFFFF" if mono else farge(el.get("stroke"), el.get("stroke-opacity", "1")), el.get("stroke-width"))
            )
        elif tag == "g":
            vinkel = re.match(r"rotate\(([-\d.]+)", el.get("transform")).group(1)
            barn = "".join(
                '<path android:pathData="%s" android:fillColor="%s" />' % (p.get("d"), "#FFFFFFFF" if mono else farge(p.get("fill")))
                for p in el
            )
            ut.append('<group android:rotation="%s" android:pivotX="50" android:pivotY="50">%s</group>' % (vinkel, barn))
    return "".join(ut)


HODE = ('<?xml version="1.0" encoding="utf-8"?>\n<!-- Laget av nettleser/android/verktoy/lag-ikon.py fra nettleser/merke/merke.svg. Ikke rediger for hånd. -->\n'
        '<vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt"\n')


def skriv(navn, innhold):
    (UT / navn).write_text(innhold + "\n", encoding="utf-8")
    print("Skrev", UT / navn)


UT.mkdir(parents=True, exist_ok=True)
# Adaptivt ikon: 108 × 108, synlig sone ca. 72, trygg sone 66. Skiven (diameter 76) skaleres til ca. 62.
SKALA = 62 / 76
gruppe = '<group android:scaleX="%.4f" android:scaleY="%.4f" android:pivotX="50" android:pivotY="50" android:translateX="4" android:translateY="4">%s</group>'
skriv("ic_ikon_forgrunn.xml", HODE + '    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">'
      + gruppe % (SKALA, SKALA, tegn()) + "</vector>")
skriv("ic_ikon_mono.xml", HODE + '    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">'
      + gruppe % (SKALA, SKALA, tegn(mono=True)) + "</vector>")
skriv("ic_ikon_bakgrunn.xml", HODE + '    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">'
      '<path android:pathData="M0,0h108v108h-108z"><aapt:attr name="android:fillColor">'
      '<gradient android:type="linear" android:startX="54" android:startY="0" android:endX="54" android:endY="108">'
      '<item android:offset="0" android:color="#FF16285C" /><item android:offset="1" android:color="#FF0A1330" /></gradient>'
      "</aapt:attr></path></vector>")
# Merket alene (startsiden): utsnittet 12–88 av ikonet.
skriv("ic_merke.xml", HODE + '    android:width="96dp" android:height="96dp" android:viewportWidth="76" android:viewportHeight="76">'
      '<group android:translateX="-12" android:translateY="-12">' + tegn() + "</group></vector>")
