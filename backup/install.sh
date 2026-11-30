#!/usr/bin/env bash
# Skjold Backup (tidligere Hytte Backup) – installerer web-GUI-et i backup-containeren og ZFS-hjelperen på Proxmox-verten.
# Kjør på Proxmox-verten:  CTID=103 bash -c "$(curl -fsSL <raw-url>/install.sh)"
# Skjold Cloud (valgfritt): CLOUDFLARED=1 installerer cloudflared for Skjold-adressen. SKJOLD_CLOUD_KEY=skk_… lagrer
# koblingsnøkkelen i containeren (og installerer cloudflared). Uten disse kjører Skjold Backup som før, uten Skjold-adresse.
set -euo pipefail
CTID="${CTID:-103}"
# Koden ligger i skjold-repoet (mappa backup/). Siste commit som endret backup/ brukes, så raw-cachen ikke gir gamle filer.
BRANCH="${BRANCH:-main}"
SHA=$(curl -fsSL "https://api.github.com/repos/SebastianKristo/skjold/commits?sha=$BRANCH&path=backup&per_page=1" 2>/dev/null | grep -m1 '"sha"' | tr -dc '0-9a-f' || true)
[ ${#SHA} -eq 40 ] || SHA=""
RAW="https://raw.githubusercontent.com/SebastianKristo/skjold/${SHA:-$BRANCH}/backup"
PORT="${PORT:-8090}"
DEST_ROOT="${DEST_ROOT:-/mnt/unraid}"
SKJOLD_CLOUD_KEY="${SKJOLD_CLOUD_KEY:-}"
CLOUDFLARED="${CLOUDFLARED:-}"
[ -n "$SKJOLD_CLOUD_KEY" ] && CLOUDFLARED=1

command -v pct >/dev/null || { echo "Kjør dette på Proxmox-verten."; exit 1; }
pct status "$CTID" >/dev/null || { echo "Fant ikke container $CTID."; exit 1; }
echo "➜ Installerer Skjold Backup i CT $CTID (port $PORT, lagrer til $DEST_ROOT)"

# ── 1. Web-GUI i containeren ────────────────────────────────────────────────
pct exec "$CTID" -- bash -s "$RAW" "$PORT" "$DEST_ROOT" "$CLOUDFLARED" "$SKJOLD_CLOUD_KEY" <<'INNER'
set -euo pipefail
RAW="$1"; PORT="$2"; DEST_ROOT="$3"; CLOUDFLARED="${4:-}"; CLOUD_KEY="${5:-}"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq rsync openssh-client curl ca-certificates tar >/dev/null
# Node 22 (zstd i zlib krever 22.15+)
if ! node -e "process.exit(typeof require('zlib').zstdCompressSync==='function'?0:1)" 2>/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
mkdir -p /opt/backup-gui/public/vendor /opt/backup-gui/data
FILES=$(curl -fsSL "$RAW/files.txt" 2>/dev/null || echo "server.js store.js mirror.js auth.js public/vendor/qrcode.js public/index.html public/ambient.html public/icon.svg public/icon-180.png public/vendor/lucide.min.js")
for f in $FILES; do mkdir -p "/opt/backup-gui/$(dirname "$f")"; curl -fsSL "$RAW/$f" -o "/opt/backup-gui/$f"; done
echo "$RAW" | sed -E 's#.*/skjold/([^/]+)/backup$#\1#' > /opt/backup-gui/VERSION
chmod 700 /opt/backup-gui/data
# Skjold Cloud: cloudflared i fast versjon, sjekket med SHA-256 (samme som i Docker-imaget)
if [ -n "$CLOUDFLARED" ]; then
  CF_VERSION=2026.10.7
  case "$(dpkg --print-architecture)" in
    amd64) CF_ARCH=amd64; CF_SUM=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872 ;;
    arm64) CF_ARCH=arm64; CF_SUM=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775 ;;
    *) CF_ARCH="" ;;
  esac
  if [ -n "$CF_ARCH" ]; then
    curl -fsSL "https://github.com/cloudflare/cloudflared/releases/download/${CF_VERSION}/cloudflared-linux-${CF_ARCH}" -o /tmp/cloudflared.new
    echo "${CF_SUM}  /tmp/cloudflared.new" | sha256sum -c - >/dev/null
    install -m 755 /tmp/cloudflared.new /usr/local/bin/cloudflared && rm -f /tmp/cloudflared.new
    echo "  cloudflared ${CF_VERSION} installert"
  else
    echo "  cloudflared finnes ikke for denne arkitekturen. Skjold Backup kjører uten Skjold-adresse."
  fi
