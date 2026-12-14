#!/bin/sh
# Skjold Nattkopi: databasekopier hver natt og en lokal kopi av alt unntatt filmene og seriene i Skjold Media.
# (Het «skjold-backup» før. Skjold Backup er nå navnet på backupprogrammet med versjoner, i backup/.)
#
# Kjører i en liten alpine-container (tjenesten «skjold-nattkopi» i alle Docker-stackene, eller fra Unraid User Scripts).
# Hver natt:
#   1. Konsistente kopier av alle databasene: SQLite (Skjold Musikk, Navidrome, Skjold Media, Skjold Skriv, Skjold Huske …) og
#      Postgres (Skjold Notat), i <data>/hytte/. Skjold Backup (hjemme og på hytta) tar hele data-mappa, med versjoner.
#   2. Lokal kopi: data-mappa og bibliotekene (musikk, bilder) speiles til en annen disk eller deling (/lokal).
#
# Mapper inne i containeren:
#   /data              data-mappa til stacken (SKJOLD_DATA eller DOK_DATA)
#   /bibliotek/<navn>  biblioteker som skal med i den lokale kopien (f.eks. musikk), bare lesing
#   /lokal             hit går den lokale kopien (sløyfes hvis mappa mangler)
#
# Vern mot løsepengevirus i den lokale kopien:
#   * Papirkurv: en fil som endres eller slettes i kilden, flyttes til /lokal/.papirkurv/<dato>/ før den overskrives.
#     Krypterer noen filene hjemme, finnes de gode kopiene der i NATTKOPI_PAPIRKURV_DAGER dager.
#   * Vakten: før kopien sammenlignes kilden med kopien. Er uvanlig mange filer endret eller borte (tegn på
#     kryptering), eller dukker det opp løsepengebrev, kopieres ingenting. Nattkopien skriver VAKT-STOPPET.txt i
#     /lokal og hytte/, og avslutter med feil. Har du sjekket at endringene er dine: «touch /lokal/.godkjenn».
#   * Databasekopiene i hytte/ slettes bare når det finnes en ny kopi fra i dag av den samme databasen. En database
#     som ikke lenger kan leses (kryptert?), gir en advarsel, og de gamle kopiene blir liggende.
#
# Variabler:
#   BACKUP_TID    klokkeslett for nattlig kjøring (standard 03:15)
#   BACKUP_DAGER  hvor mange dager databasekopiene beholdes (standard 14)
#   ENGANG=1      kjør én gang og avslutt (Unraid User Scripts)
#   NATTKOPI_PAPIRKURV_DAGER  hvor lenge endrede og slettede filer beholdes i papirkurven (standard 30, 0 = av)
#   NATTKOPI_VAKT             1 = vakten er på (standard), 0 = av
#   NATTKOPI_VAKT_PROSENT     andel endrede eller slettede filer som stopper kopien (standard 40)
#   NATTKOPI_VAKT_MIN         vakten ser bare på mapper med minst så mange filer i kopien (standard 50)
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
PKDAGER=${NATTKOPI_PAPIRKURV_DAGER:-30}
VAKT=${NATTKOPI_VAKT:-1}
VPROS=${NATTKOPI_VAKT_PROSENT:-40}
VMIN=${NATTKOPI_VAKT_MIN:-50}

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
    rel=${f#"$DATA"/}
    # Bare trygge tegn i navnet (det står i en sqlite-kommando under).
    navn=$(printf %s "${rel%.*}" | tr '/' '-' | tr -c 'A-Za-z0-9._-' '_')
    if sqlite3 "$f" ".backup '$UT/$navn-$d.db'" 2>/dev/null; then
      zstd -q -f --rm "$UT/$navn-$d.db" && logg "SQLite: $rel → hytte/$navn-$d.db.zst"
    else
      rm -f "$UT/$navn-$d.db"
      if [ -n "$(find "$UT" -maxdepth 1 -name "$navn-20??-??-??.db.zst" 2>/dev/null | head -1)" ]; then
        # Den var en database før. Kryptert eller ødelagt? De gamle kopiene blir liggende.
        logg "ADVARSEL: $rel kan ikke leses som SQLite lenger (kryptert eller ødelagt?). De gamle kopiene i hytte/ beholdes."
        echo 1 > "$UT/.feil"
      else
        logg "Hopper over $rel (ikke SQLite, eller låst)"
      fi
    fi
  done
  [ -f "$UT/.feil" ] && { FEIL=1; rm -f "$UT/.feil"; }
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
  # Gamle kopier slettes bare når det finnes en ny kopi fra i dag av den samme databasen. Feiler kopiene i flere
  # dager (kryptert database, full disk), forsvinner ikke de siste gode.
  find "$UT" -maxdepth 1 -type f -name '*-20??-??-??.*' -mtime +"$DAGER" 2>/dev/null | while read -r f; do
    b=${f##*/}; pre=${b%-20??-??-??.*}; ende=${b#"$pre"-??????????}
    [ "$f" != "$UT/$pre-$d$ende" ] && [ -e "$UT/$pre-$d$ende" ] && rm -f "$f"
  done
  [ "$FEIL" = 0 ] && date +%s > "$UT/sist-ok"
  return 0
}

# Vakten: sammenligner kilden med kopien før noe skrives. vakt <kilde/> <kopi/> <navn> [rsync-valg …]
# Returnerer 1 (og skriver VAKT-STOPPET.txt) hvis det ser ut som løsepengevirus.
vakt() {
  [ "$VAKT" = 1 ] || return 0
  k=$1; m=$2; hva=$3; shift 3
  [ -d "$m" ] || return 0
  if [ -f "$LOKAL/.godkjenn" ]; then logg "Vakten: godkjent for hånd (.godkjenn), kopierer $hva"; return 0; fi
  finnes=$(find "$m" -type f 2>/dev/null | wc -l)
  liste=$(rsync -a --dry-run --itemize-changes --out-format='%i %n' "$@" "$k" "$m" 2>/dev/null) || return 0
  endret=$(printf '%s\n' "$liste" | grep -cE '^(>f[^+]|\*deleting .*[^/]$)')
  brev=$(printf '%s\n' "$liste" | grep -E '^>f\+' | grep -ciE '(decrypt|restore[_-]?(my[_-]?)?files|how[_-]?to[_-]?(recover|restore|back)|ransom|read[_-]?me[_-]?(now|warning)).*\.(txt|html?|hta|url)$')
  grunn=
  if [ "$brev" -ge 2 ]; then grunn="$brev nye filer ser ut som løsepengebrev"
  elif [ "$finnes" -ge "$VMIN" ] && [ $((endret * 100)) -ge $((finnes * VPROS)) ]; then
    grunn="$endret av $finnes filer er endret eller borte (grensen er $VPROS %)"
  fi
  [ -z "$grunn" ] && return 0
  tekst="$(date '+%F %T') Skjold Nattkopi stoppet den lokale kopien av $hva: $grunn.
Det kan være løsepengevirus som krypterer filene hjemme. Ingenting er kopiert, og den forrige kopien er urørt.
Sjekk filene. Er endringene dine, lag en tom fil .godkjenn ved siden av denne (i containeren: touch $LOKAL/.godkjenn),
så kopieres alt neste natt. Det gamle legges i .papirkurv/ i den lokale kopien."
  printf '%s\n' "$tekst" > "$LOKAL/VAKT-STOPPET.txt"
  printf '%s\n' "$tekst" > "$UT/VAKT-STOPPET.txt" 2>/dev/null
  logg "ADVARSEL: $tekst"
  return 1
}

# Endrede og slettede filer i kopien flyttes hit i stedet for å forsvinne (rsync --backup).
papirkurv() {   # papirkurv <undermappe> → rsync-valg
  [ "$PKDAGER" -gt 0 ] 2>/dev/null || return 0
  printf -- '--backup --backup-dir=%s' "$LOKAL/.papirkurv/$(date +%F)/$1"
}

lokalt() {
  [ -d "$LOKAL" ] || { logg "Ingen $LOKAL – hopper over lokal kopi"; return 0; }
  [ -f "$LOKAL/.ikke-backup" ] && { logg "$LOKAL er merket .ikke-backup – hopper over"; return 0; }
  # Data-mappa speiles (databasekopiene i hytte/ gir versjonene). Cache, modeller og Postgres sine råfiler (db/, som
  # dumpen i hytte/ dekker) tas ikke med.
  stoppet=0
  set -- --exclude 'cache/' --exclude 'ml-cache/' --exclude '*-wal' --exclude '*-shm' --exclude 'db/'
  if vakt "$DATA/" "$LOKAL/data/" data --delete "$@"; then
    # shellcheck disable=SC2046  # papirkurv gir null eller to ord
    rsync -a --delete $(papirkurv data) "$@" "$DATA/" "$LOKAL/data/" || { logg "FEIL: lokal kopi av data"; FEIL=1; }
    logg "Lokal kopi: data → $LOKAL/data"
  else FEIL=1; stoppet=1; fi
  # Bibliotekene kopieres uten sletting, så noe du sletter ved et uhell finnes fortsatt i kopien.
  for b in "$BIB"/*; do
    [ -d "$b" ] || continue
    n=$(basename "$b")
    mkdir -p "$LOKAL/bibliotek"
    vakt "$b/" "$LOKAL/bibliotek/$n/" "$n" || { FEIL=1; stoppet=1; continue; }
    # shellcheck disable=SC2046
    rsync -a $(papirkurv "bibliotek/$n") "$b/" "$LOKAL/bibliotek/$n/" || { logg "FEIL: lokal kopi av $n"; FEIL=1; continue; }
    logg "Lokal kopi: $n → $LOKAL/bibliotek/$n"
  done
  if [ "$stoppet" = 0 ]; then
    rm -f "$LOKAL/.godkjenn" "$LOKAL/VAKT-STOPPET.txt" "$UT/VAKT-STOPPET.txt"
  fi
  # Papirkurven: mapper eldre enn NATTKOPI_PAPIRKURV_DAGER slettes.
  if [ "$PKDAGER" -gt 0 ] 2>/dev/null && [ -d "$LOKAL/.papirkurv" ]; then
    find "$LOKAL/.papirkurv" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' -mtime +"$PKDAGER" -exec rm -rf {} +
  fi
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
