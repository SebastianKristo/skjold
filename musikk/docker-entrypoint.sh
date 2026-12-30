#!/bin/sh
# Starter Skjold Musikk, og Navidrome inne i samme container (ingen egen navidrome-container trengs).
#
# Først som root: gir mappene riktig eier, og starter seg selv på nytt som «node» under tini (PID 1), som rydder opp
# døde underprosesser og sender stoppsignalet hit. Da er skriptet en liten prosessvakt: starter Navidrome (og på nytt
# hvis den stopper) og kjører serveren. Stopper serveren, stoppes Navidrome pent, og containeren avslutter.
#
# Navidrome (NAVIDROME_INNEBYGD):
#   auto (standard)  start den innebygde når musikkmappa er montert på /music og NAVIDROME_URL er tom eller peker hit
#                    (127.0.0.1, localhost eller den gamle navidrome-containeren). En annen adresse = ekstern Navidrome.
#   true / false     alltid / aldri.
# Dataene ligger i /navidrome hvis den er montert (den gamle Navidrome-mappa kan monteres rett inn), ellers i
# /data/navidrome. NAVIDROME_UTE=true lar den svare på port 4533 utenfra (Skjold-enhetene og Subsonic-apper);
# ellers bare på 127.0.0.1 inne i containeren.
set -e

DATA="${KLANG_DATA_DIR:-/data}"
montert() { grep -q " $1 " /proc/self/mountinfo 2>/dev/null; }
logg() { echo "skjold-musikk: $*"; }
eier() { # gi mappa til node, men rør bare filene som har feil eier (raskt også med stort mellomlager)
  mkdir -p "$1"
  find "$1" \( ! -user node -o ! -group node \) -exec chown node:node {} + 2>/dev/null || chown -R node:node "$1"
}

# Andre runde (som node, se under): valget og mappene er alt gjort.
if [ "${SKJOLD_VAKT:-}" = 1 ]; then
  ND=1
else
# ---------- skal Navidrome kjøre her? ----------
ND=0
GAMMEL=0
case "${NAVIDROME_INNEBYGD:-auto}" in
  true|ja|1|on) ND=1 ;;
  false|nei|0|off) ND=0 ;;
  *)
    case "${NAVIDROME_URL:-}" in
      "") montert /music && ND=1 ;;
      http://127.0.0.1:4533*|http://localhost:4533*) ND=1 ;;
      http://navidrome:4533*)
        # Den gamle egne navidrome-containeren. Finnes den fortsatt, brukes den som før (aldri to Navidrome på samme
        # data). Er den borte, tar den innebygde over med de samme dataene.
        if getent hosts navidrome >/dev/null 2>&1; then
          logg "navidrome-containeren finnes fortsatt og brukes som før. Fjern den for å bruke den innebygde (se install/README.md)."
        else
          ND=1; GAMMEL=1
        fi ;;
    esac ;;
esac
if [ "$ND" = 1 ] && [ ! -x /usr/local/bin/navidrome ]; then logg "fant ikke Navidrome i imaget"; ND=0; fi

if [ "$ND" = 1 ]; then
  if montert /navidrome; then NDDATA=/navidrome; else NDDATA="$DATA/navidrome"; fi
  export ND_DATAFOLDER="${ND_DATAFOLDER:-$NDDATA}"
  export ND_CONFIGFILE="${ND_CONFIGFILE:-$ND_DATAFOLDER/navidrome.toml}"
  export ND_MUSICFOLDER="${ND_MUSICFOLDER:-/music}"
  export ND_PORT=4533
  case "${NAVIDROME_UTE:-false}" in true|ja|1|on) export ND_ADDRESS=0.0.0.0 ;; *) export ND_ADDRESS=127.0.0.1 ;; esac
  export ND_SCANSCHEDULE="${ND_SCANSCHEDULE:-1h}"
  # Spillelister fra Yubal (M3U i musikkmappa) leses inn av Navidrome. Gjør dem synlige for alle brukerne.
  export ND_AUTOIMPORTPLAYLISTS="${ND_AUTOIMPORTPLAYLISTS:-true}"
  export ND_DEFAULTPLAYLISTPUBLICVISIBILITY="${ND_DEFAULTPLAYLISTPUBLICVISIBILITY:-true}"
  export ND_LOGLEVEL="${ND_LOGLEVEL:-info}"
  # Admin-brukeren lages første gang (som før), så Skjold Musikk kan logge inn med en gang.
  export NAVIDROME_USER="${NAVIDROME_USER:-admin}"
  export NAVIDROME_PASSWORD="${NAVIDROME_PASSWORD:-${KLANG_PASSWORD:-}}"
  [ -n "${ND_DEVAUTOCREATEADMINPASSWORD:-}" ] || export ND_DEVAUTOCREATEADMINPASSWORD="$NAVIDROME_PASSWORD"
  # Kilden Skjold Musikk legger inn første gang.
  [ -n "${NAVIDROME_URL:-}" ] && [ "$GAMMEL" = 0 ] || export NAVIDROME_URL=http://127.0.0.1:4533
  # Kilder som allerede er lagret med den gamle adressen (http://navidrome:4533, også i klyngen), virker videre.
  if [ "$(id -u)" = 0 ] && ! grep -qE '^[^#]*[[:space:]]navidrome([[:space:]]|$)' /etc/hosts 2>/dev/null; then
    { echo "127.0.0.1 navidrome" >> /etc/hosts; } 2>/dev/null \
      || logg "kunne ikke legge navidrome i /etc/hosts. Bytt adressen til http://127.0.0.1:4533 i appen (Mediekilder)."
  fi
