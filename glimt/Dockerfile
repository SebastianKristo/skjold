# Skjold Glimt i Docker: KI-chat mot din egen Ollama. Ingen avhengigheter utenom Node 22 (node:sqlite).
#
#   /data   databasen glimt.db, vedleggene og Skjold Cloud-koblingen (cloud.json)   (DATA_DIR)
#
# Ollama kjører ikke i dette imaget. Sett OLLAMA_URL til Ollama-serveren, f.eks. http://192.168.1.20:11434
# (flere skilles med komma). Husk OLLAMA_HOST=0.0.0.0 på Ollama-serveren, ellers svarer den bare på localhost.
# Eier Skjoldlab Ollama: OLLAMA_URL=http://<skjoldlab>:3000/api/ai/ollama og OLLAMA_NOKKEL=<tjenestenøkkel fra Skjoldlab>.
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

ENV NODE_ENV=production PORT=8686 DATA_DIR=/data TZ=Europe/Oslo
VOLUME ["/data"]
EXPOSE 8686
LABEL org.opencontainers.image.title="Skjold Glimt" \
      org.opencontainers.image.description="KI-chat med dine egne modeller, på din egen Ollama. Vår egen kode." \
      org.opencontainers.image.licenses="MIT"
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "server.js"]
