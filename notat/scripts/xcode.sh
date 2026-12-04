#!/usr/bin/env bash
# Lager Xcode-prosjektet for Skjold Notat (iPhone, iPad og Mac med Apple-brikke) og åpner det i Xcode.
# Kjør på Mac-en fra rotmappa i repoet:  bash scripts/xcode.sh
# Krever Xcode, Node 22 og CocoaPods eller Swift Package Manager (Capacitor 7 bruker SPM).
# Mappa ios/ lages på nytt fra koden hver gang (den ligger ikke i git), så gjør endringer i src/ og kjør skriptet igjen.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "→ Installerer pakkene"
npm ci
echo "→ Bygger web-appen"
npm run build
if [ ! -d ios ]; then
  echo "→ Lager iOS-prosjektet"
  npx cap add ios
fi
echo "→ Navn, språk, lenken skjoldnotat://, tilgang til egen server og iOS 15"
python3 scripts/native-app.py ios
echo "→ Kopierer web-appen og tilleggene inn i prosjektet"
npx cap sync ios
echo "→ Appikoner"
npx capacitor-assets generate --ios --iconBackgroundColor '#0b0b0c'
python3 scripts/native-icons.py ios

cat <<'TXT'

Ferdig. Xcode åpnes nå. Slik kjører du appen:
  1. Velg målet «App» → Signing & Capabilities → Team: ditt Apple-team.
     Endre Bundle Identifier hvis Xcode sier at den er tatt (f.eks. no.dittnavn.notat).
  2. iPhone/iPad: koble til enheten (eller velg en simulator) og trykk ▶ (⌘R).
  3. Mac: velg «My Mac (Designed for iPad)» som mål og trykk ▶. Det virker på Mac med Apple-brikke.
     Den vanlige Mac-appen (med norsk meny og «Eksporter som PDF») er Electron: npm run dist:mac
TXT
open ios/App/App.xcworkspace 2>/dev/null || open ios/App/App.xcodeproj
