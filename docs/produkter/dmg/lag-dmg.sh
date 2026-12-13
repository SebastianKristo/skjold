#!/usr/bin/env bash
# Lager en .dmg med Skjold-vinduet (bakgrunn, ikonene på plass, uten verktøylinje og statuslinje) med dmgbuild.
#   lag-dmg.sh <App.app> <volumnavn> <bakgrunn.tiff> <ut.dmg> [volumikon.icns] [LES MEG.txt]
# Trenger dmgbuild (pipx install dmgbuild). Sjekk først med: lag-dmg.sh --kan
set -euo pipefail
HER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ "${1:-}" = --kan ]; then command -v dmgbuild >/dev/null 2>&1; exit; fi
[ $# -ge 4 ] || { echo "Bruk: lag-dmg.sh <App.app> <volumnavn> <bakgrunn.tiff> <ut.dmg> [volumikon.icns] [LES MEG.txt]" >&2; exit 2; }
app="$1" navn="$2" bakgrunn="$3" ut="$4" ikon="${5:-}" lesmeg="${6:-}"
args=(-s "$HER/dmgbuild.py" -D "app=$app" -D "bakgrunn=$bakgrunn" -D "oppsett=$HER/oppsett.json")
[ -z "$ikon" ] || args+=(-D "volikon=$ikon")
[ -z "$lesmeg" ] || args+=(-D "lesmeg=$lesmeg")
rm -f "$ut"
dmgbuild "${args[@]}" "$navn" "$ut"
