# Skjold Bilder – serveren.
#   docker build -t skjold-bilder bilder/server
# Web-appen (bilder/app eksportert med «npx expo export --platform web») monteres eller kopieres til /srv/web.
# Uten den viser serveren en enkel plassholder.

# ---- 1. Bygg ----
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---- 2. Kjøre-image ----
FROM rclone/rclone:1.76.1 AS rclone

FROM node:22-alpine
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
# ffmpeg: video (h264-proxy og stillbilde). exiftool (perl): EXIF og GPS.
# heif-convert (libheif-tools): HEIC-bilder fra iPhone, som sharp ikke kan lese selv.
RUN apk add --no-cache tesseract-ocr tesseract-ocr-data-nor tesseract-ocr-data-eng tesseract-ocr-data-osd ffmpeg exiftool perl libheif-tools tzdata ca-certificates \
 && mkdir -p /data/upload /srv/web && chown -R node:node /data
ENV BILDER_OCR=1
ENV NODE_ENV=production \
    PORT=2283 \
    UPLOAD_DIR=/data/upload \
    WEB_DIR=/srv/web \
    ML_URL=http://bilder-ml:3003 \
    EXIFTOOL_PATH=/usr/bin/exiftool
WORKDIR /srv/server
COPY --from=build /src/package.json ./
COPY --from=build /src/node_modules ./node_modules
COPY --from=build /src/dist ./dist
COPY data ./data
USER node
VOLUME ["/data/upload"]
EXPOSE 2283
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:2283/api/health || exit 1
CMD ["node", "dist/index.js"]
