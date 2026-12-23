# Bygg med lab/ som kontekst. Ingen forbindelse til en kjørende Lab.
ARG LAB_IMAGE=ghcr.io/sebastiankristo/skjold/lab:5.10.57
FROM ${LAB_IMAGE} AS runtime
WORKDIR /app
COPY server/index.js server/tjenester.js ./server/
COPY server/jobs/index.js ./server/jobs/
COPY server/cloud/kobling.js server/cloud/finanspost.js ./server/cloud/
COPY server/auth/skjold-innlogging.js ./server/auth/
COPY CHANGELOG.md ./
COPY deploy/tjenester/*.mjs ./deploy/tjenester/
ENTRYPOINT ["node"]
CMD ["deploy/tjenester/app.mjs"]

FROM runtime AS kalender
COPY public/js/kalender-topp.js ./public/js/
ENV SKJOLD_APP=kalender
RUN sed -i 's/hl_pre/kal_pre/g;s/hl_sk/kal_sk/g;s/hl_sid/kal_sid/g;s/hl_dev/kal_dev/g;s/hl_kd51/kal_kd51/g' server/index.js server/auth/*.js server/http/errors.js
USER node

FROM runtime AS finans
COPY public/finans/ ./public/finans/
ENV SKJOLD_APP=finans
RUN sed -i 's/hl_pre/fin_pre/g;s/hl_sk/fin_sk/g;s/hl_sid/fin_sid/g;s/hl_dev/fin_dev/g;s/hl_kd51/fin_kd51/g' server/index.js server/auth/*.js server/http/errors.js
USER node
