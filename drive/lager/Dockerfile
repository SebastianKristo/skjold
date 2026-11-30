# Skjold Drive Lager (ghcr.io/sebastiankristo/skjold/drive-lager): gjør en mappe til en disk i Skjold Drive.
#   docker build -t skjold-drive-lager drive/lager
# Ingen avhengigheter utenom Node. Åpner ingen porter: Lager kobler seg UT til Drive.
FROM node:22-alpine
RUN apk add --no-cache su-exec tzdata ca-certificates && mkdir -p /config /disk
ENV NODE_ENV=production \
    DISK_MAPPE=/disk \
    CONFIG_DIR=/config
WORKDIR /srv/lager
COPY package.json ./
COPY src ./src
COPY docker-entrypoint.sh /usr/local/bin/
VOLUME ["/config"]
LABEL org.opencontainers.image.title="Skjold Drive Lager" \
      org.opencontainers.image.description="Gjør en mappe på TrueNAS eller en annen maskin til en disk i Skjold Drive. Åpner ingen porter." \
      org.opencontainers.image.licenses="MIT"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "src/index.js"]
