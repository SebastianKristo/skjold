import numpy as np
from PIL import Image

from skjold_ml.coco import COCO, ENGELSK, NORSK, TIL_NORSK
from skjold_ml.objekter import ObjektModell, letterbox, tolk_utdata, yolox_rutenett


def test_coco_har_80_klasser_med_norsk_navn():
    assert len(COCO) == 80
    assert len(set(ENGELSK)) == 80
    assert len(set(NORSK)) == 80, "to klasser har fått samme norske navn"
    assert all(n.strip() for n in NORSK)
    assert TIL_NORSK["dog"] == "hund" and TIL_NORSK["person"] == "person" and TIL_NORSK["boat"] == "båt"
    assert ENGELSK[0] == "person" and ENGELSK[16] == "dog" and ENGELSK[79] == "toothbrush"


def test_letterbox():
    lerret, skala = letterbox(Image.new("RGB", (1000, 500), (10, 20, 30)), 640)
    assert lerret.shape == (640, 640, 3) and skala == 0.64
    assert tuple(lerret[0, 0]) == (10, 20, 30)
    assert tuple(lerret[600, 0]) == (114, 114, 114)


def _yolox_rad(utdata, rutenett, steg, cx, cy, w, h, obj, klasse, klassescore):
    """Skriv én YOLOX-prediksjon i den rå formen modellen gir ut."""
    i = int(np.argmin(np.abs(rutenett * steg - [cx, cy]).sum(axis=1) + (steg[:, 0] != 32) * 1e6))
    s = steg[i, 0]
    utdata[i, 0:2] = np.array([cx, cy]) / s - rutenett[i]
    utdata[i, 2:4] = np.log(np.array([w, h]) / s)
    utdata[i, 4] = obj
    utdata[i, 5 + klasse] = klassescore
    return i


def test_tolk_yolox_med_nms():
    storrelse = 640
    rutenett, steg = yolox_rutenett(storrelse)
    assert rutenett.shape == (8400, 2)
    ut = np.zeros((8400, 85), np.float32)
    # En hund, samme hund litt forskjøvet (skal fjernes av NMS), og en person oppå hunden
    _yolox_rad(ut, rutenett, steg, 320, 320, 200, 100, 0.9, 16, 0.95)
    j = int(np.argmin(np.abs(rutenett * steg - [352, 320]).sum(axis=1) + (steg[:, 0] != 32) * 1e6))
    ut[j, 0:2] = np.array([330, 322]) / 32 - rutenett[j]
    ut[j, 2:4] = np.log(np.array([200, 100]) / 32)
    ut[j, 4], ut[j, 5 + 16] = 0.8, 0.9
    _yolox_rad(ut, rutenett, steg, 320, 288, 120, 240, 0.9, 0, 0.9)
    bokser, score, klasse = tolk_utdata(ut[None], "yolox", storrelse, 0.5, min_score=0.3, nms_iou=0.45)
    assert sorted(klasse.tolist()) == [0, 16]
    hund = bokser[klasse == 16][0]
    assert np.allclose(hund, [440, 540, 840, 740], atol=1e-3)  # (220,270,420,370) / 0.5
    assert np.isclose(score[klasse == 16][0], 0.9 * 0.95)
    # Strengere terskel fjerner alt
    assert len(tolk_utdata(ut[None], "yolox", storrelse, 0.5, 0.95, 0.45)[0]) == 0


def test_tolk_yolov8_format():
    ut = np.zeros((84, 100), np.float32)
    ut[:4, 7] = [100, 100, 50, 20]
    ut[4 + 2, 7] = 0.8  # bil
    ut[:4, 8] = [102, 100, 50, 20]
    ut[4 + 2, 8] = 0.7  # samme bil
    bokser, score, klasse = tolk_utdata(ut[None], "yolov8", 640, 1.0, 0.25, 0.5)
    assert klasse.tolist() == [2] and np.allclose(score, [0.8])
    assert np.allclose(bokser[0], [75, 90, 125, 110])


class _FalskOkt:
    def __init__(self, ut):
        self.ut = ut
        self.sist = None

    def get_inputs(self):
        class Inn:
            name = "images"
            shape = [1, 3, 640, 640]

        return [Inn()]

    def run(self, _navn, inn):
        self.sist = inn["images"]
        return [self.ut]


def test_objektmodell_gir_norske_navn_og_normaliserte_bokser():
    rutenett, steg = yolox_rutenett(640)
    ut = np.zeros((1, 8400, 85), np.float32)
    _yolox_rad(ut[0], rutenett, steg, 320, 160, 320, 160, 1.0, 8, 0.9)  # båt
    okt = _FalskOkt(ut)
    modell = ObjektModell(okt, "yolox")
    funnet = modell.finn(Image.new("RGB", (1280, 640), (255, 0, 0)), 0.3, 0.45)
    assert len(funnet) == 1
    o = funnet[0]
    assert (o.label_en, o.label) == ("boat", "båt")
    assert np.allclose(o.box, [0.25, 0.25, 0.75, 0.75], atol=1e-3)
    # YOLOX vil ha BGR 0–255: rødt bilde gir 255 i siste kanal
    assert okt.sist.shape == (1, 3, 640, 640)
    assert okt.sist[0, 2, 10, 10] == 255 and okt.sist[0, 0, 10, 10] == 0
