# Skjold Notat i én container: ghcr.io/sebastiankristo/skjold-notat
#
#   Postgres 16 med pgvector   samme image-familie som den gamle databasecontaineren (pgvector/pgvector:pg16, Debian),
#                              så datamappa (…/notat/db) kan monteres rett inn. Bare på 127.0.0.1 og unix-socketen.
#   API-et                     Node 22 (server/), port 3000 på 127.0.0.1
#   Web-appen                  Caddy med web-appen (port 80, og 443 med eget domene i DOMAIN)
#   Sikkerhetskopien           til SMB (server/backup/backup.mjs), port 8090 på 127.0.0.1
#   Nattlig databasekopi       notat-nattkopi til /hytte (montert fra <data>/hytte)
#
# Prosessvakten er tini + server/docker/start.sh. Mapper: /var/lib/postgresql/data (databasen), /data/files (vedlegg),
# /caddy (sertifikater, bare med DOMAIN) og /hytte (nattlige kopier, valgfri).
# Bygges fra repo-roten:  docker build -t skjold-notat .
# De gamle imagene (skjold-notat-api, -web og -backup) bygges fortsatt en stund, for dem som ikke har gått over ennå.

# ---------- Web-appen (samme for alle plattformer) ----------
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS web
WORKDIR /src
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 SHARP_IGNORE_GLOBAL_LIBVIPS=1
COPY package*.json ./
# Utskriftstillegget for mobilappene er en lokal pakke (file:native/utskrift) og må finnes før npm ci
COPY native ./native
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

# ---------- API-et og backupen (bare JavaScript, ingen native moduler) ----------
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS api
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY server/ ./
RUN rm -rf test docker updater backup/Dockerfile Dockerfile web.Dockerfile docker-compose.yml Caddyfile .env .env.example .dockerignore .gitignore backups

# ---------- cloudflared for tunnelen til Skjold Cloud: offisiell statisk binær, sjekket med SHA-256 ----------
FROM alpine:3.20 AS cloudflared
ARG TARGETARCH
ARG CLOUDFLARED_VERSION=2026.10.7
RUN set -eu; \
    case "${TARGETARCH:-amd64}" in \
      amd64) sum=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872 ;; \
      arm64) sum=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775 ;; \
      *) echo "cloudflared finnes ikke for ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    wget -qO /cloudflared "https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-${TARGETARCH:-amd64}"; \
    echo "${sum}  /cloudflared" | sha256sum -c -; \
    chmod +x /cloudflared

FROM node:22-bookworm-slim AS node
FROM caddy:2 AS caddy

# ---------- Det ferdige imaget ----------
FROM pgvector/pgvector:pg16
# pg_dump/pg_restore 17 i tillegg til 16: kopiene den gamle backup-containeren la på NAS-en, er laget med 17.
RUN set -eux; \
    sed -i -E 's/( main 16)$/\1 17/' /etc/apt/sources.list.d/pgdg.list; \
    apt-get update; \
    apt-get install -y --no-install-recommends tini smbclient zstd openssl tar tzdata ca-certificates libstdc++6 postgresql-client-17; \
    rm -rf /var/lib/apt/lists/*; \
    groupadd -g 1000 node; useradd -u 1000 -g node -M -d /app -s /usr/sbin/nologin node; \
    groupadd --system caddy; useradd --system -g caddy -M -d /caddy -s /usr/sbin/nologin caddy; \
    /usr/lib/postgresql/17/bin/pg_restore --version

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY --from=cloudflared /cloudflared /usr/local/bin/cloudflared
COPY --from=api /app /app/server
COPY --from=web /src/dist /srv/web
COPY server/docker/Caddyfile /etc/caddy/Caddyfile
COPY --chmod=755 server/docker/start.sh /usr/local/bin/notat-start
COPY --chmod=755 server/docker/nattkopi.sh /usr/local/bin/notat-nattkopi
COPY --chmod=755 server/docker/helse.sh /usr/local/bin/notat-helse
RUN set -eux; node --version; caddy version; cloudflared --version; \
    mkdir -p /data/files /caddy; chown node:node /data/files; chown caddy:caddy /caddy

# Postgres 16 først i PATH: pg_dump og psql (også med «docker exec») har samme versjon som databasen.
ENV PATH=/usr/lib/postgresql/16/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    NODE_ENV=production \
    POSTGRES_USER=marg \
    POSTGRES_DB=marg \
    FILES_DIR=/data/files \
    BACKUP_URL=http://127.0.0.1:8090 \
    SKJOLD_CLOUD_UPSTREAM=skjold-notat \
    DOMAIN=:80 \
    XDG_DATA_HOME=/caddy \
    XDG_CONFIG_HOME=/tmp/caddy-config \
    TZ=Europe/Oslo

EXPOSE 80 443
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=15s --start-period=120s --retries=3 CMD ["notat-helse"]
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/notat-start"]
CMD []
