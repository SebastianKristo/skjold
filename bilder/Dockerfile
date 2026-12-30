# Skjold Bilder i ÉN container (ghcr.io/sebastiankristo/skjold/bilder):
#   serveren med web-appen, Postgres 16 med pgvector og maskinlæringen (bilder/ml).
#
#   docker build -t skjold-bilder bilder
#   docker run -p 2283:2283 -v ./data:/data -v /mnt/bilder:/data/upload skjold-bilder
#
# Prosessvakten er docker/start.sh (med tini som PID 1). Den starter Postgres, venter på den, starter maskinlæringen og
# serveren, og stopper alt rent ved «docker stop». Se docker/start.sh for variablene.
#
# NVIDIA (CUDA) eller Intel (OpenVINO) for maskinlæringen: bygg selv med en annen onnxruntime, og sett ML_DEVICE:
#   docker build --build-arg ORT_PAKKE="onnxruntime-gpu[cuda,cudnn]==1.32.0" -t skjold-bilder:cuda bilder
#   docker build --build-arg ORT_PAKKE=onnxruntime-openvino==1.24.1 -t skjold-bilder:openvino bilder

ARG DEBIAN=trixie

# ---- 1. Web-appen (bilder/app eksportert til web) ----
# Samme statiske filer på begge plattformer. Unngå å kjøre Expo via ARM-emulering.
FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /app
COPY app/package.json app/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app ./
RUN BILDER_WEB_BUILD=1 npx expo export --platform web --output-dir dist

# ---- 2. Serveren (på glibc, som kjøre-imaget, så sharp får riktige binærfiler) ----
FROM node:22-${DEBIAN}-slim AS server
WORKDIR /src
COPY server/package.json server/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

# ---- 3. Maskinlæringen (bilder/ml) i et eget virtualenv ----
FROM debian:${DEBIAN}-slim AS ml
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv \
 && rm -rf /var/lib/apt/lists/*
ARG ORT_PAKKE=""
ARG BILDER_TALE=0
# Eget miljø for å beholde versjonen av tokenizers som CLIP bruker.
RUN if [ "$BILDER_TALE" = "1" ]; then python3 -m venv /opt/ml/tale \
 && /opt/ml/tale/bin/pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.9.1 \
 && /opt/ml/tale/bin/pip install --no-cache-dir transformers==4.57.6; fi
COPY ml/requirements.txt /tmp/requirements.txt
# Testpakkene (pytest, httpx) trengs ikke i imaget.
RUN python3 -m venv /opt/ml \
 && grep -vE '^(pytest|httpx)==' /tmp/requirements.txt > /tmp/krav.txt \
 && /opt/ml/bin/pip install --no-cache-dir --disable-pip-version-check -r /tmp/krav.txt \
 && if [ -n "$ORT_PAKKE" ]; then /opt/ml/bin/pip uninstall -y onnxruntime && /opt/ml/bin/pip install --no-cache-dir "$ORT_PAKKE"; fi \
 && find /opt/ml -name '__pycache__' -type d -prune -exec rm -rf {} + \
 && rm -rf /opt/ml/lib/python3*/site-packages/pip /opt/ml/lib/python3*/site-packages/pip-*
COPY ml/skjold_ml /opt/ml/app/skjold_ml

# ---- 4. cloudflared: tunnelen til Skjold Cloud. Offisiell statisk binær, sjekket med SHA-256 ----
FROM alpine:3.20 AS cloudflared
ARG TARGETARCH
ARG CLOUDFLARED_VERSION=2026.10.7
RUN set -eu; \
    ARCH="${TARGETARCH:-amd64}"; \
    case "$ARCH" in \
      amd64) SUM=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872 ;; \
      arm64) SUM=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775 ;; \
      *) echo "cloudflared finnes ikke for $ARCH" >&2; exit 1 ;; \
    esac; \
    wget -qO /cloudflared "https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-${ARCH}"; \
    echo "$SUM  /cloudflared" | sha256sum -c -; \
    chmod 755 /cloudflared

# ---- 5. Kjøre-imaget ----
FROM rclone/rclone:1.76.1 AS rclone

FROM debian:${DEBIAN}-slim
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
ARG DEBIAN
ENV PG_MAJOR=16
# Brukerne først, med faste UID-er:
#   postgres 999  som i det offisielle postgres-imaget og pgvector/pgvector:pg16, så en gammel databasemappe passer
#   node     1000 som i node:22-alpine (serveren og maskinlæringen), så bildemappa og eierne passer som før
RUN set -eux; \
    groupadd -r -g 999 postgres; useradd -r -u 999 -g postgres -d /var/lib/postgresql -s /bin/bash postgres; \
    install -d -o postgres -g postgres -m 755 /var/lib/postgresql; \
    groupadd -g 1000 node; useradd -u 1000 -g node -d /srv/server -s /usr/sbin/nologin -M node
