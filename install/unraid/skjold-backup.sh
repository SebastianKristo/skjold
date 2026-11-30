#!/bin/bash
# UTGÅTT: dette User Scriptet heter nå skjold-nattkopi (install/unraid/skjold-nattkopi.sh).
# Det tynne skallet under henter og kjører det nye skriptet med innstillingene her. Lag gjerne et nytt User Script
# med navnet skjold-nattkopi og innholdet i skjold-nattkopi.sh, og slett dette.
# Skjold Backup er nå navnet på backupprogrammet med versjoner (malen skjold-backup.xml).

export LOKAL=/mnt/user/backup/skjold        # lokal kopi; la stå tom ("") for ingen lokal kopi
export MUSIKK=/mnt/user/media/musikk         # musikken (samme som i Navidrome-malen)
export BILDER=/mnt/user/bilder/skjold        # bildene i Skjold Bilder (samme som i skjold-bilder-malen)
export DRIVE=/mnt/user/drive                 # filene i Skjold Drive (samme som «Filer» i skjold-drive-malen)
export APP=/mnt/user/appdata
export DAGER=14                              # hvor mange dager databasekopiene beholdes

set -u
URL=https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/skjold-nattkopi.sh
S="$APP/skjold/hytte/.skjold-nattkopi-unraid.sh"
mkdir -p "$APP/skjold/hytte"
curl -fsSL "$URL" -o "$S.ny" && mv "$S.ny" "$S"
[ -f "$S" ] || { echo "Fant ikke skjold-nattkopi.sh (ingen nett?)"; exit 1; }
echo "Merk: skjold-backup er utgått og kjører nå skjold-nattkopi."
exec bash "$S"
