#!/usr/bin/env bash
# Lager programikonene (icns, ico, png) fra ikon-<app>-1024.png (merket på den felles hvite flisen, med runde hjørner som
# passer Mac og Windows). Lag dem først: node docs/produkter/logo/lag-hvite-ikoner.mjs kontor
# (det skriptet lager også src-tauri/icons/ med Pillow; dette er reserven med Tauri)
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
  kilde="ikon-$app-1024.png"
  [ -f "$kilde" ] || { echo "Fant ikke $kilde" >&2; exit 1; }
  mkdir -p "$ut"
  npx -y @tauri-apps/cli@2 icon "$kilde" -o "$ut"
  # Android- og iOS-ikonene trengs ikke for skrivebordet.
  rm -rf "$ut/android" "$ut/ios"
done
