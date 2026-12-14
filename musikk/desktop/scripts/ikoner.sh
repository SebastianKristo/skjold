#!/usr/bin/env bash
# Lager programikonene til Skjold Musikk for Mac (icns, ico og png i src-tauri/icons/) fra ikon-1024.png.
# ikon-1024.png er appikonet med runde hjørner: merket på den felles hvite flisen. Det lages av
# docs/produkter/logo/lag-hvite-ikoner.mjs, som også lager src-tauri/icons/ (med Pillow). Dette skriptet er reserven med Tauri.
#   bash scripts/ikoner.sh
set -euo pipefail
cd "$(dirname "$0")/.."
npx -y @tauri-apps/cli@2 icon ikon-1024.png -o src-tauri/icons
# Android- og iOS-ikonene trengs ikke for Mac.
rm -rf src-tauri/icons/android src-tauri/icons/ios
