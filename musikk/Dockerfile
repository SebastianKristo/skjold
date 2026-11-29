# Skjold Klang Server + web-appen i ett image.
#   docker build -t skjold-klang .

# ---- 1. Bygg serveren ----
FROM node:22-alpine AS server-build
WORKDIR /src/server
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

# ---- 2. Bygg web-appen (Expo) ----
FROM node:22-alpine AS web-build
WORKDIR /src/app
ENV EXPO_OFFLINE=1 CI=1
COPY app/package.json app/package-lock.json ./
RUN npm ci --ignore-scripts
COPY app/ ./
RUN npx expo export --platform web --output-dir dist

# ---- 3. Kjøre-image ----
FROM node:22-alpine
ENV NODE_ENV=production \
    KLANG_PORT=4747 \
    KLANG_DATA_DIR=/data \
    KLANG_WEB_DIR=/srv/web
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
COPY server/scripts/recognize.py /srv/server/scripts/recognize.py
ENV KLANG_RECOGNIZE="python3 /srv/server/scripts/recognize.py"
RUN apk add --no-cache su-exec python3 ca-certificates \
 && wget -qO /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
 && chmod a+rx /usr/local/bin/yt-dlp && chown node:node /usr/local/bin/yt-dlp \
 && mkdir -p /data && chown node:node /data && chmod +x /usr/local/bin/docker-entrypoint.sh
VOLUME ["/data"]
EXPOSE 4747 4748
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:4747/api/health || exit 1
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]
