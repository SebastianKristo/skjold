"""CLIP: bilde- og tekstinnebygging i samme rom, og forslag til stikkord.

Bildet skaleres så korteste side blir 224 (bikubisk), skjæres til et kvadrat
i midten og normaliseres med verdiene i preprocess_cfg.json. Teksten
tokeniseres med tokenizer.json (Hugging Face «tokenizers») og fylles ut til
kontekstlengden modellen venter.
"""

from __future__ import annotations

import json
import threading
from pathlib import Path

import numpy as np
from PIL import Image

from .felles import l2_normaliser
from .stikkord import NAVN, SETNINGER

_INTERPOLASJON = {
    "bicubic": Image.Resampling.BICUBIC,
    "bilinear": Image.Resampling.BILINEAR,
    "nearest": Image.Resampling.NEAREST,
}

# Hvor «skarpt» sannsynlighetene for stikkord fordeles (CLIP sin logit_scale er ~100).
LOGIT_SKALA = 100.0


def forbered_bilde(bilde: Image.Image, cfg: dict) -> np.ndarray:
    storrelse = cfg.get("size", 224)
    if isinstance(storrelse, (list, tuple)):
        storrelse = storrelse[0]
    storrelse = int(storrelse)
    metode = _INTERPOLASJON.get(cfg.get("interpolation", "bicubic"), Image.Resampling.BICUBIC)
    b, h = bilde.size
    if cfg.get("resize_mode", "shortest") == "squash":
        bilde = bilde.resize((storrelse, storrelse), metode)
    else:
        skala = storrelse / min(b, h)
        ny_b, ny_h = max(storrelse, round(b * skala)), max(storrelse, round(h * skala))
        bilde = bilde.resize((ny_b, ny_h), metode)
        venstre = (ny_b - storrelse) // 2
        topp = (ny_h - storrelse) // 2
        bilde = bilde.crop((venstre, topp, venstre + storrelse, topp + storrelse))
    x = np.asarray(bilde, dtype=np.float32) / 255.0
    snitt = np.array(cfg.get("mean", [0.48145466, 0.4578275, 0.40821073]), dtype=np.float32)
    avvik = np.array(cfg.get("std", [0.26862954, 0.26130258, 0.27577711]), dtype=np.float32)
    x = (x - snitt) / avvik
    return np.ascontiguousarray(x.transpose(2, 0, 1)[None])


class Tokeniserer:
    def __init__(self, tokenizer_json: Path, kontekst: int, pad_id: int):
        from tokenizers import Tokenizer

        self.tok = Tokenizer.from_file(str(tokenizer_json))
        self.kontekst = kontekst
        self.pad_id = pad_id
        self.tok.enable_truncation(max_length=kontekst)
        self.tok.no_padding()

    def __call__(self, tekst: str) -> np.ndarray:
        ids = self.tok.encode(tekst).ids[: self.kontekst]
        ut = np.full((1, self.kontekst), self.pad_id, dtype=np.int64)
        ut[0, : len(ids)] = ids
        return ut


class ClipModell:
    def __init__(self, visuell, tekstlig, tokeniserer, preprocess: dict, dim: int):
        self.visuell = visuell
        self.tekstlig = tekstlig
        self.tok = tokeniserer
        self.cfg = preprocess
        self.dim = dim
        self._v_inn = visuell.get_inputs()[0].name
        t_inn = tekstlig.get_inputs()[0]
        self._t_inn = t_inn.name
        self._t_type = np.int32 if "int32" in t_inn.type else np.int64
        self._stikkord: np.ndarray | None = None
        self._stikkord_laas = threading.Lock()

    @classmethod
    def fra_mappe(cls, mappe: Path, device: str, threads: int) -> "ClipModell":
        from .kjoring import lag_okt

        config = json.loads((mappe / "config.json").read_text())
        preprocess = json.loads((mappe / "visual" / "preprocess_cfg.json").read_text())
        tekst_cfg = config.get("text_cfg", {})
        kontekst = int(tekst_cfg.get("context_length", 77))
        tok_cfg_sti = mappe / "textual" / "tokenizer_config.json"
        tok_cfg = json.loads(tok_cfg_sti.read_text()) if tok_cfg_sti.is_file() else {}
        if tekst_cfg.get("hf_tokenizer_name"):
            # Hugging Face-tekstmodell (f.eks. XLM-RoBERTa): fyll med <pad>-tokenet.
            pad_id = _token_id(tok_cfg, tok_cfg.get("pad_token", "<pad>"), standard=1)
        else:
            # OpenAI/OpenCLIP sin egen tokeniserer fyller med 0.
            pad_id = 0
        tekstlig = lag_okt(mappe / "textual" / "model.onnx", device, threads)
        kontekst_modell = tekstlig.get_inputs()[0].shape[-1]
        if isinstance(kontekst_modell, int):
            kontekst = kontekst_modell
        return cls(
            visuell=lag_okt(mappe / "visual" / "model.onnx", device, threads),
            tekstlig=tekstlig,
            tokeniserer=Tokeniserer(mappe / "textual" / "tokenizer.json", kontekst, pad_id),
            preprocess=preprocess,
            dim=int(config.get("embed_dim", 512)),
        )

    def bilde(self, bilde: Image.Image) -> np.ndarray:
        x = forbered_bilde(bilde, self.cfg)
        ut = self.visuell.run(None, {self._v_inn: x})[0]
        return l2_normaliser(ut.reshape(-1))

    def tekst(self, tekst: str) -> np.ndarray:
        ids = self.tok(tekst).astype(self._t_type)
        ut = self.tekstlig.run(None, {self._t_inn: ids})[0]
        return l2_normaliser(ut.reshape(-1))

    def stikkord_vektorer(self) -> np.ndarray:
        with self._stikkord_laas:
            if self._stikkord is None:
                self._stikkord = np.stack([self.tekst(s) for s in SETNINGER])
            return self._stikkord

    def stikkord(self, vektor: np.ndarray, top_k: int, min_score: float) -> list[dict]:
        return velg_stikkord(vektor, self.stikkord_vektorer(), NAVN, top_k, min_score)


def velg_stikkord(vektor: np.ndarray, tekstvektorer: np.ndarray, navn: list[str], top_k: int, min_score: float) -> list[dict]:
    """Softmax over likhetene mot alle stikkordene. Gir de beste over terskelen."""
    likhet = tekstvektorer @ vektor
    logit = LOGIT_SKALA * likhet
    logit = logit - logit.max()
    sannsynlighet = np.exp(logit) / np.exp(logit).sum()
    rekkefolge = np.argsort(-sannsynlighet)[: max(0, top_k)]
    return [
        {"label": navn[i], "score": round(float(sannsynlighet[i]), 4), "similarity": round(float(likhet[i]), 4)}
        for i in rekkefolge
        if sannsynlighet[i] >= min_score
    ]


def _token_id(tok_cfg: dict, token: str, standard: int) -> int:
    for id_, info in (tok_cfg.get("added_tokens_decoder") or {}).items():
        if info.get("content") == token:
            return int(id_)
    return standard
