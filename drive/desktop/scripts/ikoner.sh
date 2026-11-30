#!/usr/bin/env bash
# Lager alle ikonene til programmet (icns, ico, png) fra logoen i drive/merke/.
#   skjold-drive-1024.png           → programikonet (Dock, Start-menyen, systemstatusfeltet på Windows og Linux)
#   skjold-drive-ikon-flat-mork.svg → menylinje-ikonet på Mac (malbilde: macOS farger det selv i lys og mørk modus)
set -euo pipefail
cd "$(dirname "$0")/.."
kilde=../merke/skjold-drive-1024.png
meny=../merke/skjold-drive-ikon-flat-mork.svg
for f in "$kilde" "$meny"; do
  if [ ! -f "$f" ]; then
    echo "Fant ikke $f. Lag logoen først: node drive/merke/lag-merke.mjs" >&2
    exit 1
  fi
done
npx -y @tauri-apps/cli@2 icon "$kilde" -o src-tauri/icons
# Android- og iOS-ikonene trengs ikke for skrivebordet.
rm -rf src-tauri/icons/android src-tauri/icons/ios
# Menylinjen på Mac: 22 pt, altså 44 px for Retina.
tmp=$(mktemp -d)
npx -y @tauri-apps/cli@2 icon "$meny" -o "$tmp" -p 44
mv "$tmp/44x44.png" src-tauri/icons/meny-mal.png
rm -rf "$tmp"
