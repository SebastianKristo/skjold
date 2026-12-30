# ---- Build web client ----
FROM node:22-bookworm-slim AS web
WORKDIR /src/web
COPY web/package*.json ./
RUN npm ci || npm install
COPY web/ ./
RUN npm run build

# ---- Build server ----
FROM node:22-bookworm-slim AS server
WORKDIR /src/server
COPY server/package*.json ./
RUN npm ci || npm install
COPY server/ ./
RUN npm run build && npm prune --omit=dev

# Node runtime to copy into the Jellyfin image
FROM node:22-bookworm-slim AS noderuntime

# cloudflared for «Fjerntilgang via Skjold Cloud» (Skjold starts it itself with the tunnel token it gets from Skjold Cloud)
FROM debian:bookworm-slim AS cloudflared
ARG TARGETARCH
ARG CLOUDFLARED_VERSION=latest
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
 && if [ "$CLOUDFLARED_VERSION" = "latest" ]; then base=https://github.com/cloudflare/cloudflared/releases/latest/download; \
    else base=https://github.com/cloudflare/cloudflared/releases/download/$CLOUDFLARED_VERSION; fi \
 && curl -fsSL -o /cloudflared "$base/cloudflared-linux-${TARGETARCH:-amd64}" \
 && chmod +x /cloudflared && /cloudflared --version

# wireproxy for den innebygde VPN-utgangen i Direkte-TV («Proton VPN / WireGuard (innebygd)», docs/DIREKTE-TV.md).
# WireGuard helt i brukerrom (wireguard-go med netstack) med en lokal HTTP-proxy: trenger verken NET_ADMIN eller
# /dev/net/tun. ISC-lisens, github.com/whyvl/wireproxy (tidligere octeep/wireproxy, Go-modulen heter nå windtf/wireproxy).
# Bygget fra kilden på en fast commit (v1.1.3): ifølge release-arbeidsflyten deres havner de ferdige filene under en
# rullerende tagg («wireproxy») uten sjekksumfil. git sjekker commiten, og go.sum sjekker alle avhengighetene (go mod
# verify). Krysskompilert på byggemaskinen (CGO av), så arm64 bygges like raskt som amd64.
FROM --platform=$BUILDPLATFORM golang:1.26-bookworm AS wireproxy
ARG TARGETOS
ARG TARGETARCH
ARG WIREPROXY_VERSION=v1.1.3
ARG WIREPROXY_COMMIT=31a9a34498267d7fb8aeff05aba79d929b15eb39
RUN git clone --filter=blob:none https://github.com/whyvl/wireproxy /src/wireproxy \
 && cd /src/wireproxy && git checkout --detach "$WIREPROXY_COMMIT" \
 && test "$(git rev-parse HEAD)" = "$WIREPROXY_COMMIT" \
 && go mod download && go mod verify \
 && CGO_ENABLED=0 GOOS=${TARGETOS:-linux} GOARCH=${TARGETARCH:-amd64} \
    go build -trimpath -ldflags "-s -w -X main.version=$WIREPROXY_VERSION" -o /wireproxy ./cmd/wireproxy

# Comskip for reklamehopp i opptak av Direkte-TV (GPL-2.0, github.com/erikkaashoek/Comskip). Bygget fra kilden mot
# Debians FFmpeg-biblioteker (Debian 13 «trixie», samme som Jellyfin 10.11-bildet); kjøretidsbibliotekene legges inn under.
# Skjold kjører comskip som et eget program og leser .edl-filen (docs/DIREKTE-TV.md § Opptak).
FROM debian:trixie-slim AS comskip
ARG COMSKIP_REF=0b0785b320dc15a3cf497a7ed6731a930debee94
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git build-essential autoconf automake libtool \
      pkg-config libargtable2-dev libavformat-dev libavcodec-dev libavutil-dev libswscale-dev \
 && git clone https://github.com/erikkaashoek/Comskip /src/comskip \
 && cd /src/comskip && git checkout "$COMSKIP_REF" \
 && ./autogen.sh && ./configure && make -j"$(nproc)" \
 && install -m 0755 comskip /usr/local/bin/comskip && strip /usr/local/bin/comskip \
 && (/usr/local/bin/comskip --help 2>&1 || true) | head -3

# Silo FFmpeg (github.com/Silo-Server/silo-ffmpeg) for Skjolds egen omkoding (HLS og nedlastinger): bygger på
# jellyfin-ffmpeg og legger til HDR → SDR-tonemapping med skalering i ett steg, på grafikkortet (CUDA for NVIDIA,
# OpenCL for Intel/AMD) og på prosessoren (SIMD). Kildekoden er LGPL-2.1+, de ferdige filene GPLv3+ (lisensene følger
# med i /opt/silo-ffmpeg/share/licenses). Jellyfin bruker fortsatt sin egen jellyfin-ffmpeg. Sjekksummene står fast.
FROM debian:trixie-slim AS siloffmpeg
ARG TARGETARCH
ARG SILO_FFMPEG_VERSION=8.1.3-silo8
ARG SILO_FFMPEG_SHA256_AMD64=94006c913565b6f87836387e0344d86fafdd1eac85d9cf74a84d057ff0121ea1
ARG SILO_FFMPEG_SHA256_ARM64=bb49450970dbd0fb478d955cf240e0c568033694ee16c1cb502b4bc1e1f60149
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
 && arch="${TARGETARCH:-amd64}" \
 && if [ "$arch" = "arm64" ]; then sum="$SILO_FFMPEG_SHA256_ARM64"; else sum="$SILO_FFMPEG_SHA256_AMD64"; fi \
 && curl -fsSL -o /tmp/silo.tar.gz "https://github.com/Silo-Server/silo-ffmpeg/releases/download/v${SILO_FFMPEG_VERSION}/silo-ffmpeg-${SILO_FFMPEG_VERSION}-linux-${arch}.tar.gz" \
 && echo "$sum  /tmp/silo.tar.gz" | sha256sum -c - \
 && tar -xzf /tmp/silo.tar.gz -C /opt \
 && test -x /opt/silo-ffmpeg/bin/ffmpeg

