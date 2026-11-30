#!/usr/bin/env bash
# Skjold Media på Android TV / Google TV uten Play-butikken (sideloading over ADB).
# Veiledning: media/docs/ANDROID-TV.md
#
#   tools/tv.sh koble 192.168.1.40          # koble til TV-en (tillat på TV-skjermen første gang)
#   tools/tv.sh par 192.168.1.40:37123 123456   # Android 11+: «Trådløs feilsøking» med paringskode
#   tools/tv.sh installer [SkjoldMediaTV.apk]   # uten fil: siste bygg fra GitHub (media-android-latest)
#   tools/tv.sh rydd                         # slå av reklame, anbefalinger og sporing (kan angres)
#   tools/tv.sh angre                        # slå alt på igjen
#   tools/tv.sh status                       # vis tilkobling, Skjold-versjon og hva som er slått av
#
# Alt «rydd» gjør, er `pm disable-user` for én bruker – ingenting slettes, og «angre» (eller en fabrikk-
# tilbakestilling) setter alt tilbake. Google TV-startskjermen slås bare av med --startskjerm, og bare når en
# annen startskjerm er installert, ellers står TV-en uten hjemskjerm.
set -euo pipefail

REPO="SebastianKristo/skjold"
PAKKE="no.kristo.skjold.media.tv"
# Den gamle pakken (før 30.11.2026). Den har en annen signeringsnøkkel og fjernes ved installering.
GAMMEL_PAKKE="no.skjold.tv"

# Pakker «rydd» slår av når de finnes. Navnene gjelder Chromecast med Google TV og de fleste Google TV-enheter;
# andre merker kan ha andre navn (se `adb shell pm list packages`).
RYDD=(
  com.google.android.tvrecommendations        # anbefalings- og reklamerader
  com.google.android.feedback                 # tilbakemeldinger og diagnostikk til Google
  com.google.android.apps.tv.dreamx           # «Ambient»-skjermsparer med forslag og reklame
  com.google.android.leanbacklauncher.recommendations
  com.google.android.partnersetup             # partner- og produsentoppsett
  com.google.android.marvin.talkback          # skjermleser (slå på igjen med «angre» om du trenger den)
)
# Valgfrie (--assistent): Google Assistent og stemmesøk
ASSISTENT=(com.google.android.katniss com.google.android.apps.tv.search)
# Valgfri (--startskjerm): Google TV-startskjermen – bare med en annen startskjerm installert
# (setupwraith – oppsettet – røres aldri: å slå det av kan slette det lagrede Wi-Fi-nettverket.)
STARTSKJERM=(com.google.android.apps.tv.launcherx)

feil() { echo "Feil: $*" >&2; exit 1; }
command -v adb >/dev/null || feil "adb mangler. Mac: brew install android-platform-tools · Linux: apt install adb · Windows: «SDK Platform-Tools» fra Google."

enhet() {
  local n; n=$(adb devices | awk 'NR>1 && $2=="device"' | wc -l | tr -d ' ')
  [ "$n" -ge 1 ] || feil "Ingen TV er koblet til. Kjør først: tools/tv.sh koble <TV-ens IP-adresse>"
}
finnes() { adb shell pm list packages "$1" 2>/dev/null | tr -d '\r' | grep -qx "package:$1"; }
av() { finnes "$1" && { adb shell pm disable-user --user 0 "$1" >/dev/null && echo "  av: $1"; } || true; }
paa() { finnes "$1" && { adb shell pm enable --user 0 "$1" >/dev/null 2>&1 && echo "  på: $1"; } || true; }

