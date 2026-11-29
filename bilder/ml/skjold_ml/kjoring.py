"""onnxruntime-økter, valg av maskinvare og lat lasting med lås.

Hver modell ligger i en «plass» (Plass). Første forespørsel laster modellen,
deretter holdes den i minnet. Plassen har én lås, så det kjører bare én
forespørsel om gangen per modell; de andre venter i kø. Det holder minnebruken
forutsigbar, og onnxruntime bruker uansett flere tråder inne i hver kjøring.
"""

from __future__ import annotations

import logging
import threading
import time
from pathlib import Path
from typing import Any, Callable, Generic, TypeVar

log = logging.getLogger("skjold_ml.kjoring")

T = TypeVar("T")

# ML_DEVICE -> execution providers i prioritert rekkefølge
_PROVIDERE = {
    "cpu": ["CPUExecutionProvider"],
    "cuda": ["CUDAExecutionProvider", "CPUExecutionProvider"],
    "openvino": ["OpenVINOExecutionProvider", "CPUExecutionProvider"],
}


def providere(device: str) -> list[str]:
    """Velger execution providers. Faller tilbake til CPU hvis noe mangler."""
    import onnxruntime as ort

    onsket = _PROVIDERE.get(device)
    if onsket is None:
        raise ValueError(f"Ukjent ML_DEVICE «{device}». Bruk cpu, cuda eller openvino.")
    tilgjengelig = set(ort.get_available_providers())
    valgt = [p for p in onsket if p in tilgjengelig]
    if onsket[0] not in tilgjengelig:
        log.warning(
            "ML_DEVICE=%s, men %s finnes ikke i denne onnxruntime-pakken. Bruker CPU.", device, onsket[0]
        )
    return valgt or ["CPUExecutionProvider"]


def faktisk_device(device: str) -> str:
    """Navnet vi viser i /health: det som faktisk brukes."""
    try:
        p = providere(device)[0]
    except Exception:  # noqa: BLE001
        return "cpu"
    return {"CUDAExecutionProvider": "cuda", "OpenVINOExecutionProvider": "openvino"}.get(p, "cpu")


def lag_okt(sti: Path, device: str = "cpu", threads: int = 0):
    import onnxruntime as ort

    valg = ort.SessionOptions()
    valg.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    if threads > 0:
        valg.intra_op_num_threads = threads
        valg.inter_op_num_threads = 1
    # Lavere minnebruk når bildestørrelsen varierer
    valg.enable_cpu_mem_arena = False
    p = providere(device)
    start = time.perf_counter()
    okt = ort.InferenceSession(str(sti), sess_options=valg, providers=p)
    log.info("Lastet %s på %s (%.1f s)", sti.name, okt.get_providers()[0], time.perf_counter() - start)
    return okt


class Plass(Generic[T]):
    """Lat lasting og én forespørsel om gangen for én modell."""

    def __init__(self, navn: str, laster: Callable[[], T]):
        self.navn = navn
        self._laster = laster
        self._modell: T | None = None
        self._laas = threading.Lock()
        self.feil: str | None = None

    @property
    def lastet(self) -> bool:
        return self._modell is not None

    def _hent(self) -> T:
        if self._modell is None:
            try:
                self._modell = self._laster()
                self.feil = None
            except Exception as feil:
                self.feil = str(feil)
                raise
        return self._modell

    def last(self) -> None:
        with self._laas:
            self._hent()

    def kjor(self, funksjon: Callable[[T], Any]) -> Any:
        with self._laas:
            return funksjon(self._hent())

    def status(self) -> str:
        if self._modell is not None:
            return "lastet"
        if self.feil:
            return "feil"
        return "ikke lastet"
