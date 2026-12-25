#!/usr/bin/env python3
"""Krymper ikonskriften i web-appen til bare ikonene koden bruker.

Hele skriften (Material Symbols Rounded, Apache 2.0) ligger i scripts/ikonskrift/ og sendes ikke til nettleseren.
Den krympede ligger i public/material/assets/1.woff2. Kjør dette etter at du har tatt i bruk et nytt ikon:

    pip install fonttools brotli
    python3 scripts/krymp-ikonskrift.py

Skriptet tar med alle ikonnavn som står som et eget ord et sted i koden. Det gir noen ikoner for mye, men ingen
for lite. test/ikonskrift.test.ts feiler hvis koden bruker et ikon som ikke er med.
"""
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

APP = Path(__file__).resolve().parent.parent
HEL = APP / 'scripts/ikonskrift/MaterialSymbolsRounded.woff2'
UT = APP / 'public/material/assets/1.woff2'
ALLE = APP / 'scripts/ikonskrift/alle.txt'
MED = APP / 'scripts/ikonskrift/ikoner.txt'
# Her letes det etter ikonnavn. web-m3 (designprototypen) bruker samme skriftfil.
KILDER = [APP / 'app', APP / 'src', APP / 'public/material', APP.parent / 'web-m3']
ENDELSER = {'.ts', '.tsx', '.js', '.mjs', '.css', '.html'}


def ikonnavn(skrift: TTFont) -> dict[str, str]:
    """Ikonnavn (ligaturen som skrives) til glyfen den gir."""
    tegn = {glyf: chr(kode) for kode, glyf in skrift.getBestCmap().items()}
    navn: dict[str, str] = {}
    for oppslag in skrift['GSUB'].table.LookupList.Lookup:
        for del_ in oppslag.SubTable:
            if del_.LookupType == 7:
                del_ = del_.ExtSubTable
            if del_.LookupType != 4:
                continue
            for forste, ligaturer in del_.ligatures.items():
                for lig in ligaturer:
                    deler = [forste, *lig.Component]
                    if all(d in tegn for d in deler):
                        navn[''.join(tegn[d] for d in deler)] = lig.LigGlyph
    return navn


def brukte(alle: set[str]) -> set[str]:
    funnet: set[str] = set()
    for rot in KILDER:
        for fil in rot.rglob('*'):
            if fil.suffix in ENDELSER and fil.is_file() and 'node_modules' not in fil.parts:
                funnet |= alle & set(re.findall(r'[a-z0-9_]+', fil.read_text(encoding='utf8', errors='ignore')))
    return funnet


def main() -> None:
    skrift = TTFont(HEL)
    navn = ikonnavn(skrift)
    med = brukte(set(navn))
    valg = subset.Options()
    valg.flavor = 'woff2'
    valg.layout_features = ['*']
    valg.layout_closure = False  # Ellers følger alle ikonene med via bokstavene.
    valg.notdef_outline = True
    valg.name_IDs = ['*']
    krymper = subset.Subsetter(valg)
    krymper.populate(glyphs=sorted({navn[n] for n in med}), text='abcdefghijklmnopqrstuvwxyz0123456789_')
    krymper.subset(skrift)
    # Aksen GRAD brukes ikke i stilarkene. Uten den blir fila mindre. FILL, opsz og wght beholdes.
    skrift = instancer.instantiateVariableFont(skrift, {'GRAD': 0})
    skrift.flavor = 'woff2'
    skrift.save(UT)
    ALLE.write_text('\n'.join(sorted(navn)) + '\n', encoding='utf8')
    MED.write_text('\n'.join(sorted(med)) + '\n', encoding='utf8')
    # Kontroll: hvert ikon som er med, skal fortsatt kunne skrives som ligatur.
    igjen = ikonnavn(TTFont(UT))
    mangler = sorted(med - set(igjen))
    if mangler:
        sys.exit('Disse ikonene falt ut: ' + ', '.join(mangler))
    print(f'{len(med)} av {len(navn)} ikoner. {HEL.stat().st_size // 1024} kB -> {UT.stat().st_size // 1024} kB')


if __name__ == '__main__':
    main()
