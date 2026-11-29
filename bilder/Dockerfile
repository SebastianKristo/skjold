# Skjold Bilder: serveren med web-appen innebygd (ghcr.io/sebastiankristo/skjold/bilder).
#   docker build -t skjold-bilder bilder
# Maskinlæringen er et eget image (bilder/ml → skjold/bilder-ml).

# ---- 1. Web-appen (bilder/app eksportert til web) ----
FROM node:22-alpine AS web
WORKDIR /app
COPY app/package.json app/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app ./
RUN npx expo export --platform web --output-dir dist

# ---- 2. Serveren ----
FROM node:22-alpine AS server
WORKDIR /src
COPY server/package.json server/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

# ---- 3. Kjøre-image ----
FROM node:22-alpine
# ffmpeg: video. exiftool (perl): EXIF og GPS. heif-convert (libheif-tools): HEIC fra iPhone.
RUN apk add --no-cache ffmpeg exiftool perl libheif-tools tzdata ca-certificates \
 && mkdir -p /data/upload /srv/web && chown -R node:node /data
ENV NODE_ENV=production \
    PORT=2283 \
    UPLOAD_DIR=/data/upload \
    WEB_DIR=/srv/web \
    ML_URL=http://skjold-bilder-ml:3003 \
    EXIFTOOL_PATH=/usr/bin/exiftool
WORKDIR /srv/server
COPY --from=server /src/package.json ./
COPY --from=server /src/node_modules ./node_modules
COPY --from=server /src/dist ./dist
COPY server/data ./data
COPY --from=web /app/dist /srv/web
USER node
VOLUME ["/data/upload"]
EXPOSE 2283
LABEL org.opencontainers.image.title="Skjold Bilder" \
      org.opencontainers.image.description="Bilder og video med personer, steder, ting og kart. Basert på Immich." \
      org.opencontainers.image.licenses="AGPL-3.0-only"
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:2283/api/health || exit 1
CMD ["node", "dist/index.js"]