# ---- Runtime: official Jellyfin image + Node 22 ----
# One container runs Skjold (port 7979) and the bundled Jellyfin engine, which Skjold starts as a child process
# bound to 127.0.0.1:8096 only (no extra public port – the base image's EXPOSE 8096 is only metadata, nothing listens publicly).
# jellyfin-ffmpeg (chromaprint, zscale tonemapping, VAAPI/QSV/NVENC drivers) is used by Skjold too; Skjolds egen
# omkoding bruker Silo FFmpeg (SKJOLD_TRANSCODE_FFMPEG), og faller tilbake til jellyfin-ffmpeg hvis den ikke svarer.
FROM jellyfin/jellyfin:10.11.11@sha256:aefb67e6a7ff1debdd154a78a7bbb780fd0c873d8639210a7f6a2016ad2b35db
COPY --from=noderuntime /usr/local/bin/node /usr/local/bin/node
COPY --from=cloudflared /cloudflared /usr/local/bin/cloudflared
COPY --from=comskip /usr/local/bin/comskip /usr/local/bin/comskip
COPY --from=wireproxy /wireproxy /usr/local/bin/wireproxy
COPY --from=siloffmpeg /opt/silo-ffmpeg /opt/silo-ffmpeg
ARG TARGETARCH
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini ca-certificates python3-av python3-pil tesseract-ocr tesseract-ocr-nor tesseract-ocr-dan tesseract-ocr-swe tesseract-ocr-fin tesseract-ocr-deu tesseract-ocr-fra tesseract-ocr-spa python3-gi gir1.2-gstreamer-1.0 gir1.2-gst-plugins-base-1.0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-plugins-ugly gstreamer1.0-libav \
      libargtable2-0 libavformat61 libavcodec61 libavutil59 libswscale8 \
 && apt-get install -y --no-install-recommends \
      libass9 libbluray2 libchromaprint1 libdav1d7 libdrm2 libfontconfig1 libfreetype6 libfribidi0 libgmp10 \
      libgnutls30t64 libharfbuzz0b libmp3lame0 libopenmpt0t64 libopus0 libshaderc1 libsvtav1enc2 libtheora0 libva2 \
      libva-drm2 libvorbis0a libvorbisenc2 libvpx9 libvulkan1 libwebp7 libwebpmux3 libx265-215 libxml2 libzimg2 \
      libzvbi0t64 ocl-icd-libopencl1 \
 && if [ "${TARGETARCH:-amd64}" = "amd64" ]; then apt-get install -y --no-install-recommends libvpl2 libmfx-gen1.2; fi \
 && rm -rf /var/lib/apt/lists/* \
 && ! ldd /opt/silo-ffmpeg/bin/ffmpeg | grep "not found" \
 && /opt/silo-ffmpeg/bin/ffmpeg -hide_banner -filters | grep -q silo_tonemap \
 && node --version \
 && (comskip --help 2>&1 || true) | grep -qi comskip \
 && wireproxy --version
WORKDIR /app
COPY --from=server /src/server/node_modules ./server/node_modules
COPY --from=server /src/server/dist ./server/dist
COPY --from=server /src/server/package.json ./server/package.json
COPY server/helpers ./server/helpers
COPY --from=server /src/server/comskip.ini ./server/comskip.ini
COPY --from=web /src/web/dist ./web/dist
# The base image preloads jemalloc for every process – Skjold re-adds it only for the Jellyfin child (see engine/jellyfin/managed.ts).
ENV NODE_ENV=production \
    LD_PRELOAD= \
    SKJOLD_DATA_DIR=/config \
    SKJOLD_WEB_DIR=/app/web/dist \
    SKJOLD_PORT=7979 \
    SKJOLD_ENGINE=jellyfin \
    SKJOLD_JELLYFIN_BIN=/jellyfin/jellyfin \
    SKJOLD_JELLYFIN_FFMPEG=/usr/lib/jellyfin-ffmpeg/ffmpeg \
    SKJOLD_FFMPEG=/usr/lib/jellyfin-ffmpeg/ffmpeg \
    SKJOLD_FFPROBE=/usr/lib/jellyfin-ffmpeg/ffprobe \
    SKJOLD_TRANSCODE_FFMPEG=/opt/silo-ffmpeg/bin/ffmpeg \
    SKJOLD_COMSKIP=/usr/local/bin/comskip \
    SKJOLD_WIREPROXY=/usr/local/bin/wireproxy \
    SKJOLD_RECORDINGS_DIR=/media/opptak \
    XDG_CACHE_HOME=/config/cache
VOLUME ["/config"]
EXPOSE 7979
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:7979/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--disable-warning=ExperimentalWarning", "server/dist/index.js"]
