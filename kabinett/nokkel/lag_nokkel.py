#!/usr/bin/env python3
"""Bygg Skjold Nøkkel: STL-er, kontroll, K2-plate (3MF) og bilder.

    python3 lag_nokkel.py            STL + kontroll + 3MF (krever openscad og trimesh med manifold3d)
    python3 lag_nokkel.py bilder     også bildene i render/ (uten skjerm: starter en egen Xvfb :97 om DISPLAY mangler)

  stl/kasse.stl   topp, sider og ender med fjærtunga over BOOT, hylla i USB-enden og låsevinduene (toppen ned)
  stl/bunn.stl    bunnplata med endeveggen, støtta under modulen og sidelåsene; skyves inn i svalehalesporene
  stl/test_kasse.stl   testrammen: den nederste delen av kassa (vegger, spor, hylle, låsevinduer) med to bøyler
  stl/gull.stl    gullisten, Skjold-merket, SKJOLD og ringen rundt trykkpunktet (felt inn i toppen, filament 2)
  stl/vindu.stl   lyslederen over RGB-LED-en (hvit eller klar, filament 3)
Kontroll: tette deler, ingen overlapp i montert stilling (kort, knapper og USB-plugg med), kortet ligger fast,
kortet kan settes inn med 0,5 mm luft rundt seg (lodd under pinnene med), plata kan skyves hele veien med kortet på
plass uten å komme nærmere kortet enn 0,5 mm, sidelåsene griper ≥ 0,8 mm og slipper når knastene trykkes inn,
klemmene tar de siste 5 mm, klaringen i sporene,
BOOT kan trykkes (luft og vandring, også med knappen 1 mm feil), binders når RST (også 1 mm feil),
USB-pluggen går inn, UART er dekket, lyset når vinduet, binders når RST, overheng i utskriftsretning, plass på platene.
3MF: skjold-nokkel-k2.3mf (Creality K2, 250 mm), skjold-nokkel-bambu.3mf (Bambu Lab, 256 mm) og
skjold-nokkel-test.3mf (testrammen og bunnplata, passer på begge), delene midt på."""
import os
import shutil
import subprocess
import sys
import warnings

import numpy as np
import trimesh

warnings.filterwarnings("ignore")
HER = os.path.dirname(os.path.abspath(__file__))
os.chdir(HER)
SC = "skjold_nokkel.scad"
DELER = ["kasse", "bunn", "gull", "vindu", "test_kasse"]
MONTERT = ["kasse", "bunn", "gull", "vindu", "kort", "plugg"]
EKSTRA = ["bunn_glatt", "kasse_fast", "tunge", "tunge_trykt", "kort_u", "stift", "plugg_com", "lys", "binders", "binders_slakk", "knast", "pute", "kort_luft", "test_kasse"]


def scad(out, part):
    return subprocess.Popen(["openscad", "-q", "-D", f'part="{part}"', "-o", out, SC])


def verdier():
    """Les mål fra .scad-fila via echo (så rapporten viser det som faktisk er brukt)."""
    navn = ["Lx", "W", "H", "xo0", "xo1", "klarK", "klarS", "svD", "kn", "lasPre", "lasToyning", "klemH", "klemL", "innskyv", "klarE", "oyeHullX", "oyeHull", "knappSlakk", "stempelD", "luft", "knappVandring", "overTrykk", "trykk", "trykkVinkel", "rstHull", "hullB", "hullH", "vinduD"]
    fil, scf = os.path.join("stl_asm", "verdier.echo"), os.path.join("stl_asm", "verdier.scad")
    with open(scf, "w") as f:
        f.write(f'include <../{SC}>\npart = "ingen";\necho(' + ",".join(f'"{n}",{n}' for n in navn) + ");\n")
    subprocess.run(["openscad", "-o", fil, scf], check=True, capture_output=True)
    t = open(fil).read().split("ECHO:")[-1].strip()
    os.remove(fil); os.remove(scf)
    deler = [d.strip().strip('"') for d in t.split(",")]
    return {deler[i]: float(deler[i + 1]) for i in range(0, len(deler) - 1, 2)}


