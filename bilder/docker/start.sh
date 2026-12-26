#!/bin/bash
# Skjold Bilder – prosessvakten i containeren (kjører under tini som PID 1).
#
# Starter i denne rekkefølgen, og stopper i motsatt rekkefølge ved «docker stop» (SIGTERM):
#   1. Postgres 16 med pgvector (som brukeren postgres, UID 999). Lytter bare på en unix-socket i /run/postgresql,
#      aldri på nettverket. Hoppes over hvis DATABASE_URL er satt (ekstern database, som i det gamle oppsettet).
#   2. Maskinlæringen (bilder/ml, som brukeren node, UID 1000) på 127.0.0.1:3003. Hoppes over med BILDER_ML=av,
#      eller hvis ML_URL peker på en annen ML-tjeneste.
#   3. Serveren (som brukeren node, UID 1000) på port 2283.
#
# Faller serveren ut, startes den igjen. Faller maskinlæringen ut, startes den igjen (eller gis opp etter mange forsøk;
# da virker alt unntatt ansikter, ting og smart søk). Faller Postgres ut, stoppes alt, og Docker starter containeren på nytt.
#
# Hver natt (DB_KOPI_TID, standard 03:00) tas en databasekopi med pg_dump til /data/hytte/bilder-<dato>.sql.zst
# (skjold-bilder-dbkopi). Skjold Nattkopi og Skjold Backup tar den med derfra.
#
# Variabler:
#   BILDER_ML        på (standard) eller av. Av: ingen maskinlæring (for svake maskiner)
#   ML_URL           en annen ML-tjeneste (f.eks. den gamle skjold-bilder-ml). Tom/uten: den innebygde
#   ML_DEVICE        cpu (standard), cuda eller openvino (cuda/openvino krever et image bygget med ORT_PAKKE)
#   GAMMEL_ROOT      der mappen fra en tidligere Skjold Bilder er montert, skrivebeskyttet (standard /gammel)
#   DATABASE_URL     en ekstern Postgres (som før). Tom/uten: den innebygde i /data/db
#   DB_KOPI_TID      klokkeslett for den nattlige databasekopien (standard 03:00), «av» slår den av
#   DB_KOPI_DAGER    hvor mange dager kopiene beholdes (standard BACKUP_DAGER eller 14)
#
# Mapper: /data/db (Postgres, eies av UID 999), /data/ml-cache (modellene, UID 1000), /data/hytte (databasekopiene),
# /data/upload (bildene, UID 1000).
set -uo pipefail

PGDATA=${PGDATA:-/data/db}
SOCK=/run/postgresql
DB_BRUKER=bilder
DB_NAVN=bilder
ML_CACHE=${MODEL_CACHE:-/data/ml-cache}
TILSTAND=/run/skjold-bilder            # pause, intern-db og prosessnumre (tømmes ved hver start)
KOPI_TID=${DB_KOPI_TID:-03:00}
MERKE=skjold-bilder.txt               # i databasemappa: den brukes av dette imaget

logg() { echo "$(date '+%F %T') skjold-bilder: $*"; }
som_postgres() { setpriv --reuid=postgres --regid=postgres --init-groups -- "$@"; }
# Lever prosessen? Leses i /proc (kill -0 mot en annen bruker krever CAP_KILL, som containeren ikke har).
lever() {
  local s
  [ -n "${1:-}" ] && [ -r "/proc/$1/stat" ] || return 1
  s=$(cut -d')' -f2 "/proc/$1/stat" 2>/dev/null | cut -c2)
  [ -n "$s" ] && [ "$s" != Z ]
}
# Signal til en prosess som eies av en annen bruker: sendes som den brukeren, så vi ikke trenger CAP_KILL.
signal() {   # signal <bruker> <signal> <pid>
  lever "$3" || return 0
  setpriv --reuid="$1" --regid="$1" --init-groups -- bash -c 'kill -s "$1" "$2"' _ "$2" "$3" 2>/dev/null
}
STOPP=0
trap 'STOPP=1' TERM INT

