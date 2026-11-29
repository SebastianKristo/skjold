"""Felles matematikk: normalisering, IoU og NMS."""

from __future__ import annotations

import numpy as np


def l2_normaliser(v: np.ndarray, akse: int = -1) -> np.ndarray:
    """Deler hver vektor på lengden sin. Nullvektorer blir stående som null."""
    v = np.asarray(v, dtype=np.float32)
    lengde = np.linalg.norm(v, axis=akse, keepdims=True)
    return v / np.maximum(lengde, 1e-12)


def iou(boks: np.ndarray, bokser: np.ndarray) -> np.ndarray:
    """IoU mellom én boks [x1,y1,x2,y2] og mange (N,4)."""
    x1 = np.maximum(boks[0], bokser[:, 0])
    y1 = np.maximum(boks[1], bokser[:, 1])
    x2 = np.minimum(boks[2], bokser[:, 2])
    y2 = np.minimum(boks[3], bokser[:, 3])
    snitt = np.clip(x2 - x1, 0, None) * np.clip(y2 - y1, 0, None)
    a = max(boks[2] - boks[0], 0) * max(boks[3] - boks[1], 0)
    b = np.clip(bokser[:, 2] - bokser[:, 0], 0, None) * np.clip(bokser[:, 3] - bokser[:, 1], 0, None)
    return snitt / np.maximum(a + b - snitt, 1e-12)


def nms(bokser: np.ndarray, score: np.ndarray, iou_terskel: float) -> list[int]:
    """Vanlig grådig NMS. Gir indeksene som beholdes, høyest score først."""
    bokser = np.asarray(bokser, dtype=np.float32).reshape(-1, 4)
    score = np.asarray(score, dtype=np.float32).reshape(-1)
    rekkefolge = np.argsort(-score, kind="stable")
    behold: list[int] = []
    while rekkefolge.size:
        i = int(rekkefolge[0])
        behold.append(i)
        if rekkefolge.size == 1:
            break
        rest = rekkefolge[1:]
        rekkefolge = rest[iou(bokser[i], bokser[rest]) <= iou_terskel]
    return behold


def nms_per_klasse(bokser: np.ndarray, score: np.ndarray, klasser: np.ndarray, iou_terskel: float) -> list[int]:
    """NMS hver klasse for seg (en hund og en person kan overlappe)."""
    bokser = np.asarray(bokser, dtype=np.float32).reshape(-1, 4)
    if bokser.shape[0] == 0:
        return []
    # Flytt hver klasse langt bort fra de andre, og kjør én NMS.
    forskyv = (np.asarray(klasser, dtype=np.float32) * (float(bokser.max()) + 1.0))[:, None]
    behold = nms(bokser + forskyv, score, iou_terskel)
    return behold


def normaliser_boks(boks, bredde: int, hoyde: int) -> list[float]:
    """Pikselboks til 0–1, klippet til bildet."""
    x1, y1, x2, y2 = (float(v) for v in boks)
    return [
        round(min(max(x1 / bredde, 0.0), 1.0), 5),
        round(min(max(y1 / hoyde, 0.0), 1.0), 5),
        round(min(max(x2 / bredde, 0.0), 1.0), 5),
        round(min(max(y2 / hoyde, 0.0), 1.0), 5),
    ]
