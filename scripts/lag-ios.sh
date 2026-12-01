#!/bin/bash
# Gjør en Skjold-app klar til Xcode på Macen: henter avhengigheter, lager iOS-prosjektet, setter team og et nytt
# byggnummer (år-måned-dag-time-minutt, alltid høyere enn forrige) og åpner prosjektet i Xcode.
#
#   bash scripts/lag-ios.sh <app>
#
# Apper: skjold, drive, bilder, media, musikk, dokument, regneark, presentasjon, skriv
#   (alle: bash scripts/lag-ios.sh alle   – lager prosjektene uten å åpne Xcode)
#
# Etterpå i Xcode: velg «Any iOS Device (arm64)» → Product → Archive → Distribute App → TestFlight & App Store.
# Team: TEAM_ID=<ditt team> bash scripts/lag-ios.sh drive (standard er teamet i media/apps/apple/project.yml).
set -euo pipefail
ROT=$(cd "$(dirname "$0")/.." && pwd)
TEAM_ID=${TEAM_ID:-23A28PYU2U}
BYGG=$(TZ=Europe/Oslo date +%y%m%d%H%M)
APNE=${APNE:-1}

[ "$(uname)" = Darwin ] || { echo "Kjøres på en Mac med Xcode."; exit 1; }
command -v xcodebuild >/dev/null || { echo "Installer Xcode fra App Store først."; exit 1; }
command -v node >/dev/null || { echo "Installer Node: brew install node"; exit 1; }
trenger() { command -v "$1" >/dev/null || { echo "Installer $1: brew install $2"; exit 1; }; }

apne() {   # åpne workspace hvis det finnes, ellers prosjektet
  local mappe=$1 ws
  ws=$(ls -d "$mappe"/*.xcworkspace 2>/dev/null | head -1 || true)
  [ -n "$ws" ] || ws=$(ls -d "$mappe"/*.xcodeproj 2>/dev/null | head -1)
  echo "✓ Klar: $ws (bygg $BYGG)"
  [ "$APNE" = 1 ] && open "$ws"
  return 0
}

expo() {   # expo <mappe> [KONTOR_APP]
  local mappe=$ROT/$1
  echo "== $1${2:+ ($2)}"
  cd "$mappe"
  npm ci
  # Kontor: én app per variant. Prosjektet lages på nytt for hver, så bygg én om gangen.
  KONTOR_APP=${2:-} APPLE_TEAM_ID=$TEAM_ID npx expo prebuild --platform ios --clean
  (cd ios && xcrun agvtool new-version -all "$BYGG" >/dev/null)
  apne "$mappe/ios"
}

lag() {
  case $1 in
    skjold)
      trenger xcodegen xcodegen
      echo "== Skjold-appen (med widgets og Apple Watch)"
      (cd "$ROT/skjold/ios" && sh lag_xcodeproj.sh "$TEAM_ID" "$BYGG")
      echo "✓ Klar: $ROT/skjold/ios/Skjold-App.xcodeproj (bygg $BYGG)"
      [ "$APNE" = 1 ] && open "$ROT/skjold/ios/Skjold-App.xcodeproj"; return 0 ;;
    drive) expo drive/app ;;
    bilder) expo bilder/app ;;
    dokument|regneark|presentasjon) expo kontor/app "$1" ;;
    media)
      trenger xcodegen xcodegen
      echo "== Skjold Media (iPhone, iPad, Apple TV og Mac)"
      cd "$ROT/media/apps/apple" && xcodegen
      xcrun agvtool new-version -all "$BYGG" >/dev/null || true
      apne "$ROT/media/apps/apple" ;;
    musikk)
      trenger pod cocoapods
      echo "== Skjold Musikk (med widget og Apple Watch)"
      cd "$ROT/musikk/app" && npm ci && (cd ios && pod install)
      [ -f scripts/sett-team.sh ] && APPLE_TEAM_ID=$TEAM_ID bash scripts/sett-team.sh || true
      (cd ios && xcrun agvtool new-version -all "$BYGG" >/dev/null)
      apne "$ROT/musikk/app/ios" ;;
    skriv)
      trenger pnpm pnpm
      echo "== Skjold Skriv"
      cd "$ROT/skriv" && pnpm install
      cd apps/mobile && pnpm run build:web && npx cap sync ios
      (cd ios/App && xcrun agvtool new-version -all "$BYGG" >/dev/null || true)
      apne "$ROT/skriv/apps/mobile/ios/App" ;;
    *) echo "Ukjent app: $1"; echo "Apper: skjold drive bilder media musikk dokument regneark presentasjon skriv"; exit 1 ;;
  esac
}

[ $# -ge 1 ] || { sed -n '2,12p' "$0"; exit 1; }
if [ "$1" = alle ]; then
  APNE=0
  for a in skjold drive bilder media musikk skriv; do (lag "$a") || echo "✗ $a feilet, se over"; done
  echo "Kontor-appene lages én om gangen: bash scripts/lag-ios.sh dokument (så regneark, så presentasjon)."
else
  lag "$1"
fi