# Uten root kan vi ikke bytte bruker. Da går det bare med ekstern database og ekstern (eller ingen) maskinlæring.
if [ "$(id -u)" != 0 ]; then
  if [ -n "${DATABASE_URL:-}" ]; then
    logg "kjører uten root: starter bare serveren (ekstern database)"
    export ML_URL="${ML_URL:-}"
    cd /srv/server && exec node dist/index.js
  fi
  logg "FEIL: containeren må starte som root for å kjøre den innebygde databasen (fjern --user, eller sett DATABASE_URL)"
  exit 1
fi

rm -rf "$TILSTAND"; install -d -m 755 "$TILSTAND"
# Import fra en tidligere installasjon (skjold-bilder-gammel): serveren legger bestillinger i gammel/, svarene kommer i
# gammel-svar/. En midlertidig databasekopi fra en import som ble avbrutt, slettes her.
install -d -o node -g node -m 755 "$TILSTAND/gammel"; install -d -m 755 "$TILSTAND/gammel-svar"
rm -rf "${GAMMEL_TMP:-/data/.gammel-db}"
umask 022
# postgres og node må kunne gå gjennom /data for å nå db/, ml-cache/ og upload/ (innholdet beskyttes av mappene under).
mkdir -p /data
if ! setpriv --reuid=postgres --regid=postgres --init-groups -- test -x /data \
   || ! setpriv --reuid=node --regid=node --init-groups -- test -x /data; then
  logg "gir alle lov til å gå gjennom /data (chmod a+x), så postgres og node når mappene sine"
  chmod a+x /data
fi
# Bildemappa: er den ikke montert for seg, lages den i /data (eies av node). En montert mappe røres ikke.
U=${UPLOAD_DIR:-/data/upload}
[ -d "$U" ] || { install -d -o node -g node "$U" && logg "lagde $U (ingen egen bildemappe er montert)"; }

