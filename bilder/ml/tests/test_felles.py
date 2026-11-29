import numpy as np

from skjold_ml.felles import iou, l2_normaliser, nms, nms_per_klasse, normaliser_boks


def test_l2_normaliser_gir_lengde_en():
    v = l2_normaliser(np.array([[3.0, 4.0], [10.0, 0.0]]))
    assert np.allclose(np.linalg.norm(v, axis=1), 1.0)
    assert np.allclose(v[0], [0.6, 0.8])


def test_l2_normaliser_nullvektor_blir_null():
    v = l2_normaliser(np.zeros(512))
    assert np.all(np.isfinite(v)) and np.allclose(v, 0)


def test_iou():
    a = np.array([0, 0, 10, 10], dtype=np.float32)
    b = np.array([[0, 0, 10, 10], [5, 0, 15, 10], [20, 20, 30, 30]], dtype=np.float32)
    assert np.allclose(iou(a, b), [1.0, 50 / 150, 0.0])


def test_nms_fjerner_overlapp_og_beholder_beste():
    bokser = np.array([[0, 0, 10, 10], [1, 1, 11, 11], [50, 50, 60, 60], [0, 0, 9, 10]], dtype=np.float32)
    score = np.array([0.8, 0.9, 0.7, 0.6])
    assert nms(bokser, score, 0.5) == [1, 2]


def test_nms_terskel_kan_stilles():
    bokser = np.array([[0, 0, 10, 10], [5, 0, 15, 10]], dtype=np.float32)  # IoU = 1/3
    score = np.array([0.9, 0.8])
    assert nms(bokser, score, 0.5) == [0, 1]
    assert nms(bokser, score, 0.3) == [0]


def test_nms_tom():
    assert nms(np.zeros((0, 4)), np.zeros(0), 0.5) == []
    assert nms_per_klasse(np.zeros((0, 4)), np.zeros(0), np.zeros(0), 0.5) == []


def test_nms_per_klasse_lar_ulike_klasser_overlappe():
    bokser = np.array([[0, 0, 10, 10], [0, 0, 10, 10], [1, 1, 10, 10]], dtype=np.float32)
    score = np.array([0.9, 0.8, 0.7])
    klasser = np.array([0, 16, 0])
    assert sorted(nms_per_klasse(bokser, score, klasser, 0.5)) == [0, 1]


def test_normaliser_boks_klipper_til_bildet():
    assert normaliser_boks([-10, 50, 210, 100], 200, 100) == [0.0, 0.5, 1.0, 1.0]
