"""API-formen med falske modeller: ingen nedlasting, ingen onnxruntime-kjøring."""

import io
import threading
import time

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from skjold_ml.ansikter import Ansikt
from skjold_ml.config import Innstillinger
from skjold_ml.main import lag_app
from skjold_ml.nedlasting import NedlastingsFeil
from skjold_ml.objekter import Objekt


class FalskAnsikt:
    def __init__(self):
        self.kall = []

    def finn(self, bilde, min_score, nms_iou):
        self.kall.append((bilde.size, min_score, nms_iou))
        v = np.ones(512, np.float32) / np.sqrt(512)
        return [Ansikt([0.1, 0.2, 0.3, 0.4], 0.99, [[0.15, 0.25]] * 5, v.tolist())]


class FalskObjekt:
    def __init__(self):
        self.kall = []

    def finn(self, bilde, min_score, nms_iou):
        self.kall.append((min_score, nms_iou))
        return [Objekt("dog", "hund", 0.9, [0.0, 0.0, 0.5, 0.5])]


class FalskClip:
    dim = 512

    def __init__(self):
        self.aktive = 0
        self.maks_aktive = 0

    def bilde(self, bilde):
        self.aktive += 1
        self.maks_aktive = max(self.maks_aktive, self.aktive)
        time.sleep(0.02)
        self.aktive -= 1
        v = np.arange(1, 513, dtype=np.float32)
        return v / np.linalg.norm(v)

    def tekst(self, tekst):
        v = np.full(512, float(len(tekst)), np.float32)
        return v / np.linalg.norm(v)

    def stikkord(self, vektor, top_k, min_score):
        return [{"label": "strand", "score": 0.8, "similarity": 0.3}][:top_k]


def _bilde(format_="JPEG", storrelse=(64, 48)):
    ut = io.BytesIO()
    Image.new("RGB", storrelse, (90, 120, 200)).save(ut, format_)
    return ut.getvalue()


@pytest.fixture
def oppsett(tmp_path):
    falske = {"faces": FalskAnsikt(), "objects": FalskObjekt(), "clip": FalskClip()}
    lastet = {k: 0 for k in falske}

    def laster(k):
        def f():
            lastet[k] += 1
            return falske[k]

        return f

    inn = Innstillinger(model_cache=tmp_path, device="cpu")
    app = lag_app(inn, {k: laster(k) for k in falske})
    return TestClient(app), falske, lastet


def test_health_foer_lasting(oppsett):
    klient, _, lastet = oppsett
    svar = klient.get("/health").json()
    assert svar["ok"] is True
    assert set(svar["models"]) == {"faces", "objects", "clip"}
    assert svar["models"]["faces"] == "buffalo_l"
    assert svar["loaded"] == {"faces": False, "objects": False, "clip": False}
    assert svar["device"] == "cpu"
    assert svar["clip_dim"] == 512
    assert lastet == {"faces": 0, "objects": 0, "clip": 0}


def test_faces(oppsett):
    klient, falske, lastet = oppsett
    svar = klient.post("/faces", files={"image": ("a.jpg", _bilde(), "image/jpeg")})
    assert svar.status_code == 200
    data = svar.json()
    assert data["width"] == 64 and data["height"] == 48
    ansikt = data["faces"][0]
    assert ansikt["box"] == [0.1, 0.2, 0.3, 0.4]
    assert ansikt["score"] == 0.99
    assert len(ansikt["embedding"]) == 512
    assert np.isclose(np.linalg.norm(ansikt["embedding"]), 1.0)
    assert len(ansikt["landmarks"]) == 5
    assert falske["faces"].kall[0][1] == 0.7  # standardterskel
    # Lastes bare én gang
    klient.post("/faces", files={"image": ("a.jpg", _bilde(), "image/jpeg")}, params={"min_score": 0.5})
    assert lastet["faces"] == 1
    assert falske["faces"].kall[1][1] == 0.5
    assert klient.get("/health").json()["loaded"]["faces"] is True


