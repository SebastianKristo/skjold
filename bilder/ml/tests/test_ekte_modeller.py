"""Røyktester med de ekte modellene og ekte bilder.

Hoppes over som standard. Kjør dem med:

    ML_EKTE_TESTER=1 MODEL_CACHE=/sti/til/cache pytest -m ekte

Første gang lastes modellene (ca. 1,7 GB) og testbildene ned. Bildene er fra
Wikimedia Commons:
- President_Barack_Obama.jpg: offisielt portrett (Pete Souza, Det hvite hus), offentlig eie
- Joe_Biden_presidential_portrait.jpg: offisielt portrett (Adam Schultz, Det hvite hus), offentlig eie
- YellowLabradorLooking_new.jpg: CC BY-SA 3.0
- Cat03.jpg: CC BY-SA 3.0
"""

from __future__ import annotations

import os
import urllib.request
from pathlib import Path

import numpy as np
import pytest

pytestmark = [
    pytest.mark.ekte,
    pytest.mark.skipif(os.environ.get("ML_EKTE_TESTER") != "1", reason="sett ML_EKTE_TESTER=1 for å kjøre"),
]

# Vi henter miniatyrer i en av Wikimedias faste størrelser (960 px), som de ber om.
_W = "https://upload.wikimedia.org/wikipedia/commons/thumb"
_BILDER = {
    "obama": f"{_W}/8/8d/President_Barack_Obama.jpg/960px-President_Barack_Obama.jpg",
    "biden": f"{_W}/6/68/Joe_Biden_presidential_portrait.jpg/960px-Joe_Biden_presidential_portrait.jpg",
    "hund": f"{_W}/2/26/YellowLabradorLooking_new.jpg/960px-YellowLabradorLooking_new.jpg",
    "katt": f"{_W}/3/3a/Cat03.jpg/960px-Cat03.jpg",
}


@pytest.fixture(scope="module")
def cache() -> Path:
    return Path(os.environ.get("MODEL_CACHE", "/cache"))


@pytest.fixture(scope="module")
def bilder(cache):
    mappe = cache / "testbilder"
    mappe.mkdir(parents=True, exist_ok=True)
    ut = {}
    for navn, url in _BILDER.items():
        sti = mappe / f"{navn}.jpg"
        if not sti.exists():
            req = urllib.request.Request(url, headers={"User-Agent": "skjold-bilder-ml-test"})
            with urllib.request.urlopen(req, timeout=60) as svar:
                sti.write_bytes(svar.read())
        ut[navn] = sti.read_bytes()
    return ut


@pytest.fixture(scope="module")
def klient(cache):
    from fastapi.testclient import TestClient

    from skjold_ml.config import Innstillinger
    from skjold_ml.main import lag_app

    return TestClient(lag_app(Innstillinger(model_cache=cache)))


def _post(klient, sti, data, **kw):
    svar = klient.post(sti, files={"image": ("bilde.jpg", data, "image/jpeg")}, **kw)
    assert svar.status_code == 200, svar.text
    return svar.json()


def test_ansikter_buffalo_l(klient, bilder):
    obama = _post(klient, "/faces", bilder["obama"])["faces"]
    assert len(obama) == 1
    a = obama[0]
    assert a["score"] > 0.8
    x1, y1, x2, y2 = a["box"]
    assert 0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1
    assert len(a["embedding"]) == 512
    assert np.isclose(np.linalg.norm(a["embedding"]), 1.0, atol=1e-4)
    biden = _post(klient, "/faces", bilder["biden"])["faces"]
    assert len(biden) == 1
    # Samme person (speilvendt og nedskalert) ligner; en annen person gjør ikke det.
    import io

    from PIL import Image, ImageOps

    speil = ImageOps.mirror(Image.open(io.BytesIO(bilder["obama"]))).resize((800, 1000))
    buf = io.BytesIO()
    speil.save(buf, "JPEG")
    igjen = _post(klient, "/faces", buf.getvalue())["faces"][0]
    e = np.array(a["embedding"])
    samme = float(e @ np.array(igjen["embedding"]))
    annen = float(e @ np.array(biden[0]["embedding"]))
    assert samme > 0.7, samme
    assert annen < 0.4, annen
    assert _post(klient, "/faces", bilder["katt"])["faces"] == []


def test_objekter_yolox(klient, bilder):
    hund = _post(klient, "/objects", bilder["hund"])["objects"]
    assert hund and hund[0]["label"] == "hund" and hund[0]["label_en"] == "dog" and hund[0]["score"] > 0.5
    katt = _post(klient, "/objects", bilder["katt"])["objects"]
    assert any(o["label"] == "katt" for o in katt)
    obama = {o["label"] for o in _post(klient, "/objects", bilder["obama"])["objects"]}
    assert "person" in obama


def test_clip_flerspraklig(klient, bilder):
    bilde = np.array(_post(klient, "/clip/image", bilder["hund"])["embedding"])
    assert bilde.shape == (512,) and np.isclose(np.linalg.norm(bilde), 1.0, atol=1e-4)

    def tekst(t):
        svar = klient.post("/clip/text", json={"text": t})
        assert svar.status_code == 200
        return np.array(svar.json()["embedding"])

    # Norsk tekst skal treffe riktig bilde bedre enn feil tekst
    assert bilde @ tekst("en hund") > bilde @ tekst("en katt") + 0.05
    assert bilde @ tekst("en hund") > bilde @ tekst("solnedgang over havet") + 0.1
    katt = np.array(_post(klient, "/clip/image", bilder["katt"])["embedding"])
    assert katt @ tekst("en katt") > katt @ tekst("en hund")


def test_clip_stikkord(klient, bilder):
    hund = _post(klient, "/clip/labels", bilder["hund"])
    assert len(hund["embedding"]) == 512
    assert hund["labels"][0]["label"] == "hund"
    katt = _post(klient, "/clip/labels", bilder["katt"])
    assert katt["labels"][0]["label"] == "katt"
