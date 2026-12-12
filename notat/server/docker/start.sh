#!/bin/bash
# Skjold Notat i én container: Postgres 16 med pgvector, API-et, web-appen (Caddy) og sikkerhetskopien.
#
# tini (PID 1) starter dette skriptet. Rekkefølgen:
#   1. Postgres (bare på 127.0.0.1 og unix-socketen), med det offisielle oppstartsskriptet fra postgres-imaget:
#      en tom datamappe blir en ny database (bruker og database «marg»), en eksisterende mappe brukes som den er.
#      Er DATABASE_URL satt, brukes den databasen i stedet, og Postgres startes ikke her.
#   2. Venter til databasen svarer, og legger inn skjemaet (schema.sql, kan kjøres flere ganger).
#   3. API-et (port 3000) og backupen (port 8090) som brukeren «node», bare på 127.0.0.1.
#   4. Caddy (port 80, og 443 med eget domene i DOMAIN) som brukeren «caddy».
#   5. Databasekopi hver natt i /hytte (hvis mappa er montert), se notat-nattkopi.
# Stopper én av dem, stoppes alt, og containeren avslutter (Docker starter den igjen). SIGTERM stopper alt rent:
# Caddy, API-et og backupen først, så Postgres med «fast shutdown».
set -uo pipefail

logg() { echo "$(date '+%F %T') [notat] $*"; }

PGDATA=${PGDATA:-/var/lib/postgresql/data}
FILER=${FILES_DIR:-/data/files}
PG_PID=''
BARN=()

stopp() {
  trap '' TERM INT
  logg "Stopper …"
  for p in "${BARN[@]}"; do kill -TERM "$p" 2>/dev/null; done
  for _ in $(seq 1 20); do
    levende=0
    for p in "${BARN[@]}"; do kill -0 "$p" 2>/dev/null && levende=1; done
    [ "$levende" = 0 ] && break
    sleep 0.5
  done
  for p in "${BARN[@]}"; do kill -KILL "$p" 2>/dev/null; done
  if [ -n "$PG_PID" ] && kill -0 "$PG_PID" 2>/dev/null; then
    gosu postgres pg_ctl -D "$PGDATA" -m fast -w -t 90 stop >/dev/null || kill -INT "$PG_PID" 2>/dev/null
    wait "$PG_PID" 2>/dev/null
  fi
  logg "Stoppet rent"
  exit "${1:-0}"
}
trap 'stopp 0' TERM INT

