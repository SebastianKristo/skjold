#!/bin/bash
# Skjold-reserven: hjem henter endringene fra hytta («Gi tilbake» når hytta bare har lesetilgang hjemme).
#
# Kjøres på Unraid (terminalen), med adressen og engangskoden Skjold Backup på hytta viser under Reserve:
#   bash skjold-hent-tilbake.sh http://hytta.eksempel.ts.net:8090 <kode>
#
# Slik går det:
#   1. Henter planen fra hytta (hvilke containere, databaser og mapper).
#   2. Tar vare på det som finnes hjemme FØR noe endres: ZFS-snapshot hvis mappa ligger på ZFS, og alltid en kopi av
#      databasene (og av filer som byttes ut) i SIKRING (standard /mnt/user/appdata/skjold-reserve-sikring/<tid>).
#   3. Stopper appene hjemme, henter databasene og filene, legger dem på plass (rsync --update, ingen sletting),
#      starter containerne igjen og melder fra til hytta.
#
# Hytta får aldri skrive hjemme. Skriptet godtar bare containere som heter skjold-* og stier under /mnt/.
# Krever curl, rsync, tar og docker (finnes på Unraid).
set -euo pipefail
URL="${1:?Bruk: $0 <adressen til Skjold Backup på hytta> <kode>}"; URL="${URL%/}"
KODE="${2:?Mangler koden fra Skjold Backup på hytta}"
TID=$(date +%Y-%m-%d_%H%M%S)
SIKRING="${SIKRING:-/mnt/user/appdata/skjold-reserve-sikring}/$TID"
TMP=$(mktemp -d /tmp/skjold-tilbake.XXXXXX)
trap 'rm -rf "$TMP"' EXIT

ok() { printf '  \342\234\223 %s\n' "$*"; }
nei() { printf '  \342\234\227 %s\n' "$*" >&2; }
hent() { curl -fsS --max-time 3600 -H "x-skjold-kode: $KODE" "$URL/api/reserve/tilbake/$1"; }
meld() { curl -fsS -X POST -H "x-skjold-kode: $KODE" "$URL/api/reserve/tilbake/ferdig?ok=$1&feil=$(printf %s "${2:-}" | od -An -tx1 | tr -d ' \n' | sed 's/../%&/g')" >/dev/null || true; }
feil() { nei "$*"; nei "Det gamle ligger i $SIKRING. Hytta leder videre."; meld 0 "$*"; exit 1; }
container() { [[ "$1" =~ ^skjold-[A-Za-z0-9_.-]+$ ]] || feil "Ugyldig container fra hytta: $1"; }
ROT="${SKJOLD_TILLAT_ROT:-/mnt/}"   # stiene fra hytta må ligge her under (testene bruker en annen)
sti() { [[ "$1" == "$ROT"* && "$1" != *..* ]] || feil "Ugyldig sti fra hytta: $1"; }

echo "Skjold-reserven: henter endringene fra $URL"
hent plan > "$TMP/plan" || { nei "Fikk ikke planen. Er koden riktig, og er hytta på tailnetet?"; exit 1; }
ok "Planen er hentet ($(wc -l < "$TMP/plan") steg)"
mkdir -p "$SIKRING"

# 1. Ta vare på det gamle (før noe stoppes eller endres)
SNAPS=""
while IFS=$'\t' read -r type id a b c; do
  case "$type" in
    sqlite) sti "$a"; [ -f "$a" ] && cp -p "$a" "$SIKRING/$(basename "$a")" && ok "Kopi av $(basename "$a") i $SIKRING" ;;
    mappe)
      sti "$a"
      if command -v zfs >/dev/null 2>&1 && ds=$(zfs list -H -o name "$a" 2>/dev/null) && [ -n "$ds" ]; then
        case " $SNAPS " in *" $ds "*) ;; *) zfs snapshot "$ds@skjold-for-tilbakeforing-$TID" && ok "ZFS-snapshot $ds@skjold-for-tilbakeforing-$TID"; SNAPS="$SNAPS $ds" ;; esac
      fi ;;
  esac