# ---------- 1. Postgres ----------
PG_PID=""
start_postgres() {
  install -d -o postgres -g postgres -m 2775 "$SOCK"
  mkdir -p "$PGDATA"
  # Riktig eier uten å røre en mappe som allerede er riktig: bare filer som ikke eies av postgres (UID 999) endres.
  # Databasemapper fra pgvector/pgvector:pg16 eies allerede av 999, så de blir som de er.
  if [ -n "$(find "$PGDATA" \! -user postgres -print -quit)" ]; then
    logg "gir databasemappa $PGDATA til postgres (UID 999)"
    find "$PGDATA" \! -user postgres -exec chown postgres:postgres {} +
  fi
  case "$(stat -c %a "$PGDATA")" in 700|750) ;; *) chmod 700 "$PGDATA" ;; esac

  if [ -s "$PGDATA/PG_VERSION" ]; then
    v=$(cat "$PGDATA/PG_VERSION")
    if [ "$v" != 16 ]; then
      logg "FEIL: databasen i $PGDATA er fra Postgres $v, men imaget har Postgres 16. Ingenting er endret."
      exit 1
    fi
    # To Postgres på samme mappe ødelegger databasen. Kjører den gamle skjold-bilder-db fortsatt (eller ble den ikke
    # stoppet rent), finnes postmaster.pid, og mappa er ikke merket som vår. Da starter vi ikke.
    if [ -e "$PGDATA/postmaster.pid" ] && [ ! -e "$PGDATA/$MERKE" ]; then
      logg "FEIL: databasemappa ser ut til å være i bruk av en annen Postgres (den gamle skjold-bilder-db?)."
      logg "  Stopp den gamle først: docker stop skjold-bilder-db (eller docker compose down med den gamle fila)."
      logg "  Er du sikker på at ingen annen Postgres bruker mappa, slett $PGDATA/postmaster.pid og start igjen."
      exit 1
    fi
  elif [ -n "$(ls -A "$PGDATA" 2>/dev/null)" ]; then
    logg "FEIL: $PGDATA er ikke tom, men er ikke en Postgres-mappe heller. Ingenting er endret."
    exit 1
  else
    logg "ny database i $PGDATA"
    # Samme oppsett som det offisielle imaget lager: superbrukeren heter bilder, og lokalet er en_US.utf8.
    som_postgres initdb -D "$PGDATA" -U "$DB_BRUKER" -E UTF8 --locale=en_US.utf8 \
      --auth-local=trust --auth-host=scram-sha-256 >/dev/null || { logg "FEIL: initdb"; exit 1; }
  fi

  printf '%s\n' "Denne databasemappa brukes av Skjold Bilder (én container). Ikke start en annen Postgres på den." \
    > "$PGDATA/$MERKE"; chown postgres:postgres "$PGDATA/$MERKE"

  # Innstillingene på kommandolinjen vinner over postgresql.conf i datamappa (som vi ikke endrer):
  # bare unix-socket, og vår egen pg_hba.conf (lokal socket uten passord, ingenting annet).
  # (En enkel kommando, ikke en funksjon, så $! blir selve postgres-prosessen.)
  setpriv --reuid=postgres --regid=postgres --init-groups -- postgres -D "$PGDATA" \
    -c listen_addresses='' \
    -c unix_socket_directories="$SOCK" \
    -c hba_file=/etc/skjold-bilder/pg_hba.conf &
  PG_PID=$!
  echo "$PG_PID" > "$TILSTAND/postgres.pid"

  # Vent til den svarer. Etter et strømbrudd kan gjenopprettingen ta tid, så vi venter så lenge den lever.
  i=0
  until pg_isready -q -h "$SOCK" -U "$DB_BRUKER" -d postgres; do
    lever "$PG_PID" || { logg "FEIL: Postgres stoppet under oppstart (se loggen over)"; exit 1; }
    if [ "$STOPP" = 1 ]; then
      signal postgres INT "$PG_PID"; while lever "$PG_PID"; do sleep 0.2; done; logg "stoppet"; exit 0
    fi
    i=$((i + 1)); [ $((i % 30)) = 0 ] && logg "venter på Postgres ($i s)"
    sleep 1
  done
  if [ -z "$(psql -h "$SOCK" -U "$DB_BRUKER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$DB_NAVN'")" ]; then
    createdb -h "$SOCK" -U "$DB_BRUKER" "$DB_NAVN" && logg "lagde databasen $DB_NAVN"
  fi
  # Nyere pgvector i imaget enn i en gammel database: oppdater utvidelsen (gjør ingenting ellers).
  psql -h "$SOCK" -U "$DB_BRUKER" -d "$DB_NAVN" -qtAc \
    "DO \$\$ BEGIN IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN ALTER EXTENSION vector UPDATE; END IF; END \$\$" \
    >/dev/null 2>&1 || true
  # Annen glibc enn der databasen ble laget? Da sier vi fra (ingenting endres av seg selv).
  kv=$(psql -h "$SOCK" -U "$DB_BRUKER" -d "$DB_NAVN" -tAc \
    "SELECT datcollversion IS DISTINCT FROM pg_database_collation_actual_version(oid) FROM pg_database WHERE datname = '$DB_NAVN'" 2>/dev/null)
  if [ "$kv" = t ]; then
    logg "MERK: databasen ble laget med en annen sorteringsversjon (glibc). Kjør én gang:"
    logg "  docker exec skjold-bilder reindexdb -U $DB_BRUKER $DB_NAVN && docker exec skjold-bilder psql -U $DB_BRUKER -d $DB_NAVN -c 'ALTER DATABASE $DB_NAVN REFRESH COLLATION VERSION'"
  fi
  touch "$TILSTAND/intern-db"
  if [ "$KOPI_TID" != av ]; then
    # Bare tidsstempelet er lesbart for serveren. Selve dumpene forblir private.
    sist=$(find "${DB_KOPI_MAPPE:-/data/hytte}" -maxdepth 1 -type f -size +0c -name 'bilder-20??-??-??.sql.zst' -printf '%T@\n' 2>/dev/null | sort -nr | head -1)
    echo "${sist:-0}" > "$TILSTAND/dbkopi-tid"
    chmod 644 "$TILSTAND/dbkopi-tid"
  fi
  export DATABASE_URL="postgresql://$DB_BRUKER@/$DB_NAVN?host=$SOCK"
  logg "Postgres kjører (bare unix-socket $SOCK)"
}

