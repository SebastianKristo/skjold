#!/bin/sh
# Starter Skjold Drive som PUID:PGID (standard 1000:1000; på Unraid 99:100, så filene kan åpnes over SMB).
# Starter containeren som root, får mappene riktig eier før serveren startes. Da slipper du chown for hånd.
set -e
if [ "$(id -u)" = 0 ]; then
  U=${PUID:-1000}; G=${PGID:-1000}
  for d in "${DATA_DIR:-/data}" "${FILES_DIR:-/filer}"; do
    mkdir -p "$d"
    if [ "$(stat -c %u:%g "$d")" != "$U:$G" ]; then
      echo "Gir $d eieren $U:$G (første gang, eller PUID/PGID er endret) …"
      chown -R "$U:$G" "$d"
    fi
  done
  export HOME=/tmp
  exec su-exec "$U:$G" "$@"
fi
exec "$@"
