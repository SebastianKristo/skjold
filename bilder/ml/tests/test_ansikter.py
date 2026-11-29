import numpy as np
from PIL import Image, ImageDraw

from skjold_ml.ansikter import (
    ARCFACE_MAL,
    bruk_transform,
    forbered_deteksjon,
    juster_ansikt,
    likhetstransform,
    tolk_scrfd,
)


def _transform(vinkel_grader, skala, flytt):
    v = np.deg2rad(vinkel_grader)
    r = np.array([[np.cos(v), -np.sin(v)], [np.sin(v), np.cos(v)]])
    m = np.zeros((2, 3))
    m[:, :2] = skala * r
    m[:, 2] = flytt
    return m


def test_likhetstransform_finner_kjent_transform():
    ekte = _transform(23, 2.5, [40, -7])
    kilde = ARCFACE_MAL.astype(np.float64)
    maal = bruk_transform(ekte, kilde)
    funnet = likhetstransform(kilde, maal)
    assert np.allclose(funnet, ekte, atol=1e-6)


def test_likhetstransform_tar_ansiktet_til_malen():
    # Et skjevt, stort ansikt et sted i bildet
    m = _transform(-35, 4.0, [800, 300])
    punkter = bruk_transform(m, ARCFACE_MAL)
    tilbake = bruk_transform(likhetstransform(punkter, ARCFACE_MAL), punkter)
    assert np.allclose(tilbake, ARCFACE_MAL, atol=1e-4)


def test_likhetstransform_speiler_ikke():
    # Punkter i speilvendt rekkefølge skal ikke gi negativ determinant
    punkter = ARCFACE_MAL.copy()
    punkter[:, 0] = 112 - punkter[:, 0]
    m = likhetstransform(punkter, ARCFACE_MAL)
    assert np.linalg.det(m[:, :2]) > 0


def test_juster_ansikt_legger_punktene_paa_malen():
    """Tegn fem prikker på kjente steder i et rotert ansikt, juster, og sjekk hvor de havner."""
    m = _transform(30, 3.0, [400, 150])
    punkter = bruk_transform(m, ARCFACE_MAL)
    bilde = Image.new("RGB", (1000, 800), (0, 0, 0))
    tegn = ImageDraw.Draw(bilde)
    farger = [(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0), (0, 255, 255)]
    for (x, y), farge in zip(punkter, farger):
        tegn.ellipse([x - 6, y - 6, x + 6, y + 6], fill=farge)
    justert = np.asarray(juster_ansikt(bilde, punkter)).astype(np.float32)
    assert justert.shape == (112, 112, 3)
    for (mx, my), farge in zip(ARCFACE_MAL, farger):
        treff = np.all(np.abs(justert - np.array(farge, np.float32)) < 60, axis=-1)
        ys, xs = np.nonzero(treff)
        assert len(xs) > 0, f"fant ikke prikken {farge}"
        assert abs(xs.mean() - mx) < 1.5 and abs(ys.mean() - my) < 1.5


def test_forbered_deteksjon_bevarer_forholdet():
    bilde = Image.new("RGB", (1280, 640), (127, 127, 127))
    blob, skala = forbered_deteksjon(bilde, 640)
    assert blob.shape == (1, 3, 640, 640) and blob.dtype == np.float32
    assert skala == 0.5
    # Øverste halvdel er bildet (≈0), nederste halvdel er tom kant ((0-127.5)/128)
    assert abs(blob[0, 0, 100, 100]) < 0.01
    assert np.isclose(blob[0, 0, 500, 100], -127.5 / 128)


def _falske_scrfd_utdata(storrelse=640, ansikter=()):
    """Lager SCRFD-utdata (score, avstand, punkter for steg 8/16/32, to ankere) med gitte ansikter.

    ansikter: liste av (steg, rad, kolonne, anker, score, boks-avstander (4), punkt-forskyvninger (10)) i piksler.
    """
    score, bokser, punkter = [], [], []
    for s in (8, 16, 32):
        n = (storrelse // s) ** 2 * 2
        score.append(np.zeros((n, 1), np.float32))
        bokser.append(np.zeros((n, 4), np.float32))
        punkter.append(np.zeros((n, 10), np.float32))
    for s, rad, kol, anker, sc, d, p in ansikter:
        i = {8: 0, 16: 1, 32: 2}[s]
        idx = (rad * (storrelse // s) + kol) * 2 + anker
        score[i][idx, 0] = sc
        bokser[i][idx] = np.array(d, np.float32) / s
        punkter[i][idx] = np.array(p, np.float32) / s
    # Bland rekkefølgen for å vise at den ikke betyr noe
    return [punkter[2], score[1], bokser[0], score[0], bokser[2], punkter[0], score[2], bokser[1], punkter[1]]


def test_tolk_scrfd_gir_bokser_og_punkter():
    p = [-10, -10, 10, -10, 0, 0, -8, 10, 8, 10]
    ut = _falske_scrfd_utdata(
        ansikter=[
            (16, 10, 20, 1, 0.95, [30, 40, 30, 40], p),  # senter (320, 160)
            (16, 10, 20, 0, 0.90, [28, 38, 30, 40], p),  # nesten samme ansikt -> NMS
            (32, 5, 5, 0, 0.80, [50, 50, 50, 50], p),  # senter (160, 160)
            (8, 1, 1, 0, 0.30, [5, 5, 5, 5], p),  # under terskelen
        ]
    )
    bokser, score, punkter = tolk_scrfd(ut, 640, skala=0.5, min_score=0.5, nms_iou=0.4)
    assert len(bokser) == 2
    assert np.allclose(score, [0.95, 0.80])
    # Skala 0.5: tilbake til originale piksler (ganger med 2)
    assert np.allclose(bokser[0], [580, 240, 700, 400])
    assert np.allclose(bokser[1], [220, 220, 420, 420])
    assert punkter.shape == (2, 5, 2)
    assert np.allclose(punkter[0][2], [640, 320])  # nesetippen er i senteret
    assert np.allclose(punkter[0][0], [620, 300])


def test_tolk_scrfd_med_batchdimensjon_og_ingen_treff():
    ut = [u[None] for u in _falske_scrfd_utdata()]
    bokser, score, punkter = tolk_scrfd(ut, 640, 1.0, 0.5, 0.4)
    assert bokser.shape == (0, 4) and score.shape == (0,) and punkter.shape == (0, 5, 2)