if [ -n "${DATABASE_URL:-}" ]; then
  logg "bruker ekstern database fra DATABASE_URL (den innebygde startes ikke)"
else
  start_postgres
fi

# ---------- 2. Maskinlæringen ----------
KOPI_PID=""
ML_PID=""; ML_FORSOK=0; ML_START=0; ML_PA=0
case "$(printf %s "${BILDER_ML:-på}" | tr '[:upper:]' '[:lower:]')" in
  av|nei|0|false|off|no) ML_VALG=av ;;
  *) ML_VALG=på ;;
esac
if [ "$ML_VALG" = av ]; then
  export ML_URL=""
  logg "maskinlæringen er slått av (BILDER_ML=av): ingen ansikter, ting eller smart søk på nye bilder"
elif [ -n "${ML_URL:-}" ]; then
  logg "bruker konfigurert lokal ML-tjeneste"
else
  ML_PA=1
  export ML_URL=http://127.0.0.1:3003
  if [ -x /opt/ml/tale/bin/python ]; then
    export BILDER_TALE_URL="${BILDER_TALE_URL:-$ML_URL/v1/audio/transcriptions}"
  fi
  install -d -o node -g node "$ML_CACHE"
  # Modellene fra den gamle skjold-bilder-ml (kjørte som root) gis til node, så de ikke lastes ned på nytt.
  if [ -n "$(find "$ML_CACHE" \! -user node -print -quit)" ]; then
    find "$ML_CACHE" \! -user node -exec chown node:node {} +
  fi
fi
start_ml() {
  ML_START=$(date +%s)
  # Begrens virtuelt minne per CPU-prosess, også for NB-Whisper. GPU-drivere reserverer mer.
  ( if [ "${ML_DEVICE:-cpu}" = cpu ]; then ulimit -v "$(( ${BILDER_ML_MINNE_MB:-8192} * 1024 ))"; fi
    cd /opt/ml/app && exec nice -n 10 env ML_THREADS="${ML_THREADS:-1}" OPENBLAS_NUM_THREADS=1 HOME=/tmp MODEL_CACHE="$ML_CACHE" PYTHONPATH=/opt/ml/app \
      setpriv --reuid=node --regid=node --init-groups -- \
      /opt/ml/bin/uvicorn skjold_ml.main:app --host 127.0.0.1 --port 3003 --workers 1 --no-access-log ) &
  ML_PID=$!
  echo "$ML_PID" > "$TILSTAND/ml.pid"
  logg "maskinlæringen startet (ML_DEVICE=${ML_DEVICE:-cpu})"
}
[ "$ML_PA" = 1 ] && start_ml

# ---------- 3. Serveren ----------
SRV_PID=""; SRV_START=0; SRV_RASK=0
start_server() {
  SRV_START=$(date +%s)
  ( cd /srv/server && exec env HOME=/srv/server setpriv --reuid=node --regid=node --init-groups -- node dist/index.js ) &
  SRV_PID=$!
  echo "$SRV_PID" > "$TILSTAND/server.pid"
}
start_server