os.makedirs("stl", exist_ok=True); os.makedirs("stl_asm", exist_ok=True)
procs = [scad(f"stl/{p}.stl", p) for p in DELER] + [scad(f"stl_asm/{p}.stl", f"a_{p}") for p in MONTERT + EKSTRA]
for p in procs:
    assert p.wait() == 0, p.args

ok = True


def meld(god, tekst):
    global ok
    ok &= bool(god)
    print(("OK   " if god else "FEIL ") + tekst)


def snitt(a, b):
    try:
        return a.intersection(b, engine="manifold").volume
    except Exception:
        return 0.0


try:
    V = verdier()
    print(f"Kabinettet: {V['Lx']:.1f} × {V['W']:.1f} × {V['H']:.1f} mm (l × b × h, uten øyet)")
except Exception as e:   # bare til rapporten
    V = {}
    print("(fikk ikke lest målene:", e, ")")

# 1. tette deler
for p in DELER:
    m = trimesh.load(f"stl/{p}.stl")
    n = len(m.split(only_watertight=False))
    meld(m.is_watertight and (n == 1 or p == "gull"), f"{p:6s} tett={m.is_watertight} deler={n} {np.round(m.extents, 1)} mm, "
         f"ca. {m.volume / 1000 * 1.27 * 0.6 + m.area / 100 * 0.04 * 1.27:.1f} g PETG")
    meld(m.extents[0] <= 245 and m.extents[1] <= 245, f"{p}: får plass på K2")

A = {p: trimesh.load(f"stl_asm/{p}.stl") for p in MONTERT + EKSTRA}

# 2. ingen overlapp i montert stilling
LOV = {("kasse", "gull"), ("kasse", "vindu"), ("bunn", "kort"), ("kort", "plugg"), ("kasse", "bunn")}   # kontaktflater
feil = []
for i, x in enumerate(MONTERT):
    for y in MONTERT[i + 1:]:
        v = snitt(A[x], A[y])
        if v > ((3.0 if {x, y} == {"kasse", "bunn"} else 0.5) if (x, y) in LOV or (y, x) in LOV else 0.02):
            feil.append(f"{x}×{y} {v:.2f} mm³")
meld(not feil, "ingen overlapp i montert stilling (kort, knapper og USB-plugg med)" + ("" if not feil else ": " + "; ".join(feil)))

# 3. kortet ligger fast: luften er klarK (0,5 mm) på sidene, klarE mot støtta i antenneenden og 0,1 mm over.
#    Flyttet klarK + 0,3 mm i hver retning skal det treffe kassa eller bunnplata.
holder = A["bunn"].union(A["kasse"], engine="manifold")
FLYTT = V.get("klarK", 0.5) + 0.3
fri = []
for akse in range(3):
    for fortegn in (-1, 1):
        d = np.zeros(3); d[akse] = FLYTT * fortegn
        if snitt(A["kort"].copy().apply_translation(d), holder) < 1e-3:
            fri.append("−+"[fortegn > 0] + "xyz"[akse])
meld(not fri, f"kortet ligger fast (flyttet {FLYTT:.1f} mm i alle seks retninger treffer det kabinettet)" + ("" if not fri else " – FRITT mot " + ", ".join(fri)))

# 4. kortet settes inn: senkes rett inn i kassa {innskyv} mm fra USB-enden (kassa med toppen ned), og skyves så inn
#    over hylla. Kortet med 0,5 mm luft rundt kretskortet og loddene skal ikke røre noe på veien.
ins = V.get("innskyv", 1.6)


def inn_sjekk(kasse, navn):
    treff = []
    for dz in np.arange(V.get("H", 13) + 4, -0.01, -0.5):
        v = snitt(A["kort_luft"].copy().apply_translation([ins, 0, -dz]), kasse)
        if v > 0.02:
            treff.append(f"{dz:.1f} mm under: {v:.2f} mm³")
    for dx in np.arange(ins, -0.01, -0.2):
        v = snitt(A["kort"].copy().apply_translation([dx, 0, 0]), kasse)
        if v > 0.02:
            treff.append(f"{dx:.1f} mm fra USB-enden: {v:.2f} mm³")
    meld(not treff, f"{navn}: kortet senkes rett inn med 0,5 mm luft rundt seg (lodd under pinnene med) og skyves {ins:.1f} mm inn over hylla"
         + ("" if not treff else " – TREFFER " + "; ".join(treff[:4])))


