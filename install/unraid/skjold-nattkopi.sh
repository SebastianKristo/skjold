#!/bin/bash
# Skjold Nattkopi for Unraid: databasekopier og lokal kopi av alt unntatt filmene og seriene i Skjold Media.
# (Het «skjold-backup» før.)
# Legg inn med pluginen «User Scripts» og kjør daglig, f.eks. Custom «15 3 * * *» (03:15).
#
# 1. Hver natt lages konsistente kopier av alle databasene i appdata/skjold/hytte, appdata/skjold-bilder/hytte,
#    appdata/skjold-drive/hytte, appdata/skjold-glimt/hytte, appdata/skjold-torden/hytte, appdata/skjold-huske/hytte og appdata/skjold-dokumenter/hytte. Skjold Backup på hytta henter appdata-mappene,
#    musikken, bildene og Drive-filene over Tailscale.
# 2. Lokal kopi: appdata-mappene, musikken, bildene og Drive-filene speiles til LOKAL (helst en annen disk eller en annen server).
#
# Kjører det samme skriptet som Docker-stackene: install/backup/skjold-nattkopi.sh i skjold-repoet.
# Innstillingene under kan også komme som miljøvariabler (det gamle skallet skjold-backup.sh bruker det).

LOKAL=${LOKAL-/mnt/user/backup/skjold}   # lokal kopi; la stå tom ("") for ingen lokal kopi
MUSIKK=${MUSIKK:-/mnt/user/media/musikk}  # musikken (samme som «Musikk» i skjold-musikk-malen)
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
  # Databasene ligger på det interne nettverket skjold-db (docs/SIKKERHET.md). Nattkopien trenger både det og skjold
  # (internett for apk), så den lages, kobles til skjold-db og startes. Uten skjold-db: som før.
  local id rc
  id=$(docker create --network skjold --env-file "$1" -e ENGANG=1 -e BACKUP_DAGER="$DAGER" -e TZ="${TZ:-Europe/Oslo}" \
    --security-opt no-new-privileges=true -v "$S:/skjold-nattkopi.sh:ro" "${@:2}" alpine:3.20 sh /skjold-nattkopi.sh) || return 1
  if docker network inspect skjold-db >/dev/null 2>&1; then docker network connect skjold-db "$id" || true; fi
  docker start -a "$id"; rc=$?
  docker rm -f "$id" >/dev/null 2>&1
  return $rc
}
TOM=$(mktemp); PG=$(mktemp); chmod 600 "$PG"; trap 'rm -f "$TOM" "$PG"' EXIT
# Postgres-tilgang som tjenesten faktisk bruker: DATABASE_URL i app-containeren (postgres://bruker:passord@vert:port/db).
# Faller tilbake på POSTGRES_PASSWORD i database-containeren. Passordet kan ha blitt endret etter at databasen ble laget.
pg_fra() {   # pg_fra <app-container> <db-container> <standard-bruker> <standard-db> <navn> → skriver $PG
  local url pw user db
  url=$(docker inspect "$1" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^DATABASE_URL=//p' | head -1)
  : > "$PG"
  if [[ "$url" =~ ^postgres(ql)?://([^:@/]+):([^@]*)@[^/]+/([^?]+) ]]; then
    user=${BASH_REMATCH[2]}; pw=${BASH_REMATCH[3]}; db=${BASH_REMATCH[4]}
    pw=$(printf '%b' "${pw//%/\\x}")   # %2F → / osv.
  else
    user=$3; db=$4
    pw=$(docker inspect "$2" --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | sed -n 's/^POSTGRES_PASSWORD=//p')
  fi
  [ -n "$pw" ] && printf 'PGHOST=%s\nPGUSER=%s\nPGDATABASE=%s\nBACKUP_PG_NAVN=%s\nPGPASSWORD=%s\n' "$2" "$user" "$db" "$5" "$pw" > "$PG"
  return 0
}
FEIL=0

echo "== Skjold (Musikk, Media, Stack, Navidrome, Lyrion)"
ARG=(-v "$APP/skjold:/data")
[ -d "$MUSIKK" ] && ARG+=(-v "$MUSIKK:/bibliotek/musikk:ro")
[ -n "$LOKAL" ] && mkdir -p "$LOKAL/skjold" && ARG+=(-v "$LOKAL/skjold:/lokal")
kjor "$TOM" "${ARG[@]}" || FEIL=1

if [ -d "$APP/skjold-bilder" ]; then
  echo "== Skjold Bilder"
  # Skjold Bilder er én container og tar databasekopien selv hver natt (03:00) i appdata/skjold-bilder/hytte/.
  # Bare det gamle oppsettet (DATABASE_URL mot skjold-bilder-db) kopieres herfra.
  : > "$PG"
  if docker inspect skjold-bilder --format '{{range .Config.Env}}{{println .}}{{end}}' 2>/dev/null | grep -q '^DATABASE_URL=.'; then
    pg_fra skjold-bilder skjold-bilder-db bilder bilder bilder
  fi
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

if [ -d "$APP/skjold-glimt" ]; then
  echo "== Skjold Glimt"
  ARG=(-v "$APP/skjold-glimt:/data")
  [ -n "$LOKAL" ] && mkdir -p "$LOKAL/glimt" && ARG+=(-v "$LOKAL/glimt:/lokal")
  kjor "$TOM" "${ARG[@]}" || FEIL=1
fi

if [ -d "$APP/skjold-torden" ]; then
  echo "== Skjold Torden"
  ARG=(-v "$APP/skjold-torden:/data")
  [ -n "$LOKAL" ] && mkdir -p "$LOKAL/torden" && ARG+=(-v "$LOKAL/torden:/lokal")
  kjor "$TOM" "${ARG[@]}" || FEIL=1
fi

if [ -d "$APP/skjold-huske" ]; then
  echo "== Skjold Huske"
  ARG=(-v "$APP/skjold-huske:/data")
  [ -n "$LOKAL" ] && mkdir -p "$LOKAL/huske" && ARG+=(-v "$LOKAL/huske:/lokal")
  kjor "$TOM" "${ARG[@]}" || FEIL=1
fi

if [ -d "$APP/skjold-dokumenter" ]; then
  echo "== Dokumenter (Skriv og Notat)"
  # Skjold Notat i én container (skjold-notat) lager databasekopien i hytte/ selv. Bare de gamle containerne
  # (skjold-notat-api og skjold-notat-db) trenger at nattkopien tar pg_dump.
  if docker inspect skjold-notat-db >/dev/null 2>&1; then pg_fra skjold-notat-api skjold-notat-db marg marg notat; else : > "$PG"; fi
  ARG=(-v "$APP/skjold-dokumenter:/data")
  [ -n "$LOKAL" ] && mkdir -p "$LOKAL/dokumenter" && ARG+=(-v "$LOKAL/dokumenter:/lokal")
  kjor "$PG" "${ARG[@]}" || FEIL=1
fi
exit $FEIL
