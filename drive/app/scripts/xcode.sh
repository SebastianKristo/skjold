#!/usr/bin/env bash
# Skjold Drive i Xcode (iPhone og iPad). Kjøres på en Mac fra drive/app:
#   ./scripts/xcode.sh
# Lager iOS-prosjektet med Expo (ios/ lages på nytt hver gang), installerer CocoaPods og åpner Xcode.
set -euo pipefail

cd "$(dirname "$0")/.."

feil() { printf '\n\033[31m%s\033[0m\n' "$1" >&2; exit 1; }
info() { printf '\033[1m→ %s\033[0m\n' "$1"; }

[ "$(uname)" = "Darwin" ] || feil "Dette skriptet må kjøres på en Mac. Xcode finnes bare for macOS."

# ---- Sjekk verktøyene ----
if ! command -v node >/dev/null 2>&1; then
  feil "Node.js mangler. Installer Node 22 fra https://nodejs.org (velg LTS), eller med Homebrew: brew install node@22"
fi
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 20 ] || feil "Node $NODE_MAJOR er for gammel. Installer Node 22 fra https://nodejs.org."

if ! command -v xcodebuild >/dev/null 2>&1 || ! xcodebuild -version >/dev/null 2>&1; then
  feil "Xcode mangler. Installer Xcode fra App Store, åpne det én gang og godta lisensen. Kjør så: sudo xcode-select -s /Applications/Xcode.app"
fi

if ! command -v pod >/dev/null 2>&1; then
  feil "CocoaPods mangler. Installer med Homebrew: brew install cocoapods (eller: sudo gem install cocoapods)"
fi

info "Node $(node -v), $(xcodebuild -version | head -1), CocoaPods $(pod --version)"

# ---- Bygg prosjektet ----
info "Installerer pakkene (npm ci)"
npm ci --no-audit --no-fund

info "Lager iOS-prosjektet (expo prebuild)"
npx expo prebuild -p ios --clean --no-install

info "Installerer CocoaPods"
(cd ios && pod install)

WS=$(ls -d ios/*.xcworkspace 2>/dev/null | head -1)
[ -n "$WS" ] || feil "Fant ikke ios/*.xcworkspace. Se feilene over."

cat <<'TEKST'

Signering (første gang):
  1. Velg prosjektet «SkjoldDrive» til venstre i Xcode, og målet «SkjoldDrive».
  2. Åpne Signing & Capabilities. Teamet er satt til Skjold Lab (23A28PYU2U) i app.config.ts.
     Bygger du med din egen Apple-konto, velger du ditt eget Team her.
  3. Er bundle-ID-en (no.kristo.skjold.drive) tatt, endrer du den der, f.eks. til no.dittnavn.drive.
     Vil du beholde den neste gang, endrer du BUNDLE_ID i app.config.ts.
  4. Velg iPhonen din (eller en simulator) øverst, og trykk ▶.

Appen kobler til serveren din, f.eks. http://192.168.1.20:8484.
TEKST

info "Åpner $WS"
open "$WS"
