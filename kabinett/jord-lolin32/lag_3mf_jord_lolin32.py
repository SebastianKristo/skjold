"""3MF for Skjold Jord for LOLIN32. Alle delene på én plate, midt på:
  skjold-jord-lolin32-k2.3mf     Creality K2 / K2 Pro / K2 Plus (250 × 250 mm)
  skjold-jord-lolin32-bambu.3mf  Bambu Lab (256 × 256 mm: X1, P1, P2S, H2D, A1)
Filament per del (Metadata/model_settings.config, leses av Creality Print, Bambu Studio og OrcaSlicer):
  1 = PETG (kropp, lokk, spyd) · 2 = gull PLA (SKJOLD og dråpen, felt inn i forsiden) · 3 = TPU 95A (pakning,
  mansjett, USB-plugg og RST-propp)
TPU går ikke gjennom AMS/CFS: gi filament 3 en ekstern spole, eller print TPU-delene for seg.
Alle delene printes uten støtte. Kroppen står og får 4 mm brim."""
import os
import sys

HER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HER, "..", "fjernkontroll"))
os.chdir(HER)
import lag_3mf as L   # noqa: E402
import trimesh   # noqa: E402

L.STL = "stl"
# kroppen er høy og smal på plata: litt brim og sakte første lag
L.OBJ_INNST = {"kropp": {"brim_type": "outer_only", "brim_width": "4", "brim_object_gap": "0",
                         "initial_layer_speed": "25", "initial_layer_infill_speed": "25"}}
FARGER = {1: "#2E2D2C", 2: "#D99E40", 3: "#4A7FB8"}
# rader (bakerst først): delene, navn og filament. Logoen følger kroppen.
RADER = [
    [("kropp", "Kropp (stående, PETG)", 1), ("lokk", "Lokk (undersiden ned, PETG)", 1)],
    [("pakning", "Pakning til lokket (TPU 95A, foten ned)", 3)],
    [("spyd", "Spyd (liggende, PETG)", 1)],
    [("mansjett", "Mansjett rundt sensoren (TPU 95A, kragen ned)", 3), ("plugg", "Plugg for USB (TPU 95A)", 3),
     ("propp", "Propp for RST-hullet (TPU 95A)", 3)],
]
LUFT = 8   # mm mellom delene


def oppsett(seng):
    """Rader midt på plata. Gir delene med min-hjørne (x, y), som lag_3mf.write vil ha."""
    mål = {n: trimesh.load(f"stl/{n}.stl").extents for rad in RADER for n, _, _ in rad}
    bredder = [sum(mål[n][0] for n, _, _ in rad) + LUFT * (len(rad) - 1) for rad in RADER]
    hoyder = [max(mål[n][1] for n, _, _ in rad) for rad in RADER]
    y = seng/2 + (sum(hoyder) + LUFT * (len(RADER) - 1))/2
    deler = []
    for rad, b, h in zip(RADER, bredder, hoyder):
        y -= h
        x = seng/2 - b/2
        for n, navn, fil in rad:
            deler.append((n, navn, fil, (round(x, 2), round(y + (h - mål[n][1])/2, 2)), None))
            if n == "kropp":
                deler.append(("logo", "SKJOLD og dråpe (gull, felt inn i forsiden)", 2, None, "kropp"))
            x += mål[n][0] + LUFT
        y -= LUFT
    return deler


for fil, seng, tittel in (("skjold-jord-lolin32-k2.3mf", 250, "Creality K2"), ("skjold-jord-lolin32-bambu.3mf", 256, "Bambu Lab")):
    L.BED = seng
    L.write(fil, f"Skjold Jord for LOLIN32 – kropp, lokk, spyd og TPU-deler ({tittel})", oppsett(seng), FARGER)
