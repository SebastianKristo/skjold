ARG LAB_IMAGE=ghcr.io/sebastiankristo/skjold/lab:5.10.57
FROM ${LAB_IMAGE} AS kilde
FROM node:22-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data
COPY --from=kilde /app/node_modules ./node_modules
COPY --from=kilde /app/package.json /app/CHANGELOG.md ./
COPY --from=kilde /app/public ./public
COPY --from=kilde /app/server/config.js /app/server/cache-bust.js ./server/
COPY app.mjs ./deploy/tjenester/app.mjs
USER node
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","deploy/tjenester/app.mjs"]

FROM web AS kalender
ENV SKJOLD_APP=kalender
LABEL org.opencontainers.image.title="Skjold Kalender"

FROM web AS finans
ENV SKJOLD_APP=finans
COPY --from=kilde /app/server/cloud/finanspost.js /app/server/cloud/imap-tls.js ./server/cloud/
