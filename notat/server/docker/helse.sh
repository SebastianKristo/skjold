#!/bin/bash
# Helsesjekk (HEALTHCHECK): Postgres svarer (når den kjører her), og API-et svarer bak Caddy-porten innenfra.
set -u
if [ -z "${DATABASE_URL:-}" ]; then
  pg_isready -q -h 127.0.0.1 -p 5432 -U "${POSTGRES_USER:-marg}" || exit 1
fi
exec node -e "fetch('http://127.0.0.1:3000/api/health',{signal:AbortSignal.timeout(8000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