kommando="${1:-hjelp}"; shift || true
case "$kommando" in
  koble)
    ip="${1:-}"; [ -n "$ip" ] || feil "Bruk: tools/tv.sh koble <IP>[:port]"
    [[ "$ip" == *:* ]] || ip="$ip:5555"
    adb connect "$ip"
    echo "Godkjenn «Tillat USB-feilsøking?» på TV-en (huk av «Tillat alltid fra denne datamaskinen»), og kjør kommandoen igjen hvis den sa «unauthorized»."
    ;;
  par)
    [ $# -eq 2 ] || feil "Bruk: tools/tv.sh par <IP:paringsport> <paringskode>  (vises under Trådløs feilsøking → Par enhet med kode)"
    adb pair "$1" "$2"
    echo "Paret. Koble til med IP-adressen og porten som står øverst under «Trådløs feilsøking»: tools/tv.sh koble <IP:port>"
    ;;
  installer)
    enhet
    apk="${1:-}"
    if [ -z "$apk" ]; then
      command -v gh >/dev/null || feil "Oppgi APK-filen, eller installer GitHub CLI (gh) for å hente siste bygg."
      tmp=$(mktemp -d)
      gh release download media-android-latest --repo "$REPO" --pattern SkjoldMediaTV.apk --dir "$tmp" \
        || feil "Fant ikke SkjoldMediaTV.apk på utgivelsen media-android-latest."
      apk="$tmp/SkjoldMediaTV.apk"
    fi
    [ -f "$apk" ] || feil "Finner ikke $apk"
    if adb shell pm list packages 2>/dev/null | tr -d '\r' | grep -qx "package:$GAMMEL_PAKKE"; then
      echo "Fjerner den gamle utgaven ($GAMMEL_PAKKE). Du må logge inn på nytt på TV-en."
      adb uninstall "$GAMMEL_PAKKE" >/dev/null || true
    fi
    if ! adb install -r "$apk"; then
      echo "Installeringen feilet. Er appen signert med en annen nøkkel (INSTALL_FAILED_UPDATE_INCOMPATIBLE), avinstaller først:"
      echo "  adb uninstall $PAKKE   (sletter innloggingen på TV-en, ikke noe på serveren)"
      exit 1
    fi
    echo "Installert. Skjold Media ligger nå under Apper på TV-en."
    ;;
  rydd)
    enhet
    assistent=0; startskjerm=0
    for a in "$@"; do
      case "$a" in --assistent) assistent=1 ;; --startskjerm) startskjerm=1 ;; *) feil "Ukjent valg: $a" ;; esac
    done
    echo "Slår av reklame, anbefalinger og sporing:"
    for p in "${RYDD[@]}"; do av "$p"; done
    # Reklame-ID og bruks-/diagnostikkdata (samme som i innstillingene; endres tilbake med «angre»)
    adb shell settings put secure limit_ad_tracking 1 >/dev/null 2>&1 || true
    adb shell settings put global send_action_app_error 0 >/dev/null 2>&1 || true
    adb shell settings put global upload_apk_enable 0 >/dev/null 2>&1 || true
    if [ "$assistent" = 1 ]; then
      echo "Slår av Google Assistent og stemmesøk:"; for p in "${ASSISTENT[@]}"; do av "$p"; done
    fi
    if [ "$startskjerm" = 1 ]; then
      andre=$(adb shell cmd package query-activities -a android.intent.action.MAIN -c android.intent.category.HOME 2>/dev/null \
        | tr -d '\r' | grep -o 'packageName=[^ ]*' | cut -d= -f2 | sort -u | grep -v -e launcherx -e setupwraith -e '^android$' || true)
      if [ -z "$andre" ]; then
        echo "Hopper over startskjermen: ingen annen startskjerm er installert (TV-en ville stått uten hjemskjerm)."
      else
        echo "Slår av Google TV-startskjermen (annen startskjerm funnet: $(echo $andre | tr '\n' ' ')):"
        for p in "${STARTSKJERM[@]}"; do av "$p"; done
      fi
    fi
    echo "Ferdig. Start TV-en på nytt (tools/tv.sh omstart) for at alt skal tre i kraft. Alt kan angres med: tools/tv.sh angre"
    ;;
  angre)
    enhet
    echo "Slår på igjen:"
    for p in "${RYDD[@]}" "${ASSISTENT[@]}" "${STARTSKJERM[@]}"; do paa "$p"; done
    adb shell settings put secure limit_ad_tracking 0 >/dev/null 2>&1 || true
    echo "Ferdig. Start TV-en på nytt: tools/tv.sh omstart"
    ;;
  omstart)
    enhet; adb reboot
    ;;
  status)
    adb devices -l
    if adb get-state >/dev/null 2>&1; then
      echo "Skjold Media: $(adb shell dumpsys package $PAKKE 2>/dev/null | tr -d '\r' | grep -m1 versionName | xargs || echo 'ikke installert')"
      echo "Slått av:"; adb shell pm list packages -d 2>/dev/null | tr -d '\r' | sed 's/^package:/  /'
    fi
    ;;
  *)
    sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
    ;;
esac
