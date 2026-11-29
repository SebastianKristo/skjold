#!/bin/bash
# Skjold – kopier klare for Hytte Backup (Unraid, plugin «User Scripts», kjør daglig kl. 03:15).
# Lager konsistente kopier av databasene til Skjold Notat og Skjold Skriv i /mnt/user/appdata/skjold-dokumenter/hytte.
# Hytte Backup på hytta henter hele /mnt/user/appdata/skjold-dokumenter over Tailscale.
DOK=/mnt/user/appdata/skjold-dokumenter
DAGER=14
d=$(date +%Y-%m-%d)
mkdir -p "$DOK/hytte"
# zstd hvis Unraid har det, ellers gzip
if command -v zstd >/dev/null; then PAKK="zstd -q -19 -f -o"; ENDE=zst; PAKKFIL="zstd -q -f --rm"; else PAKK="gzip -c >"; ENDE=gz; PAKKFIL="gzip -f"; fi
if docker ps --format '{{.Names}}' | grep -qx skjold-notat-db; then
  docker exec skjold-notat-db pg_dump -U marg -d marg | eval "$PAKK \"$DOK/hytte/notat-$d.sql.$ENDE\"" && echo "Notat: notat-$d.sql.$ENDE"
fi
if [ -f "$DOK/skriv/kobling.db" ]; then
  docker run --rm -v "$DOK:/dok" alpine:3.20 sh -c "apk add --no-cache sqlite >/dev/null && sqlite3 /dok/skriv/kobling.db \".backup '/dok/hytte/skriv-$d.db'\"" \
    && $PAKKFIL "$DOK/hytte/skriv-$d.db" && echo "Skriv: skriv-$d.db.$ENDE"
fi
find "$DOK/hytte" -type f -mtime +$DAGER -delete
date +%s > "$DOK/hytte/sist-ok"
