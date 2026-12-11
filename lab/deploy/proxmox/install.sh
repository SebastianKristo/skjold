#!/usr/bin/env bash
# Installerer «OS» i en ny Debian 12 LXC på Proxmox VE.
# Kjør på Proxmox-verten som root, fra en lokal kopi av repoet:
#   git clone --depth 1 --filter=blob:none --sparse https://github.com/SebastianKristo/skjold.git
#   cd skjold && git sparse-checkout set lab && bash lab/deploy/proxmox/install.sh
# Koden (lab/) kopieres da rett inn i containeren. Uten lokal kopi lastes REPO ned (arkivet fra GitHub, bare SUBDIR
# pakkes ut; sett GITHUB_TOKEN for et privat repo). Koden ligger i lab/ i skjold (flyttet fra torskenes-verden 11.12.2026).
# Eget repo: REPO=eier/navn SUBDIR= (tom = toppnivået i repoet).
# Alle valg kan overstyres med miljøvariabler, f.eks. CTID=150 STORAGE=local-zfs bash install.sh
set -euo pipefail

REPO="${REPO:-SebastianKristo/skjold}"
REPO="${REPO#https://github.com/}"; REPO="${REPO%.git}"   # https://github.com/eier/navn(.git) godtas også
BRANCH="${BRANCH:-main}"
if [ -z "${SUBDIR+x}" ]; then
  if [ "${REPO,,}" = "sebastiankristo/skjold" ]; then SUBDIR=lab; else SUBDIR=""; fi
fi
CTID="${CTID:-$(pvesh get /cluster/nextid)}"
HOSTNAME="${CT_HOSTNAME:-homelab-os}"
STORAGE="${STORAGE:-}"            # tom = finn automatisk
TEMPLATE_STORAGE="${TEMPLATE_STORAGE:-}"
# Prompt 85: imaget er rundt 2 GB (talemodeller, ffmpeg, OCR), og updateren krever 3 GB ledig disk og 1 GB ledig minne før den
# bygger (MIN_DISK_MB/MIN_RAM_MB, staging 1,5 GB). Med 8 GB disk og 1 GB minne ble «Oppdater nå» avvist på en fersk installasjon.
DISK="${DISK:-16}"
RAM="${RAM:-2048}"
CORES="${CORES:-2}"
BRIDGE="${BRIDGE:-vmbr0}"
IP="${IP:-dhcp}"            # eller f.eks. 192.168.1.60/24
GW="${GW:-}"                # påkrevd ved statisk IP
PORT="${PORT:-3000}"

c() { printf '\e[1;34m%s\e[0m\n' "$*"; }
die() { printf '\e[1;31m%s\e[0m\n' "$*" >&2; exit 1; }

# Prompt 51 (OPS51): backup-disk og NAS for restic (3-2-1). BACKUP_MP=/sti/på/verten → /srv/backup i os (BACKUP_DIR),
# NAS_MP=/mnt/pve/nas/nordlys → /mnt/nas/nordlys i os (velg stien som NAS-mål i Innstillinger → System → Backup).
# Monteres inn i LXC-en (pct set -mpN) og videre til os med docker-compose.override.yml (overlever oppdateringer).
add_mounts51() {
  [ -n "${BACKUP_MP:-}${NAS_MP:-}" ] || return 0
  local lines="" pair host ct n used changed=""
  for pair in "${BACKUP_MP:-}|/srv/backup" "${NAS_MP:-}|/mnt/nas/nordlys"; do
    host="${pair%%|*}"; ct="${pair##*|}"
    [ -n "$host" ] || continue
    case "$host" in /*) ;; *) die "Stien må være absolutt: $host" ;; esac
    if [ ! -d "$host" ]; then mkdir -p "$host" && chown 101000:101000 "$host"; fi   # uprivilegert LXC: PUID 1000 = 101000 på verten
    if ! pct config "$CTID" | grep -qE "^mp[0-9]+: ${host},mp=${ct}(,|$)"; then
      used=$(pct config "$CTID" | sed -n -E 's/^mp([0-9]+):.*/\1/p')
      for n in $(seq 0 9); do printf '%s\n' $used | grep -qx "$n" || break; done
      pct set "$CTID" -mp$n "$host,mp=$ct"; changed=1
      c "Monterte $host som $ct i container $CTID (mp$n)."
    fi
    lines="$lines      - $ct:$ct\n"
  done
  [ -n "$changed" ] && { pct reboot "$CTID" || { pct stop "$CTID" && pct start "$CTID"; }; for _ in $(seq 1 30); do pct exec "$CTID" -- true 2>/dev/null && break; sleep 2; done; }
  printf 'services:\n  os:\n    volumes:\n%b' "$lines" | pct exec "$CTID" -- bash -c 'cat > /opt/homelab-os/docker-compose.override.yml'
  if [ -n "${BACKUP_MP:-}" ]; then
    pct exec "$CTID" -- bash -c "grep -q '^BACKUP_DIR=' /opt/homelab-os/.env && sed -i 's|^BACKUP_DIR=.*|BACKUP_DIR=/srv/backup|' /opt/homelab-os/.env || echo BACKUP_DIR=/srv/backup >> /opt/homelab-os/.env"
  fi
  c "Backup-stiene er klare (docker-compose.override.yml). Velg mål i Innstillinger → System → Backup."
}

