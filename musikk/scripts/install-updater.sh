#!/usr/bin/env bash
# Engangsoppsett på Proxmox: gjør at Skjold Musikk kan oppdateres fra appen og web-UI-et.
#   cd /opt/skjold/musikk && sudo bash scripts/install-updater.sh
# Koden hentes fra SebastianKristo/skjold (mappa musikk/). Repoet er offentlig, så git pull trenger ingen nøkkel.
# Eldre installasjoner i /opt/skjold-klang er klonet fra det private skjold-klang, og får en deploy-nøkkel som før.
# Gjør tre ting:
#  1. Lager en deploy-nøkkel (bare lesetilgang) så git pull ikke spør om passord. Bare for skjold-klang.
#  2. Installerer systemd-enhetene som kjører scripts/klang-update.sh når appen ber om det, og ser etter nytt hver 6. time.
#  3. Ser etter oppdateringer én gang, så appen viser status med en gang.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
GAMMEL_REPO="SebastianKristo/skjold-klang"
KEY="$HOME/.ssh/skjold_klang_deploy"
[ "$(id -u)" -eq 0 ] || { echo "Kjør som root (sudo)."; exit 1; }
cd "$DIR"
chmod +x scripts/klang-update.sh

# ---- 1. Deploy-nøkkel (bare for det private skjold-klang) ----
REMOTE="$(git remote get-url origin)"
if [[ "$REMOTE" == *"$GAMMEL_REPO"* && "$REMOTE" != git@github-klang:* ]]; then
  REPO="$GAMMEL_REPO"
  echo "Denne installasjonen henter fra $REPO, som ikke får flere oppdateringer."
  echo "Skjold Musikk ligger nå i SebastianKristo/skjold (mappa musikk). Se docs/proxmox.md for hvordan du flytter."
  mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
  [ -f "$KEY" ] || ssh-keygen -t ed25519 -N "" -C "skjold-klang@$(hostname)" -f "$KEY" >/dev/null
  if ! grep -q "Host github-klang" "$HOME/.ssh/config" 2>/dev/null; then
    cat >> "$HOME/.ssh/config" <<CFG

Host github-klang
  HostName github.com
  User git
  IdentityFile $KEY
  IdentitiesOnly yes
CFG
    chmod 600 "$HOME/.ssh/config"
  fi
  ssh-keyscan -t ed25519 github.com >> "$HOME/.ssh/known_hosts" 2>/dev/null
  echo
  echo "== Legg til denne nøkkelen som deploy key på GitHub (bare lesetilgang) =="
  echo "   https://github.com/$REPO/settings/keys/new"
  echo
  cat "$KEY.pub"
  echo
  read -r -p "Trykk Enter når nøkkelen er lagt til … " _
  git remote set-url origin "git@github-klang:$REPO.git"
  if ! GIT_SSH_COMMAND="ssh -o BatchMode=yes" git fetch --quiet origin; then
    echo "GitHub godtok ikke nøkkelen ennå. Sjekk at den er lagt til, og kjør skriptet på nytt."
    git remote set-url origin "$REMOTE"
    exit 1
  fi
  echo "✓ git pull virker uten passord"
fi

# ---- 2. systemd ----
cat > /etc/systemd/system/skjold-klang-update.service <<UNIT
[Unit]
Description=Skjold Klang: se etter og installer oppdateringer
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
Environment=KLANG_DIR=$DIR
Environment=HOME=$HOME
ExecStart=$DIR/scripts/klang-update.sh
UNIT

cat > /etc/systemd/system/skjold-klang-update.path <<UNIT
[Unit]
Description=Skjold Klang: oppdatering bestilt fra appen

[Path]
PathExists=$DIR/data/updater/update.request
PathExists=$DIR/data/updater/check.request
Unit=skjold-klang-update.service

[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/systemd/system/skjold-klang-update.timer <<UNIT
[Unit]
Description=Skjold Klang: se etter oppdateringer hver 6. time

[Timer]
OnBootSec=5min
OnUnitActiveSec=6h
Unit=skjold-klang-update.service

[Install]
WantedBy=timers.target
UNIT

mkdir -p "$DIR/data/updater"
chmod 777 "$DIR/data/updater"   # serveren i containeren (bruker node) legger bestillinger her
systemctl daemon-reload
systemctl enable --now skjold-klang-update.path skjold-klang-update.timer >/dev/null

# ---- 3. Første sjekk ----
"$DIR/scripts/klang-update.sh" || true
echo "✓ Ferdig. Under Innstillinger → Server i appen kan du nå se etter og installere oppdateringer."
