import io
import os
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from skjold_ml.config import Innstillinger
from skjold_ml.main import lag_app
from skjold_ml.nb_cpu import setninger


def test_setninger_beholder_tidspunktet_til_forste_ord():
    ordliste = [{"timestamp": [t, t+1], "text": ordet}
                for t, ordet in enumerate(["Hei", " der.", " Neste!"])]
    assert setninger(ordliste) == [{"start": 0, "text": "Hei der."}, {"start": 2, "text": " Neste!"}]


@pytest.mark.skipif(not os.getenv("BILDER_TEST_PCM"), reason="Valgfri norsk lydprøve og lokale modellfiler")
def test_nb_cpu_uten_nett(monkeypatch):
    import urllib.request

    def ikke_nett(*args, **kwargs):
        raise AssertionError("Modellene skal finnes lokalt")

    monkeypatch.setattr(urllib.request, "urlopen", ikke_nett)
    fil = io.BytesIO()
    with wave.open(fil, "wb") as w:
        w.setparams((1, 2, 16000, 0, "NONE", "NONE"))
        w.writeframes(Path(os.environ["BILDER_TEST_PCM"]).read_bytes())
    with TestClient(lag_app(Innstillinger())) as klient:
        svar = klient.post("/v1/audio/transcriptions", files={"file": ("lyd.wav", fil.getvalue(), "audio/wav")})
        assert svar.status_code == 200
        deler = svar.json()["segments"]
        assert any("bergen" in d["text"].lower() for d in deler)
        assert len(deler) >= 2 and 0 <= deler[0]["start"] < deler[1]["start"]
