# Skjold Kontor – redigeringsmotoren (Collabora Online Development Edition, bygger på LibreOffice) med Skjold-temaet.
# Imaget er motorens offisielle image, uendret, pluss:
#   - Skjold-temaet (farger, fonter, logo) lagt ETTER motorens egne branding-filer
#   - en liten startfil (start.sh) som gjør enkle miljøvariabler om til motorens innstillinger
#   - busybox (statisk) for startfila, fordi motorens image ikke har et skall
#   - cloudflared (offisielt image, fast versjon) og sky.sh: Skjold-adressen kontor.<domene> via Skjold Cloud når
#     SKJOLD_CLOUD_KEY er satt. sky.sh er et lite busybox-skript som bruker openssl fra motorens image til HTTPS;
#     ingen Python eller Node trengs, så imaget blir bare cloudflared større.
#
#   docker build -t skjold-kontor kontor/
ARG MOTOR=collabora/code:26.04.6.2.1
ARG CLOUDFLARED=cloudflare/cloudflared:2026.10.7

FROM ${MOTOR} AS motor
FROM ${CLOUDFLARED} AS cloudflared

FROM busybox:1.37-musl AS bygg
ARG DIST=/usr/share/coolwsd/browser/dist
COPY --from=motor ${DIST}/branding.css ${DIST}/branding-desktop.css ${DIST}/branding-tablet.css ${DIST}/branding-mobile.css /motor/
COPY tema/ /tema/
# Motorens regler først, Skjold-temaet etterpå (vinner). Temaet ligger i roten og i skjold/ (theme=skjold, som Drive
# sender). I skjold/ peker motorens egne bilder (images/…) én mappe opp.
RUN set -e; mkdir -p /ut/skjold; \
    for f in branding branding-desktop branding-tablet branding-mobile; do \
      cat /motor/$f.css > /ut/$f.css; \
      if [ "$f" = branding ]; then printf '\n/* ---- Skjold Kontor ---- */\n' >> /ut/$f.css; cat /tema/skjold.css >> /ut/$f.css; fi; \
      sed -E "s#url\((['\"]?)images/#url(\1../images/#g" /ut/$f.css > /ut/skjold/$f.css; \
    done; \
    cp /tema/branding.js /ut/branding.js; cp /tema/branding.js /ut/skjold/branding.js; \
    for d in /ut /ut/skjold; do cp -r /tema/fonter /tema/bilder $d/; done; \
    mkdir -p /data

FROM ${MOTOR}
ARG MOTOR
ARG DIST=/usr/share/coolwsd/browser/dist
COPY --from=bygg /bin/busybox /skjold/busybox
COPY --from=bygg /ut/ ${DIST}/
COPY --from=cloudflared /usr/local/bin/cloudflared /usr/bin/cloudflared
# Koblingen til Skjold Cloud (instance_id, tunnel-token). Legg et volum her (Unraid: /mnt/user/appdata/skjold-kontor).
COPY --from=bygg --chown=1001:1001 /data /data
COPY start.sh sky.sh /skjold/
ENV SKJOLD_KONTOR_VERSJON=${MOTOR}
# start.sh starter som root bare for å gi /data til cool, og kjører så motoren som cool (som motorens eget image).
USER root
LABEL org.opencontainers.image.title="Skjold Kontor" \
      org.opencontainers.image.description="Dokument, Regneark og Presentasjon i Skjold Drive. Bygger på Collabora Online og LibreOffice (MPL-2.0)." \
      org.opencontainers.image.licenses="MPL-2.0"
EXPOSE 9980
ENTRYPOINT ["/skjold/busybox", "sh", "/skjold/start.sh"]
