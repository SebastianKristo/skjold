"""Innstillinger fra miljøvariabler. Alle har fornuftige standardverdier."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _float(navn: str, standard: float) -> float:
    verdi = os.environ.get(navn)
    if verdi is None or verdi == "":
        return standard
    try:
        return float(verdi)
    except ValueError as feil:
        raise ValueError(f"{navn} må være et tall, fikk «{verdi}»") from feil


def _int(navn: str, standard: int) -> int:
    return int(_float(navn, standard))


def _bool(navn: str, standard: bool) -> bool:
    verdi = os.environ.get(navn)
    if verdi is None or verdi == "":
        return standard
    return verdi.strip().lower() in ("1", "true", "ja", "yes", "on")


@dataclass
class Innstillinger:
    # Hvor modellene lagres. Monter et volum her så de bare lastes ned én gang.
    model_cache: Path = field(default_factory=lambda: Path(os.environ.get("MODEL_CACHE", "/cache")))
    # cpu, cuda eller openvino
    device: str = field(default_factory=lambda: os.environ.get("ML_DEVICE", "cpu").strip().lower())
    # Hvilke modeller som brukes (se skjold_ml/modeller.py)
    face_model: str = field(default_factory=lambda: os.environ.get("FACE_MODEL", "buffalo_l"))
    object_model: str = field(default_factory=lambda: os.environ.get("OBJECT_MODEL", "yolox_s"))
    clip_model: str = field(
        default_factory=lambda: os.environ.get("CLIP_MODEL", "XLM-Roberta-Base-ViT-B-32__laion5b_s13b_b90k")
    )
    # Terskler
    face_min_score: float = field(default_factory=lambda: _float("FACE_MIN_SCORE", 0.7))
    face_nms_iou: float = field(default_factory=lambda: _float("FACE_NMS_IOU", 0.4))
    object_min_score: float = field(default_factory=lambda: _float("OBJECT_MIN_SCORE", 0.35))
    object_nms_iou: float = field(default_factory=lambda: _float("OBJECT_NMS_IOU", 0.45))
    label_min_score: float = field(default_factory=lambda: _float("LABEL_MIN_SCORE", 0.05))
    label_top_k: int = field(default_factory=lambda: _int("LABEL_TOP_K", 5))
    # Tråder per modell i onnxruntime (0 = la onnxruntime velge)
    threads: int = field(default_factory=lambda: _int("ML_THREADS", 0))
    # Last alle modellene ved oppstart i stedet for ved første forespørsel
    preload: bool = field(default_factory=lambda: _bool("ML_PRELOAD", False))
    # Største bildefil vi tar imot (MB)
    max_upload_mb: int = field(default_factory=lambda: _int("ML_MAX_UPLOAD_MB", 100))
    # Hugging Face-adresse (kan byttes til et speil)
    hf_endpoint: str = field(default_factory=lambda: os.environ.get("HF_ENDPOINT", "https://huggingface.co").rstrip("/"))


def hent() -> Innstillinger:
    return Innstillinger()
