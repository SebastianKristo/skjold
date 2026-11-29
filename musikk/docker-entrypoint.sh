#!/bin/sh
# Gir data-mappa riktig eier (også når den er en bind mount laget av root), og kjører serveren som «node».
set -e
if [ "$(id -u)" = "0" ]; then
  mkdir -p "${KLANG_DATA_DIR:-/data}"
  chown -R node:node "${KLANG_DATA_DIR:-/data}"
  exec su-exec node "$@"
fi
exec "$@"
