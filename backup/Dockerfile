# Skjold Backup (tidligere Hytte Backup) i Docker (hjemme på Unraid). Samme kode som i LXC-en på hytta.
#
#   /data    innstillinger, SSH-nøkkelen (id_ed25519), known_hosts og loggen   (DATA_DIR)
#   /arkiv   arkivet (.hytte-store), speilene og gjenopprettede filer           (DEST_ROOT)
#   /kilde   valgfri lokal kilde, f.eks. /mnt/user skrivebeskyttet              (SOURCE_ROOT)
#
# Skjold Cloud: sett SKJOLD_CLOUD_KEY (skk_…), så kobler Backup seg til av seg selv og får Skjold-adressen
# (https://backup.skjold-lab.com) og «Logg inn med Skjold». Hemmelighetene lagres i /data/cloud.json.
#
# Nettverk: kjør med host-nettverk (Unraid: Network Type = Host). Da når Skjold Backup nodene på tailnetet gjennom
# Tailscale på verten (Unraid-pluginen), uten egen Tailscale i containeren. Monteres /var/run/tailscale inn,
# viser Skjold Backup også tailnet-oversikten og ping (tailscale-klienten under snakker med vertens tailscaled).
#
# Kjører som root: Skjold Backup må kunne lese alle filene den tar backup av, uansett eier og rettigheter.
ARG TAILSCALE_IMAGE=tailscale/tailscale:stable
FROM ${TAILSCALE_IMAGE} AS tailscale

FROM node:22-bookworm-slim
RUN apt-get update -qq \
 && apt-get install -y -qq --no-install-recommends openssh-client tar rsync zstd ca-certificates procps \
 && rm -rf /var/lib/apt/lists/*
# Bare klienten (tailscale status/ping mot vertens tailscaled.sock), ikke tailscaled.
COPY --from=tailscale /usr/local/bin/tailscale /usr/local/bin/tailscale
# cloudflared for Skjold-adressen (tunnel via Skjold Cloud). Offisiell statisk binær i fast versjon, sjekket med SHA-256.
# Startes av Skjold Backup med TUNNEL_TOKEN i miljøet, bare når Backup er koblet til Skjold Cloud.
ARG TARGETARCH
ARG CLOUDFLARED_VERSION=2026.10.7
RUN set -eu; \
    case "${TARGETARCH:-amd64}" in \
      amd64) sum=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872 ;; \
      arm64) sum=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775 ;; \
      *) echo "cloudflared finnes ikke for ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    node -e "fetch(process.argv[1]).then(async r=>{if(!r.ok)throw new Error('HTTP '+r.status);require('fs').writeFileSync('/usr/local/bin/cloudflared',Buffer.from(await r.arrayBuffer()))}).catch(e=>{console.error(e.message);process.exit(1)})" \
      "https://github.com/cloudflare/cloudflared/releases/download/${CLOUDFLARED_VERSION}/cloudflared-linux-${TARGETARCH:-amd64}"; \
    echo "${sum}  /usr/local/bin/cloudflared" | sha256sum -c -; \
    chmod 755 /usr/local/bin/cloudflared

WORKDIR /app
COPY server.js store.js mirror.js auth.js cloud.js skjold-cloud-status.js skjold-login.js steder.js reserve.js reserve-leder.js tjenester.js skjold-tjenestetoken.js drive-disker.js \
     lesetilgang.js jobb.js utpressing.js bekreft.js trygg-url.js oppdater.js appvelger.js videresend.js gjenopprettingstest.js arkivsjekk.js kryss.js friskhet.js ./
COPY public ./public
ARG BUILD=""
RUN echo "$BUILD" > VERSION && mkdir -p /data /arkiv

ENV PORT=8090 DATA_DIR=/data DEST_ROOT=/arkiv SOURCE_ROOT=/kilde HYTTE_DOCKER=1 NODE_ENV=production TZ=Europe/Oslo
VOLUME ["/data", "/arkiv"]
EXPOSE 8090
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8090)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]
