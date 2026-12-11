#!/usr/bin/env bash
# Skjold Musikk: automatisk oppdatering fra GitHub.
#
# Alle stedene (hjem, hytta, …) følger samme gren på GitHub. Hvert 5. minutt sjekker de om det finnes en
# nyere versjon, og bygger og starter den i så fall. Oppdaterer du ett sted (eller pusher til GitHub),
# kommer de andre etter av seg selv. Stedene sjekker på ulike minutter, så de ikke starter på nytt samtidig.
#
# Installer (i containeren, i /opt/skjold/musikk; eldre installasjoner: /opt/skjold-klang):
#   bash deploy/auto-oppdatering.sh installer docker-compose.proxmox.yml 0    # hjem
#   bash deploy/auto-oppdatering.sh installer docker-compose.reserve.yml 2    # reserve (2 min etter)
# Koden ligger i SebastianKristo/skjold (mappa musikk/). Endringer i andre mapper der gir ingen ny bygging.
# Enklere: bruk Docker-imaget ghcr.io/sebastiankristo/skjold/musikk:latest med Skjold Oppdaterer (docs/installasjon.md).
#
# Se hva som har skjedd:   journalctl -u skjold-oppdatering -n 30
# Oppdater nå:             systemctl start skjold-oppdatering
# Slå av:                  systemctl disable --now skjold-oppdatering.timer
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BRANCH="${SKJOLD_BRANCH:-main}"

installer() {
  local compose="${1:?compose-fil}" offset="${2:-0}"
  [ -f "$DIR/$compose" ] || { echo "Fant ikke $DIR/$compose" >&2; exit 1; }
  [[ "$offset" =~ ^[0-4]$ ]] || { echo "Minutt-forskyvningen må være 0–4" >&2; exit 1; }
  cat > /etc/systemd/system/skjold-oppdatering.service <<EOF
[Unit]
Description=Skjold Musikk: hent og start nyeste versjon fra GitHub
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
# Git finner GitHub-innloggingen (credential.helper store) i /root.
Environment=HOME=/root
ExecStart=/usr/bin/env bash $DIR/deploy/auto-oppdatering.sh kjor $compose
EOF
  cat > /etc/systemd/system/skjold-oppdatering.timer <<EOF
[Unit]
Description=Skjold Musikk: se etter ny versjon hvert 5. minutt

[Timer]
OnCalendar=*:$offset/5
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now skjold-oppdatering.timer >/dev/null
  echo "✓ Automatisk oppdatering er på ($compose, hvert 5. min fra minutt $offset)."
}

kjor() {
  local compose="${1:?compose-fil}"
  cd "$DIR"
  # Bare én oppdatering om gangen.
  exec 9>/run/skjold-oppdatering.lock
  flock -n 9 || { echo "En oppdatering kjører allerede."; exit 0; }

  git fetch -q origin "$BRANCH"
  local here there
  here=$(git rev-parse HEAD); there=$(git rev-parse "origin/$BRANCH")
  [ "$here" = "$there" ] && exit 0
  # Har noen endret filer her for hånd, rører vi dem ikke.
  if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "Lokale endringer i $DIR – hopper over. Se «git status»."
    exit 0
  fi
  # Bare fremover: står dette stedet på en nyere versjon enn GitHub, gjør vi ingenting.
  git merge-base --is-ancestor HEAD "origin/$BRANCH" || { echo "$(git log -1 --format=%h) er ikke bak GitHub – hopper over."; exit 0; }

  # I skjold endres mye annet enn musikk/. Da flytter vi bare fram, uten å bygge på nytt.
  if git diff --quiet HEAD "origin/$BRANCH" -- .; then
    git merge -q --ff-only "origin/$BRANCH"
    exit 0
  fi
  echo "Oppdaterer $(git log -1 --format='%h') → $(git log -1 --format='%h %s' "origin/$BRANCH")"
  git merge -q --ff-only "origin/$BRANCH"
  # Bygger først og bytter så containeren: feiler byggingen, kjører den gamle versjonen videre.
  docker compose -f "$compose" up -d --build
  docker image prune -f >/dev/null 2>&1 || true
  echo "✓ Kjører $(git log -1 --format='%h %s')"
}

case "${1:-}" in
  installer) shift; installer "$@" ;;
  kjor) shift; kjor "$@" ;;
  *) sed -n '2,15p' "$0"; exit 1 ;;
esac
