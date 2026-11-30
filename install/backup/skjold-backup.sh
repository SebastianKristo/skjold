#!/bin/sh
# UTGÅTT: hjelpetjenesten heter nå Skjold Nattkopi (install/backup/skjold-nattkopi.sh).
# Dette tynne skallet finnes bare fordi eldre installasjoner laster ned denne adressen hver natt (tjenesten
# «skjold-backup» i Docker-stackene og Unraid User Script). Det henter og kjører det nye skriptet med de samme
# mappene og variablene. Oppdater compose-fila (tjenesten heter nå skjold-nattkopi) og kjør
# «docker compose up -d --remove-orphans», så forsvinner den gamle containeren.
# Skjold Backup er nå navnet på backupprogrammet med versjoner (backup/ i repoet).
set -u
DATA=${DATA:-/data}
URL=https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/backup/skjold-nattkopi.sh
S="$DATA/hytte/.skjold-nattkopi.sh"
mkdir -p "$DATA/hytte"
if command -v wget >/dev/null; then wget -qO "$S.ny" "$URL" && mv "$S.ny" "$S"
else curl -fsSL "$URL" -o "$S.ny" && mv "$S.ny" "$S"; fi
[ -f "$S" ] || { echo "Fant ikke nattkopi-skriptet (ingen nett?)"; exit 1; }
echo "Merk: skjold-backup.sh er utgått og kjører nå skjold-nattkopi.sh. Se docs/produkter/backup.md."
exec sh "$S"
