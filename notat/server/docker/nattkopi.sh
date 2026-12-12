#!/bin/bash
# notat-nattkopi: databasekopi av Skjold Notat til NOTAT_KOPI_MAPPE (standard /hytte, montert fra <data>/hytte).
#
# Containeren kjører den selv hver natt (NOTAT_KOPI_TID, standard 03:00) og to minutter etter start hvis det ikke
# finnes en kopi fra i dag. For hånd:  docker exec skjold-notat notat-nattkopi
#
# Fila heter notat-<dato>.sql.zst (vanlig pg_dump, zstd), som kopien skjold-nattkopi laget før. Skjold Backup henter
# den sammen med resten av data-mappa. Bare root i containeren kan lese den (0600).
# Gamle kopier (eldre enn NOTAT_KOPI_DAGER, standard 14) slettes bare når dagens kopi er laget.
# Gjenopprette:  zstd -dc notat-<dato>.sql.zst | docker exec -i skjold-notat psql -U marg marg   (se docs i skjold)
set -euo pipefail
UT=${NOTAT_KOPI_MAPPE:-/hytte}
DAGER=${NOTAT_KOPI_DAGER:-14}
URL=${DATABASE_URL:-postgresql://${POSTGRES_USER:-marg}@127.0.0.1:5432/${POSTGRES_DB:-marg}}
logg() { echo "$(date '+%F %T') [notat-nattkopi] $*"; }

[ -d "$UT" ] || { logg "FEIL: $UT finnes ikke (monter <data>/hytte dit)"; exit 1; }
umask 077
d=$(date +%F)
tmp=$(mktemp "$UT/.notat-$d.XXXXXX")
trap 'rm -f "$tmp"' EXIT
if ! pg_dump -d "$URL" | zstd -q -T0 -12 -c > "$tmp"; then
  logg "FEIL: pg_dump feilet. De gamle kopiene i $UT er urørt."
  exit 1
fi
chmod 600 "$tmp"
mv -f "$tmp" "$UT/notat-$d.sql.zst"
trap - EXIT
logg "Postgres → $UT/notat-$d.sql.zst ($(du -h "$UT/notat-$d.sql.zst" | cut -f1))"
find "$UT" -maxdepth 1 -type f -name 'notat-20??-??-??.sql.zst' -mtime +"$DAGER" ! -name "notat-$d.sql.zst" -delete