def test_faces_godtar_feltet_file(oppsett):
    klient, _, _ = oppsett
    svar = klient.post("/faces", files={"file": ("a.png", _bilde("PNG"), "image/png")})
    assert svar.status_code == 200


def test_objects_med_terskler(oppsett):
    klient, falske, _ = oppsett
    svar = klient.post(
        "/objects", files={"image": ("a.webp", _bilde("WEBP"), "image/webp")}, params={"min_score": 0.6, "iou": 0.3}
    )
    assert svar.status_code == 200
    assert svar.json()["objects"] == [{"label_en": "dog", "label": "hund", "score": 0.9, "box": [0.0, 0.0, 0.5, 0.5]}]
    assert falske["objects"].kall[-1] == (0.6, 0.3)
    klient.post("/objects", files={"image": ("a.jpg", _bilde(), "image/jpeg")})
    assert falske["objects"].kall[-1] == (0.35, 0.45)


def test_clip_image_og_text(oppsett):
    klient, _, _ = oppsett
    bilde = klient.post("/clip/image", files={"image": ("a.jpg", _bilde(), "image/jpeg")}).json()
    assert bilde["dim"] == 512 and len(bilde["embedding"]) == 512
    assert np.isclose(np.linalg.norm(bilde["embedding"]), 1.0)
    tekst = klient.post("/clip/text", json={"text": "hund på stranden"}).json()
    assert tekst["dim"] == 512 and np.isclose(np.linalg.norm(tekst["embedding"]), 1.0)


def test_clip_text_feil(oppsett):
    klient, _, _ = oppsett
    assert klient.post("/clip/text", json={"text": "   "}).status_code == 400
    assert klient.post("/clip/text", json={}).status_code == 422


def test_clip_labels(oppsett):
    klient, _, _ = oppsett
    svar = klient.post("/clip/labels", files={"image": ("a.jpg", _bilde(), "image/jpeg")}).json()
    assert klient.post("/clip/image?labels=true", files={"image": ("a.jpg", _bilde(), "image/jpeg")}).json() == svar
    assert len(svar["embedding"]) == 512
    assert svar["labels"] == [{"label": "strand", "score": 0.8, "similarity": 0.3}]


def test_manglende_og_ugyldig_bilde(oppsett):
    klient, _, _ = oppsett
    assert klient.post("/faces").status_code == 400
    svar = klient.post("/objects", files={"image": ("a.jpg", b"tull", "image/jpeg")})
    assert svar.status_code == 400 and "lese bildet" in svar.json()["detail"]


def test_for_stort_bilde(tmp_path):
    inn = Innstillinger(model_cache=tmp_path, max_upload_mb=0)
    klient = TestClient(lag_app(inn, {k: (lambda: None) for k in ("faces", "objects", "clip")}))
    assert klient.post("/faces", files={"image": ("a.jpg", _bilde(), "image/jpeg")}).status_code == 413


def test_modell_som_ikke_kan_lastes_gir_503(tmp_path):
    def feiler():
        raise NedlastingsFeil("ingen nett")

    inn = Innstillinger(model_cache=tmp_path)
    klient = TestClient(lag_app(inn, {"faces": feiler, "objects": feiler, "clip": feiler}))
    svar = klient.post("/clip/text", json={"text": "hei"})
    assert svar.status_code == 503 and "ingen nett" in svar.json()["detail"]
    assert klient.get("/health").json()["status"]["clip"] == "feil"


def test_en_forespørsel_om_gangen_per_modell(oppsett):
    klient, falske, _ = oppsett
    data = _bilde()

    def send():
        klient.post("/clip/image", files={"image": ("a.jpg", data, "image/jpeg")})

    traader = [threading.Thread(target=send) for _ in range(6)]
    for t in traader:
        t.start()
    for t in traader:
        t.join()
    assert falske["clip"].maks_aktive == 1
