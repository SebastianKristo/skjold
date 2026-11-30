#!/usr/bin/env bash
# Sjekker en ferdig APK: at den er signert med nøkkelen fra .github/actions/android-signering, og hvilken
# applicationId og versionCode den har. Skriver resultatet i jobbsammendraget.
#
#   bash .github/android/sjekk-apk.sh SkjoldDrive.apk [forventet applicationId]
set -euo pipefail
APK="$1"; FORVENTET="${2:-}"
[ -f "$APK" ] || { echo "::error::Fant ikke $APK"; exit 1; }
BT=$(ls -d "${ANDROID_HOME:-$ANDROID_SDK_ROOT}"/build-tools/* | sort -V | tail -n1)

MERKE=$("$BT/aapt2" dump badging "$APK" | head -n1)
ID=$(sed -n "s/.* name='\([^']*\)'.*/\1/p" <<<"$MERKE")
KODE=$(sed -n "s/.*versionCode='\([^']*\)'.*/\1/p" <<<"$MERKE")
NAVN=$(sed -n "s/.*versionName='\([^']*\)'.*/\1/p" <<<"$MERKE")
# apksigner skriver «Signer #1 certificate SHA-256 digest: …», «V2 Signer: certificate …» eller «Signer (minSdkVersion=…) …» med
# signeringsskjema v3.1. Ta den første, uansett form, og skriv hele utdata hvis ingen ble funnet.
SIG=$("$BT/apksigner" verify --print-certs "$APK" 2>&1 || true)
FP=$(sed -n 's/^.*[Ss]igner.*certificate SHA-256 digest: *//p' <<<"$SIG" | head -n1 | tr -d ' :' | tr 'A-F' 'a-f')
[ -n "$FP" ] || { echo "::warning::Fant ikke sertifikatet i utdata fra apksigner:"; echo "$SIG"; }

echo "$(basename "$APK"): $ID $NAVN (versionCode $KODE), sertifikat $FP"
FEIL=0
if [ -n "${SKJOLD_SERTIFIKAT_SHA256:-}" ] && [ "$FP" != "$SKJOLD_SERTIFIKAT_SHA256" ]; then
  echo "::error::$(basename "$APK") er signert med feil nøkkel ($FP, ventet $SKJOLD_SERTIFIKAT_SHA256)."
  FEIL=1
fi
if [ -n "$FORVENTET" ] && [ "$ID" != "$FORVENTET" ]; then
  echo "::error::$(basename "$APK") har applicationId $ID, ventet $FORVENTET."
  FEIL=1
fi
if [ -n "${ANDROID_VERSION_CODE:-}" ] && [ "$KODE" != "$ANDROID_VERSION_CODE" ]; then
  echo "::error::$(basename "$APK") har versionCode $KODE, ventet $ANDROID_VERSION_CODE."
  FEIL=1
fi
echo "- **$(basename "$APK")**: \`$ID\` $NAVN, versionCode $KODE, sertifikat \`${FP:0:16}…\`" >> "$GITHUB_STEP_SUMMARY"
exit $FEIL