command -v pct >/dev/null || die "Dette må kjøres på en Proxmox VE-vert."
[ "$(id -u)" = 0 ] || die "Kjør som root."

# Første aktive lagring som støtter innholdstypen (rootdir for disk, vztmpl for maler).
pick_storage() { pvesm status -content "$1" 2>/dev/null | awk 'NR>1 && $3=="active" {print $1; exit}'; }
storage_ok() { pvesm status -content "$2" 2>/dev/null | awk -v s="$1" 'NR>1 && $1==s {f=1} END {exit !f}'; }
[ -n "$STORAGE" ] || STORAGE=$(pick_storage rootdir)
[ -n "$TEMPLATE_STORAGE" ] || TEMPLATE_STORAGE=$(pick_storage vztmpl)
[ -n "$STORAGE" ] && storage_ok "$STORAGE" rootdir || die "Fant ingen lagring for containerdisker ('$STORAGE'). Se 'pvesm status -content rootdir' og sett STORAGE=..."
[ -n "$TEMPLATE_STORAGE" ] && storage_ok "$TEMPLATE_STORAGE" vztmpl || die "Fant ingen lagring for maler ('$TEMPLATE_STORAGE'). Aktiver 'Container template' på en lagring, eller sett TEMPLATE_STORAGE=..."
c "Lagring: disk på $STORAGE, mal på $TEMPLATE_STORAGE"

