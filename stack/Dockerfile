FROM node:22-alpine
# cloudflared for Skjold-adressen (tunnel via Skjold Cloud). Offisiell statisk binær, sjekket med SHA-256.
ARG TARGETARCH
ARG CLOUDFLARED_VERSION=2026.10.7
RUN set -eu; \
    case "${TARGETARCH:-amd64}" in \
      amd64) sum=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872 ;; \
      arm64) sum=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775 ;; \
      *) echo "cloudflared finnes ikke for ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    wget -qO /usr/local/bin/cloudflared "https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-${TARGETARCH:-amd64}"; \
    echo "${sum}  /usr/local/bin/cloudflared" | sha256sum -c -; \
    chmod 755 /usr/local/bin/cloudflared
WORKDIR /app
COPY server.js cloud.js skjold-cloud-status.js skjold-login.js reserve.js kryss.js appvelger.js brukere.js bolig.js helse.js trygg-tilkobling.js delt-tilgang.js statusside.js ./
COPY public ./public
ENV PORT=7575 DATA_DIR=/app/data NODE_ENV=production
VOLUME /app/data
EXPOSE 7575
LABEL net.unraid.docker.icon="https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/skjold-stack.png" \
      net.unraid.docker.webui="http://[IP]:[PORT:7575]/" \
      org.opencontainers.image.source="https://github.com/SebastianKristo/skjold"
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:7575/api/health || exit 1
CMD ["node","server.js"]
