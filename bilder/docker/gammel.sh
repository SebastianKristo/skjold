#!/bin/bash
# Leser databasen fra en tidligere Skjold Bilder, for importen i Administrasjon (server/src/gammel.ts).
#
# Serveren (node) legger en bestilling i /run/skjold-bilder/gammel/bestilling med tre linjer: ID, kommando og sti (relativt
# til GAMMEL_ROOT). start.sh kjører skriptet, og svaret legges i /run/skjold-bilder/gammel-svar/<ID>: «ok» eller «feil» på
# første linje. Kommandoene:
#   finn <mappe>   databasemapper og nattkopier i mappen, én per linje: type <tab> versjon/dato <tab> sti
#   hent <kilde>   kopierer databasemappen, eller legger inn nattkopien, i en egen midlertidig Postgres (GAMMEL_TMP),
#                  som bare lytter på en unix-socket i /run/skjold-bilder/gammel-sock
#   rydd           stopper den midlertidige Postgres-en og sletter kopien
#
# Den gamle mappen endres aldri: alt leses, og Postgres startes bare på kopien. Vår egen database røres ikke.
# Bestillingen regnes ikke som til å stole på: bare stier som etter at lenker er fulgt, ligger under GAMMEL_ROOT.
set -uo pipefail
T=${SKJOLD_KJOR:-/run/skjold-bilder}
ROT=${GAMMEL_ROOT:-/gammel}
TMP=${GAMMEL_TMP:-/data/.gammel-db}
SOCK=$T/gammel-sock
BESTILLING=$T/gammel/bestilling
DYBDE=5
logg() { echo "$(date '+%F %T') skjold-bilder: gammel installasjon: $*"; }
som_postgres() { setpriv --reuid=postgres --regid=postgres --init-groups -- "$@"; }

[ -f "$BESTILLING" ] && [ ! -L "$BESTILLING" ] || exit 0
mapfile -t -n 3 B < <(head -c 5000 "$BESTILLING")
ID=${B[0]:-}; KOMMANDO=${B[1]:-}; STI=${B[2]:-}
[[ "$ID" =~ ^[0-9a-f]{16}$ ]] || { logg "ugyldig bestilling"; exit 2; }

svar() {   # svar ok|feil [tekst]
  local f="$T/gammel-svar/.$ID"
  { echo "$1"; [ -z "${2:-}" ] || printf '%s\n' "$2"; } > "$f" && chmod 644 "$f" && mv -f "$f" "$T/gammel-svar/$ID"
}
feil() { logg "FEIL: $1"; rydd; svar feil "$1"; exit 1; }
rydd() {
  if [ -s "$TMP/data/postmaster.pid" ]; then
    som_postgres pg_ctl -D "$TMP/data" -m immediate -w -t 30 stop >/dev/null 2>&1
  fi
  rm -rf "$TMP"
}
# Stien, med lenker fulgt. Tom hvis den ikke finnes eller ligger utenfor GAMMEL_ROOT.
trygg() {
  local r p
  r=$(realpath -e -- "$ROT" 2>/dev/null) && p=$(realpath -e -- "$ROT/$1" 2>/dev/null) || return 1
  [ "$p" = "$r" ] || [[ "$p" == "${r%/}/"* ]] || return 1
  printf '%s' "$p"
}

case "$KOMMANDO" in
rydd)
  rydd; svar ok ;;

