# Skjold Oppdaterer: oppdaterer Skjold-containerne når appene ber om det. Bare Node, ingen npm-avhengigheter.
#   docker build -t skjold-oppdaterer install/oppdaterer
FROM node:22-alpine
ARG BUILD=lokal
ENV NODE_ENV=production PORT=8099 OPPDATERER_BUILD=$BUILD
WORKDIR /srv/oppdaterer
COPY package.json ./
COPY src ./src
# Kjører som root: docker.sock eies av root på Unraid. Se README.md («Sikkerhet») for hvorfor det er greit her.
EXPOSE 8099
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD wget -qO- http://127.0.0.1:8099/helse || exit 1
CMD ["node", "src/index.js"]