fi
# Koblingsnøkkelen leses av tjenesten fra en egen fil (bare root kan lese den)
if [ -n "$CLOUD_KEY" ]; then
  umask 077; printf 'SKJOLD_CLOUD_KEY=%s\n' "$CLOUD_KEY" > /opt/backup-gui/data/cloud.env; umask 022
fi
cat >/etc/systemd/system/backup-gui.service <<UNIT
[Unit]
Description=Skjold Backup
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=/opt/backup-gui
Environment=PORT=$PORT
Environment=DATA_DIR=/opt/backup-gui/data
Environment=DEST_ROOT=$DEST_ROOT
EnvironmentFile=-/opt/backup-gui/data/cloud.env
ExecStart=/usr/bin/node /opt/backup-gui/server.js
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
cat >/usr/local/bin/update-backup-gui <<'UPD'
#!/usr/bin/env bash
# Henter nyeste commit direkte (unngår GitHub raw-cache), laster filene og restarter.
set -euo pipefail
BRANCH="${BRANCH:-main}"
SHA=$(curl -fsSL "https://api.github.com/repos/SebastianKristo/skjold/commits?sha=$BRANCH&path=backup&per_page=1" 2>/dev/null | grep -m1 '"sha"' | tr -dc '0-9a-f' || true)
[ ${#SHA} -eq 40 ] || { echo "Fant ikke siste commit på GitHub, bruker $BRANCH"; SHA="$BRANCH"; }
RAW="https://raw.githubusercontent.com/SebastianKristo/skjold/$SHA/backup"
mkdir -p /opt/backup-gui/public/vendor
# Fillisten hentes fra repoet, så nye filer kommer med uten at dette skriptet må byttes
FILES=$(curl -fsSL "$RAW/files.txt" 2>/dev/null || echo "server.js store.js mirror.js auth.js public/vendor/qrcode.js public/index.html public/ambient.html public/icon.svg public/icon-180.png public/vendor/lucide.min.js")
for f in $FILES; do
  mkdir -p "/opt/backup-gui/$(dirname "$f")"
  curl -fsSL "$RAW/$f" -o "/opt/backup-gui/$f.new" && mv "/opt/backup-gui/$f.new" "/opt/backup-gui/$f" || echo "Klarte ikke å hente $f"
done
# Oppdater også dette skriptet selv fra installeren
curl -fsSL "$RAW/install.sh" | sed -n "/^cat >\/usr\/local\/bin\/update-backup-gui <<'UPD'$/,/^UPD$/p" | sed '1d;$d' > /tmp/ubg.new && [ -s /tmp/ubg.new ] && install -m 755 /tmp/ubg.new /usr/local/bin/update-backup-gui || true
echo "$SHA" > /opt/backup-gui/VERSION
echo "$(date -Is) installerte ${SHA:0:7}"
systemctl restart backup-gui
sleep 1
echo "Skjold Backup oppdatert til ${SHA:0:7} ✓  ($(curl -s localhost:${PORT:-8090}/api/health))"
UPD
chmod +x /usr/local/bin/update-backup-gui
ln -sf /usr/local/bin/update-backup-gui /usr/bin/update-backup-gui
systemctl daemon-reload
systemctl enable -q --now backup-gui
systemctl restart backup-gui
INNER

# ── 2. v3 trenger ikke ZFS-hjelperen lenger (arkivet har egne versjoner) ──
systemctl disable --now hytte-zfs.path hytte-zfs.timer >/dev/null 2>&1 || true

IP="$(pct exec "$CTID" -- hostname -I | awk '{print $1}')"
echo
echo "✓ Ferdig! Åpne http://${IP}:${PORT}"
echo "  Oppdatere senere: kjør denne kommandoen på nytt (oppdaterer både GUI og ZFS-hjelper)."
