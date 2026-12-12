#!/bin/sh
# Skjold Nattkopi: databasekopier hver natt og en lokal kopi av alt unntatt filmene og seriene i Skjold Media.
# (Het «skjold-backup» før. Skjold Backup er nå navnet på backupprogrammet med versjoner, i backup/.)
#
# Kjører i en liten alpine-container (tjenesten «skjold-nattkopi» i alle Docker-stackene, eller fra Unraid User Scripts).
# Hver natt:
#   1. Konsistente kopier av alle databasene: SQLite (Skjold Musikk, Navidrome, Skjold Media, Skjold Skriv …) og
#      Postgres (Skjold Notat), i <data>/hytte/. Skjold Backup (hjemme og på hytta) tar hele data-mappa, med versjoner.
#   2. Lokal kopi: data-mappa og bibliotekene (musikk, bilder) speiles til en annen disk eller deling (/lokal).
#
# Mapper inne i containeren:
#   /data              data-mappa til stacken (SKJOLD_DATA eller DOK_DATA)
#   /bibliotek/<navn>  biblioteker som skal med i den lokale kopien (f.eks. musikk), bare lesing
#   /lokal             hit går den lokale kopien (sløyfes hvis mappa mangler)
#
# Variabler:
#   BACKUP_TID    klokkeslett for nattlig kjøring (standard 03:15)
#   BACKUP_DAGER  hvor mange dager databasekopiene beholdes (standard 14)
#   ENGANG=1      kjør én gang og avslutt (Unraid User Scripts)
#   PGHOST, PGUSER, PGDATABASE, PGPASSWORD   Postgres som skal med (Skjold Notat), valgfritt
set -u
# shellcheck disable=SC3040  # busybox ash har pipefail
if (set -o pipefail) 2>/dev/null; then set -o pipefail; fi
DATA=${DATA:-/data}
LOKAL=${LOKAL:-/lokal}
BIB=${BIBLIOTEK:-/bibliotek}
UT="$DATA/hytte"
DAGER=${BACKUP_DAGER:-14}
TID=${BACKUP_TID:-03:15}

logg() { echo "$(date '+%F %T') $*"; }

forbered() {
  pk="sqlite zstd rsync tzdata"
  [ -n "${PGHOST:-}" ] && pk="$pk postgresql17-client"
  if ! command -v sqlite3 >/dev/null || ! command -v rsync >/dev/null; then
    # shellcheck disable=SC2086
    apk add --no-cache $pk >/dev/null
  fi
}

databaser() {
  d=$(date +%Y-%m-%d)
  mkdir -p "$UT"
  # Alle SQLite-filer i data-mappa (utenom hytte/ og cache), så nye tjenester kommer med av seg selv.
  find "$DATA" -maxdepth 3 -type f \( -name '*.db' -o -name '*.sqlite' -o -name '*.sqlite3' \) \
    -not -path "$UT/*" -not -path '*/cache/*' -not -path '*/ml-cache/*' -not -path '*/db/*' -not -path '*/backups/*' 2>/dev/null | while read -r f; do
    rel=${f#"$DATA"/}; navn=$(echo "${rel%.*}" | tr '/' '-')
    if sqlite3 "$f" ".backup '$UT/$navn-$d.db'" 2>/dev/null; then
      zstd -q -f --rm "$UT/$navn-$d.db" && logg "SQLite: $rel → hytte/$navn-$d.db.zst"
    else
      rm -f "$UT/$navn-$d.db"; logg "Hopper over $rel (ikke SQLite, eller låst)"
    fi
  done
  if [ -n "${PGHOST:-}" ] && ! pg_isready -q -h "$PGHOST" -t 10 2>/dev/null; then
    # Stacken uten Skjold Notat (bare Skriv) har ingen database; ellers er den nede akkurat nå.
    logg "Merk: Postgres på $PGHOST svarer ikke – hopper over (er Skjold Notat installert og startet?)"
  elif [ -n "${PGHOST:-}" ]; then
    navn=${BACKUP_PG_NAVN:-notat}
    if pg_dump -h "$PGHOST" -U "${PGUSER:-postgres}" -d "${PGDATABASE:-postgres}" | zstd -q -19 -f -o "$UT/$navn-$d.sql.zst"; then
      logg "Postgres: ${PGDATABASE:-postgres} → hytte/$navn-$d.sql.zst"
    else
      logg "FEIL: pg_dump mot $PGHOST"; FEIL=1
    fi
  fi
  find "$UT" -type f -name '*-20??-??-??.*' -mtime +"$DAGER" -delete
  [ "$FEIL" = 0 ] && date +%s > "$UT/sist-ok"
  return 0
}

lokalt() {
  [ -d "$LOKAL" ] || { logg "Ingen $LOKAL – hopper over lokal kopi"; return 0; }
  [ -f "$LOKAL/.ikke-backup" ] && { logg "$LOKAL er merket .ikke-backup – hopper over"; return 0; }
  # Data-mappa speiles (databasekopiene i hytte/ gir versjonene). Cache, modeller og Postgres sine råfiler (db/, som
  # dumpen i hytte/ dekker) tas ikke med.
  rsync -a --delete --exclude 'cache/' --exclude 'ml-cache/' --exclude '*-wal' --exclude '*-shm' --exclude 'db/' \
    "$DATA/" "$LOKAL/data/" || { logg "FEIL: lokal kopi av data"; FEIL=1; }
  logg "Lokal kopi: data → $LOKAL/data"
  # Bibliotekene kopieres uten sletting, så noe du sletter ved et uhell finnes fortsatt i kopien.
  for b in "$BIB"/*; do
    [ -d "$b" ] || continue
    mkdir -p "$LOKAL/bibliotek"
    rsync -a "$b/" "$LOKAL/bibliotek/$(basename "$b")/" || { logg "FEIL: lokal kopi av $(basename "$b")"; FEIL=1; continue; }
    logg "Lokal kopi: $(basename "$b") → $LOKAL/bibliotek/$(basename "$b")"
  done
  [ "$FEIL" = 0 ] && date +%s > "$LOKAL/sist-ok"
  return 0
}

kjor() {
  FEIL=0; databaser; lokalt
  if [ "$FEIL" = 0 ]; then logg "Ferdig"; else logg "Ferdig, med feil (se over)"; fi
  return "$FEIL"
}

forbered
if [ "${ENGANG:-0}" = 1 ]; then kjor; exit $?; fi
logg "Skjold Nattkopi: hver natt kl. $TID, beholder databasekopier i $DAGER dager"
sleep 60; kjor
while true; do
  [ "$(date +%H:%M)" = "$TID" ] && { kjor; sleep 61; }
  sleep 30
done
