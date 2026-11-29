"""Laster ned modellfiler til MODEL_CACHE og sjekker SHA-256.

- Filen lastes først til <fil>.del og flyttes på plass når den er hel og riktig.
- Etter en vellykket sjekk skrives <fil>.sha256, så store filer ikke må
  hashes på nytt ved hver oppstart.
- Nedlastingen bruker bare standardbiblioteket (urllib), og respekterer
  HTTPS_PROXY og SSL_CERT_FILE slik Python ellers gjør.
"""

from __future__ import annotations

import hashlib
import logging
import os
import shutil
import threading
import urllib.request
from pathlib import Path

from .modeller import Fil, Modell

log = logging.getLogger("skjold_ml.nedlasting")

_laaser: dict[str, threading.Lock] = {}
_laaser_laas = threading.Lock()


class NedlastingsFeil(RuntimeError):
    pass


def _laas_for(sti: Path) -> threading.Lock:
    with _laaser_laas:
        return _laaser.setdefault(str(sti), threading.Lock())


def sha256_fil(sti: Path) -> str:
    h = hashlib.sha256()
    with open(sti, "rb") as f:
        for bit in iter(lambda: f.read(1 << 20), b""):
            h.update(bit)
    return h.hexdigest()


def modellmappe(cache: Path, modell: Modell) -> Path:
    return cache / modell.type / modell.navn


def _er_ok(sti: Path, fil: Fil) -> bool:
    if not sti.is_file():
        return False
    if fil.storrelse is not None and sti.stat().st_size != fil.storrelse:
        return False
    if fil.sha256 is None:
        return True
    merke = sti.with_name(sti.name + ".sha256")
    if merke.is_file() and merke.read_text().strip() == fil.sha256:
        return True
    if sha256_fil(sti) == fil.sha256:
        merke.write_text(fil.sha256 + "\n")
        return True
    return False


def _last_ned(url: str, maal: Path, fil: Fil) -> None:
    maal.parent.mkdir(parents=True, exist_ok=True)
    midlertidig = maal.with_name(maal.name + ".del")
    log.info("Laster ned %s", url)
    h = hashlib.sha256()
    req = urllib.request.Request(url, headers={"User-Agent": "skjold-bilder-ml"})
    try:
        with urllib.request.urlopen(req, timeout=60) as svar, open(midlertidig, "wb") as ut:
            while True:
                bit = svar.read(1 << 20)
                if not bit:
                    break
                h.update(bit)
                ut.write(bit)
    except OSError as feil:
        midlertidig.unlink(missing_ok=True)
        raise NedlastingsFeil(f"Klarte ikke å laste ned {url}: {feil}") from feil
    digest = h.hexdigest()
    if fil.sha256 is not None and digest != fil.sha256:
        midlertidig.unlink(missing_ok=True)
        raise NedlastingsFeil(f"Feil SHA-256 for {fil.sti}: ventet {fil.sha256}, fikk {digest}")
    os.replace(midlertidig, maal)
    maal.with_name(maal.name + ".sha256").write_text(digest + "\n")
    log.info("Lagret %s (%s)", maal, digest[:12])


def sikre_filer(modell: Modell, cache: Path, hf_endpoint: str = "https://huggingface.co") -> Path:
    """Sørger for at alle filene til modellen finnes lokalt. Gir mappen."""
    mappe = modellmappe(cache, modell)
    for fil in modell.filer:
        maal = mappe / fil.sti
        with _laas_for(maal):
            if _er_ok(maal, fil):
                continue
            if maal.exists():
                log.warning("%s er ødelagt eller har feil innhold, laster ned på nytt", maal)
                maal.unlink()
            _last_ned(fil.url.replace("{hf}", hf_endpoint), maal, fil)
    return mappe


def finnes_lokalt(modell: Modell, cache: Path) -> bool:
    mappe = modellmappe(cache, modell)
    return all((mappe / f.sti).is_file() for f in modell.filer)


def slett(modell: Modell, cache: Path) -> None:
    shutil.rmtree(modellmappe(cache, modell), ignore_errors=True)