fi

# ---------- eiere ----------
if [ "$(id -u)" = 0 ]; then
  eier "$DATA"
  [ "$ND" = 1 ] && eier "$ND_DATAFOLDER"
  # tini og prosessvakten kjører også som node: da kan de sende stoppsignalet videre til Navidrome og serveren uten
  # ekstra rettigheter (root har ikke KILL med cap_drop ALL).
  [ "$ND" = 1 ] || exec su-exec node /sbin/tini -s -- "$@"
  export SKJOLD_VAKT=1
  exec su-exec node /sbin/tini -s -- "$0" "$@"
fi
[ "$ND" = 1 ] || exec /sbin/tini -s -- "$@"
export SKJOLD_VAKT=1
exec /sbin/tini -s -- "$0" "$@"
fi

[ -d "$ND_MUSICFOLDER" ] || logg "musikkmappa $ND_MUSICFOLDER finnes ikke. Monter musikken din der."
logg "starter Navidrome (data i $ND_DATAFOLDER, lytter på $ND_ADDRESS:4533)"

# ---------- kopi før ny Navidrome-versjon ----------
# En ny versjon flytter databasen til et nytt format som den gamle ikke kan lese. Ta en kopi først, mens ingen bruker den.
# Bare én kopi beholdes: den fra før den siste oppgraderingen. Merket skrives uansett, så en omstart aldri overskriver
# kopien med en database som alt er flyttet. Feiler kopien, starter Navidrome likevel, og loggen sier fra.
kopi_foer_oppgradering() {
  db="$ND_DATAFOLDER/navidrome.db"; merke="$ND_DATAFOLDER/.skjold-navidrome"; kopi="$ND_DATAFOLDER/navidrome-foer-oppgradering.db"
  ny=$("${NAVIDROME_BIN:-/usr/local/bin/navidrome}" --version 2>/dev/null | tail -n1 | cut -d' ' -f1)
  [ -n "$ny" ] || return 0
  gammel=$(cat "$merke" 2>/dev/null || true)
  [ "$ny" != "$gammel" ] || return 0
  if [ -f "$db" ]; then
    rm -f "$kopi.ny" "$kopi.ny-wal"
    if cp -p "$db" "$kopi.ny" && { [ ! -f "$db-wal" ] || cp -p "$db-wal" "$kopi.ny-wal"; }; then
      rm -f "$kopi" "$kopi-wal"
      mv "$kopi.ny" "$kopi"; [ ! -f "$kopi.ny-wal" ] || mv "$kopi.ny-wal" "$kopi-wal"
      logg "tok kopi av Navidrome-databasen før $ny (fra ${gammel:-ukjent versjon}): $kopi"
    else
      rm -f "$kopi.ny" "$kopi.ny-wal"
      logg "ADVARSEL: fikk ikke tatt kopi av Navidrome-databasen før $ny. Sjekk ledig plass."
    fi
  fi
  echo "$ny" > "$merke" || true
}
kopi_foer_oppgradering || true

# ---------- prosessvakt ----------
# Herfra skal ingen feil (f.eks. kill på en prosess som alt er borte) avslutte vakten før alt er stoppet pent.
set +e
# Navidrome i en egen løkke: starter den på nytt hvis den stopper, og stopper den pent når løkka får TERM.
(
  p=""
  trap 'stopp=1; if [ -n "$p" ]; then kill -TERM "$p" 2>/dev/null; wait "$p" 2>/dev/null; fi; exit 0' TERM INT
  stopp=0
  while [ "$stopp" = 0 ]; do
    /usr/local/bin/navidrome &
    p=$!
    wait "$p" || true
    p=""
    [ "$stopp" = 0 ] || break
    logg "Navidrome stoppet. Starter den igjen om 5 sekunder."
    sleep 5
  done
) &
VAKT=$!

"$@" &
APP=$!
STOPP=0
trap 'STOPP=1; kill -TERM "$APP" 2>/dev/null || true' TERM INT
KODE=0
wait "$APP" || KODE=$?
# wait avbrytes av signalet; vent til serveren faktisk har stoppet.
while kill -0 "$APP" 2>/dev/null; do KODE=0; wait "$APP" || KODE=$?; done
# Stoppet med vilje (docker stop): ikke meld det som en feil.
if [ "$STOPP" = 1 ] && [ "$KODE" -ge 128 ]; then KODE=0; fi
logg "serveren stoppet (kode $KODE). Stopper Navidrome."
kill -TERM "$VAKT" 2>/dev/null || true
wait "$VAKT" 2>/dev/null || true
exit "$KODE"
