"""Objektdeteksjon med YOLO-modeller i ONNX (COCO, 80 klasser).

Standard er YOLOX (Apache-2.0). Koden forstår også utdata i YOLOv5- og
YOLOv8-format, så en annen YOLO-modell kan brukes hvis lisensen passer.

- yolox:  inn BGR 0–255, ut (1, N, 85): cx, cy, w, h relativt til rutenettet, objekt-score, 80 klasser
- yolov5: inn RGB 0–1,   ut (1, N, 85): cx, cy, w, h i piksler, objekt-score, 80 klasser
- yolov8: inn RGB 0–1,   ut (1, 84, N): cx, cy, w, h i piksler, 80 klasser (ingen objekt-score)
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

from .coco import ENGELSK, NORSK
from .felles import nms_per_klasse, normaliser_boks

FYLL = 114  # grå kant rundt bildet, som under treningen


def letterbox(bilde: Image.Image, storrelse: int) -> tuple[np.ndarray, float]:
    """Skalerer inn i et kvadrat (bevarer forholdet), øverst til venstre, grå kant. Gir HWC uint8."""
    b, h = bilde.size
    skala = min(storrelse / b, storrelse / h)
    ny_b, ny_h = max(1, int(b * skala)), max(1, int(h * skala))
    liten = bilde.resize((ny_b, ny_h), Image.Resampling.BILINEAR)
    lerret = np.full((storrelse, storrelse, 3), FYLL, dtype=np.uint8)
    lerret[:ny_h, :ny_b] = np.asarray(liten)
    return lerret, skala


def yolox_rutenett(storrelse: int, steg=(8, 16, 32)) -> tuple[np.ndarray, np.ndarray]:
    rutenett, stegliste = [], []
    for s in steg:
        n = storrelse // s
        ys, xs = np.mgrid[:n, :n]
        rutenett.append(np.stack([xs, ys], axis=-1).reshape(-1, 2))
        stegliste.append(np.full((n * n, 1), s))
    return np.concatenate(rutenett).astype(np.float32), np.concatenate(stegliste).astype(np.float32)


def tolk_utdata(
    ut: np.ndarray,
    format_: str,
    storrelse: int,
    skala: float,
    min_score: float,
    nms_iou: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Gir bokser (N,4) i originale piksler, score (N,) og klasseindeks (N,)."""
    ut = np.asarray(ut, dtype=np.float32)
    if ut.ndim == 3:
        ut = ut[0]
    if format_ == "yolov8":
        if ut.shape[0] < ut.shape[1]:
            ut = ut.T  # (84, N) -> (N, 84)
        xywh, klassescore = ut[:, :4], ut[:, 4:]
    else:
        xywh = ut[:, :4].copy()
        if format_ == "yolox":
            rutenett, steg = yolox_rutenett(storrelse)
            if rutenett.shape[0] != ut.shape[0]:
                raise ValueError("YOLOX-utdata passer ikke med inndatastørrelsen")
            xywh[:, :2] = (xywh[:, :2] + rutenett) * steg
            xywh[:, 2:4] = np.exp(xywh[:, 2:4]) * steg
        klassescore = ut[:, 5:] * ut[:, 4:5]
    klasse = klassescore.argmax(axis=1)
    score = klassescore[np.arange(klassescore.shape[0]), klasse]
    behold = score >= min_score
    xywh, score, klasse = xywh[behold], score[behold], klasse[behold]
    bokser = np.stack(
        [xywh[:, 0] - xywh[:, 2] / 2, xywh[:, 1] - xywh[:, 3] / 2, xywh[:, 0] + xywh[:, 2] / 2, xywh[:, 1] + xywh[:, 3] / 2],
        axis=-1,
    ) / skala
    idx = nms_per_klasse(bokser, score, klasse, nms_iou)
    return bokser[idx], score[idx], klasse[idx]


@dataclass
class Objekt:
    label_en: str
    label: str
    score: float
    box: list[float]


class ObjektModell:
    def __init__(self, okt, format_: str = "yolox", storrelse: int | None = None):
        self.okt = okt
        self.format = format_
        inn = okt.get_inputs()[0]
        self._inn = inn.name
        hoyde = inn.shape[2] if len(inn.shape) == 4 else None
        self.storrelse = int(hoyde) if isinstance(hoyde, int) else (storrelse or 640)

    @classmethod
    def fra_fil(cls, sti: Path, format_: str, storrelse: int, device: str, threads: int) -> "ObjektModell":
        from .kjoring import lag_okt

        return cls(lag_okt(sti, device, threads), format_, storrelse)

    def forbered(self, bilde: Image.Image) -> tuple[np.ndarray, float]:
        lerret, skala = letterbox(bilde, self.storrelse)
        x = lerret.astype(np.float32)
        if self.format == "yolox":
            x = x[:, :, ::-1]  # RGB -> BGR, ingen skalering
        else:
            x = x / 255.0
        return np.ascontiguousarray(x.transpose(2, 0, 1)[None]), skala

    def finn(self, bilde: Image.Image, min_score: float, nms_iou: float) -> list[Objekt]:
        x, skala = self.forbered(bilde)
        ut = self.okt.run(None, {self._inn: x})[0]
        bokser, score, klasse = tolk_utdata(ut, self.format, self.storrelse, skala, min_score, nms_iou)
        b, h = bilde.size
        return [
            Objekt(
                label_en=ENGELSK[int(k)] if int(k) < len(ENGELSK) else str(int(k)),
                label=NORSK[int(k)] if int(k) < len(NORSK) else str(int(k)),
                score=round(float(s), 4),
                box=normaliser_boks(bk, b, h),
            )
            for bk, s, k in zip(bokser, score, klasse)
        ]
