#!/usr/bin/env bash
# Lager programikonene (icns, ico, png) fra logoen i kontor/merke/ (SVG-en har runde hjørner som passer Mac og Windows).
set -euo pipefail
cd "$(dirname "$0")/.."
kilde=../merke/skjold-kontor-ikon.svg
[ -f "$kilde" ] || { echo "Fant ikke $kilde" >&2; exit 1; }
npx -y @tauri-apps/cli@2 icon "$kilde" -o src-tauri/icons
# Android- og iOS-ikonene trengs ikke for skrivebordet.
rm -rf src-tauri/icons/android src-tauri/icons/ios
