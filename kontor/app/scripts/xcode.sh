#!/usr/bin/env bash
# Skjold Dokument, Skjold Regneark eller Skjold Presentasjon i Xcode (iPhone og iPad). Kjøres på en Mac fra kontor/app:
#   ./scripts/xcode.sh dokument
#   ./scripts/xcode.sh regneark
#   ./scripts/xcode.sh presentasjon
#   ./scripts/xcode.sh kontor          (den samlede Skjold Kontor)
#
# Lager iOS-prosjektet med Expo, installerer CocoaPods og åpner Xcode. Teamet leses fra APPLE_TEAM_ID
# (standard 23A28PYU2U, Skjold Lab):  APPLE_TEAM_ID=ABCDE12345 ./scripts/xcode.sh dokument
#
# Én app om gangen: Expo lager alltid prosjektet i ios/, så ios/ lages på nytt for appen du velger. Bytter du til en
# annen app, forsvinner prosjektet for den forrige (ingenting går tapt: alt kommer fra app.config.ts og koden).
# Valget skrives også til .kontor-app (ikke i git), fordi Xcode leser app.config.ts på nytt når den bygger, uten
# miljøvariablene fra terminalen. Også «npx expo start» bruker da samme app, til du kjører skriptet med en annen.
set -euo pipefail

cd "$(dirname "$0")/.."

feil() { printf '\n\033[31m%s\033[0m\n' "$1" >&2; exit 1; }
info() { printf '\033[1m→ %s\033[0m\n' "$1"; }

APP="${1:-}"
case "$APP" in
  dokument)     NAVN="Skjold Dokument";     BUNDLE="no.kristo.skjold.dokument" ;;
  regneark)     NAVN="Skjold Regneark";     BUNDLE="no.kristo.skjold.regneark" ;;
  presentasjon) NAVN="Skjold Presentasjon"; BUNDLE="no.kristo.skjold.presentasjon" ;;
  kontor)       NAVN="Skjold Kontor";       BUNDLE="no.kristo.skjold.kontor" ;;
  *)
    cat >&2 <<'BRUK'
Bruk: ./scripts/xcode.sh <app>

  dokument       Skjold Dokument      (no.kristo.skjold.dokument)
  regneark       Skjold Regneark      (no.kristo.skjold.regneark)
  presentasjon   Skjold Presentasjon  (no.kristo.skjold.presentasjon)
  kontor         Skjold Kontor        (no.kristo.skjold.kontor, alle tre i én app)
BRUK
    exit 2
    ;;
esac
PROSJEKT="${NAVN// /}"   # «Skjold Dokument» → SkjoldDokument (navnet Expo gir prosjektet)
export KONTOR_APP="$APP"
export APPLE_TEAM_ID="${APPLE_TEAM_ID:-23A28PYU2U}"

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

info "$NAVN ($BUNDLE), team $APPLE_TEAM_ID"
info "Node $(node -v), $(xcodebuild -version | head -1), CocoaPods $(pod --version)"

# ---- Bygg prosjektet ----
if [ -f .kontor-app ] && [ "$(cat .kontor-app)" != "$APP" ]; then
  info "ios/ var for «$(cat .kontor-app)». Lager det på nytt for «$APP»."
fi

info "Installerer pakkene (npm ci)"
npm ci --no-audit --no-fund

info "Lager iOS-prosjektet for $NAVN (expo prebuild)"
echo "$APP" > .kontor-app
npx expo prebuild -p ios --clean --no-install

info "Installerer CocoaPods"
(cd ios && pod install)

WS="ios/$PROSJEKT.xcworkspace"
[ -d "$WS" ] || WS=$(ls -d ios/*.xcworkspace 2>/dev/null | head -1)
[ -n "$WS" ] && [ -d "$WS" ] || feil "Fant ikke ios/*.xcworkspace. Se feilene over."

cat <<TEKST

$NAVN er klar i Xcode.

Kjør på iPhonen (første gang):
  1. Velg prosjektet «$PROSJEKT» til venstre, og målet «$PROSJEKT».
  2. Signing & Capabilities: «Automatically manage signing» på. Teamet er $APPLE_TEAM_ID.
     Bygger du med din egen Apple-konto, velger du ditt eget Team, og endrer bundle-ID-en ($BUNDLE)
     til noe eget, f.eks. no.dittnavn.${APP}.
  3. Velg iPhonen din (eller en simulator) øverst, og trykk ▶.

Last opp til TestFlight og App Store:
  1. Appen må finnes i App Store Connect med bundle-ID $BUNDLE (se kontor/app/README.md).
  2. Øk byggnummeret: målet «$PROSJEKT» → General → Build (f.eks. 2, 3 …). Versjonen står i app.config.ts.
  3. Velg «Any iOS Device (arm64)» øverst, og så Product → Archive.
  4. Organizer åpnes: velg arkivet → Distribute App → App Store Connect → Upload.
  5. Bygget dukker opp i TestFlight etter noen minutter.

Appen kobler til Skjold Drive, f.eks. http://192.168.1.20:8484. Skjold Kontor må være satt opp i Drive.
TEKST

info "Åpner $WS"
open "$WS"
