"""HTTP-tjenesten (FastAPI). Start: uvicorn skjold_ml.main:app --port 3003"""

from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager
from dataclasses import asdict
from typing import Any, Callable

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from pydantic import BaseModel

from . import __version__, modeller, nedlasting
from .bilde import BildeFeil, les_bilde
from .config import Innstillinger
from .kjoring import Plass, faktisk_device

log = logging.getLogger("skjold_ml")


class TekstInn(BaseModel):
    text: str


# ------------------------------------------------------------------ lasting

def standard_lastere(inn: Innstillinger) -> dict[str, Callable[[], Any]]:
    """Lastere som henter modellfilene (ved behov) og åpner dem i onnxruntime."""

    def ansikter():
        from .ansikter import AnsiktsModell

        m = modeller.finn("faces", inn.face_model)
        mappe = nedlasting.sikre_filer(m, inn.model_cache, inn.hf_endpoint)
        return AnsiktsModell.fra_mappe(mappe, inn.device, inn.threads, m.detaljer.get("det_size", 640))

    def objekter():
        from .objekter import ObjektModell

        m = modeller.finn("objects", inn.object_model)
        mappe = nedlasting.sikre_filer(m, inn.model_cache, inn.hf_endpoint)
        return ObjektModell.fra_fil(
            mappe / m.filer[0].sti, m.detaljer.get("format", "yolox"), m.detaljer.get("input", 640), inn.device, inn.threads
        )

    def clip():
        from .clip import ClipModell

        m = modeller.finn("clip", inn.clip_model)
        mappe = nedlasting.sikre_filer(m, inn.model_cache, inn.hf_endpoint)
        return ClipModell.fra_mappe(mappe, inn.device, inn.threads)

    return {"faces": ansikter, "objects": objekter, "clip": clip}


# ------------------------------------------------------------------ appen

def lag_app(inn: Innstillinger | None = None, lastere: dict[str, Callable[[], Any]] | None = None) -> FastAPI:
    inn = inn or Innstillinger()
    lastere = lastere or standard_lastere(inn)
    plasser = {
        "faces": Plass(inn.face_model, lastere["faces"]),
        "objects": Plass(inn.object_model, lastere["objects"]),
        "clip": Plass(inn.clip_model, lastere["clip"]),
    }
    device = faktisk_device(inn.device)
    maks_bytes = inn.max_upload_mb * 1024 * 1024

    @asynccontextmanager
    async def levetid(_app: FastAPI):
        if inn.preload:  # pragma: no cover - testes ikke uten modeller
            def last_alle():
                for navn, plass in plasser.items():
                    try:
                        plass.last()
                    except Exception:  # noqa: BLE001
                        log.exception("Klarte ikke å laste %s", navn)

            threading.Thread(target=last_alle, daemon=True).start()
        yield

    app = FastAPI(title="Skjold Bilder ML", version=__version__, lifespan=levetid)
    from .tale import registrer
    registrer(app, inn)

    app.state.innstillinger = inn
    app.state.plasser = plasser

    def bilde_fra(image: UploadFile | None, file: UploadFile | None):
        opplasting = image or file
        if opplasting is None:
            raise HTTPException(400, "Mangler bilde. Send det som multipart-feltet «image».")
        data = opplasting.file.read(maks_bytes + 1)
        if len(data) > maks_bytes:
            raise HTTPException(413, f"Bildet er større enn {inn.max_upload_mb} MB")
        try:
            return les_bilde(data)
        except BildeFeil as feil:
            raise HTTPException(400, str(feil)) from feil

    def kjor(type_: str, funksjon: Callable[[Any], Any]) -> Any:
        plass = plasser[type_]
        try:
            return plass.kjor(funksjon)
        except HTTPException:
            raise
        except (nedlasting.NedlastingsFeil, ValueError, OSError) as feil:
            if plass.lastet:
                raise
            log.exception("Modellen %s kunne ikke lastes", plass.navn)
            raise HTTPException(503, f"Modellen {plass.navn} er ikke tilgjengelig: {feil}") from feil

    @app.get("/health")
    def health():
        return {
            "ok": True,
            "version": __version__,
            "device": device,
            "models": {k: p.navn for k, p in plasser.items()},
            "loaded": {k: p.lastet for k, p in plasser.items()},
            "status": {k: p.status() for k, p in plasser.items()},
            "clip_dim": modeller.CLIP_MODELLER[inn.clip_model].detaljer.get("dim")
            if inn.clip_model in modeller.CLIP_MODELLER
            else None,
        }

    @app.post("/faces")
    def faces(
        image: UploadFile | None = File(None),
        file: UploadFile | None = File(None),
        min_score: float | None = Query(None, ge=0, le=1),
    ):
        bilde = bilde_fra(image, file)
        terskel = inn.face_min_score if min_score is None else min_score
        ansikter = kjor("faces", lambda m: m.finn(bilde, terskel, inn.face_nms_iou))
        return {
            "faces": [
                {"box": a.boks, "score": a.score, "landmarks": a.punkter, "embedding": a.innebygging} for a in ansikter
            ],
            "width": bilde.width,
            "height": bilde.height,
        }

    @app.post("/objects")
    def objects(
        image: UploadFile | None = File(None),
        file: UploadFile | None = File(None),
        min_score: float | None = Query(None, ge=0, le=1),
        iou: float | None = Query(None, ge=0, le=1),
    ):
        bilde = bilde_fra(image, file)
        terskel = inn.object_min_score if min_score is None else min_score
        iou_t = inn.object_nms_iou if iou is None else iou
        objekter = kjor("objects", lambda m: m.finn(bilde, terskel, iou_t))
        return {"objects": [asdict(o) for o in objekter], "width": bilde.width, "height": bilde.height}

    @app.post("/clip/image")
    def clip_image(image: UploadFile | None = File(None), file: UploadFile | None = File(None), labels: bool = False):
        if labels:
            return clip_labels(image, file, None, None)
        bilde = bilde_fra(image, file)
        v = kjor("clip", lambda m: m.bilde(bilde))
        return {"embedding": [float(x) for x in v], "dim": int(v.shape[0])}

    @app.post("/clip/text")
    def clip_text(body: TekstInn):
        tekst = body.text.strip()
        if not tekst:
            raise HTTPException(400, "Teksten er tom")
        v = kjor("clip", lambda m: m.tekst(tekst))
        return {"embedding": [float(x) for x in v], "dim": int(v.shape[0])}

    @app.post("/clip/labels")
    def clip_labels(
        image: UploadFile | None = File(None),
        file: UploadFile | None = File(None),
        top_k: int | None = Query(None, ge=1, le=50),
        min_score: float | None = Query(None, ge=0, le=1),
    ):
        bilde = bilde_fra(image, file)
        k = inn.label_top_k if top_k is None else top_k
        terskel = inn.label_min_score if min_score is None else min_score

        def gjor(m):
            v = m.bilde(bilde)
            return v, m.stikkord(v, k, terskel)

        v, stikkord = kjor("clip", gjor)
        return {"embedding": [float(x) for x in v], "dim": int(v.shape[0]), "labels": stikkord}

    return app


def _lag_standard_app() -> FastAPI:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    return lag_app()


app = _lag_standard_app()
