# Skjold Skriv-server (tidligere Kobling): Node 22 + TeX Live + smbclient. Bygges fra repo-roten.
# Imaget heter fortsatt ghcr.io/sebastiankristo/kobling-server, så eksisterende installasjoner får oppdateringen.
ARG RUNTIME=debian:trixie-slim
FROM node:22-bookworm-slim AS build
WORKDIR /src
COPY . .
# Valgfri hemmelighet «ca»: ekstra rot-sertifikat bak en TLS-inspiserende proxy.
RUN --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi \
 && corepack enable && pnpm install --frozen-lockfile && pnpm --filter @kobling/web build \
 && pnpm --filter @kobling/server deploy --legacy --prod /out

# Debian 13 (trixie) har TeX Live 2024. RUNTIME kan overstyres (f.eks. ubuntu:24.04) der Debian-speilene ikke er tilgjengelige.
FROM ${RUNTIME}
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      texlive-latex-extra texlive-pictures texlive-science texlive-lang-european latexmk dvisvgm \
      smbclient zstd tar ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*
# TeX kjører som en egen bruker med tom HOME (apps/server/src/tex-sandkasse.js). Fontlisten til LuaLaTeX lages her,
# i systemmappen, så den ikke må bygges på nytt ved hver kompilering.
RUN (TEXMFVAR=/var/lib/texmf luaotfload-tool -u >/dev/null 2>&1 || true)
COPY --from=build /usr/local/bin/node /usr/local/bin/node
# cloudflared for Skjold-adressen (tunnel via Skjold Cloud). Offisiell statisk binær fra GitHub, låst til én versjon
# og sjekket mot SHA-256. TARGETARCH settes av buildx (amd64 eller arm64).
ARG TARGETARCH
ARG CLOUDFLARED_VERSION=2026.10.7
ARG CLOUDFLARED_SHA256_AMD64=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872
ARG CLOUDFLARED_SHA256_ARM64=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775
RUN --mount=type=secret,id=ca,required=false \
    set -e; arch="${TARGETARCH:-$(dpkg --print-architecture)}"; \
    case "$arch" in amd64) sum="$CLOUDFLARED_SHA256_AMD64" ;; arm64) sum="$CLOUDFLARED_SHA256_ARM64" ;; *) echo "cloudflared: ukjent arkitektur $arch" >&2; exit 1 ;; esac; \
    if [ -f /run/secrets/ca ]; then ca="--cacert /run/secrets/ca"; else ca=""; fi; \
    curl -fsSL $ca -o /usr/local/bin/cloudflared "https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-${arch}"; \
    echo "$sum  /usr/local/bin/cloudflared" | sha256sum -c -; \
    chmod 755 /usr/local/bin/cloudflared; cloudflared --version
WORKDIR /app
COPY --from=build /out /app
COPY --from=build /src/apps/web/dist /app/web
ENV KOBLING_DATA=/data KOBLING_WEB_DIR=/app/web KOBLING_LISTEN_PORT=8080 KOBLING_INSTALL=docker NODE_ENV=production
VOLUME /data
EXPOSE 8080 8443
HEALTHCHECK --interval=30s --timeout=5s CMD curl -fsS http://127.0.0.1:8080/api/health || exit 1
CMD ["node", "src/index.js"]
