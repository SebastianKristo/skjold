#!/usr/bin/env bash
# Lager programikonene (icns, ico, png) fra logoene i kontor/merke/ (SVG-ene har runde hjørner som passer Mac og
# Windows). Skjold Kontor lages fra skjold-kontor-1024.png (node kontor/merke/lag-merke.mjs).
#   bash scripts/ikoner.sh                 alle fire
#   bash scripts/ikoner.sh dokument        bare ett (kontor, dokument, regneark eller presentasjon)
#
# Skjold Kontor havner i src-tauri/icons/, de andre i src-tauri/icons/<app>/ (som i tauri.<app>.conf.json).
set -euo pipefail
cd "$(dirname "$0")/.."
apper=("$@")
[ ${#apper[@]} -gt 0 ] || apper=(kontor dokument regneark presentasjon)
for app in "${apper[@]}"; do
  case "$app" in
    kontor) ut=src-tauri/icons ;;
    dokument|regneark|presentasjon) ut="src-tauri/icons/$app" ;;
    *) echo "Ukjent program «$app». Bruk kontor, dokument, regneark eller presentasjon." >&2; exit 2 ;;
  esac
  kilde="../merke/skjold-$app-ikon.svg"
  # Skjold Kontor-logoen har skygge og glans; PNG-en fra kontor/merke/lag-merke.mjs blir lik i alle størrelser.
  [ "$app" = kontor ] && kilde=../merke/skjold-kontor-1024.png
  [ -f "$kilde" ] || { echo "Fant ikke $kilde" >&2; exit 1; }
  mkdir -p "$ut"
  npx -y @tauri-apps/cli@2 icon "$kilde" -o "$ut"
  # Android- og iOS-ikonene trengs ikke for skrivebordet.
  rm -rf "$ut/android" "$ut/ios"
done
