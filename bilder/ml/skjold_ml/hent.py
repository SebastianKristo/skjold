"""Last ned modellene på forhånd: python -m skjold_ml.hent [faces] [objects] [clip]

Bruker de samme miljøvariablene som tjenesten (MODEL_CACHE, FACE_MODEL, ...).
Nyttig for å fylle /cache før maskinen går uten nett.
"""

from __future__ import annotations

import logging
import sys

from . import modeller, nedlasting
from .config import Innstillinger


def main(argv: list[str]) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    inn = Innstillinger()
    valgt = {"faces": inn.face_model, "objects": inn.object_model, "clip": inn.clip_model}
    typer = argv or list(valgt)
    for type_ in typer:
        if type_ not in valgt:
            print(f"Ukjent type «{type_}». Bruk faces, objects eller clip.", file=sys.stderr)
            return 2
        m = modeller.finn(type_, valgt[type_])
        mappe = nedlasting.sikre_filer(m, inn.model_cache, inn.hf_endpoint)
        print(f"{type_}: {m.navn} ligger i {mappe}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
