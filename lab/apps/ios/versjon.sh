#!/bin/sh
# Lager Config/Versjon.xcconfig (ignoreres av Git) fra den øverste «## [x.y.z]» i CHANGELOG.md, som serveren og
# TestFlight-jobben bruker. xcodegen kjører den selv (preGenCommand i project.yml), så Xcode-bygg får riktig versjon.
# Build-nummeret er tidspunktet (ååMMdd.TTmm), så det øker for hver opplasting til TestFlight fra Xcode.
set -eu
cd "$(dirname "$0")"
v=$(grep -m1 -oE '^## \[[0-9]+\.[0-9]+\.[0-9]+\]' ../../CHANGELOG.md | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' || true)
if [ -z "$v" ]; then
  echo "Fant ingen «## [x.y.z]» øverst i CHANGELOG.md. Versjonen blir 0.0.0." >&2
  exit 0
fi
b=$(TZ=Europe/Oslo date +%y%m%d.%H%M)
printf '// Lokal, ignoreres av Git. Laget av versjon.sh fra CHANGELOG.md.\nMARKETING_VERSION = %s\nCURRENT_PROJECT_VERSION = %s\n' "$v" "$b" > Config/Versjon.xcconfig
echo "Versjon $v ($b)"