# ---------- Stopp ----------
vent_på() {   # vent_på <pid> <sekunder>
  local i=0
  while lever "$1" && [ "$i" -lt $(( $2 * 5 )) ]; do sleep 0.2; i=$((i + 1)); done
  ! lever "$1"
}
stopp_alt() {
  logg "stopper"
  signal node TERM "$SRV_PID"
  signal node TERM "$ML_PID"
  lever "${KOPI_PID:-}" && kill -TERM "$KOPI_PID" 2>/dev/null
  vent_på "$SRV_PID" 20 || signal node KILL "$SRV_PID"
  vent_på "$ML_PID" 10 || signal node KILL "$ML_PID"
  lever "${GAMMEL_PID:-}" && kill -TERM "$GAMMEL_PID" 2>/dev/null
  if lever "$PG_PID"; then
    # «fast»: avbryter åpne transaksjoner og skriver alt til disk. Etter 60 s: «immediate» (gjenoppretting ved neste start).
    signal postgres INT "$PG_PID"
    vent_på "$PG_PID" 60 || signal postgres QUIT "$PG_PID"
    vent_på "$PG_PID" 10
  fi
  wait 2>/dev/null
  logg "stoppet"
}

# ---------- Vakten ----------
KOPI_DATO=""; KODE=0; GAMMEL_ID=""; GAMMEL_PID=""
while [ "$STOPP" = 0 ]; do
  sleep 2 & wait $! 2>/dev/null
  [ "$STOPP" = 0 ] || break

  if [ -n "$PG_PID" ] && ! lever "$PG_PID"; then
    logg "FEIL: Postgres stoppet. Stopper alt (Docker starter containeren igjen)."
    KODE=1; break
  fi

  if ! lever "$SRV_PID"; then
    if [ -e "$TILSTAND/pause" ]; then
      :   # skjold-db-gjenopprett holder på; serveren startes når den er ferdig
    else
      naa=$(date +%s)
      if [ $((naa - SRV_START)) -lt 30 ]; then SRV_RASK=$((SRV_RASK + 1)); else SRV_RASK=0; fi
      if [ "$SRV_RASK" -ge 10 ]; then
        logg "FEIL: serveren stopper rett etter start, gang på gang. Stopper alt (se loggen over)."
        KODE=1; break
      fi
      logg "serveren stoppet – starter den igjen"
      sleep 3; start_server
    fi
  fi

  if [ "$ML_PA" = 1 ] && ! lever "$ML_PID"; then
    naa=$(date +%s)
    if [ $((naa - ML_START)) -lt 60 ]; then ML_FORSOK=$((ML_FORSOK + 1)); else ML_FORSOK=0; fi
    if [ "$ML_FORSOK" -ge 5 ]; then
      logg "maskinlæringen stopper rett etter start, gang på gang. Gir opp (alt annet virker). Se loggen over."
      ML_PA=0
    else
      logg "maskinlæringen stoppet – starter den igjen om 10 s"
      sleep 10; start_ml
    fi
  fi

  # Bestilling fra serveren om å lese en gammel database. Bare ID-en leses her; skriptet kontrollerer resten.
  if [ -f "$TILSTAND/gammel/bestilling" ] && [ ! -L "$TILSTAND/gammel/bestilling" ] && ! lever "$GAMMEL_PID"; then
    id=$(head -c 200 "$TILSTAND/gammel/bestilling" 2>/dev/null | head -1)
    if [ "$id" != "$GAMMEL_ID" ]; then
      GAMMEL_ID=$id
      /usr/local/bin/skjold-bilder-gammel &
      GAMMEL_PID=$!
    fi
  fi

  # Nattlig databasekopi (bare den innebygde databasen).
  if [ -n "$PG_PID" ] && [ "$KOPI_TID" != av ] && [ "$(date +%H:%M)" = "$KOPI_TID" ] \
     && [ "$KOPI_DATO" != "$(date +%F)" ] && ! lever "$KOPI_PID"; then
    KOPI_DATO=$(date +%F)
    /usr/local/bin/skjold-bilder-dbkopi &
    KOPI_PID=$!
  fi
done

stopp_alt
exit "$KODE"
