# Updater for «Oppdater nå» i Innstillinger → System. Se updater.sh og docker-compose.yml.
# docker:27-cli har docker, buildx og compose-pluginen. Kjører som root fordi den må bruke /var/run/docker.sock.
# Samme image brukes på Proxmox (bygger fra kildekoden) og på Unraid (UPDATE_MODE=image, se updater-image.sh). Det ferdige
# imaget publiseres som ghcr.io/sebastiankristo/skjold/lab-oppdaterer (.github/workflows/lab-docker.yml i skjold).
FROM docker:27-cli
# Prompt 51: sqlite (VACUUM INTO – kopi av databasen til staging-kanalen).
RUN apk add --no-cache bash curl tar rsync jq coreutils sqlite
COPY updater.sh updater-image.sh /usr/local/bin/
RUN chmod 755 /usr/local/bin/updater.sh /usr/local/bin/updater-image.sh
ENTRYPOINT ["/usr/local/bin/updater.sh"]