finn)
  M=$(trygg "$STI") || feil "Finner ikke mappen."
  R=$(realpath -e -- "$ROT")
  # Databasemappen kan bare leses av postgres (UID 999) og nattkopien bare av root, så begge leter.
  leter() { find -P "$M" -maxdepth "$DYBDE" "$@" 2>/dev/null; som_postgres find -P "$M" -maxdepth "$DYBDE" "$@" 2>/dev/null; }
  UT=$(
    leter -type f -name PG_VERSION -printf '%h\n' | sort -u | while IFS= read -r d; do
      som_postgres test -f "$d/global/pg_control" || [ -f "$d/global/pg_control" ] || continue
      v=$( { som_postgres cat "$d/PG_VERSION" 2>/dev/null || cat "$d/PG_VERSION"; } | tr -cd '0-9.' | head -c 8)
      { [ -e "$d/postmaster.pid" ] || som_postgres test -e "$d/postmaster.pid"; } && v="$v!"
      p=${d#"${R%/}"}; printf 'db\t%s\t%s\n' "$v" "${p#/}"
    done
    leter -type f -size +0c -name 'bilder-20??-??-??.sql.zst' -print | sort -u | while IFS= read -r f; do
      n=${f##*/bilder-}; p=${f#"${R%/}"}; printf 'kopi\t%s\t%s\n' "${n%.sql.zst}" "${p#/}"
    done
  )
  svar ok "$UT" ;;

hent)
  K=$(trygg "$STI") || feil "Finner ikke databasen."
  rydd
  install -d -o postgres -g postgres -m 700 "$TMP" || feil "Kan ikke lage en midlertidig mappe for databasen."
  install -d -o postgres -g postgres -m 755 "$SOCK"
  D=$TMP/data
  if [ -d "$K" ]; then
    LES=som_postgres; som_postgres test -r "$K/global/pg_control" || LES=""
    [ -z "$($LES find -P "$K/pg_tblspc" "$K/pg_wal" -maxdepth 1 -type l -print -quit 2>/dev/null)" ] \
      || feil "Databasen er delt over flere steder og kan ikke kopieres automatisk."
    trenger=$($LES du -sk "$K" 2>/dev/null | cut -f1); ledig=$(df -Pk "$TMP" | awk 'NR==2{print $4}')
    [ "$(( ${trenger:-0} * 5 / 4 ))" -lt "${ledig:-0}" ] || feil "Det er ikke nok ledig plass til en midlertidig kopi av databasen."
    logg "kopierer databasen (originalen endres ikke)"
    $LES cp -r --no-dereference --preserve=mode,timestamps "$K" "$D" 2>/dev/null \
      || { rm -rf "$D"; cp -r --no-dereference --preserve=mode,timestamps "$K" "$D"; } || feil "Klarte ikke å kopiere databasen."
    [ "$(stat -c %U "$D")" = postgres ] || chown -R postgres:postgres "$D"
    chmod 700 "$D"
    # Innstillinger fra den gamle installasjonen brukes ikke (de kan peke på filer og programmer som ikke finnes her).
    rm -f "$D/postmaster.pid" "$D/postmaster.opts" "$D/standby.signal" "$D/recovery.signal"
    for f in postgresql.conf postgresql.auto.conf; do rm -f "$D/$f"; som_postgres touch "$D/$f"; done
  else
    logg "legger inn nattkopien i en midlertidig database"
    som_postgres initdb -D "$D" -U bilder -E UTF8 --locale="${LANG:-en_US.utf8}" --auth=trust >/dev/null || feil "Klarte ikke å lage en midlertidig database."
  fi
  echo 'local all all trust' > "$TMP/hba"; chmod 644 "$TMP/hba"
  # Kopien kan lages på nytt, så den trenger ikke fsync.
  som_postgres pg_ctl -D "$D" -l "$TMP/logg" -w -t 1800 \
    -o "-c listen_addresses='' -c unix_socket_directories='$SOCK' -c hba_file='$TMP/hba' -c fsync=off -c max_connections=30" start >/dev/null \
    || { tail -5 "$TMP/logg" 2>/dev/null; feil "Den gamle databasen lar seg ikke starte. Prøv nattkopien, eller ta bare med filene."; }
  psql_() { som_postgres psql -X -q -v ON_ERROR_STOP=1 -h "$SOCK" -U bilder "$@"; }
  if [ ! -d "$K" ]; then
    psql_ -d postgres -c 'CREATE DATABASE bilder' >/dev/null || feil "Klarte ikke å lage en midlertidig database."
    zstd -dc -- "$K" | psql_ -d bilder >/dev/null || feil "Nattkopien er skadet eller kan ikke leses."
  fi
  psql_ -d bilder -tAc 'SELECT 1' >/dev/null 2>&1 || feil "Databasen i mappen er ikke fra Skjold Bilder."
  svar ok ;;

*) feil "Ukjent kommando." ;;
esac