read -rsp "Passord for dashboardet (minst 8 tegn): " APP_PW; echo
[ ${#APP_PW} -ge 8 ] || die "Passordet er for kort."
read -rp "Cloudflare Tunnel-token (valgfritt, Enter for å hoppe over): " TUNNEL_TOKEN

c "Henter Debian 12-mal …"
pveam update >/dev/null
TEMPLATE=$(pveam available --section system | awk '/debian-12-standard/ {print $2}' | sort -V | tail -1)
[ -n "$TEMPLATE" ] || die "Fant ingen Debian 12-mal."
pveam list "$TEMPLATE_STORAGE" | grep -q "$TEMPLATE" || pveam download "$TEMPLATE_STORAGE" "$TEMPLATE"

NET="name=eth0,bridge=$BRIDGE,ip=$IP"
[ "$IP" != dhcp ] && [ -n "$GW" ] && NET="$NET,gw=$GW"

c "Oppretter LXC $CTID ($HOSTNAME) …"
pct create "$CTID" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" \
  --hostname "$HOSTNAME" --cores "$CORES" --memory "$RAM" --swap 512 \
  --rootfs "$STORAGE:$DISK" --net0 "$NET" \
  --unprivileged 1 --features nesting=1,keyctl=1 \
  --onboot 1 --timezone Europe/Oslo --ostype debian
pct start "$CTID"

c "Venter på nettverk …"
for _ in $(seq 1 30); do pct exec "$CTID" -- getent hosts deb.debian.org >/dev/null 2>&1 && break; sleep 2; done

run() { pct exec "$CTID" -- bash -c "$1"; }

c "Installerer Docker og git …"
run "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ca-certificates curl git openssl smbclient tesseract-ocr tesseract-ocr-nor tesseract-ocr-eng imagemagick zbar-tools >/dev/null"
run "curl -fsSL https://get.docker.com | sh >/dev/null"

c "Henter koden og bygger …"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/../.." 2>/dev/null && pwd || true)"
if [ -n "$SRC_DIR" ] && [ -f "$SRC_DIR/package.json" ] && [ -f "$SRC_DIR/server/index.js" ]; then
  TAR=$(mktemp --suffix=.tgz)
  tar -C "$SRC_DIR" --exclude=node_modules --exclude=data --exclude=.env --exclude=proton --exclude=.git -czf "$TAR" .
  pct push "$CTID" "$TAR" /tmp/src.tgz
  rm -f "$TAR"
  run "mkdir -p /opt/homelab-os && tar -xzf /tmp/src.tgz -C /opt/homelab-os && rm /tmp/src.tgz"
else
  [[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "REPO må være eier/navn: $REPO"
  [[ "$SUBDIR" =~ ^[A-Za-z0-9_-][A-Za-z0-9_.-]*$|^$ ]] || die "Ugyldig SUBDIR: $SUBDIR"
  # Arkivet har én toppmappe. Med SUBDIR pakkes bare den mappen ut (lab/ i skjold), uten de to første nivåene.
  AUTH=(); [ -n "${GITHUB_TOKEN:-}" ] && AUTH=(-H "Authorization: Bearer $GITHUB_TOKEN")
  TAR=$(mktemp --suffix=.tgz)
  curl -fsSL "${AUTH[@]}" "https://api.github.com/repos/$REPO/tarball/$BRANCH" -o "$TAR" \
    || { rm -f "$TAR"; die "Kunne ikke laste ned $REPO. Er repoet privat? Sett GITHUB_TOKEN eller kjør skriptet fra en lokal kopi."; }
  pct push "$CTID" "$TAR" /tmp/src.tgz
  rm -f "$TAR"
  if [ -n "$SUBDIR" ]; then
    UTPAKK="--strip-components=2 --wildcards --no-wildcards-match-slash '*/$SUBDIR'"
  else
    UTPAKK="--strip-components=1"
  fi
  run "mkdir -p /opt/homelab-os && tar -xzf /tmp/src.tgz -C /opt/homelab-os $UTPAKK && rm /tmp/src.tgz"
  run "test -f /opt/homelab-os/docker-compose.yml" || die "Fant ikke docker-compose.yml i $REPO/${SUBDIR:-.} ($BRANCH)."
fi
# PWD må være prosjektmappen: updater-tjenesten monterer ${PWD} på samme sti som på verten (se docker-compose.yml).
run "cd /opt/homelab-os && export PWD=/opt/homelab-os && docker compose build -q"

c "Lager .env …"
HASH=$(pct exec "$CTID" -- docker run --rm --entrypoint node homelab-os:local scripts/hash-password.js "$APP_PW" | sed 's/^APP_PASSWORD_HASH=//')
SECRET=$(openssl rand -hex 32)
TMP_ENV=$(mktemp)
pct exec "$CTID" -- cat /opt/homelab-os/.env.example \
  | grep -vE '^(APP_PASSWORD_HASH|SESSION_SECRET|CLOUDFLARE_TUNNEL_TOKEN|COOKIE_SECURE)=' > "$TMP_ENV"
{
  printf 'APP_PASSWORD_HASH=%s\n' "$HASH"
  printf 'SESSION_SECRET=%s\n' "$SECRET"
  printf 'CLOUDFLARE_TUNNEL_TOKEN=%s\n' "$TUNNEL_TOKEN"
  # Uten tunnel brukes vanlig http på LAN, så cookien kan ikke kreve HTTPS.
  if [ -n "$TUNNEL_TOKEN" ]; then echo COOKIE_SECURE=true; else echo COOKIE_SECURE=false; fi
  printf 'BIND_ADDR=0.0.0.0\nHOST_PORT=%s\n' "$PORT"
} >> "$TMP_ENV"
pct push "$CTID" "$TMP_ENV" /opt/homelab-os/.env --perms 600
rm -f "$TMP_ENV"

add_mounts51
c "Starter …"
PROFILE=""; [ -n "$TUNNEL_TOKEN" ] && PROFILE="--profile tunnel"
run "cd /opt/homelab-os && export PWD=/opt/homelab-os && docker compose $PROFILE up -d"

CT_IP=$(pct exec "$CTID" -- hostname -I | awk '{print $1}')
c "Ferdig!"
echo "  Dashboard:     http://$CT_IP:$PORT"
echo "  Konfigurasjon: pct enter $CTID → nano /opt/homelab-os/.env → docker compose up -d"
echo "  Oppdatering:   Innstillinger → System → Oppdatering (eller update.sh fra Proxmox, se wikien)"
