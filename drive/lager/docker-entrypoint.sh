#!/bin/sh
# Starter Skjold Drive Lager som PUID:PGID (standard 568:568, som brukeren «apps» på TrueNAS SCALE).
# Filene Lager lager på disken, eies av denne brukeren. Selve disken (DISK_MAPPE) endres ikke her:
# gi brukeren tilgang til datasettet i TrueNAS (se README). Bare /config får riktig eier av seg selv.
set -e
if [ "$(id -u)" = 0 ]; then
  U=${PUID:-568}; G=${PGID:-568}
  d="${CONFIG_DIR:-/config}"
  mkdir -p "$d"
  if [ "$(stat -c %u:%g "$d")" != "$U:$G" ]; then chown -R "$U:$G" "$d"; fi
  export HOME=/tmp
  exec su-exec "$U:$G" "$@"
fi
exec "$@"
