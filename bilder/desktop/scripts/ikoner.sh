#!/usr/bin/env bash
# Lager programikonene til Skjold Bilder for Mac (icns, ico og png i src-tauri/icons/) fra ikon-1024.png.
# ikon-1024.png er appikonet (bilder/app/assets/icon.png (fra bilder/merke)) med runde hjørner som passer Mac, samme form som kontor/merke/skjold-*-1024.png.
# Lag den på nytt fra appikonet med: bash scripts/ikoner.sh --fra-appen   (trenger Python med Pillow)
#   bash scripts/ikoner.sh
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" = "--fra-appen" ]; then
  python3 - ../app/assets/icon.png ikon-1024.png <<'PY'
import sys
from PIL import Image, ImageDraw
inn, ut = sys.argv[1], sys.argv[2]
bilde = Image.open(inn).convert('RGBA').resize((1024, 1024))
S = 4
maske = Image.new('L', (1024 * S, 1024 * S), 0)
ImageDraw.Draw(maske).rounded_rectangle((0, 0, 1024 * S - 1, 1024 * S - 1), radius=230 * S, fill=255)
maske = maske.resize((1024, 1024), Image.LANCZOS)
ferdig = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
ferdig.paste(bilde, (0, 0), maske)
ferdig.save(ut, optimize=True)
PY
fi
npx -y @tauri-apps/cli@2 icon ikon-1024.png -o src-tauri/icons
# Android- og iOS-ikonene trengs ikke for Mac.
rm -rf src-tauri/icons/android src-tauri/icons/ios
