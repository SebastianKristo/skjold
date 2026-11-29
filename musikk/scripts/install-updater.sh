#!/usr/bin/env bash
# Engangsoppsett i CT 104: gjør at Skjold Klang kan oppdateres fra appen og web-UI-et.
#   cd /opt/skjold-klang && sudo bash scripts/install-updater.sh
# Gjør tre ting:
#  1. Lager en deploy-nøkkel (bare lesetilgang) så git pull ikke spør om passord.
#  2. Installerer systemd-enhetene som kjører scripts/klang-update.sh når appen ber om det, og ser etter nytt hver 6. time.
#  3. Ser etter oppdateringer én gang, så appen viser status med en gang.
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO="SebastianKristo/skjold-klang"
KEY="$HOME/.ssh/skjold_klang_deploy"
[ "$(id -u)" -eq 0 ] || { echo "Kjør som root (sudo)."; exit 1; }
cd "$DIR"
chmod +x scripts/klang-update.sh

# ---- 1. Deploy-nøkkel ----
REMOTE="$(git remote get-url origin)"
if [[ "$REMOTE" != git@github-klang:* ]]; then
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