inn_sjekk(A["kasse"], "kassa")
inn_sjekk(A["test_kasse"], "testrammen")

# 5. bunnplata: sitter i sporene, stopper ikke mot noe før låsen, klemmene og sidelåsene holder den stramt
kS = V.get("klarS", 0.2)
FL = round(kS * 1.42 + 0.2, 2)   # mer enn klaringen (på skråflaten er den 1,41 × klarS i høyden)
for d, tekst in (([0, 0, -FL], "faller ikke ut nedover (svalehalen)"), ([0, FL, 0], "sitter fast sideveis (mot venstre)"),
                 ([0, -FL, 0], "sitter fast sideveis (mot høyre)")):
    v = snitt(A["bunn_glatt"].copy().apply_translation(d), A["kasse"])
    meld(v > 0.05, f"bunnplata {tekst} ({v:.2f} mm³ når den flyttes {FL:.2f} mm)")
for d, tekst in (([0, 0, -(kS - 0.05)], "nedover"), ([0, kS - 0.05, 0], "sideveis"), ([0, 0, 0.04], "oppover (kulene i sporene står 0,05 mm fra plata)")):
    v = snitt(A["bunn_glatt"].copy().apply_translation(d), A["kasse"])
    meld(v < 0.02, f"klaring i sporene: bunnplata uten klemmer og knaster flyttet {abs(sum(d)):.2f} mm {tekst} rører ikke kassa ({v:.3f} mm³)")
meld(V.get("svD", 0) - kS >= 1.2, f"svalehalen overlapper {V.get('svD', 0) - kS:.2f} mm (sporet {V.get('svD', 0):.1f} mm, klaring {kS:.2f} mm per flate)")
# klemmene: putene på plata og kulene i sporene overlapper de siste klemL mm og presser plata ned
vp0 = snitt(A["pute"], A["kasse"])
vp1 = snitt(A["pute"].copy().apply_translation([0, 0, -(V.get("klemH", 0.15) * 2 - kS + 0.01)]), A["kasse"])
vp5 = snitt(A["pute"].copy().apply_translation([V.get("klemL", 5) + 0.2, 0, 0]), A["kasse"])
meld(vp0 > 0.1 and vp1 < 0.01 and vp5 < 0.01, f"klemmene presser plata ned de siste {V.get('klemL', 5):.0f} mm "
     f"({2 * V.get('klemH', 0) - kS:.2f} mm overlapp, {vp0:.2f} mm³; {V.get('klemL', 5) + 0.2:.1f} mm ute: {vp5:.3f} mm³)")
# sidelåsene: knasten (høyre side) går ut i vinduet; den griper selv om den er trykket 0,8 mm inn, og slipper helt inn
knv = V.get("kn", 1.4)
v_l = snitt(A["knast"].copy().apply_translation([0.4, 0, 0]), A["kasse"])
v_8 = snitt(A["knast"].copy().apply_translation([0.4, -0.8, 0]), A["kasse"])
v_f = snitt(A["knast"].copy().apply_translation([0.4, -knv - 0.02, 0]), A["kasse"])
vg = snitt(A["bunn_glatt"].copy().apply_translation([0.4, 0, 0]), A["kasse"].union(A["kort"], engine="manifold"))
meld(v_l > 0.5 and v_8 > 0.05 and v_f < 0.01 and vg < 0.02,
     f"sidelåsene griper: dratt 0,4 mm ut treffer knasten låseflaten ({v_l:.2f} mm³), også trykket 0,8 mm inn ({v_8:.2f} mm³); "
     f"trykket {knv:.1f} mm inn slipper den ({v_f:.3f} mm³), og ingenting annet holder igjen ({vg:.3f} mm³)")
