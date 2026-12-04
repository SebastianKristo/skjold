# Skjold Notat – web-appen og Caddy i ett image (ghcr.io/sebastiankristo/skjold-notat-web).
# Bygges fra repo-roten: docker build -f server/web.Dockerfile .
# API-et nås på api:3000 (tjenestenavnet i docker-compose); overstyr med API_UPSTREAM, f.eks. notat-api:3000.
FROM node:22-bookworm-slim AS build
WORKDIR /src
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 SHARP_IGNORE_GLOBAL_LIBVIPS=1
COPY package*.json ./
# Utskriftstillegget for mobilappene er en lokal pakke (file:native/utskrift) og må finnes før npm ci
COPY native ./native
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM caddy:2
COPY server/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/dist /srv/web
