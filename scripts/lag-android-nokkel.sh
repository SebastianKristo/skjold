#!/usr/bin/env bash
# Lager den felles signeringsnøkkelen for alle Skjold-appene på Android, og forteller hvilke GitHub Secrets du skal
# legge inn. Kjøres én gang, på din egen Mac (trenger keytool fra Java: brew install openjdk).
#
#   bash scripts/lag-android-nokkel.sh            # nøkkelen havner i ~/Skjold-nokler/skjold-android.jks
#   bash scripts/lag-android-nokkel.sh ~/et/annet/sted
#
# Nøkkelen skal ALDRI inn i repoet. Ta vare på fila og passordet (for eksempel i passordbehandleren): mister du dem,
# kan ingen nye bygg installeres over de gamle, og alle må avinstallere appene én gang.
set -euo pipefail

MAPPE="${1:-$HOME/Skjold-nokler}"
FIL="$MAPPE/skjold-android.jks"
ALIAS="skjold"

feil() { echo "Feil: $*" >&2; exit 1; }
command -v keytool >/dev/null || feil "keytool mangler. Installer Java: brew install openjdk (og følg instruksen om PATH)."

# Ikke inne i et git-repo: da kan nøkkelen havne i en commit.
mkdir -p "$MAPPE"
if git -C "$MAPPE" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  feil "$MAPPE ligger i et git-repo. Velg en mappe utenfor repoet, for eksempel ~/Skjold-nokler."
fi
[ -e "$FIL" ] && feil "$FIL finnes allerede. Bruk den du har (se nederst for hemmelighetene), eller flytt den først."

echo "Lager signeringsnøkkelen for Skjold-appene på Android."
echo "Velg et sterkt passord (minst 12 tegn). Det vises ikke mens du skriver."
while true; do
  read -r -s -p "Passord: " PASSORD; echo
  read -r -s -p "Gjenta passordet: " IGJEN; echo
  [ "$PASSORD" = "$IGJEN" ] || { echo "Passordene er ulike. Prøv igjen."; continue; }
  [ ${#PASSORD} -ge 12 ] || { echo "Passordet må ha minst 12 tegn."; continue; }
  break
done
unset IGJEN

# PKCS12 har ett passord for både fila og nøkkelen. Gyldig i 30 år (Android sjekker ikke utløpet ved oppdatering,
# men en lang gyldighet er vanlig). Passordet sendes via miljøet, så det ikke synes i prosesslisten.
umask 077
SKJOLD_PW="$PASSORD" keytool -genkeypair -v \
  -keystore "$FIL" -storetype PKCS12 \
  -storepass:env SKJOLD_PW -keypass:env SKJOLD_PW \
  -alias "$ALIAS" -keyalg RSA -keysize 4096 -validity 10950 \
  -dname "CN=Skjold Lab, O=Skjold Lab, C=NO" >/dev/null 2>&1 || feil "keytool klarte ikke å lage nøkkelen."
chmod 600 "$FIL"

FP=$(SKJOLD_PW="$PASSORD" keytool -list -v -keystore "$FIL" -storepass:env SKJOLD_PW -alias "$ALIAS" | sed -n 's/^[[:space:]]*SHA256:[[:space:]]*//p' | head -n1)

KOPIERT=0
if command -v pbcopy >/dev/null; then
  base64 < "$FIL" | tr -d '\n' | pbcopy && KOPIERT=1
fi

cat <<TEKST

Ferdig: $FIL
Sertifikat (SHA-256): $FP

Legg inn fire hemmeligheter i GitHub: repoet skjold → Settings → Secrets and variables → Actions → New repository secret

  ANDROID_KEYSTORE_BASE64   $( [ $KOPIERT = 1 ] && echo "ligger på utklippstavla nå – lim inn (⌘V)" || echo "kjør: base64 < \"$FIL\" | tr -d '\\n'  og lim inn svaret")
  ANDROID_KEYSTORE_PASSORD  passordet du nettopp valgte
  ANDROID_KEY_ALIAS         $ALIAS
  ANDROID_KEY_PASSORD       samme passord (PKCS12 har ett passord)

Med GitHub CLI i stedet (fra en mappe i skjold-repoet):
  base64 < "$FIL" | tr -d '\n' | gh secret set ANDROID_KEYSTORE_BASE64
  gh secret set ANDROID_KEYSTORE_PASSORD      # lim inn passordet
  gh secret set ANDROID_KEY_ALIAS --body $ALIAS
  gh secret set ANDROID_KEY_PASSORD           # samme passord

Deretter: kjør arbeidsflytene for Android-appene på nytt (Actions → f.eks. «Drive – app» → Run workflow).
Alle appene signeres da med denne nøkkelen. Første gang må hver app avinstalleres én gang på telefonen,
fordi den gamle ble signert med en annen nøkkel (se docs/android.md).

Ta vare på $FIL og passordet. Nøkkelen skal aldri inn i repoet.
TEKST
unset PASSORD