v_pre = snitt(A["knast"], A["kasse"])
meld(0.01 < v_pre < 2.0, f"knasten er forspent {V.get('lasPre', 0):.1f} mm mot vinduets rampe ({v_pre:.2f} mm³): plata trekkes mot låseflaten uten slark")
meld(V.get("lasToyning", 9) < 3.0, f"låsearmen bøyes {knv:.1f} mm når knasten går inn (tøyning {V.get('lasToyning', 0):.1f} %, under 3 % for PETG)")
# skyveveien med kortet på plass: plata (uten knaster og puter) kommer aldri nærmere kortet enn 0,5 mm,
# og knastene (trykket inn) og putene kommer forbi
lengde = V.get("xo1", 70) - V.get("xo0", -3) + 2
hindring = A["kasse"].union(A["kort_luft"], engine="manifold")
borti = []
for dx in np.arange(0.5, lengde + 0.01, 0.5):
    v = snitt(A["bunn_glatt"].copy().apply_translation([dx, 0, 0]), hindring)
    vk = snitt(A["knast"].copy().apply_translation([dx, -knv, 0]), A["kasse"])
    vp = snitt(A["pute"].copy().apply_translation([dx, 0, 0]), A["kasse"]) if dx > V.get("klemL", 5) + 0.1 else 0
    if v > 0.02 or vk > 0.02 or vp > 0.01:
        borti.append(f"{dx:.1f} mm: {v:.2f}/{vk:.2f}/{vp:.2f} mm³")
meld(not borti, f"skyveveien er fri med kortet på plass: plata kan skyves {lengde:.0f} mm uten å komme nærmere kortet enn 0,5 mm"
     + ("" if not borti else " – TREFFER ved " + "; ".join(borti[:5])))
# testrammen: samme spor, klemmer og lås
tk = A["test_kasse"]
vt = snitt(A["bunn_glatt"], tk)
vtl = snitt(A["knast"].copy().apply_translation([0.4, 0, 0]), tk)
vtn = snitt(A["bunn_glatt"].copy().apply_translation([0, 0, -FL]), tk)
vtk = snitt(A["pute"], tk)
meld(vt < 0.02 and vtl > 0.5 and vtn > 0.05 and vtk > 0.1, f"testrammen: plata passer ({vt:.3f} mm³), låsen griper ({vtl:.2f} mm³), "
     f"svalehalen holder ({vtn:.2f} mm³) og klemmene tar ({vtk:.2f} mm³)")
# øyet sitter på kassa
bk, bb = A["kasse"].bounds, A["bunn"].bounds
meld(bk[1][0] > V.get("xo1", 0) + 4 and bb[1][0] <= V.get("xo1", 0) + 0.01, "øyet for nøkkelringen sitter på kassa, ikke på bunnplata")

# 5. BOOT: luft 0,1–0,3 mm mellom stempelet og knappen, og tunga kan trykkes forbi klikket uten å treffe noe annet
t0 = snitt(A["tunge"], A["stift"])
t1 = snitt(A["tunge"].copy().apply_translation([0, 0, -0.1]), A["stift"])
t3 = snitt(A["tunge"].copy().apply_translation([0, 0, -0.3]), A["stift"])
meld(t0 < 1e-3 and t1 < 1e-3 and t3 > 1e-3, f"BOOT: luft mellom 0,1 og 0,3 mm til stempelet (flyttet 0,1 mm: {t1:.3f} mm³, 0,3 mm: {t3:.3f} mm³)")
rest = A["kasse_fast"].union(A["bunn"], engine="manifold").union(A["kort_u"], engine="manifold")
vr = snitt(A["tunge_trykt"], rest)
vs = snitt(A["tunge_trykt"], A["stift"])
meld(vr < 0.02 and vs > 0.05, f"BOOT: tunga trykket {V.get('trykk', 0):.2f} mm ({V.get('trykkVinkel', 0):.1f}°) treffer bare knappen "
     f"({vs:.2f} mm³ i knappens stempel, {vr:.3f} mm³ i alt annet); knappen går {V.get('overTrykk', 0):.1f} mm forbi klikket")