# ---------- 1. Postgres ----------
if [ -z "${DATABASE_URL:-}" ]; then
  export POSTGRES_USER=${POSTGRES_USER:-marg} POSTGRES_DB=${POSTGRES_DB:-marg}
  if [ -z "${POSTGRES_PASSWORD:-}" ]; then
    # Postgres er bare på 127.0.0.1 og socketen i denne containeren, og der slipper de lokale tjenestene inn uten
    # passord. Uten NOTAT_DB_PASSORD lages et tilfeldig passord for nye databaser.
    POSTGRES_PASSWORD=$(openssl rand -hex 24)
    export POSTGRES_PASSWORD
  fi
  if [ -s "$PGDATA/PG_VERSION" ]; then
    v=$(cat "$PGDATA/PG_VERSION")
    if [ "$v" != 16 ]; then
      logg "FEIL: databasen i $PGDATA er fra Postgres $v, men denne containeren har Postgres 16. Ingenting er endret."
      exit 1
    fi
    logg "Bruker databasen i $PGDATA"
  else
    logg "Lager en ny database i $PGDATA"
  fi
  docker-entrypoint.sh postgres -c listen_addresses=127.0.0.1 -c unix_socket_directories=/var/run/postgresql &
  PG_PID=$!
  # Venter på TCP på 127.0.0.1: den midlertidige serveren under førstegangsoppsettet lytter bare på socketen.
  klar=0
  for _ in $(seq 1 600); do
    if pg_isready -q -h 127.0.0.1 -p 5432 -U "$POSTGRES_USER" 2>/dev/null; then klar=1; break; fi
    kill -0 "$PG_PID" 2>/dev/null || break
    sleep 0.5
  done
  if [ "$klar" != 1 ]; then logg "FEIL: Postgres startet ikke (se loggen over)"; stopp 1; fi
  pw=$(node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$POSTGRES_PASSWORD")
  export DATABASE_URL="postgresql://${POSTGRES_USER}:${pw}@127.0.0.1:5432/${POSTGRES_DB}"
  unset pw
  logg "Postgres kjører (bare 127.0.0.1)"
else
  logg "Bruker databasen i DATABASE_URL (Postgres i containeren startes ikke)"
fi

# ---------- 2. Skjema ----------
ok=0
for _ in $(seq 1 60); do
  if psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f /app/server/schema.sql >/dev/null 2>/tmp/skjema.feil; then ok=1; break; fi
  sleep 2
done
if [ "$ok" != 1 ]; then logg "FEIL: fikk ikke lagt inn skjemaet:"; cat /tmp/skjema.feil >&2; stopp 1; fi
rm -f /tmp/skjema.feil
logg "Skjemaet er på plass"

# ---------- 3. API-et og backupen ----------
mkdir -p "$FILER"
# Filene skal eies av «node». Gamle filer kan være lagt der av root (backup-containeren gjenopprettet som root).
find "$FILER" \! -user node -exec chown node:node {} + 2>/dev/null || logg "Merk: fikk ikke endret eier på alle filene i $FILER"

cd /app/server || exit 1
gosu node env LISTEN_HOST=127.0.0.1 node index.js &
BARN+=($!)
# Backupen bruker pg_dump og pg_restore fra Postgres 17: kopier laget av den gamle backup-containeren er i det formatet.
gosu node env BACKUP_LISTEN_HOST=127.0.0.1 PATH="/usr/lib/postgresql/17/bin:$PATH" node backup/backup.mjs &
BARN+=($!)

# ---------- 4. Caddy ----------
[ -n "${DOMAIN:-}" ] || export DOMAIN=:80
mkdir -p "${XDG_DATA_HOME:-/caddy}"
chown -R caddy:caddy "${XDG_DATA_HOME:-/caddy}" 2>/dev/null || true
if [ "$(cat /proc/sys/net/ipv4/ip_unprivileged_port_start 2>/dev/null || echo 1024)" -le 80 ]; then
  gosu caddy caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
else
  # Eldre Docker uten ip_unprivileged_port_start=0: Caddy må være root for port 80/443.
  logg "Merk: Caddy kjører som root (verten tillater ikke port 80 for vanlige brukere)"
  caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
fi
BARN+=($!)

# ---------- 5. Databasekopi hver natt ----------
if [ -d "${NOTAT_KOPI_MAPPE:-/hytte}" ]; then
  (
    trap 'exit 0' TERM
    # sleep i bakgrunnen, så SIGTERM virker med en gang.
    sov() { sleep "$1" & wait $!; }
    TID=${NOTAT_KOPI_TID:-03:00}
    logg "Databasekopi hver natt kl. $TID i ${NOTAT_KOPI_MAPPE:-/hytte}"
    # Første kopi to minutter etter start, hvis det ikke finnes en fra i dag.
    sov 120
    [ -e "${NOTAT_KOPI_MAPPE:-/hytte}/notat-$(date +%F).sql.zst" ] || notat-nattkopi
    while true; do
      if [ "$(date +%H:%M)" = "$TID" ]; then notat-nattkopi; sov 61; fi
      sov 30
    done
  ) &
  BARN+=($!)
else
  logg "Merk: ingen ${NOTAT_KOPI_MAPPE:-/hytte}-mappe montert, så containeren lager ingen nattlig databasekopi selv"
fi

logg "Skjold Notat starter (web på port 80)"
# Stopper en av tjenestene (eller Postgres), stoppes resten, og Docker starter containeren på nytt.
wait -n "${BARN[@]}" ${PG_PID:+"$PG_PID"}
logg "FEIL: en av tjenestene stoppet uventet"
stopp 1
