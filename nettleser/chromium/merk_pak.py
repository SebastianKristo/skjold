#!/usr/bin/env python3
"""Bytter «Chromium» med «Skjold Bifrost» i språkfilene (locale.pak) til Chromium.

  python3 merk_pak.py <fil.pak> [flere ...]

Menyene («Avslutt Chromium», «Om Chromium») og innstillingene henter navnet herfra.
.pak versjon 4 og 5 støttes. Komprimerte oppføringer (gzip, brotli) står urørt.
Skriver hvor mange tekster som ble endret. Stopper med feil hvis ingen ble endret i noen fil.
"""
import struct
import sys

FRA, TIL = "Chromium", "Skjold Bifrost"
PAR = [(FRA.encode("utf-8"), TIL.encode("utf-8")), (FRA.encode("utf-16-le"), TIL.encode("utf-16-le"))]


def les(d: bytes):
    versjon = struct.unpack_from("<I", d, 0)[0]
    if versjon == 5:
        koding, antall, alias = struct.unpack_from("<IHH", d, 4)
        topp, aliaser = 12, alias
    elif versjon == 4:
        antall, koding = struct.unpack_from("<IB", d, 4)
        topp, aliaser = 9, 0
    else:
        raise ValueError(f"ukjent .pak-versjon {versjon}")
    oppf = [struct.unpack_from("<HI", d, topp + 6 * i) for i in range(antall + 1)]
    aliasliste = [struct.unpack_from("<HH", d, topp + 6 * (antall + 1) + 4 * i) for i in range(aliaser)]
    data = [d[oppf[i][1]:oppf[i + 1][1]] for i in range(antall)]
    return versjon, koding, [o[0] for o in oppf[:antall]], data, aliasliste


def skriv(versjon, koding, ider, data, aliasliste) -> bytes:
    antall = len(ider)
    if versjon == 5:
        topp = struct.pack("<IIHH", 5, koding, antall, len(aliasliste))
    else:
        topp = struct.pack("<IIB", 4, antall, koding)
    start = len(topp) + 6 * (antall + 1) + 4 * len(aliasliste)
    tabell, pos = b"", start
    for i, biter in zip(ider, data):
        tabell += struct.pack("<HI", i, pos)
        pos += len(biter)
    tabell += struct.pack("<HI", 0, pos)
    alias = b"".join(struct.pack("<HH", a, b) for a, b in aliasliste)
    return topp + tabell + alias + b"".join(data)


def merk(sti: str) -> int:
    with open(sti, "rb") as f:
        d = f.read()
    versjon, koding, ider, data, aliasliste = les(d)
    endret = 0
    for n, biter in enumerate(data):
        if biter[:2] in (b"\x1f\x8b", b"\x1e\x9b"):
            continue
        ny = biter
        for fra, til in PAR:
            ny = ny.replace(fra, til)
        if ny != biter:
            data[n] = ny
            endret += 1
    if endret:
        with open(sti, "wb") as f:
            f.write(skriv(versjon, koding, ider, data, aliasliste))
    return endret


def main() -> None:
    totalt = 0
    for sti in sys.argv[1:]:
        totalt += merk(sti)
    print(f"Endret {totalt} tekster i {len(sys.argv) - 1} språkfiler")
    if not totalt:
        sys.exit("Fant ingen «Chromium» å bytte ut")


if __name__ == "__main__":
    main()