# toleranse: knappen kan stå knappSlakk feil i x og y (og på skrå) og blir likevel trykket
sl = V.get("knappSlakk", 1.0)
bom = [f"({dx:+.1f}, {dy:+.1f})" for dx in (-sl, 0, sl) for dy in (-sl, 0, sl)
       if snitt(A["tunge_trykt"], A["stift"].copy().apply_translation([dx, dy, 0])) < 0.05]
meld(not bom, f"BOOT: stempelet (Ø{V.get('stempelD', 0):.1f}) treffer knappen også om den står {sl:.1f} mm feil i x og y" + ("" if not bom else " – BOM ved " + ", ".join(bom)))
# tunga er fri (spalten rundt): uten roten henger den ikke sammen med resten av kassa
meld(snitt(A["tunge"].copy().apply_translation([0, 0, -0.05]), A["kasse_fast"]) < 0.02, "fjærtunga er fri rundt (spalten går hele veien)")

# 6. USB: pluggen går inn uten å treffe kabinettet, og COM-porten er dekket
vp = snitt(A["plugg"], A["kasse"].union(A["bunn"], engine="manifold"))
meld(vp < 0.01, f"USB-pluggen går helt inn uten å treffe kabinettet ({vp:.3f} mm³)")
vc = snitt(A["plugg_com"], A["kasse"])
meld(vc > 5, f"UART-porten er dekket (en plugg der treffer veggen: {vc:.0f} mm³)")

# 7. lyset fra RGB-LED-en når lysvinduet, og en binders når RST
vl = snitt(A["lys"], A["kasse"])
meld(vl < 0.01, f"fri vei fra RGB-LED-en til lysvinduet ({vl:.3f} mm³)")
vb = snitt(A["binders"], A["kasse"]) + snitt(A["binders_slakk"], A["kasse"])
vbb = snitt(A["binders_slakk"], A["stift"])
hull_b = V.get("rstHull", 9) + 2 * V.get("knappSlakk", 0)
meld(vb < 0.01 and vbb < 1e-3 and hull_b < 4, f"en binders (Ø1,0) når RST gjennom hullet også om knappen står {V.get('knappSlakk', 0):.1f} mm feil "
     f"(hullet er {hull_b:.1f} × {hull_b:.1f} mm, for lite for en finger), og den når ikke BOOT")

# 8. overheng i utskriftsretning
for p in ("kasse", "bunn", "test_kasse"):
    m = trimesh.load(f"stl/{p}.stl")
    nz, z = m.face_normals[:, 2], m.triangles_center[:, 2]
    ned = (nz < -np.sin(np.radians(50))) & (z > 0.05)
    if p in ("kasse", "test_kasse"):   # taket i gullsporet (toppen ligger på plata) fylles av gullet i samme utskrift
        ned &= ~((z < 0.7) & (nz < -0.99))
    stor = 0.0
    if ned.any():
        for f in m.submesh([np.where(ned)[0]], append=True).split(only_watertight=False):
            e = np.sort(f.extents[:2])
            flat = f.face_normals[:, 2].max() < -0.99
            if e[0] > (13.0 if flat else 3.0):   # flate broer: USB-hullet (ca. 9 mm)
                stor += f.area
    meld(stor < 1.0, f"{p}: {m.area_faces[ned].sum():.1f} mm² nedovervendt, {stor:.1f} mm² som trenger støtte")

