# Skjold Drive: serveren med web-appen innebygd (ghcr.io/sebastiankristo/skjold/drive).
#   docker build -t skjold-drive drive
# Data (drive.db, miniatyrer) i /data, filene i /filer.

# ---- 1. Web-appen (drive/web) ----
# Node under QEMU kan stoppe i npm ci. Bygg statiske filer og JS på byggemaskinen.
FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./
RUN npm run build

# ---- 2. Serveren ----
FROM --platform=$BUILDPLATFORM node:22-alpine AS server
WORKDIR /src
COPY server/package.json server/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build

# Installer produksjonspakker for målet. Sharp bruker ferdigbygde musl-pakker.
FROM --platform=$BUILDPLATFORM node:22-alpine AS deps
WORKDIR /src
COPY server/package.json server/package-lock.json ./
ARG TARGETARCH
RUN set -eu; \
    case "$TARGETARCH" in amd64) cpu=x64 ;; arm64) cpu=arm64 ;; *) exit 1 ;; esac; \
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund --cpu="$cpu" --os=linux --libc=musl; \
    test -f "node_modules/@img/sharp-linuxmusl-$cpu/lib/sharp-linuxmusl-$cpu.node"; \
    test -d "node_modules/@img/sharp-libvips-linuxmusl-$cpu/lib"

# ---- 3. Kjøre-image ----
FROM node:22-alpine
# ffmpeg: bilder fra videoer. poppler-utils (pdftoppm): første side av PDF-er. sharp har egne biblioteker.
# font-dejavu: skrift til reserve-miniatyrene av dokumenter (tekstside.ts) når Skjold Kontor ikke svarer.
# samba-client (smbclient): import fra nettverksdeling (SMB2/3) uten mount og uten privilegier. Se server/src/smb/klient.ts.
# tesseract-ocr (+ norsk og engelsk): tekstgjenkjenning i skanne-innboksen, så skannede PDF-er blir søkbare.
# (Alpine-navnene; på Debian heter de tesseract-ocr og tesseract-ocr-nor.) Se server/src/skann/index.ts.
RUN apk add --no-cache restic rclone ffmpeg poppler-utils font-dejavu samba-client tesseract-ocr tesseract-ocr-data-nor tesseract-ocr-data-eng tzdata ca-certificates su-exec \
 && mkdir -p /data /filer /srv/web && chown -R node:node /data /filer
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
ENV NODE_ENV=production \
    PORT=8484 \
    DATA_DIR=/data \
    FILES_DIR=/filer \
    WEB_DIR=/srv/web
WORKDIR /srv/server
COPY --from=server /src/package.json ./
COPY --from=deps /src/node_modules ./node_modules
COPY --from=server /src/dist ./dist
COPY --from=web /web/dist /srv/web
# Starter som root og bytter til PUID:PGID etter at mappene har fått riktig eier (docker-entrypoint.sh).
COPY docker-entrypoint.sh /usr/local/bin/
VOLUME ["/data", "/filer"]
EXPOSE 8484
LABEL org.opencontainers.image.title="Skjold Drive" \
      org.opencontainers.image.description="Filene dine på din egen server: mapper, deling, versjoner, synk og WebDAV. Vår egen kode." \
      org.opencontainers.image.licenses="MIT"
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:8484/api/health || exit 1
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]
