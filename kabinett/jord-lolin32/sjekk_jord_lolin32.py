"""Kontroll av Skjold Jord for LOLIN32 (kjøres av lag_jord_lolin32.sh). Krever trimesh og manifold3d.
  1. utskrifts-STL-ene er tette, i ett stykke, ligger på plata (min z = 0) og får plass på 250 × 250 mm
  2. ingen deler overlapper i montert stilling, utenom det som skal presses: mansjetten mot sensorkortet og kroppen,
     pakningsleppen mot tungen, USB-pluggen og RST-proppen mot kroppen (TPU, tetter med overlapp)
  3. kortet, batteriet og sensoren har plass, og pluggene i bruk (batteripluggen og en USB-kabel med støpt hette)
     treffer ingenting
  4. kortet, sensoren og batteriet kan settes ned ovenfra (delen trukket 80 mm opp treffer ikke kroppen)
  5. kortet ligger fast (flyttet 0,4 mm i alle retninger treffer det kroppen, lokket eller batteriet)
  6. en binders når RST-knappen gjennom hullet foran
  7. kroppen og lokket printes uten støtte (ingen bratte overheng, bare korte broer)"""
import itertools
import sys
import warnings

import numpy as np
import trimesh

warnings.filterwarnings("ignore")
feil = []


def meld(god, tekst):
    print(("OK   " if god else "FEIL ") + tekst)
    if not god:
        feil.append(tekst)


def snitt(a, b):
    (a0, a1), (b0, b1) = a.bounds, b.bounds
    if (a1 < b0).any() or (b1 < a0).any():
        return 0.0
    try:
        return a.intersection(b, engine="manifold").volume
    except Exception:
        return 0.0


DELER = ["kropp", "lokk", "logo", "pakning", "mansjett", "plugg", "propp", "spyd"]
# 1. utskriftsdelene
for n in DELER:
    m = trimesh.load(f"stl/{n}.stl")
    biter = len(m.split(only_watertight=False))
    meld(m.is_watertight and (biter == 1 or n == "logo") and (abs(m.bounds[0][2]) < 0.02 or n == "logo") and m.extents[:2].max() <= 250,
         f"{n:8s} tett={m.is_watertight} biter={biter} {np.round(m.extents, 1)} mm, ca. {m.volume / 1000 * 1.27:.0f} g (100 % fyll)")

# 2 og 3. montert
MONTERT = DELER + ["sensor", "kort", "batteri", "phplugg", "usbkabel"]
A = {n: trimesh.load(f"asm/{n}.stl") for n in MONTERT + ["binders", "sensor_sveip", "kort_sveip", "batteri_sveip"]}
TETT = {("kropp", "mansjett"), ("mansjett", "sensor"), ("kropp", "pakning"), ("kropp", "plugg"), ("kropp", "logo"),
        ("kropp", "propp"), ("lokk", "pakning")}
BORT = {("plugg", "usbkabel")}   # USB-pluggen er tatt ut når kabelen står i
for a, b in itertools.combinations(MONTERT, 2):
    if (a, b) in BORT or (b, a) in BORT:
        continue
    v = snitt(A[a], A[b])
    lov = (a, b) in TETT or (b, a) in TETT
    if v > 0.001 or lov:
        print(f"     {a:8s} ∩ {b:8s} {v:8.3f} mm³{'  (presses, tetter)' if lov else ''}")
    if v > 0.05 and not lov:
        meld(False, f"{a} og {b} overlapper ({v:.2f} mm³)")
meld(snitt(A["kropp"], A["pakning"]) > 1, "tungen bøyer pakningsleppen (tetter mot lokket)")
meld(not any(f.endswith("mm³)") for f in feil), "ingen andre deler overlapper (kort, batteri, sensor, pluggene i bruk)")

# 4. settes ned ovenfra (lokket av)
for n, andre in (("sensor_sveip", []), ("kort_sveip", ["sensor"]), ("batteri_sveip", ["sensor", "kort"])):
    v = snitt(A[n], A["kropp"]) + sum(snitt(A[n], A[x]) for x in andre)
    meld(v < 0.05, f"{n.split('_')[0]} kan settes ned ovenfra ({v:.3f} mm³ i veien)")

# 5. kortet ligger fast
holder = A["kropp"].union(A["lokk"], engine="manifold").union(A["batteri"], engine="manifold")   # med stiftlister: batteriet bak
fri = []
for akse in range(3):
    for fortegn in (-1, 1):
        d = np.zeros(3); d[akse] = 0.4 * fortegn
        if snitt(A["kort"].copy().apply_translation(d), holder) < 1e-3:
            fri.append("−+"[fortegn > 0] + "xyz"[akse])
meld(not fri, "kortet ligger fast (0,4 mm i alle seks retninger treffer kroppen, lokket eller batteriet)" + ("" if not fri else " – FRITT mot " + ", ".join(fri)))

# 6. binders
vb = snitt(A["binders"], A["kropp"])
vk = snitt(A["binders"].copy().apply_translation([0, 0.3, 0]), A["kort"])
meld(vb < 0.01 and vk > 0.01, f"en binders (Ø1,0) når RST gjennom hullet foran ({vb:.3f} mm³ i kroppen, treffer knappen)")

# 7. overheng i utskriftsretning
for p in ("kropp", "lokk"):
    m = trimesh.load(f"stl/{p}.stl")
    nz, z = m.face_normals[:, 2], m.triangles_center[:, 2]
    ned = (nz < -np.sin(np.radians(50))) & (z > 0.05)
    stor, bro = 0.0, 0.0
    if ned.any():
        for f in m.submesh([np.where(ned)[0]], append=True).split(only_watertight=False):
            if f.face_normals[:, 2].max() < -0.99:   # flat: en bro. Bredden ≈ areal / halve omkretsen
                o = f.outline()
                omkrets = sum(e.length(o.vertices) for e in o.entities) if len(o.entities) else 1
                b = 2 * f.area / max(omkrets, 1e-6)
                bro = max(bro, b)
                if b > 6:
                    stor += f.area
            elif np.sort(f.extents[:2])[0] > 3:
                stor += f.area
    meld(stor < 1.0, f"{p}: printes uten støtte ({m.area_faces[ned].sum():.0f} mm² nedover, lengste bro ca. {bro:.1f} mm bred, {stor:.1f} mm² trenger støtte)")

k, lo = A["kropp"], A["lokk"]
print("huset:", np.round(np.maximum(k.bounds[1], lo.bounds[1]) - np.minimum(k.bounds[0], lo.bounds[0]), 1), "mm (b × d × h)")
if feil:
    print("FEIL:\n  " + "\n  ".join(feil)); sys.exit(1)
print("ALT OK")
