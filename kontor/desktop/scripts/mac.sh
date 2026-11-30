#!/usr/bin/env bash
# Bygger Skjold Dokument, Regneark, Presentasjon eller Kontor for Mac på denne maskinen. Kjøres fra kontor/desktop:
#   ./scripts/mac.sh dokument
#   ./scripts/mac.sh regneark
#   ./scripts/mac.sh presentasjon
#   ./scripts/mac.sh kontor            (den samlede Skjold Kontor)
#   ./scripts/mac.sh dokument --universal   (Apple Silicon og Intel i samme program)
#
# Programmet blir usignert, med mindre APPLE_SIGNING_IDENTITY (og for notarisering APPLE_ID, APPLE_PASSWORD og
# APPLE_TEAM_ID) er satt i miljøet. Usignert åpnes det første gang med høyreklikk › Åpne › Åpne.
set -euo pipefail

cd "$(dirname "$0")/.."

feil() { printf '\n\033[31m%s\033[0m\n' "$1" >&2; exit 1; }
info() { printf '\033[1m→ %s\033[0m\n' "$1"; }

APP="${1:-}"
case "$APP" in
  dokument)     NAVN="Skjold Dokument";     OPPSETT=(--config src-tauri/tauri.dokument.conf.json) ;;
  regneark)     NAVN="Skjold Regneark";     OPPSETT=(--config src-tauri/tauri.regneark.conf.json) ;;
  presentasjon) NAVN="Skjold Presentasjon"; OPPSETT=(--config src-tauri/tauri.presentasjon.conf.json) ;;
  kontor)       NAVN="Skjold Kontor";       OPPSETT=() ;;
  *)
    echo "Bruk: ./scripts/mac.sh <dokument|regneark|presentasjon|kontor> [--universal]" >&2
    exit 2
    ;;
esac

[ "$(uname)" = "Darwin" ] || feil "Dette skriptet bygger Mac-programmet og må kjøres på en Mac."
command -v node >/dev/null 2>&1 || feil "Node.js mangler. Installer Node 22 fra https://nodejs.org, eller: brew install node@22"
command -v cargo >/dev/null 2>&1 || feil "Rust mangler. Installer med: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
xcode-select -p >/dev/null 2>&1 || feil "Kommandolinjeverktøyene til Xcode mangler. Kjør: xcode-select --install"

MAAL=()
UT=target/release/bundle
if [ "${2:-}" = "--universal" ]; then
  rustup target add aarch64-apple-darwin x86_64-apple-darwin
  MAAL=(--target universal-apple-darwin)
  UT=target/universal-apple-darwin/release/bundle
fi

info "Bygger $NAVN for Mac"
npm ci --no-audit --no-fund
# Ikonene finnes i src-tauri/icons/; lag dem på nytt med: bash scripts/ikoner.sh $APP
npx tauri build ${OPPSETT[@]+"${OPPSETT[@]}"} ${MAAL[@]+"${MAAL[@]}"} --bundles app,dmg

APPFIL="$UT/macos/$NAVN.app"
DMG=$(ls -t "$UT"/dmg/"$NAVN"_*.dmg 2>/dev/null | head -1 || true)
cat <<TEKST

Ferdig.
  Programmet:  $(pwd)/$APPFIL
  Diskbildet:  $(pwd)/${DMG:-$UT/dmg/ (fant ingen .dmg)}

Dra «$NAVN» til Programmer (eller åpne .dmg-en). Usignert: høyreklikk › Åpne › Åpne første gang.
TEKST
open -R "$APPFIL" 2>/dev/null || true
