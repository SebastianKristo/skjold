# Skjold Musikk: serveren, web-appen og Navidrome i ett image.
#   docker build -t skjold-musikk .

# ---- 0. Navidrome (musikkbiblioteket, GPL-3.0, https://github.com/navidrome/navidrome) ----
# Låst til én versjon med sjekksum (digest for begge arkitekturene). Vi tar bare den ferdige binæren (musl, som Alpine)
# fra det offisielle imaget; den kjører inne i Skjold Musikk-containeren (docker-entrypoint.sh).
# Ny versjon: bytt taggen og digesten (docker buildx imagetools inspect deluan/navidrome:<versjon>). Aldri eldre enn
# den som har kjørt på dataene før: Navidrome oppgraderer databasen og kan ikke gå tilbake. docker-entrypoint.sh tar
# derfor en kopi av databasen før en ny versjon starter (se docs/navidrome.md).
FROM deluan/navidrome:0.66.0@sha256:3df0fca81d2b81d3ccff31ab654dff091f87925aaf88ff1724fc4a6baed2e04f AS navidrome

# ---- 1. Bygg serveren ----
# Node krasjer under QEMU på ARM64. Bygg JS og statiske filer én gang på
# byggemaskinen. Kjøremiljø, Navidrome og cloudflared følger fortsatt målet.
FROM --platform=$BUILDPLATFORM node:22-alpine AS server-build
WORKDIR /src/server
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev
# Stopp før publisering hvis serveren får native tillegg eller arkitekturkrav.
RUN node -e 'for (const [name,p] of Object.entries(require("./package-lock.json").packages)) if (!p.dev && (p.cpu || p.os || p.libc)) throw Error(name)' \
 && test -z "$(find node_modules -name '*.node' -print -quit)"

# ---- 2. Bygg web-appen (Expo) ----
FROM --platform=$BUILDPLATFORM node:22-alpine AS web-build
WORKDIR /src/app
ENV EXPO_OFFLINE=1 CI=1 MUSIKK_WEB_BUILD=1
COPY app/package.json app/package-lock.json ./
RUN npm ci --ignore-scripts
COPY app/ ./
RUN npx expo export --platform web --output-dir dist
# Komprimer nettkoden én gang. Behold originalene for klienter uten gzip.
RUN node -e 'const fs = require("node:fs"), z = require("node:zlib"); for (const file of fs.readdirSync("dist", { recursive: true })) if (/\.(js|css)$/.test(file)) fs.writeFileSync("dist/" + file + ".gz", z.gzipSync(fs.readFileSync("dist/" + file)))'

# ---- 3. Kjøre-image ----
FROM node:22-alpine
ENV NODE_ENV=production \
    KLANG_PORT=4747 \
    KLANG_DATA_DIR=/data \
    KLANG_WEB_DIR=/srv/web \
    KLANG_LYDBOK_DIR=/boker/lyd \
    KLANG_EBOK_DIR=/boker/ebok
WORKDIR /srv/server
COPY --from=server-build /src/server/package.json ./
COPY --from=server-build /src/server/node_modules ./node_modules
COPY --from=server-build /src/server/dist ./dist
COPY --from=web-build /src/app/dist /srv/web
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# yt-dlp: spiller sanger du ikke har fra YouTube Music (bruker Node som JavaScript-motor).
# ffmpeg + shazamio: «Hvilken sang er dette?» fra Android og web (iPhone bruker Apples ShazamKit).
RUN apk add --no-cache ffmpeg python3 py3-pip \
 && pip install --no-cache-dir --break-system-packages shazamio
COPY server/scripts/recognize.py server/scripts/yt_arbeider.py /srv/server/scripts/
ENV KLANG_RECOGNIZE="python3 /srv/server/scripts/recognize.py"
RUN apk add --no-cache su-exec tini python3 ca-certificates \
 && wget -qO /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
 && chmod a+rx /usr/local/bin/yt-dlp && chown node:node /usr/local/bin/yt-dlp \
 && mkdir -p /data && chown node:node /data && chmod +x /usr/local/bin/docker-entrypoint.sh
# cloudflared: tunnelen til Skjold Cloud. Startes av serveren når koblingen gir et tunnel-token.
# Offisiell statisk binær, med SHA-256-sjekk for amd64 og arm64.
ARG TARGETARCH
ARG CLOUDFLARED_VERSION=2026.10.7
RUN set -e; \
    ARCH="${TARGETARCH:-amd64}"; \
    case "$ARCH" in \
      amd64) SUM=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872 ;; \
      arm64) SUM=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775 ;; \
      *) echo "cloudflared: ukjent arkitektur $ARCH" >&2; exit 1 ;; \
    esac; \
    wget -qO /usr/local/bin/cloudflared "https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-${ARCH}"; \
    echo "$SUM  /usr/local/bin/cloudflared" | sha256sum -c -; \
    chmod a+rx /usr/local/bin/cloudflared
# Navidrome: binæren fra steg 0, og libwebp (omslag i WebP, som i det offisielle imaget).
COPY --from=navidrome /app/navidrome /usr/local/bin/navidrome
RUN apk add --no-cache libwebp \
 && for lib in libwebp libwebpdemux libwebpmux; do \
      f=$(ls /usr/lib/$lib.so.* 2>/dev/null | head -n1); [ -z "$f" ] || ln -sf "$(basename "$f")" /usr/lib/$lib.so; \
    done \
 && ND_DATAFOLDER=/tmp/nd ND_MUSICFOLDER=/tmp/nd /usr/local/bin/navidrome --version && rm -rf /tmp/nd
# Commit imaget er bygget fra (docker.yml sender BUILD). Vises i appen under Oppdateringer. Sist, så hurtigbufferen
# for lagene over ikke blir ugyldig ved hver commit.
ARG BUILD=lokal
ENV KLANG_BUILD=$BUILD
VOLUME ["/data"]
# 4533 = Navidrome, bare når NAVIDROME_UTE=true (ellers lytter den bare på 127.0.0.1 inne i containeren).
EXPOSE 4747 4748 4533
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:4747/api/health || exit 1
# docker-entrypoint.sh starter tini (som node) som PID 1: sender stoppsignalet videre og rydder opp underprosesser
# (Navidrome, ffmpeg, yt-dlp).
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]
