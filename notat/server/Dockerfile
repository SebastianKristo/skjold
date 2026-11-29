FROM node:22-alpine
# cloudflared for tunnelen til Skjold Cloud: offisiell statisk binær, sjekket med SHA-256.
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
    chmod +x /usr/local/bin/cloudflared
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
RUN mkdir -p /data/files && chown node /data/files
USER node
EXPOSE 3000
CMD ["node", "index.js"]
