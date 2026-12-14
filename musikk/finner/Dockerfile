# Skjold-finner: finner DLNA-spillere og Lyrion-servere på hjemmenettet for Skjold Musikk (se finner.mjs og
# musikk/docs/finner.md). Kjøres med vertens nettverk (--network host), som root uten noen rettigheter
# (--cap-drop ALL, no-new-privileges, skrivebeskyttet filsystem). Bare /data skrives (en hash av nøkkelen).
FROM node:22-alpine
WORKDIR /app
COPY package.json finner.mjs ./
ENV NODE_ENV=production FINNER_DATA=/data FINNER_PORT=4849
VOLUME /data
EXPOSE 4849
HEALTHCHECK --interval=60s --timeout=5s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:${FINNER_PORT}/helse || exit 1
CMD ["node", "finner.mjs"]
