#!/bin/bash
# Legger en pg_dump i custom-format (-Fc) inn i den innebygde databasen, mens serveren står på pause:
#   docker exec -i skjold-bilder skjold-db-gjenopprett bilder bilder < bilder.pgdump
#   docker exec skjold-bilder skjold-db-gjenopprett bilder bilder /kopi/bilder.pgdump
# Nattens kopi (pg_dump i tekstformat, pakket med zstd) går også:
#   docker exec skjold-bilder skjold-db-gjenopprett bilder bilder /data/hytte/bilder-2026-12-01.sql.zst
# Brukes av reserven i Skjold Backup (overtakelse og «Gi tilbake»). Samme argumenter som før: <bruker> <database> [fil].
#
# Serveren stoppes først (ellers kan den skrive i en halvferdig database), og startes igjen av start-skriptet når
# databasen er på plass, også om noe feiler.
set -uo pipefail
BRUKER=${1:-bilder}; DB=${2:-bilder}; FIL=${3:-}
T=/run/skjold-bilder
logg() { echo "$(date '+%F %T') skjold-bilder: $*" >&2; }
[[ "$BRUKER$DB" =~ ^[A-Za-z0-9_-]+$ ]] || { logg "ugyldig bruker eller database"; exit 2; }
[ -e "$T/intern-db" ] || { logg "containeren bruker en ekstern database (DATABASE_URL). Gjenopprett der."; exit 1; }
[ -z "$FIL" ] || [ -r "$FIL" ] || { logg "finner ikke $FIL"; exit 1; }

touch "$T/pause"
trap 'rm -f "$T/pause"' EXIT
# Stopp serveren (den eies av node; signalet sendes som node).
pid=$(cat "$T/server.pid" 2>/dev/null || true)
if [ -n "$pid" ] && [ -d "/proc/$pid" ]; then
  logg "setter serveren på pause mens databasen legges inn"
  setpriv --reuid=node --regid=node --init-groups -- bash -c 'kill -s TERM "$1"' _ "$pid" 2>/dev/null
  for _ in $(seq 1 100); do
    [ -d "/proc/$pid" ] || break
    [ "$(cut -d')' -f2 "/proc/$pid/stat" 2>/dev/null | cut -c2)" = Z ] && break
    sleep 0.2
  done
fi
i=0
until pg_isready -q -U "$BRUKER"; do
  i=$((i + 1)); [ "$i" -gt 90 ] && { logg "Postgres svarer ikke"; exit 1; }; sleep 1
done
dropdb -U "$BRUKER" --if-exists --force "$DB" && createdb -U "$BRUKER" "$DB" || exit 1
if [[ "$FIL" == *.sql.zst ]]; then
  zstd -dc "$FIL" | psql -q -v ON_ERROR_STOP=1 -U "$BRUKER" -d "$DB" >/dev/null
elif [[ "$FIL" == *.sql ]]; then
  psql -q -v ON_ERROR_STOP=1 -U "$BRUKER" -d "$DB" -f "$FIL" >/dev/null
elif [ -n "$FIL" ]; then
  pg_restore -U "$BRUKER" -d "$DB" --no-owner --exit-on-error "$FIL"
else
  pg_restore -U "$BRUKER" -d "$DB" --no-owner --exit-on-error
fi
rc=$?
if [ "$rc" = 0 ]; then logg "databasen er lagt inn. Serveren starter igjen."; else logg "FEIL: pg_restore ($rc)"; fi
exit "$rc"