done < "$TMP/plan"

# 2. Stopp appene hjemme
while IFS=$'\t' read -r type id a b c; do
  [ "$type" = stopp ] || continue; container "$id"
  if [ "$(docker inspect -f '{{.State.Running}}' "$id" 2>/dev/null)" = true ]; then docker stop "$id" >/dev/null && ok "Stoppet $id"; fi
done < "$TMP/plan"

# 3. Hent og legg på plass
while IFS=$'\t' read -r type id a b c; do
  case "$type" in
    sqlite)
      hent "fil?id=$id" > "$TMP/$id" || feil "Fikk ikke hentet $(basename "$a")"
      head -c 16 "$TMP/$id" | grep -q 'SQLite format 3' || feil "$(basename "$a") fra hytta er ikke en SQLite-database"
      rm -f "$a-wal" "$a-shm" "$a-journal"
      install -m 644 "$TMP/$id" "$a.ny"; [ -f "$SIKRING/$(basename "$a")" ] && chown --reference="$SIKRING/$(basename "$a")" "$a.ny" 2>/dev/null || true
      mv "$a.ny" "$a" && ok "$(basename "$a") er lagt på plass" ;;
    pg)
      container "$a"; [[ "$b$c" =~ ^[A-Za-z0-9_-]+$ ]] || feil "Ugyldig database fra hytta"
      hent "fil?id=$id" > "$TMP/$id" || feil "Fikk ikke hentet databasen til $a"
      [ "$(head -c 5 "$TMP/$id")" = PGDMP ] || feil "Databasen til $a fra hytta er ikke en pg_dump"
      docker start "$a" >/dev/null
      for _ in $(seq 1 90); do docker exec "$a" pg_isready -q -U "$b" && break; sleep 1; done
      docker exec "$a" pg_dump -U "$b" -d "$c" -Fc > "$SIKRING/$a.pgdump" && ok "Kopi av databasen i $a i $SIKRING"
      # skjold-db-gjenopprett (Skjold Bilder: app og database i én container) setter appen på pause mens databasen legges inn.
      docker exec -i "$a" sh -c 'if command -v skjold-db-gjenopprett >/dev/null 2>&1; then exec skjold-db-gjenopprett "$1" "$2"; fi; dropdb -U "$1" --if-exists --force "$2" && createdb -U "$1" "$2" && pg_restore -U "$1" -d "$2" --no-owner --exit-on-error' sh "$b" "$c" < "$TMP/$id" \
        || feil "pg_restore feilet i $a (den gamle databasen ligger i $SIKRING/$a.pgdump)"
      # Er databasen i samme container som tjenesten (Skjold Notat), må tjenesten lese den nye databasen fra start.
      docker restart "$a" >/dev/null || nei "Fikk ikke startet $a på nytt (start den på nytt i Docker-fanen)"
      ok "Databasen i $a er lagt på plass" ;;
    mappe)
      mkdir -p "$TMP/$id"
      hent "mappe?id=$id" | tar -xf - -C "$TMP/$id" || feil "Fikk ikke hentet $a"
      # --update: nyere filer hjemme beholdes. --backup: filer som byttes ut, legges i SIKRING. Ingen sletting.
      rsync -a --update --backup --backup-dir="$SIKRING/filer$a" "$TMP/$id/" "$a/" && ok "$a er oppdatert"
      rm -rf "${TMP:?}/$id" ;;
  esac
done < "$TMP/plan"

# 4. Start tjenestene hjemme og meld fra
while IFS=$'\t' read -r type id a b c; do
  [ "$type" = start ] || continue; container "$id"
  docker start "$id" >/dev/null && ok "Startet $id" || nei "Fikk ikke startet $id (start den i Docker-fanen)"
done < "$TMP/plan"
meld 1
ok "Ferdig. Hjem leder igjen. Det gamle ligger i $SIKRING."
