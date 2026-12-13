# Skjold Torden i Docker: været for stedene dine, med data fra MET Norway. Ingen avhengigheter utenom Node 22 (node:sqlite).
#
#   /data   databasen torden.db (brukere, steder og cachen mot kildene) og Skjold Cloud-koblingen (cloud.json)   (DATA_DIR)
#
# Valgfritt: FROST_CLIENT_ID (observasjoner fra frost.met.no). Storm i sammenligningen krever avtale med StormGeo.
FROM node:22-alpine
RUN apk add --no-cache tzdata ca-certificates su-exec
# cloudflared: tunnelen til Skjold Cloud (Skjold-adressen). Serveren starter den når koblingen gir et tunnel-token.
# Offisiell statisk binær, sjekket med SHA-256, for amd64 og arm64.
ARG TARGETARCH
ARG CLOUDFLARED_VERSION=2026.10.7
RUN set -eu; \
    ARCH="${TARGETARCH:-amd64}"; \
    case "$ARCH" in \
      amd64) SUM=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872 ;; \
      arm64) SUM=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775 ;; \
      *) echo "cloudflared finnes ikke for $ARCH" >&2; exit 1 ;; \
    esac; \
    wget -qO /usr/local/bin/cloudflared "https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-${ARCH}"; \
    echo "$SUM  /usr/local/bin/cloudflared" | sha256sum -c -; \
    chmod 755 /usr/local/bin/cloudflared

WORKDIR /app
COPY package.json server.js ./
COPY src ./src
COPY public ./public
ARG BUILD=""
RUN echo "$BUILD" > VERSION && mkdir -p /data && chown node:node /data
# Starter som root bare for å gi /data riktig eier, og bytter så til PUID:PGID (docker-entrypoint.sh).
COPY docker-entrypoint.sh /usr/local/bin/

ENV NODE_ENV=production PORT=8282 DATA_DIR=/data TZ=Europe/Oslo
VOLUME ["/data"]
EXPOSE 8282
LABEL org.opencontainers.image.title="Skjold Torden" \
      org.opencontainers.image.description="Været for stedene dine: nå, varsel, 10 og 21 dager, andre forhold og kart. Data fra MET Norway (CC BY 4.0)." \
      org.opencontainers.image.licenses="MIT"
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.js"]
