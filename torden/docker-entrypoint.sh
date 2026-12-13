#!/bin/sh
# Starter Skjold Torden som PUID:PGID (standard 1000:1000; på Unraid 99:100).
# Containeren starter som root og gir /data riktig eier før serveren startes. Da slipper du chown for hånd.
set -e
if [ "$(id -u)" = 0 ]; then
  U=${PUID:-1000}; G=${PGID:-1000}
  d="${DATA_DIR:-/data}"
  mkdir -p "$d"
  if [ "$(stat -c %u:%g "$d")" != "$U:$G" ]; then
    echo "Gir $d eieren $U:$G (første gang, eller PUID/PGID er endret) …"
    chown -R "$U:$G" "$d"
  fi
  export HOME=/tmp
  exec su-exec "$U:$G" "$@"
fi
exec "$@"
