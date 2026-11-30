#!/usr/bin/env bash
# Lager alle ikonene til programmet (icns, ico, png) fra logoen i drive/merke/.
# Til logoen finnes, brukes plassholderen i src-tauri/icons/plassholder-1024.png.
set -euo pipefail
cd "$(dirname "$0")/.."
kilde=../merke/skjold-drive-ikon-1024.png
if [ ! -f "$kilde" ]; then
  echo "Fant ikke $kilde. Bruker plassholderen." >&2
  kilde=src-tauri/icons/plassholder-1024.png
fi
npx tauri icon "$kilde" -o src-tauri/icons
# Android- og iOS-ikonene trengs ikke for skrivebordet.
rm -rf src-tauri/icons/android src-tauri/icons/ios
