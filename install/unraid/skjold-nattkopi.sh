#!/bin/bash
# Skjold Nattkopi for Unraid: databasekopier og lokal kopi av alt unntatt filmene og seriene i Skjold Media.
# (Het «skjold-backup» før.)
# Legg inn med pluginen «User Scripts» og kjør daglig, f.eks. Custom «15 3 * * *» (03:15).
#
# 1. Hver natt lages konsistente kopier av alle databasene i appdata/skjold/hytte, appdata/skjold-bilder/hytte,
#    appdata/skjold-drive/hytte og appdata/skjold-dokumenter/hytte. Skjold Backup på hytta henter appdata-mappene,
#    musikken, bildene og Drive-filene over Tailscale.
# 2. Lokal kopi: appdata-mappene, musikken, bildene og Drive-filene speiles til LOKAL (helst en annen disk eller en annen server).
#
# Kjører det samme skriptet som Docker-stackene: install/backup/skjold-nattkopi.sh i skjold-repoet.
# Innstillingene under kan også komme som miljøvariabler (det gamle skallet skjold-backup.sh bruker det).

LOKAL=${LOKAL-/mnt/user/backup/skjold}   # lokal kopi; la stå tom ("") for ingen lokal kopi
MUSIKK=${MUSIKK:-/mnt/user/media/musikk}  # musikken (samme som i Navidrome-malen)
BILDER=${BILDER:-/mnt/user/bilder/skjold}  # bildene i Skjold Bilder (samme som i skjold-bilder-malen)
DRIVE=${DRIVE:-/mnt/user/drive}           # filene i Skjold Drive (samme som «Filer» i skjold-drive-malen)
APP=${APP:-/mnt/user/appdata}
DAGER=${DAGER:-14}                        # hvor mange dager databasekopiene beholdes

set -u
URL=https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/backup/skjold-nattkopi.sh
S="$APP/skjold/hytte/.skjold-nattkopi.sh"
mkdir -p "$APP/skjold/hytte"
curl -fsSL "$URL" -o "$S.ny" && mv "$S.ny" "$S"
[ -f "$S" ] || { echo "Fant ikke nattkopi-skriptet (ingen nett?)"; exit 1; }

kjor() {   # kjor <miljøfil> <docker-argumenter …>
  docker run --rm --network skjold --env-file "$1" -e ENGANG=1 -e BACKUP_DAGER="$DAGER" -e TZ="${TZ:-Europe/Oslo}" \
    -v "$S:/skjold-nattkopi.sh:ro" "${@:2}" alpine:3.20 sh /skjold-nattkopi.sh
}
TOM=$(mktemp); PG=$(mktemp); chmod 600 "$PG"; trap 'rm -f "$TOM" "$PG"' EXIT
FEIL=0

echo "== Skjold (Musikk, Media, Stack, Navidrome, Lyrion)"
ARG=(-v "$APP/skjold:/data")
[ -d "$MUSIKK" ] && ARG+=(-v "$MUSIKK:/bibliotek/musikk:ro")
[ -n "$LOKAL" ] && mkdir -p "$LOKAL/skjold" && ARG+=(-v "$LOKAL/skjold:/lokal")
kjor "$TOM" "${ARG[@]}" || FEIL=1

if [ -d "$APP/skjold-bilder" ]; then
  echo "== Skjold Bilder"
  PW=$(docker inspect skjold-bilder-db --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^POSTGRES_PASSWORD=//p')
  : > "$PG"
  [ -n "$PW" ] && printf 'PGHOST=skjold-bilder-db\nPGUSER=bilder\nPGDATABASE=bilder\nBACKUP_PG_NAVN=bilder\nPGPASSWORD=%s\n' "$PW" > "$PG"
  ARG=(-v "$APP/skjold-bilder:/data")
  [ -d "$BILDER" ] && ARG+=(-v "$BILDER:/bibliotek/bilder:ro")
  [ -n "$LOKAL" ] && mkdir -p "$LOKAL/bilder" && ARG+=(-v "$LOKAL/bilder:/lokal")
  kjor "$PG" "${ARG[@]}" || FEIL=1
fi

if [ -d "$APP/skjold-drive" ]; then
  echo "== Skjold Drive"
  ARG=(-v "$APP/skjold-drive:/data")
  [ -d "$DRIVE" ] && ARG+=(-v "$DRIVE:/bibliotek/drive:ro")
  [ -n "$LOKAL" ] && mkdir -p "$LOKAL/drive" && ARG+=(-v "$LOKAL/drive:/lokal")
  kjor "$TOM" "${ARG[@]}" || FEIL=1
fi

if [ -d "$APP/skjold-dokumenter" ]; then
  echo "== Dokumenter (Skriv og Notat)"
  PW=$(docker inspect skjold-notat-db --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^POSTGRES_PASSWORD=//p')
  : > "$PG"
  [ -n "$PW" ] && printf 'PGHOST=skjold-notat-db\nPGUSER=marg\nPGDATABASE=marg\nPGPASSWORD=%s\n' "$PW" > "$PG"
  ARG=(-v "$APP/skjold-dokumenter:/data")
  [ -n "$LOKAL" ] && mkdir -p "$LOKAL/dokumenter" && ARG+=(-v "$LOKAL/dokumenter:/lokal")
  kjor "$PG" "${ARG[@]}" || FEIL=1
fi
exit $FEIL
