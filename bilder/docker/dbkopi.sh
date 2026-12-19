#!/bin/bash
# Skjold Bilder: databasekopi med pg_dump til /data/hytte/bilder-<dato>.sql.zst (samme navn og format som Skjold
# Nattkopi brukte da databasen var en egen container). Start-skriptet kjører den hver natt (DB_KOPI_TID).
# For hånd:  docker exec skjold-bilder skjold-bilder-dbkopi
#
# Kopien er bare lesbar for root (0600), og en ny mappe hytte/ får 0700. Gamle kopier slettes etter DB_KOPI_DAGER dager,
# men bare når dagens kopi finnes, så de siste gode kopiene aldri forsvinner fordi kopieringen feiler.
# Gjenopprett:  docker exec skjold-bilder skjold-db-gjenopprett bilder bilder /data/hytte/bilder-<dato>.sql.zst
set -uo pipefail
UT=${DB_KOPI_MAPPE:-/data/hytte}
NAVN=bilder
DAGER=${DB_KOPI_DAGER:-${BACKUP_DAGER:-14}}
logg() { echo "$(date '+%F %T') skjold-bilder: $*"; }

if [ ! -e /run/skjold-bilder/intern-db ]; then
  logg "databasekopi: bruker ekstern database (DATABASE_URL), så kopien tas der den ligger. Hopper over."
  exit 0
fi
umask 077
mkdir -p "$UT" || { logg "FEIL: databasekopi: kan ikke lage $UT"; exit 1; }
d=$(date +%Y-%m-%d)
fil="$UT/$NAVN-$d.sql.zst"
tmp=$(mktemp "$UT/.bilder-kopi.XXXXXX") || exit 1
trap 'rm -f "$tmp"' EXIT
if pg_dump -h /run/postgresql -U bilder -d bilder | zstd -q -T0 -10 -f -o "$tmp" &&
   zstd -qt "$tmp" && chmod 600 "$tmp" && mv -fT "$tmp" "$fil"; then
  date +%s > /run/skjold-bilder/dbkopi-tid && chmod 644 /run/skjold-bilder/dbkopi-tid || exit 1
  logg "databasekopi: hytte/$NAVN-$d.sql.zst ($(du -h "$fil" | cut -f1))"
else
  logg "FEIL: databasekopi med pg_dump feilet. De gamle kopiene i hytte/ beholdes."
  exit 1
fi
# Rydd: kopier eldre enn DAGER dager (dagens finnes, se over).
find "$UT" -maxdepth 1 -type f -name "$NAVN-20??-??-??.sql.zst" -mtime +"$DAGER" ! -name "$NAVN-$d.sql.zst" -delete
exit 0
