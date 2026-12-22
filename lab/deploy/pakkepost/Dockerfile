FROM node:22-bookworm-slim
WORKDIR /app
COPY server/cloud/pakkeleser/package*.json ./
RUN npm ci --fetch-retries=1 --fetch-timeout=20000 --omit=dev --ignore-scripts --no-audit --no-fund
COPY server/cloud/pakkepost.js server/cloud/imap-tls.js ./server/cloud/
COPY server/sporing/utland.js ./server/sporing/
RUN mkdir /data && chown node:node /data
USER node
ENTRYPOINT ["node","server/cloud/pakkepost.js"]