# Postgres 16 og pgvector fra PostgreSQL sitt eget apt-arkiv (Debian trixie har bare 17). Nøkkelen kommer fra Debian sin
# postgresql-common. Klyngen som pakken vil lage, slås av: databasen ligger i /data/db.
# en_US.UTF-8: lokalet til databaser laget av det offisielle postgres-imaget (pgvector/pgvector:pg16).
RUN set -eux; \
    export DEBIAN_FRONTEND=noninteractive; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates postgresql-common locales; \
    localedef -i en_US -c -f UTF-8 -A /usr/share/locale/locale.alias en_US.UTF-8; \
    install -d /usr/local/share/keyrings; \
    k=$(ls /usr/share/postgresql-common/pgdg/apt.postgresql.org.* | head -1); \
    cp "$k" "/usr/local/share/keyrings/pgdg.${k##*.}"; \
    echo "deb [signed-by=/usr/local/share/keyrings/pgdg.${k##*.}] https://apt.postgresql.org/pub/repos/apt ${DEBIAN}-pgdg main ${PG_MAJOR}" > /etc/apt/sources.list.d/pgdg.list; \
    sed -ri 's/#?\s*(create_main_cluster)\s*=.*$/\1 = false/' /etc/postgresql-common/createcluster.conf; \
    apt-get update; \
    apt-get install -y --no-install-recommends -o Dpkg::Options::=--force-confold \
      "postgresql-${PG_MAJOR}" "postgresql-${PG_MAJOR}-pgvector" \
      python3 libstdc++6 libgomp1 tini zstd tzdata \
      tesseract-ocr tesseract-ocr-nor tesseract-ocr-eng tesseract-ocr-osd ffmpeg libimage-exiftool-perl libheif-examples; \
    rm -rf /var/lib/postgresql/${PG_MAJOR} /etc/postgresql/${PG_MAJOR}; \
    command -v heif-convert || ln -s "$(command -v heif-dec)" /usr/local/bin/heif-convert; \
    rm -rf /var/lib/apt/lists/*; \
    mkdir -p /data/upload /srv/web /etc/skjold-bilder; chown node:node /data/upload

ENV BILDER_OCR=1
ENV LANG=en_US.utf8 \
    PATH=/usr/lib/postgresql/16/bin:$PATH \
    NODE_ENV=production \
    PORT=2283 \
    UPLOAD_DIR=/data/upload \
    WEB_DIR=/srv/web \
    EXIFTOOL_PATH=/usr/bin/exiftool \
    PGDATA=/data/db \
    MODEL_CACHE=/data/ml-cache \
    ML_DEVICE=cpu \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY --from=server /usr/local/bin/node /usr/local/bin/node
COPY --from=cloudflared /cloudflared /usr/local/bin/cloudflared
COPY --from=ml /opt/ml /opt/ml
WORKDIR /srv/server
COPY --from=server /src/package.json ./
COPY --from=server /src/node_modules ./node_modules
COPY --from=server /src/dist ./dist
COPY server/data ./data
COPY --from=web /app/dist /srv/web
COPY docker/pg_hba.conf /etc/skjold-bilder/pg_hba.conf
COPY --chmod=755 docker/start.sh /usr/local/bin/skjold-bilder-start
COPY --chmod=755 docker/dbkopi.sh /usr/local/bin/skjold-bilder-dbkopi
COPY --chmod=755 docker/gjenopprett.sh /usr/local/bin/skjold-db-gjenopprett
COPY --chmod=755 docker/gammel.sh /usr/local/bin/skjold-bilder-gammel

# /data: databasen (db/), modellene (ml-cache/) og databasekopiene (hytte/). /data/upload: bildene.
VOLUME ["/data"]
EXPOSE 2283
LABEL org.opencontainers.image.title="Skjold Bilder" \
      org.opencontainers.image.description="Bilder og video med personer, steder, ting og kart. Basert på Immich. Server, database og maskinlæring i én container." \
      org.opencontainers.image.licenses="AGPL-3.0-only"
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s \
  CMD node -e "fetch('http://127.0.0.1:2283/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Prosessvakten starter som root, gir mappene riktig eier og bytter så bruker for hver prosess
# (postgres for databasen, node for serveren og maskinlæringen).
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/skjold-bilder-start"]