# 9. platene: Creality K2 (250 mm) og Bambu Lab (256 mm), delene midt på
sys.path.insert(0, os.path.join(HER, "..", "fjernkontroll"))
import lag_3mf as L   # noqa: E402
L.STL = "stl"
BRIM = {"enable_support": "0", "initial_layer_speed": "20", "initial_layer_infill_speed": "30", "elefant_foot_compensation": "0.15"}
L.OBJ_INNST = {"kasse": BRIM, "bunn": BRIM, "test_kasse": BRIM}
mk, mb = trimesh.load("stl/kasse.stl").extents, trimesh.load("stl/bunn.stl").extents
MELLOM = 12   # mm mellom kassa og bunnplata
for fil, seng, tittel in (("skjold-nokkel-k2.3mf", 250, "Creality K2"), ("skjold-nokkel-bambu.3mf", 256, "Bambu Lab")):
    L.BED = seng
    y0 = (seng - (mk[1] + MELLOM + mb[1])) / 2
    L.write(fil, f"Skjold Nøkkel (ESP32-S3) – kasse med gull og lysvindu, og bunnplate som skyves inn (PETG/PLA, {tittel})", [
        ("kasse", "Kasse (toppen ned)", 1, ((seng - mk[0]) / 2, y0 + mb[1] + MELLOM), None),
        ("gull", "Gullist, merke, SKJOLD og ring (felt inn i toppen)", 2, None, "kasse"),
        ("vindu", "Lysvindu (hvit eller klar, felt inn i toppen)", 3, None, "kasse"),
        ("bunn", "Bunnplate med endevegg (flat)", 1, ((seng - mb[0]) / 2, y0), None)], {1: "#ECE9E3", 2: "#D99E40", 3: "#F4F6F7"})
# testbiten: en kort bit av kassa og bunnplata, for å prøve sporene og låsen før hele nøkkelen printes
L.BED = 250
tk_, tb2 = trimesh.load("stl/test_kasse.stl").extents, trimesh.load("stl/bunn.stl").extents
y0 = (250 - (tk_[1] + MELLOM + tb2[1])) / 2
L.write("skjold-nokkel-test.3mf", "Skjold Nøkkel – testramme og bunnplate: prøv kortet, sporene og låsen (PETG/PLA, K2 og Bambu)", [
    ("test_kasse", "Testramme (bøylene ned)", 1, ((250 - tk_[0]) / 2, y0 + tb2[1] + MELLOM), None),
    ("bunn", "Bunnplate (flat, den samme som i hele nøkkelen)", 1, ((250 - tb2[0]) / 2, y0), None)], {1: "#ECE9E3"})

# 10. bilder
if "bilder" in sys.argv:
    os.makedirs("render", exist_ok=True)
    env, xv = dict(os.environ), None
    if not env.get("DISPLAY"):
        env["DISPLAY"] = ":97"
        if not os.path.exists("/tmp/.X11-unix/X97") and shutil.which("Xvfb"):
            import time
            xv = subprocess.Popen(["Xvfb", ":97", "-screen", "0", "1920x1200x24"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(1.5)
    SKRA = "-40,-95,85,33,0,4"
    BILDER = [("01_skra_lys", "samlet", SKRA, "lys"),
              ("02_skra_mork", "samlet", SKRA, "mork"),
              ("03_usb_ende", "samlet", "-95,-55,40,30,0,4", "lys"),
              ("04_eksplodert", "eksplodert", "-55,-120,95,30,0,4", "lys"),
              ("05_inni", "inni", "20,-70,110,32,0,3", "lys"),
              ("06_undersiden", "samlet", "95,-70,-75,35,0,4", "lys"),
              ("07_snitt_boot", "snitt", "57,-31,24,15,0,5", "lys"),
              ("08_skyv", "skyv", "-30,-150,-150,50,0,3", "lys"),
              ("09_las", "las", "120,-75,45,58,0,3", "lys"),
              ("10_testbit", "test", "-40,-80,70,35,0,4", "lys")]
    ps = [subprocess.Popen(["openscad", "-q", "--colorscheme=Tomorrow", "--imgsize=1600,1000", "--projection=p", f"--camera={cam}",
                            "-D", f'part="{part}"', "-D", f'farge="{farge}"', "-o", f"render/{fil}.png", SC], env=env)
          for fil, part, cam, farge in BILDER]
    for p in ps:
        p.wait()
    if xv:
        xv.terminate()
    print("skrev", len(BILDER), "bilder i render/")

print("ALT OK" if ok else "NOE FEILET")
sys.exit(0 if ok else 1)
