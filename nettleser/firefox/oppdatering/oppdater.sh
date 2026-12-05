#!/bin/sh
# Skjold Bifrost: bytter ut appen med en ny versjon (Mac og Linux). Kjøres av skjold.cfg, ikke for hånd.
#
#   oppdater.sh forbered-mac   <arkiv.dmg>    <gammel .app> <ny .app>
#   oppdater.sh forbered-linux <arkiv.tar.gz> <gammel mappe> <ny mappe>
#   oppdater.sh bytt mac|linux <pid> <gammel> <ny>
#
# «forbered» kjøres mens nettleseren er åpen. Den pakker ut den nye versjonen ved siden av den gamle og sjekker
# den. Feiler noe, ryddes den nye bort, og den gamle står urørt. Nettleseren viser feilen.
# «bytt» kjøres løsrevet. Den venter til nettleseren har avsluttet, bytter mappene og starter den nye.
# Feiler byttet, legges den gamle tilbake.
#
# Profilen ligger utenfor appen (Profile= i application.ini, egen mappe adskilt fra Firefox). Den røres ikke.
# Den nye versjonen må ha samme Profile= som den gamle, ellers ville nettleseren startet med en tom profil.
set -eu

feil() { printf 'Feil: %s\n' "$*" >&2; exit 1; }

# profil <application.ini>: verdien av Profile= (tom hvis den mangler)
profil() { sed -n 's/^Profile=//p' "$1" 2>/dev/null | head -n1 | tr -d '\r'; }

sjekk_profil() { # sjekk_profil <gammel application.ini> <ny application.ini>
  [ -f "$2" ] || feil "den nye versjonen mangler application.ini"
  ny_profil="$(profil "$2")"
  [ -n "$ny_profil" ] || feil "den nye versjonen har ingen egen profilmappe (Profile=)"
  gammel_profil="$(profil "$1")"
  if [ -n "$gammel_profil" ] && [ "$gammel_profil" != "$ny_profil" ]; then
    feil "den nye versjonen bruker en annen profilmappe ($ny_profil, ikke $gammel_profil)"
  fi
}

forbered_mac() {
  arkiv="$1" gammel="$2" ny="$3"
  [ -f "$arkiv" ] || feil "finner ikke $arkiv"
  mnt="$(mktemp -d "${TMPDIR:-/tmp}/skjold-mnt.XXXXXX")"
  rm -rf "$ny"
  hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$mnt" "$arkiv" >/dev/null || feil "kunne ikke åpne .dmg-en"
  kilde="$(find "$mnt" -maxdepth 1 -name '*.app' | head -n1)"
  if [ -z "$kilde" ]; then
    hdiutil detach "$mnt" >/dev/null 2>&1 || true
    feil "fant ingen app i .dmg-en"
  fi
  if ! ditto "$kilde" "$ny"; then
    hdiutil detach "$mnt" >/dev/null 2>&1 || true
    rm -rf "$ny"
    feil "kunne ikke kopiere den nye appen"
  fi
  hdiutil detach "$mnt" >/dev/null 2>&1 || hdiutil detach -force "$mnt" >/dev/null 2>&1 || true
  rmdir "$mnt" 2>/dev/null || true
  xattr -dr com.apple.quarantine "$ny" 2>/dev/null || true
  if ! codesign --verify --deep "$ny" 2>/dev/null; then rm -rf "$ny"; feil "signaturen på den nye appen stemmer ikke"; fi
  if ! ( sjekk_profil "$gammel/Contents/Resources/application.ini" "$ny/Contents/Resources/application.ini" ); then
    rm -rf "$ny"; exit 1
  fi
}

forbered_linux() {
  arkiv="$1" gammel="$2" ny="$3"
  [ -f "$arkiv" ] || feil "finner ikke $arkiv"
  tmp="$ny.utpakking"
  rm -rf "$ny" "$tmp"
  mkdir -p "$tmp"
  if ! tar -xzf "$arkiv" -C "$tmp"; then rm -rf "$tmp"; feil "kunne ikke pakke ut arkivet"; fi
  if [ ! -x "$tmp/skjold-nettleser/firefox/firefox" ]; then rm -rf "$tmp"; feil "arkivet har ikke skjold-nettleser/firefox/firefox"; fi
  mv "$tmp/skjold-nettleser" "$ny"
  rm -rf "$tmp"
  if ! ( sjekk_profil "$gammel/firefox/application.ini" "$ny/firefox/application.ini" ); then
    rm -rf "$ny"; exit 1
  fi
}

bytt() {
  system="$1" pid="$2" gammel="$3" ny="$4"
  [ -d "$ny" ] || feil "finner ikke den nye versjonen ($ny)"
  # Vent til nettleseren har avsluttet (høyst ett døgn).
  n=0
  while kill -0 "$pid" 2>/dev/null; do
    n=$((n + 1))
    if [ "$n" -gt 86400 ]; then rm -rf "$ny"; feil "nettleseren ble ikke avsluttet"; fi
    sleep 1
  done
  sleep 1
  reserve="$gammel.gammel"
  rm -rf "$reserve"
  mv "$gammel" "$reserve" || { rm -rf "$ny"; feil "kunne ikke flytte den gamle versjonen"; }
  if ! mv "$ny" "$gammel"; then
    mv "$reserve" "$gammel"
    rm -rf "$ny"
    feil "kunne ikke legge inn den nye versjonen. Den gamle er lagt tilbake."
  fi
  rm -rf "$reserve"
  case "$system" in
    mac) open "$gammel" ;;
    linux) nohup "$gammel/skjold-nettleser" >/dev/null 2>&1 & ;;
  esac
}

steg="${1:-}"
[ $# -gt 0 ] && shift
case "$steg" in
  forbered-mac) [ $# -eq 3 ] || feil "trenger 3 argumenter"; forbered_mac "$@" ;;
  forbered-linux) [ $# -eq 3 ] || feil "trenger 3 argumenter"; forbered_linux "$@" ;;
  bytt) [ $# -eq 4 ] || feil "trenger 4 argumenter"; bytt "$@" ;;
  *) sed -n '4,6p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2 ;;
esac
