#!/usr/bin/env bash
# Skjold Backup på Proxmox (hytta): én kommando på Proxmox-verten gjør alt.
#
#   SKJOLD_CLOUD_KEY=skk_… bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/backup/install.sh)"
#
# Uten SKJOLD_CLOUD_KEY spør den heller ikke om noe: den skriver ut adressen til veiviseren i nettleseren.
# Kjør den igjen når som helst: den finner LXC-en, oppdaterer og beholder alt (innstillinger, nøkler og arkiv).
#
#   1. Finner siste versjon (commit) av backup/ i skjold-repoet. GitHub-API-et først, så commit-feeden og git.
#   2. Finner LXC-en med Skjold Backup, eller lager en ny (Debian 12, uprivilegert, /dev/net/tun for Tailscale).
#   3. Arkivet ligger i et eget ZFS-datasett på verten (<pool>/skjold-backup), montert inn som /mnt/unraid.
#   4. Installerer Node 22, Skjold Backup, cloudflared og Tailscale i LXC-en, og kobler til Skjold Cloud.
#   5. På VERTEN: sanoid tar snapshots av datasettet (hver time, hver dag, hver uke, hver måned). LXC-en er
#      uprivilegert og har ikke zfs, så den kan ikke slette dem, selv om noen tar den over.
#   6. På VERTEN: skjold-kaldkopi (ukentlig) kopierer arkivet til en USB-disk merket SKJOLD-KALD hvis den står i,
#      monterer den bare mens den kopierer, og slår den av etterpå.
#
# Valgfritt (miljøvariabler):
#   CTID=103                 bruk denne LXC-en (ellers finnes den av seg selv, eller lages)
#   TS_AUTHKEY=tskey-auth-…  logg Tailscale inn uten nettleser
#   TS_NAVN=backup2          navnet i tailnetet (standard skjold-backup). Gi hvert backupsted sitt navn: hytta, backup2 …
#   DATASETT=rpool/skjold-backup   ZFS-datasettet for arkivet (når LXC-en lages)
#   BRIDGE=vmbr0 LAGRING=local-zfs MINNE=2048 KJERNER=2 DISK=8   for en ny LXC
#   BEHOLD_SNAP="hourly=48 daily=30 weekly=8 monthly=6"            hvor lenge vertens snapshots beholdes
#   BRANCH=main PORT=8090 DEST_ROOT=/mnt/unraid
set -uo pipefail
REPO=SebastianKristo/skjold
BRANCH="${BRANCH:-main}"; PORT="${PORT:-8090}"; DEST_ROOT="${DEST_ROOT:-/mnt/unraid}"
SKJOLD_CLOUD_KEY="${SKJOLD_CLOUD_KEY:-}"; TS_AUTHKEY="${TS_AUTHKEY:-}"; TS_NAVN="${TS_NAVN:-skjold-backup}"
BEHOLD_SNAP="${BEHOLD_SNAP:-hourly=48 daily=30 weekly=8 monthly=6}"
LOGG=/var/log/skjold-backup-install.log
: > "$LOGG" 2>/dev/null || LOGG=/dev/null

ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
nei()  { printf '  \033[31m✗\033[0m %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
stopp() { nei "$1"; [ -n "${2:-}" ] && info "Gjør dette: $2"; info "Hele loggen: $LOGG"; exit 1; }
kjør() { "$@" >>"$LOGG" 2>&1; }

echo "Skjold Backup · installasjon og oppdatering på Proxmox"
[ "$(id -u)" = 0 ] || stopp "Kjør som root på Proxmox-verten." "logg inn som root (eller sudo -i) og kjør kommandoen igjen"
command -v pct >/dev/null || stopp "Dette er ikke en Proxmox-vert (fant ikke pct)." "kjør kommandoen i Proxmox-skallet (Datacenter → verten → Shell)"
[[ -z "$SKJOLD_CLOUD_KEY" || "$SKJOLD_CLOUD_KEY" =~ ^skk_[A-Za-z0-9_-]{8,200}$ ]] || stopp "SKJOLD_CLOUD_KEY ser ikke riktig ut (skal starte med skk_)." "kopier nøkkelen på nytt fra hjem.skjold-lab.com/cloud"
[[ -z "$TS_AUTHKEY" || "$TS_AUTHKEY" =~ ^tskey-[A-Za-z0-9_-]{10,200}$ ]] || stopp "TS_AUTHKEY ser ikke riktig ut (skal starte med tskey-)."
[[ "$TS_NAVN" =~ ^[a-z0-9][a-z0-9-]{0,39}$ ]] || stopp "TS_NAVN kan bare ha små bokstaver, tall og bindestrek (f.eks. backup2)."

# ── 1. Siste versjon ─────────────────────────────────────────────────────────
SHA=""; KILDE=""
SHA=$(curl -fsSL -H 'User-Agent: skjold-backup-install' "https://api.github.com/repos/$REPO/commits?sha=$BRANCH&path=backup&per_page=1" 2>>"$LOGG" | grep -m1 '"sha"' | grep -oE '[0-9a-f]{40}') && KILDE=API
[ ${#SHA} -eq 40 ] || { SHA=$(curl -fsSL "https://github.com/$REPO/commits/$BRANCH/backup.atom" 2>>"$LOGG" | grep -m1 -oE 'Commit/[0-9a-f]{40}' | cut -d/ -f2) && KILDE=feed; }
[ ${#SHA} -eq 40 ] || { SHA=$(curl -fsSL "https://github.com/$REPO.git/info/refs?service=git-upload-pack" 2>>"$LOGG" | grep -aoE "[0-9a-f]{40} refs/heads/$BRANCH\$" | cut -c1-40) && KILDE=git; }
[ ${#SHA} -eq 40 ] || stopp "Fant ikke siste versjon på GitHub." "sjekk at verten har internett (curl https://github.com), og prøv igjen om litt"
RAW="https://raw.githubusercontent.com/$REPO/$SHA"
ok "Siste versjon: ${SHA:0:7} (via $KILDE)"

# ── 2. Finn eller lag LXC-en ─────────────────────────────────────────────────
finn_ct() {
  for id in $(pct list 2>/dev/null | awk 'NR>1{print $1}'); do
    if pct config "$id" 2>/dev/null | grep -qE '^hostname: (skjold-backup|hytte-backup|backup-gui)$'; then echo "$id"; return; fi
  done
  for id in $(pct list 2>/dev/null | awk 'NR>1 && $2=="running"{print $1}'); do
    pct exec "$id" -- test -f /opt/backup-gui/server.js 2>/dev/null && { echo "$id"; return; }
  done
}
if [ -n "${CTID:-}" ]; then pct status "$CTID" >/dev/null 2>&1 || stopp "Fant ikke LXC $CTID." "fjern CTID=… for å lage en ny, eller sjekk nummeret i Proxmox"
else CTID=$(finn_ct); fi

lagring() {   # lagringen for LXC-diskene
  [ -n "${LAGRING:-}" ] && { echo "$LAGRING"; return; }
  for s in local-zfs local-lvm; do pvesm status -content rootdir 2>/dev/null | awk 'NR>1{print $1}' | grep -qx "$s" && { echo "$s"; return; }; done
  pvesm status -content rootdir 2>/dev/null | awk 'NR>1{print $1; exit}'
}
mal() {       # Debian 12-malen, lastes ned første gang
  local m; m=$(pveam list local 2>/dev/null | awk '/debian-12-standard/{print $1}' | sort | tail -1)
  if [ -z "$m" ]; then
    kjør pveam update
    local f; f=$(pveam available --section system 2>/dev/null | awk '/debian-12-standard/{print $2}' | sort | tail -1)
    [ -n "$f" ] && kjør pveam download local "$f" && m="local:vztmpl/$f"
  fi
  echo "$m"
}

if [ -z "$CTID" ]; then
  CTID=$(pvesh get /cluster/nextid)
  # Arkivet: eget ZFS-datasett på verten (snapshots tas her, utenfor LXC-en)
  POOL=$(zpool list -H -o name 2>/dev/null | head -1)
  if [ -n "${DATASETT:-}" ] || [ -n "$POOL" ]; then
    DATASETT="${DATASETT:-$POOL/skjold-backup}"
    zfs list -H "$DATASETT" >/dev/null 2>&1 || kjør zfs create -o atime=off -o compression=off "$DATASETT" || stopp "Fikk ikke laget ZFS-datasettet $DATASETT." "sett DATASETT=<pool>/skjold-backup til et datasett som finnes"
    ARKIV=$(zfs get -H -o value mountpoint "$DATASETT")
    ok "Arkivet ligger i ZFS-datasettet $DATASETT ($ARKIV)"
  else
    ARKIV=/var/lib/skjold-backup; mkdir -p "$ARKIV"
    nei "Ingen ZFS på verten: arkivet ligger i $ARKIV, uten snapshots på verten."
    info "Gjør dette: legg arkivet på ZFS (DATASETT=<pool>/skjold-backup) for snapshots LXC-en ikke kan slette."
  fi
  chown 100000:100000 "$ARKIV" && chmod 700 "$ARKIV"
  ST=$(lagring); [ -n "$ST" ] || stopp "Fant ingen lagring for LXC-disker." "sett LAGRING=<navn fra Datacenter → Storage>"
  MAL=$(mal); [ -n "$MAL" ] || stopp "Fikk ikke lastet ned Debian 12-malen." "kjør pveam update, og sjekk internett på verten"
  kjør pct create "$CTID" "$MAL" --hostname skjold-backup --unprivileged 1 --features nesting=1,keyctl=1 \
    --cores "${KJERNER:-2}" --memory "${MINNE:-2048}" --swap 512 --rootfs "$ST:${DISK:-8}" \
    --net0 "name=eth0,bridge=${BRIDGE:-vmbr0},ip=dhcp" --onboot 1 --mp0 "$ARKIV,mp=$DEST_ROOT" \
    --description "Skjold Backup. Arkivet: $ARKIV. Oppdater: kjør installasjonen igjen på verten." \
    || stopp "Fikk ikke laget LXC-en." "se loggen; vanligvis feil BRIDGE= eller LAGRING="
  ok "Laget LXC $CTID (skjold-backup, uprivilegert)"
else
  ok "Fant Skjold Backup i LXC $CTID"
fi

# /dev/net/tun for Tailscale (idempotent)
CONF=/etc/pve/lxc/$CTID.conf; TUN=0
grep -q 'c 10:200 rwm' "$CONF" || { echo 'lxc.cgroup2.devices.allow: c 10:200 rwm' >> "$CONF"; TUN=1; }
grep -q 'dev/net/tun' "$CONF" || { echo 'lxc.mount.entry: /dev/net/tun dev/net/tun none bind,create=file' >> "$CONF"; TUN=1; }
if [ "$(pct status "$CTID" | awk '{print $2}')" != running ]; then kjør pct start "$CTID" || stopp "LXC $CTID starter ikke." "se pct start $CTID"
elif [ "$TUN" = 1 ]; then kjør pct reboot "$CTID"; fi
for _ in $(seq 1 60); do pct exec "$CTID" -- sh -c 'getent hosts deb.debian.org >/dev/null' 2>/dev/null && break; sleep 2; done
pct exec "$CTID" -- sh -c 'getent hosts deb.debian.org >/dev/null' 2>/dev/null || stopp "LXC $CTID har ikke nett." "sjekk nettverket til LXC-en (DHCP på ${BRIDGE:-vmbr0})"
ok "LXC $CTID kjører og har nett"

# Hvilket ZFS-datasett ligger arkivet i? (også for eldre installasjoner)
finn_datasett() {
  local kilde mp; kilde=$(pct config "$CTID" | awk -v d="mp=$DEST_ROOT" '/^mp[0-9]+:/ && index($0, d){sub(/^mp[0-9]+: /,""); split($0,a,","); print a[1]; exit}')
  [ -n "$kilde" ] || return
  case "$kilde" in /*) mp="$kilde" ;; *) mp=$(pvesm path "$kilde" 2>/dev/null) ;; esac
  [ -n "$mp" ] && zfs list -H -o name,mountpoint 2>/dev/null | awk -v m="$mp" '$2==m{print $1; exit}'
}
DATASETT="${DATASETT:-}"; [ -n "$DATASETT" ] && zfs list -H "$DATASETT" >/dev/null 2>&1 || DATASETT=$(finn_datasett)

# ── 3. Skjold Backup, cloudflared og Tailscale i LXC-en ─────────────────────
pct exec "$CTID" -- env SHA="$SHA" RAW="$RAW" PORT="$PORT" DEST_ROOT="$DEST_ROOT" CLOUD_KEY="$SKJOLD_CLOUD_KEY" TS_AUTHKEY="$TS_AUTHKEY" TS_NAVN="$TS_NAVN" BRANCH="$BRANCH" bash -s >>"$LOGG" 2>&1 <<'INNE'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
trinn() { echo "TRINN $*" >&2; }
trinn pakker
apt-get update -qq
apt-get install -y -qq rsync openssh-client curl ca-certificates tar zstd >/dev/null
if ! node -e "process.exit(typeof require('zlib').zstdCompressSync==='function'?0:1)" 2>/dev/null; then
  trinn node
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
mkdir -p /opt/backup-gui/data "$DEST_ROOT"; chmod 700 /opt/backup-gui/data
trinn cloudflared
CF_VERSION=2026.10.7
case "$(dpkg --print-architecture)" in
  amd64) CF_ARCH=amd64; CF_SUM=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872 ;;
  arm64) CF_ARCH=arm64; CF_SUM=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775 ;;
  *) CF_ARCH="" ;;
esac
if [ -n "$CF_ARCH" ] && [ "$(cloudflared --version 2>/dev/null | grep -oE '[0-9]{4}\.[0-9]+\.[0-9]+' | head -1)" != "$CF_VERSION" ]; then
  curl -fsSL "https://github.com/cloudflare/cloudflared/releases/download/${CF_VERSION}/cloudflared-linux-${CF_ARCH}" -o /tmp/cloudflared.new
  echo "${CF_SUM}  /tmp/cloudflared.new" | sha256sum -c - >/dev/null
  install -m 755 /tmp/cloudflared.new /usr/local/bin/cloudflared && rm -f /tmp/cloudflared.new
fi
trinn tailscale
command -v tailscale >/dev/null || curl -fsSL https://tailscale.com/install.sh | sh >/dev/null
systemctl enable -q --now tailscaled || true
if [ -n "$TS_AUTHKEY" ] && ! tailscale status >/dev/null 2>&1; then tailscale up --authkey="$TS_AUTHKEY" --hostname="$TS_NAVN" >/dev/null; fi
# Koblingsnøkkelen leses av tjenesten fra en egen fil (bare root kan lese den)
if [ -n "$CLOUD_KEY" ]; then umask 077; printf 'SKJOLD_CLOUD_KEY=%s\n' "$CLOUD_KEY" > /opt/backup-gui/data/cloud.env; umask 022; fi
trinn tjeneste
# Minnegrensen til Node: tre firedeler av minnet i containeren (fra cgroup), minst 512 MB.
MEM_MB=$(( $(cat /sys/fs/cgroup/memory.max 2>/dev/null | grep -E '^[0-9]+$' || awk '/MemTotal/{print $2*1024}' /proc/meminfo) / 1048576 ))
NODE_MINNE=$(( MEM_MB * 3 / 4 )); [ "$NODE_MINNE" -lt 512 ] && NODE_MINNE=512
cat >/etc/systemd/system/backup-gui.service <<UNIT
[Unit]
Description=Skjold Backup
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
WorkingDirectory=/opt/backup-gui
Environment=PORT=$PORT
Environment=DATA_DIR=/opt/backup-gui/data
Environment=DEST_ROOT=$DEST_ROOT
Environment=HYTTE_BRANCH=$BRANCH
# Store mapper med mange små filer (f.eks. appdata) trengte mer enn Node gir seg selv i en liten container.
# Tre firedeler av minnet i containeren, minst 512 MB.
Environment=NODE_OPTIONS=--max-old-space-size=$NODE_MINNE
EnvironmentFile=-/opt/backup-gui/data/cloud.env
ExecStart=/usr/bin/node /opt/backup-gui/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload; systemctl enable -q backup-gui
trinn kode
# Oppdateringen (oppdater.js) henter fra commit-en over, bytter filene, starter og sjekker at den svarer.
curl -fsSL "$RAW/backup/oppdater.js" -o /opt/backup-gui/oppdater.js.ny && mv /opt/backup-gui/oppdater.js.ny /opt/backup-gui/oppdater.js
PORT=$PORT node /opt/backup-gui/oppdater.js "$SHA"
printf '#!/bin/sh\n# Skjold Backup: oppdater til siste versjon (skrevet av Skjold Backup selv, se /opt/backup-gui/oppdater.js)\nexec /usr/bin/env node /opt/backup-gui/oppdater.js "$@"\n' > /usr/local/bin/update-backup-gui
chmod 755 /usr/local/bin/update-backup-gui; ln -sf /usr/local/bin/update-backup-gui /usr/bin/update-backup-gui
trinn ferdig
INNE
RC=$?
if [ $RC -ne 0 ]; then
  SISTE=$(grep -a '^TRINN ' "$LOGG" | tail -1 | cut -d' ' -f2)
  case "$SISTE" in
    pakker|node) stopp "Fikk ikke installert pakkene i LXC-en." "sjekk at LXC $CTID når internett (pct exec $CTID -- apt-get update)" ;;
    cloudflared) stopp "Fikk ikke installert cloudflared." "sjekk at LXC $CTID når github.com" ;;
    tailscale) stopp "Fikk ikke installert eller logget inn Tailscale." "sjekk TS_AUTHKEY, eller kjør uten den og logg inn i veiviseren" ;;
    *) stopp "Fikk ikke installert eller startet Skjold Backup." "se journalctl i LXC-en: pct exec $CTID -- journalctl -u backup-gui -n 50" ;;
  esac
fi
ok "Skjold Backup ${SHA:0:7} kjører (Node, cloudflared og Tailscale er installert)"

# Tailscale: innlogget?
TS=$(pct exec "$CTID" -- tailscale status --json 2>/dev/null | grep -m1 '"BackendState"' | grep -oE '"[A-Za-z]+",?$' | tr -d '",')
if [ "$TS" = Running ]; then ok "Tailscale er logget inn ($(pct exec "$CTID" -- tailscale ip -4 2>/dev/null | head -1))"
else nei "Tailscale er ikke logget inn ennå."; info "Gjør dette: logg inn i veiviseren (steg Tailscale), eller kjør pct exec $CTID -- tailscale up"; fi

# ── 4. Snapshots på verten (sanoid) ─────────────────────────────────────────
if [ -n "$DATASETT" ]; then
  command -v sanoid >/dev/null || kjør apt-get install -y -qq sanoid
  if command -v sanoid >/dev/null; then
    mkdir -p /etc/sanoid; touch /etc/sanoid/sanoid.conf
    # Vår blokk mellom merkene byttes ut hver gang (idempotent). Resten av fila røres ikke.
    sed -i '/^# >>> skjold-backup >>>$/,/^# <<< skjold-backup <<<$/d' /etc/sanoid/sanoid.conf
    {
      echo '# >>> skjold-backup >>>'
      echo "[$DATASETT]"
      echo '	use_template = skjold_backup'
      echo '[template_skjold_backup]'
      echo '	frequently = 0'
      for x in $BEHOLD_SNAP; do echo "	${x%%=*} = ${x#*=}"; done
      echo '	autosnap = yes'
      echo '	autoprune = yes'
      echo '# <<< skjold-backup <<<'
    } >> /etc/sanoid/sanoid.conf
    systemctl enable -q --now sanoid.timer >>"$LOGG" 2>&1 || true
    kjør sanoid --take-snapshots || true
    ok "Snapshots av $DATASETT på verten ($BEHOLD_SNAP). LXC-en kan ikke slette dem."
  else nei "Fikk ikke installert sanoid."; info "Gjør dette: apt install sanoid på verten, og kjør installasjonen igjen"; fi
else
  nei "Fant ikke et ZFS-datasett for arkivet: ingen snapshots på verten."
  info "Gjør dette: flytt arkivet til et ZFS-datasett (mp for $DEST_ROOT), eller sett DATASETT=<pool>/<datasett>"
fi

# ── 5. Kald kopi til USB-disk (bare når disken står i) ─────────────────────
if [ -n "$DATASETT" ]; then
  cat >/usr/local/sbin/skjold-kaldkopi <<KALD
#!/bin/bash
# Skjold Backup: ukentlig kald kopi. Står en disk merket SKJOLD-KALD i, monteres den, arkivet kopieres fra et nytt
# ZFS-snapshot (ingenting slettes eller overskrives på disken), og disken avmonteres og slås av. Ellers: ingenting.
# Lag disken én gang:  mkfs.ext4 -L SKJOLD-KALD /dev/sdX1
set -uo pipefail
DS="$DATASETT"; MP=/mnt/skjold-kald; DEV=/dev/disk/by-label/SKJOLD-KALD; TS=\$(date +%Y-%m-%d_%H%M)
STATUS="\$(zfs get -H -o value mountpoint "\$DS")/.kaldkopi.json"
skriv() { printf '{"at":"%s","ok":%s,"melding":"%s"}\n' "\$(date -Is)" "\$1" "\$2" > "\$STATUS"; chown 100000:100000 "\$STATUS" 2>/dev/null; logger -t skjold-kaldkopi "\$2"; }
[ -e "\$DEV" ] || { echo "Ingen SKJOLD-KALD-disk tilkoblet"; exit 0; }
mkdir -p "\$MP"; mount "\$DEV" "\$MP" || { skriv false "Fikk ikke montert disken"; exit 1; }
zfs snapshot "\$DS@kald-\$TS" || { umount "\$MP"; skriv false "Fikk ikke tatt snapshot"; exit 1; }
SRC="\$(zfs get -H -o value mountpoint "\$DS")/.zfs/snapshot/kald-\$TS/.hytte-store/"
if rsync -a --ignore-existing "\$SRC" "\$MP/.hytte-store/"; then OK=true; MELD="Kald kopi \$TS ferdig"; else OK=false; MELD="rsync feilet"; fi
sync; umount "\$MP"; zfs destroy "\$DS@kald-\$TS"
D=\$(readlink -f "\$DEV"); D=\${D%%[0-9]*}
command -v hdparm >/dev/null && hdparm -Y "\$D" >/dev/null 2>&1 || echo 1 > "/sys/block/\$(basename "\$D")/device/delete" 2>/dev/null || true
skriv \$OK "\$MELD"
KALD
  chmod 755 /usr/local/sbin/skjold-kaldkopi
  cat >/etc/systemd/system/skjold-kaldkopi.service <<'U'
[Unit]
Description=Skjold Backup: kald kopi til USB-disk (SKJOLD-KALD)

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/skjold-kaldkopi
U
  cat >/etc/systemd/system/skjold-kaldkopi.timer <<'U'
[Unit]
Description=Skjold Backup: kald kopi hver søndag

[Timer]
OnCalendar=Sun 05:40
Persistent=true

[Install]
WantedBy=timers.target
U
  systemctl daemon-reload; systemctl enable -q --now skjold-kaldkopi.timer >>"$LOGG" 2>&1 || true
  ok "Kald kopi hver søndag til en USB-disk merket SKJOLD-KALD (når den står i)"
fi

# ── 6. Skjold Cloud og adressen ─────────────────────────────────────────────
IP=$(pct exec "$CTID" -- hostname -I 2>/dev/null | awk '{print $1}')
if [ -n "$SKJOLD_CLOUD_KEY" ]; then
  URL=""
  for _ in $(seq 1 30); do
    URL=$(pct exec "$CTID" -- curl -fsS "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -oE '"url":"https://[^"]+"' | cut -d'"' -f4)
    [ -n "$URL" ] && break; sleep 2
  done
  if [ -n "$URL" ]; then ok "Koblet til Skjold Cloud: $URL"
  else nei "Skjold Cloud svarte ikke ennå (prøver selv videre)."; info "Gjør dette: åpne http://$IP:$PORT og se Innstillinger → Skjold Cloud"; URL="http://$IP:$PORT"; fi
else
  URL="http://$IP:$PORT"
fi
echo
echo "Ferdig. Åpne veiviseren:"
echo "  $URL"
echo
info "Kjør samme kommando igjen for å oppdatere. Oppdateringen finnes også i Skjold Backup → Innstillinger."
