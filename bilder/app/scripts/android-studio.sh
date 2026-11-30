#!/usr/bin/env bash
# Skjold Bilder for Android. Kjøres fra bilder/app:
#   ./scripts/android-studio.sh          → lager prosjektet og åpner det i Android Studio
#   ./scripts/android-studio.sh --apk    → bygger en APK for testing (./gradlew assembleDebug)
set -euo pipefail

cd "$(dirname "$0")/.."

feil() { printf '\n\033[31m%s\033[0m\n' "$1" >&2; exit 1; }
info() { printf '\033[1m→ %s\033[0m\n' "$1"; }

command -v node >/dev/null 2>&1 || feil "Node.js mangler. Installer Node 22 fra https://nodejs.org (velg LTS)."
command -v java >/dev/null 2>&1 || feil "Java mangler. Installer Android Studio (har Java med), eller JDK 17: https://adoptium.net"
if [ -z "${ANDROID_HOME:-}${ANDROID_SDK_ROOT:-}" ]; then
  printf 'Merk: ANDROID_HOME er ikke satt. Android Studio finner SDK-en selv. For --apk: sett ANDROID_HOME,\n'
  printf 'f.eks. export ANDROID_HOME="$HOME/Library/Android/sdk" (Mac) eller "$HOME/Android/Sdk" (Linux).\n'
fi

info "Installerer pakkene (npm ci)"
npm ci --no-audit --no-fund

info "Lager Android-prosjektet (expo prebuild)"
npx expo prebuild -p android --clean --no-install

if [ "${1:-}" = "--apk" ]; then
  info "Bygger APK (debug)"
  (cd android && ./gradlew assembleDebug)
  APK=android/app/build/outputs/apk/debug/app-debug.apk
  info "Ferdig: $APK"
  echo "Installer på telefonen med: adb install -r $APK"
  exit 0
fi

# Åpne i Android Studio.
if [ "$(uname)" = "Darwin" ] && [ -d "/Applications/Android Studio.app" ]; then
  open -a "Android Studio" android
elif command -v studio >/dev/null 2>&1; then
  studio android >/dev/null 2>&1 &
elif command -v studio.sh >/dev/null 2>&1; then
  studio.sh android >/dev/null 2>&1 &
else
  echo "Fant ikke Android Studio. Åpne mappen bilder/app/android i Android Studio selv,"
  echo "eller bygg en APK med: ./scripts/android-studio.sh --apk"
  exit 0
fi
info "Android Studio åpner android/. Velg telefonen eller en emulator øverst, og trykk ▶."
