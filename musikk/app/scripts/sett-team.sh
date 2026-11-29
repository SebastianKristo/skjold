#!/usr/bin/env bash
# Setter Apple-teamet (signering) på alle målene i Xcode-prosjektet: appen, widgeten og Apple Watch-appen.
# Kjøres av Xcode-kommandoen etter «pod install», så du slipper å velge Team for hånd etter hver oppdatering.
#
# Teamet finnes slik (første som gir svar):
#   1. APPLE_TEAM_ID i miljøet
#   2. ~/.skjold-team (lagres første gang)
#   3. utviklersertifikatet ditt i nøkkelringen («Apple Development: …», feltet OU)
#   4. spør deg (developer.apple.com → Account → Membership details → Team ID)
set -euo pipefail

PBX="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/ios/SkjoldKlang.xcodeproj/project.pbxproj"
SAVED="$HOME/.skjold-team"
valid() { [[ "${1:-}" =~ ^[A-Z0-9]{10}$ ]]; }

team="${APPLE_TEAM_ID:-}"
valid "$team" || team="$(cat "$SAVED" 2>/dev/null || true)"
if ! valid "$team"; then
  team="$(security find-certificate -a -c "Apple Development" -p 2>/dev/null \
    | openssl x509 -noout -subject 2>/dev/null \
    | sed -n 's/.*OU *= *\([A-Z0-9]\{10\}\).*/\1/p' | head -1 || true)"
fi
if ! valid "$team" && [ -t 0 ]; then
  read -rp "Apple Team ID (10 tegn, developer.apple.com → Membership details): " team
  team="$(echo "$team" | tr '[:lower:]' '[:upper:]' | tr -d ' ')"
fi
valid "$team" || { echo "Fant ikke Team ID – velg Team i Xcode for hånd denne gangen." >&2; exit 0; }
echo "$team" > "$SAVED"

# Fjern gamle verdier og sett teamet i alle byggeoppsettene (Debug og Release for hvert mål).
perl -0pi -e 's/^\s*DEVELOPMENT_TEAM = [^;]*;\n//mg; s/(buildSettings = \{\n)/$1\t\t\t\tDEVELOPMENT_TEAM = '"$team"';\n/g' "$PBX"
echo "✓ Team $team satt på appen, widgeten og Apple Watch-appen."
