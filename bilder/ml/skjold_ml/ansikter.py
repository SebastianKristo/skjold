"""Ansikter: SCRFD-deteksjon med fem punkter, justering og ArcFace-innebygging.

Flyten:
1. Bildet skaleres (bevarer forholdet) inn i et 640x640-lerret, øverst til venstre.
2. SCRFD gir score, avstander til boksekantene og fem punkter for hvert
   ankerpunkt på tre nivåer (steg 8, 16 og 32). Vi gjør dem om til bokser og
   slår sammen overlapp med NMS.
3. For hvert ansikt finner vi likhetstransformen (rotasjon, skala, flytting)
   som legger de fem punktene (øyne, nese, munnviker) oppå ArcFace-malen i et
   112x112-bilde, og vrir ansiktet dit.
4. ArcFace gir en 512-d vektor, som vi L2-normaliserer.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

from .felles import l2_normaliser, nms, normaliser_boks

# Hvor de fem punktene skal ligge i et 112x112 ArcFace-bilde:
# venstre øye, høyre øye, nesetipp, venstre munnvik, høyre munnvik.
ARCFACE_MAL = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    dtype=np.float32,
)
ARCFACE_STORRELSE = 112


# ------------------------------------------------------------------ justering

def likhetstransform(kilde: np.ndarray, maal: np.ndarray) -> np.ndarray:
    """Minste kvadraters likhetstransform (Umeyama 1991) fra kilde til mål.

    Gir en 2x3-matrise M slik at maal ≈ M @ [x, y, 1]. Bare rotasjon, lik
    skala i begge retninger og flytting, så ansiktet ikke strekkes.
    """
    kilde = np.asarray(kilde, dtype=np.float64)
    maal = np.asarray(maal, dtype=np.float64)
    n = kilde.shape[0]
    mk, mm = kilde.mean(axis=0), maal.mean(axis=0)
    ks, ms = kilde - mk, maal - mm
    kovarians = ms.T @ ks / n
    u, s, vt = np.linalg.svd(kovarians)
    d = np.ones(2)
    if np.linalg.det(u) * np.linalg.det(vt) < 0:
        d[-1] = -1  # unngå speiling
    rot = u @ np.diag(d) @ vt
    varians = (ks**2).sum() / n
    skala = (s * d).sum() / varians if varians > 0 else 1.0
    flytt = mm - skala * rot @ mk
    m = np.zeros((2, 3), dtype=np.float64)
    m[:, :2] = skala * rot
    m[:, 2] = flytt
    return m


def bruk_transform(m: np.ndarray, punkter: np.ndarray) -> np.ndarray:
    punkter = np.asarray(punkter, dtype=np.float64)
    return punkter @ m[:, :2].T + m[:, 2]


def juster_ansikt(bilde: Image.Image, punkter: np.ndarray, storrelse: int = ARCFACE_STORRELSE) -> Image.Image:
    """Vrir ansiktet så de fem punktene havner på ArcFace-malen."""
    mal = ARCFACE_MAL * (storrelse / ARCFACE_STORRELSE)
    m = likhetstransform(punkter, mal)
    # Pillow vil ha transformen fra utbildet til innbildet (den inverse).
    a = m[:, :2]
    a_inv = np.linalg.inv(a)
    t_inv = -a_inv @ m[:, 2]
    data = (a_inv[0, 0], a_inv[0, 1], t_inv[0], a_inv[1, 0], a_inv[1, 1], t_inv[1])
    return bilde.transform((storrelse, storrelse), Image.Transform.AFFINE, data, resample=Image.Resampling.BILINEAR)


# ------------------------------------------------------------------ deteksjon

def forbered_deteksjon(bilde: Image.Image, storrelse: int = 640) -> tuple[np.ndarray, float]:
    """Skalerer inn i et kvadratisk lerret. Gir NCHW float32 og skalafaktoren."""
    b, h = bilde.size
    skala = min(storrelse / b, storrelse / h)
    ny_b, ny_h = max(1, int(round(b * skala))), max(1, int(round(h * skala)))
    liten = bilde.resize((ny_b, ny_h), Image.Resampling.BILINEAR)
    lerret = np.zeros((storrelse, storrelse, 3), dtype=np.float32)
    lerret[:ny_h, :ny_b] = np.asarray(liten, dtype=np.float32)
    lerret = (lerret - 127.5) / 128.0
    return lerret.transpose(2, 0, 1)[None], skala


def tolk_scrfd(
    utdata: list[np.ndarray],
    storrelse: int,
    skala: float,
    min_score: float,
    nms_iou: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Gjør SCRFD-utdata om til bokser (N,4), score (N,) og punkter (N,5,2) i originale piksler.

    Utdataene grupperes etter siste dimensjon (1 = score, 4 = boks, 10 = punkter)
    og sorteres etter antall rader, så rekkefølgen i modellen ikke betyr noe.
    """
    grupper: dict[int, list[np.ndarray]] = {1: [], 4: [], 10: []}
    for u in utdata:
        u = np.asarray(u)
        u = u.reshape(-1, u.shape[-1])
        if u.shape[-1] in grupper:
            grupper[u.shape[-1]].append(u)
    for k in grupper:
        grupper[k].sort(key=lambda a: -a.shape[0])
    har_punkter = len(grupper[10]) == len(grupper[1])
    steg = (8, 16, 32)
    if len(grupper[1]) != len(steg) or len(grupper[4]) != len(steg):
        raise ValueError("Uventet utdata fra ansiktsdetektoren (forventet tre nivåer)")

    alle_bokser, alle_score, alle_punkter = [], [], []
    for i, s in enumerate(steg):
        score = grupper[1][i][:, 0]
        avstand = grupper[4][i] * s
        rutenett = storrelse // s
        ankere_per_punkt = max(1, score.shape[0] // (rutenett * rutenett))
        ys, xs = np.mgrid[:rutenett, :rutenett]
        sentre = np.stack([xs, ys], axis=-1).reshape(-1, 2).astype(np.float32) * s
        sentre = np.repeat(sentre, ankere_per_punkt, axis=0)
        behold = np.where(score >= min_score)[0]
        if behold.size == 0:
            continue
        c = sentre[behold]
        d = avstand[behold]
        bokser = np.stack([c[:, 0] - d[:, 0], c[:, 1] - d[:, 1], c[:, 0] + d[:, 2], c[:, 1] + d[:, 3]], axis=-1)
        alle_bokser.append(bokser)
        alle_score.append(score[behold])
        if har_punkter:
            p = grupper[10][i][behold].reshape(-1, 5, 2) * s
            alle_punkter.append(p + c[:, None, :])
        else:
            alle_punkter.append(np.zeros((behold.size, 5, 2), dtype=np.float32))

    if not alle_bokser:
        return np.zeros((0, 4), np.float32), np.zeros((0,), np.float32), np.zeros((0, 5, 2), np.float32)
    bokser = np.concatenate(alle_bokser) / skala
    score = np.concatenate(alle_score)
    punkter = np.concatenate(alle_punkter) / skala
    behold = nms(bokser, score, nms_iou)
    return bokser[behold], score[behold], punkter[behold]


# ------------------------------------------------------------------ modellen

@dataclass
class Ansikt:
    boks: list[float]
    score: float
    punkter: list[list[float]]
    innebygging: list[float]


class AnsiktsModell:
    def __init__(self, deteksjon, gjenkjenning, det_storrelse: int = 640):
        self.det = deteksjon
        self.rec = gjenkjenning
        self.det_storrelse = det_storrelse
        self._det_inn = self.det.get_inputs()[0].name
        rec_inn = self.rec.get_inputs()[0]
        self._rec_inn = rec_inn.name
        # Kan vi sende flere ansikter samtidig?
        self._rec_batch = not isinstance(rec_inn.shape[0], int)

    @classmethod
    def fra_mappe(cls, mappe: Path, device: str, threads: int, det_storrelse: int = 640) -> "AnsiktsModell":
        from .kjoring import lag_okt

        return cls(
            lag_okt(mappe / "detection" / "model.onnx", device, threads),
            lag_okt(mappe / "recognition" / "model.onnx", device, threads),
            det_storrelse,
        )

    def innebygg(self, justerte: list[Image.Image]) -> np.ndarray:
        if not justerte:
            return np.zeros((0, 512), np.float32)
        blokk = np.stack([np.asarray(b, dtype=np.float32) for b in justerte])
        blokk = ((blokk - 127.5) / 127.5).transpose(0, 3, 1, 2)
        if self._rec_batch:
            ut = self.rec.run(None, {self._rec_inn: blokk})[0]
        else:
            ut = np.concatenate([self.rec.run(None, {self._rec_inn: blokk[i : i + 1]})[0] for i in range(len(blokk))])
        return l2_normaliser(ut.reshape(len(justerte), -1))

    def finn(self, bilde: Image.Image, min_score: float, nms_iou: float) -> list[Ansikt]:
        blob, skala = forbered_deteksjon(bilde, self.det_storrelse)
        utdata = self.det.run(None, {self._det_inn: blob})
        bokser, score, punkter = tolk_scrfd(utdata, self.det_storrelse, skala, min_score, nms_iou)
        justerte = [juster_ansikt(bilde, p) for p in punkter]
        vektorer = self.innebygg(justerte)
        b, h = bilde.size
        return [
            Ansikt(
                boks=normaliser_boks(bokser[i], b, h),
                score=round(float(score[i]), 4),
                punkter=[[round(float(x) / b, 5), round(float(y) / h, 5)] for x, y in punkter[i]],
                innebygging=[float(v) for v in vektorer[i]],
            )
            for i in range(len(bokser))
        ]
