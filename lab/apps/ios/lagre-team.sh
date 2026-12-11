#!/bin/sh
# Lagrer Apple-Team-ID-en din i Config/Local.xcconfig (ignoreres av Git), så `xcodegen` ikke nullstiller signeringen.
#   ./lagre-team.sh             leser Team-ID-en fra FinansHub.xcodeproj etter at du har valgt Team i Xcode
#   ./lagre-team.sh ABCDE12345  bruker Team-ID-en du oppgir
set -eu
cd "$(dirname "$0")"

team="${1:-}"
if [ -z "$team" ] && [ -f FinansHub.xcodeproj/project.pbxproj ]; then
  team=$(grep -o 'DEVELOPMENT_TEAM = [A-Z0-9]\{10\};' FinansHub.xcodeproj/project.pbxproj | head -n 1 | cut -c20-29 || true)
fi

if ! printf '%s' "$team" | grep -Eq '^[A-Z0-9]{10}$'; then
  echo "Fant ingen Team-ID. Velg Team under Signing & Capabilities i Xcode og kjør på nytt," >&2
  echo "eller oppgi den selv: ./lagre-team.sh ABCDE12345 (developer.apple.com → Membership)." >&2
  exit 1
fi

printf '// Lokal, ignoreres av Git. Laget av lagre-team.sh.\nDEVELOPMENT_TEAM = %s\n' "$team" > Config/Local.xcconfig
echo "Lagret Team-ID $team i Config/Local.xcconfig. Kjør xcodegen, så er signeringen på plass."
