"""Valgfri lokal CPU. Frigjør modellminnet mellom lydblokker."""
import io
import json
import os
import subprocess
import threading
import wave
from pathlib import Path

from fastapi import HTTPException, UploadFile, File

from . import modeller, nedlasting


def registrer(app, inn):
    python = Path(os.getenv("BILDER_TALE_PYTHON", "/opt/ml/tale/bin/python"))
    if not python.is_file():
        return
    ledig = threading.Lock()

    @app.post("/v1/audio/transcriptions")
    def transkriber(file: UploadFile = File(...)):
        lyd = file.file.read(960045)
        try:
            with wave.open(io.BytesIO(lyd)) as w:
                if (len(lyd) > 960044 or w.getparams()[:3] != (1, 2, 16000)
                        or not 0 < w.getnframes() <= 480000):
                    raise ValueError()
                pcm = w.readframes(w.getnframes())
        except (ValueError, EOFError, wave.Error):
            raise HTTPException(400, "Forventet 16 kHz mono WAV") from None
        if not ledig.acquire(blocking=False):
            raise HTTPException(429, "Opptatt")
        try:
            katalog = nedlasting.sikre_filer(modeller.NB_WHISPER, inn.model_cache, inn.hf_endpoint)
            svar = subprocess.run(
                [str(python), str(Path(__file__).with_name("nb_cpu.py")), str(katalog)],
                input=pcm, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=165, check=True,
                env={**os.environ, "HF_HUB_OFFLINE": "1", "OMP_NUM_THREADS": "1", "MKL_NUM_THREADS": "1"},
            )
            return json.loads(svar.stdout)
        except (OSError, ValueError, subprocess.SubprocessError):
            raise HTTPException(503, "Lokal tale er utilgjengelig") from None
        finally:
            ledig.release()
