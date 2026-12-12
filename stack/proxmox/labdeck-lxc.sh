#!/usr/bin/env bash
# Skjold Stack – Proxmox VE LXC-skript
# Kjør på Proxmox-verten (Shell) som root:
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/stack/proxmox/labdeck-lxc.sh)"
# Lager en Debian 12-container, installerer Node.js 22, cloudflared og Skjold Stack som en systemd-tjeneste.
# Koden hentes fra skjold-repoet (mappa stack/). Det gamle glass-dash-repoet oppdateres ikke lenger.
# Dashbordet svarer på http://<hostname>.local (mDNS/Bonjour via avahi) på port 80, så ett bokmerke holder.
#
# Finnes containeren (CTID=<id>) fra før, oppdateres den i stedet: koden byttes til skjold-repoet, oppsettet i
# /opt/labdeck-data beholdes. Slik flytter du en Stack som ble installert fra glass-dash.
#
# Alle valg kan overstyres med miljøvariabler, f.eks.:
#   CTID=150 STORAGE=local-zfs PORT=7575 SKJOLD_CLOUD_KEY=skk_… STACK_BOLIG=Hytta bash labdeck-lxc.sh
set -euo pipefail

YW="\033[33m"; GN="\033[1;92m"; RD="\033[01;31m"; CL="\033[m"
msg(){ echo -e " ${YW}➜${CL} $*"; }
ok(){ echo -e " ${GN}✓${CL} $*"; }
die(){ echo -e " ${RD}✗ $*${CL}"; exit 1; }

command -v pct >/dev/null || die "Dette må kjøres på en Proxmox VE-vert."
[ "$(id -u)" -eq 0 ] || die "Kjør som root."

CTID="${CTID:-$(pvesh get /cluster/nextid)}"
HOSTNAME="${HOSTNAME_CT:-labdeck}"
CORES="${CORES:-1}"
RAM="${RAM:-512}"
DISK="${DISK:-4}"
BRIDGE="${BRIDGE:-vmbr0}"
NET="${NET:-dhcp}"            # dhcp eller f.eks. 192.168.1.50/24
GATEWAY="${GATEWAY:-}"        # påkrevd ved statisk IP, f.eks. 192.168.1.1
STORAGE="${STORAGE:-}"          # tom = første aktive lagring som støtter containere
TPL_STORAGE="${TPL_STORAGE:-}"  # tom = første aktive lagring som støtter maler
PORT_SATT="${PORT:-}"
PORT="${PORT:-80}"              # 80 = ingen port i adressen (http://labdeck.local). PORT=7575 gir gammel oppførsel.
MDNS="${MDNS:-1}"               # 1 = annonser <hostname>.local med avahi, 0 = av
BRANCH="${BRANCH:-main}"
REPO="https://github.com/SebastianKristo/skjold.git"
# Skjold Cloud (valgfritt): koblingsnøkkelen, navnet på boligen (f.eks. Hytta) og navnet i Skjold-adressen.
SKJOLD_CLOUD_KEY="${SKJOLD_CLOUD_KEY:-}"
STACK_BOLIG="${STACK_BOLIG:-}"
SKJOLD_CLOUD_REMOTE_NAME="${SKJOLD_CLOUD_REMOTE_NAME:-}"

OPPDATER=0
pct status "$CTID" >/dev/null 2>&1 && OPPDATER=1

if [ "$OPPDATER" = 1 ]; then
  echo -e "\n ${GN}Skjold Stack: oppdaterer container $CTID${CL}\n"
  pct exec "$CTID" -- test -d /opt/labdeck-data || die "Container $CTID har ikke Skjold Stack (/opt/labdeck-data). Velg en ledig CTID for en ny installasjon."
  # Porten og mDNS fra installasjonen gjelder, med mindre de er satt nå.
  [ -n "${PORT_SATT:-}" ] || PORT="$(pct exec "$CTID" -- sed -n 's/^Environment=PORT=//p' /etc/systemd/system/labdeck.service 2>/dev/null | head -n1)"
  PORT="${PORT:-80}"
  pct exec "$CTID" -- systemctl is-enabled -q avahi-daemon 2>/dev/null && MDNS=1 || MDNS=0
  HOSTNAME="$(pct exec "$CTID" -- hostname 2>/dev/null || echo "$HOSTNAME")"
  [ "$(pct status "$CTID" | awk '{print $2}')" = running ] || pct start "$CTID"
  NO_PVE_TOKEN="${NO_PVE_TOKEN:-1}"
else
  # Første aktive lagring som støtter innholdstypen (rootdir = containerdisker, vztmpl = maler).
  # Unngår feil på verter der local-lvm er fjernet eller heter noe annet.
  pick_storage(){ pvesm status -content "$1" 2>/dev/null | awk 'NR>1 && $3=="active" {print $1; exit}'; }
  [ -n "$STORAGE" ] || STORAGE="$(pick_storage rootdir)"
  [ -n "$TPL_STORAGE" ] || TPL_STORAGE="$(pick_storage vztmpl)"
  [ -n "$STORAGE" ] || die "Fant ingen lagring for containerdisker. Se 'pvesm status -content rootdir' og sett STORAGE=..."
  [ -n "$TPL_STORAGE" ] || die "Fant ingen lagring for maler. Aktiver 'Container template' på en lagring, eller sett TPL_STORAGE=..."

  echo -e "\n ${GN}Skjold Stack: LXC-installasjon${CL}\n"
  if [ -t 0 ] && [ -z "${UNATTENDED:-}" ]; then
    read -rp "  Container-ID [$CTID]: " a; CTID="${a:-$CTID}"
    read -rp "  Hostname [$HOSTNAME]: " a; HOSTNAME="${a:-$HOSTNAME}"
    read -rp "  Disk-lagring [$STORAGE]: " a; STORAGE="${a:-$STORAGE}"
    read -rp "  Nettverksbro [$BRIDGE]: " a; BRIDGE="${a:-$BRIDGE}"
    read -rp "  IP (dhcp eller 192.168.1.50/24) [$NET]: " a; NET="${a:-$NET}"
    if [ "$NET" != "dhcp" ] && [ -z "$GATEWAY" ]; then read -rp "  Gateway: " GATEWAY; fi
    read -rp "  Port (80 = ingen port i adressen) [$PORT]: " a; PORT="${a:-$PORT}"
  fi
fi
[[ "$PORT" =~ ^[0-9]+$ ]] || die "Ugyldig port: $PORT"

# Skjold Cloud: spør bare når ingenting er satt fra før (ved oppdatering beholdes det som står i labdeck.env).
if [ -t 0 ] && [ -z "${UNATTENDED:-}" ] && [ -z "$SKJOLD_CLOUD_KEY" ] && [ "$OPPDATER" = 0 ]; then
  echo -e "\n  Skjold Cloud (valgfritt): lag en koblingsnøkkel på hjem.skjold-lab.com/cloud → «Koble servere automatisk»."
  read -rsp "  Koblingsnøkkel (skk_…, Enter = hopp over): " SKJOLD_CLOUD_KEY; echo
  if [ -n "$SKJOLD_CLOUD_KEY" ]; then
    read -rp "  Navnet på boligen, f.eks. Hytta (Enter = hopp over): " STACK_BOLIG
    read -rp "  Navnet i Skjold-adressen [${SKJOLD_CLOUD_REMOTE_NAME:-stack}]: " a; SKJOLD_CLOUD_REMOTE_NAME="${a:-$SKJOLD_CLOUD_REMOTE_NAME}"
  fi
fi

if [ "$OPPDATER" = 0 ]; then
  NETCFG="name=eth0,bridge=${BRIDGE},ip=${NET}"
  [ "$NET" != "dhcp" ] && [ -n "$GATEWAY" ] && NETCFG="${NETCFG},gw=${GATEWAY}"

  msg "Henter Debian 12-mal"
  pveam update >/dev/null
  TPL="$(pveam available --section system | awk '/debian-12-standard/ {print $2}' | sort -V | tail -1)"
  [ -n "$TPL" ] || die "Fant ingen Debian 12-mal."
  pveam list "$TPL_STORAGE" | grep -q "$TPL" || pveam download "$TPL_STORAGE" "$TPL" >/dev/null
  ok "Mal: $TPL"

  msg "Lager container $CTID"
  pct create "$CTID" "${TPL_STORAGE}:vztmpl/${TPL}" \
    --hostname "$HOSTNAME" --cores "$CORES" --memory "$RAM" --swap 256 \
    --rootfs "${STORAGE}:${DISK}" --net0 "$NETCFG" \
    --unprivileged 1 --features nesting=1 --onboot 1 \
    --tags labdeck --description "Skjold Stack – http://${HOSTNAME}.local$([ "$PORT" = 80 ] || echo ":$PORT")" >/dev/null
  pct start "$CTID"
  ok "Container startet"
fi

msg "Venter på nettverk"
for i in $(seq 1 30); do pct exec "$CTID" -- getent hosts github.com >/dev/null 2>&1 && break; sleep 2; done

msg "Installerer Node.js 22, cloudflared og Skjold Stack (tar et par minutter)"
pct exec "$CTID" -- bash -s "$REPO" "$BRANCH" "$PORT" "$MDNS" "$HOSTNAME" <<'INNER'
set -euo pipefail
REPO="$1"; BRANCH="$2"; PORT="$3"; MDNS="$4"; HN="$5"
export DEBIAN_FRONTEND=noninteractive
# C.UTF-8 finnes alltid. Uten dette klager perl og apt over en locale som ikke er laget ennå.
export LANG=C.UTF-8 LC_ALL=C.UTF-8 LANGUAGE=
apt-get update -qq
apt-get install -y -qq curl ca-certificates git locales >/dev/null
sed -i 's/^# *en_US.UTF-8/en_US.UTF-8/' /etc/locale.gen && locale-gen >/dev/null 2>&1 || true
if ! node -v 2>/dev/null | grep -Eq '^v(2[2-9]|[3-9][0-9])\.'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null 2>&1
  apt-get install -y -qq nodejs >/dev/null
fi

# cloudflared gir Skjold-adressen (tunnel via Skjold Cloud). Samme versjon og sjekksum som Docker-imaget.
CFV=2026.10.7
case "$(dpkg --print-architecture)" in
  amd64) CFA=amd64; CFS=1f99fb518b83dec2ba8d870a7cc991d82a77e6196295a3d2754ba17ab9f91872 ;;
  arm64) CFA=arm64; CFS=3df43aedc9ff291d1735b5cb576cb97e0b157488796db2e32b28aecabb445775 ;;
  *) CFA= ;;
esac
if [ -n "$CFA" ] && ! /usr/local/bin/cloudflared --version 2>/dev/null | grep -q "$CFV"; then
  if curl -fsSL -o /tmp/cloudflared "https://github.com/cloudflare/cloudflared/releases/download/${CFV}/cloudflared-linux-${CFA}" \
     && echo "${CFS}  /tmp/cloudflared" | sha256sum -c - >/dev/null 2>&1; then
    install -m 755 /tmp/cloudflared /usr/local/bin/cloudflared
  else
    echo "Merk: fikk ikke hentet cloudflared. Stack virker, men uten Skjold-adresse." >&2
  fi
  rm -f /tmp/cloudflared
fi

# Koden: bare mappa stack/ fra skjold-repoet. En gammel glass-dash-klone flyttes til side (oppsettet ligger i /opt/labdeck-data).
if [ -d /opt/labdeck/.git ] && ! git -C /opt/labdeck remote get-url origin 2>/dev/null | grep -Eqi '/skjold(\.git)?$'; then
  mv /opt/labdeck "/opt/labdeck.glass-dash.$(date +%Y%m%d%H%M%S)"
  echo "Den gamle glass-dash-koden er flyttet til /opt/labdeck.glass-dash.* (kan slettes)."
fi
if [ ! -d /opt/labdeck/.git ]; then
  git clone -q --depth 1 --filter=blob:none --sparse -b "$BRANCH" "$REPO" /opt/labdeck
  git -C /opt/labdeck sparse-checkout set stack
else
  git -C /opt/labdeck fetch -q --depth 1 origin "$BRANCH"
  git -C /opt/labdeck -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
fi
mkdir -p /opt/labdeck-data
cat >/etc/systemd/system/labdeck.service <<UNIT
[Unit]
Description=Skjold Stack
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=/opt/labdeck/stack
Environment=PORT=${PORT}
Environment=DATA_DIR=/opt/labdeck-data
Environment=NODE_ENV=production
EnvironmentFile=-/opt/labdeck-data/labdeck.env
# Lar tjenesten bruke port under 1024 (f.eks. 80).
AmbientCapabilities=CAP_NET_BIND_SERVICE
ExecStart=/usr/bin/node /opt/labdeck/stack/server.js
Restart=always

[Install]
WantedBy=multi-user.target
UNIT
# PORT i labdeck.env vil overstyre valget over. Fjern den så porten fra installasjonen gjelder.
[ -f /opt/labdeck-data/labdeck.env ] && sed -i '/^PORT=/d' /opt/labdeck-data/labdeck.env

# mDNS: <hostname>.local på lokalnettet (Mac, iPhone, Windows, Linux).
if [ "$MDNS" = 1 ]; then
  apt-get install -y -qq avahi-daemon >/dev/null
  # Uprivilegert LXC: prosessgrensen i avahi stopper ellers tjenesten.
  sed -i 's/^rlimit-nproc/#rlimit-nproc/' /etc/avahi/avahi-daemon.conf
  hostnamectl set-hostname "$HN" 2>/dev/null || echo "$HN" > /etc/hostname
  systemctl enable -q avahi-daemon
  systemctl restart avahi-daemon
fi
cat >/usr/local/bin/update-labdeck <<UPD
#!/usr/bin/env bash
# Henter siste Skjold Stack fra skjold-repoet (mappa stack/) og starter på nytt. Oppsettet i /opt/labdeck-data beholdes.
set -e
cd /opt/labdeck
git fetch -q --depth 1 origin ${BRANCH}
git -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
systemctl restart labdeck
echo "Skjold Stack oppdatert ✓ (\$(git rev-parse --short HEAD))"
UPD
chmod +x /usr/local/bin/update-labdeck
# pct exec søker bare i /usr/bin og /bin, ikke /usr/local/bin
ln -sf /usr/local/bin/update-labdeck /usr/bin/update-labdeck
ln -sf /usr/local/bin/update-labdeck /usr/bin/update-stack
systemctl daemon-reload
systemctl enable -q labdeck
systemctl restart labdeck
INNER
ok "Skjold Stack installert ($(pct exec "$CTID" -- git -C /opt/labdeck rev-parse --short HEAD))"

# Skriver nøkler til labdeck.env i containeren (erstatter de samme nøklene, rører ikke resten).
skriv_env(){
  local f; f="$(mktemp)"; cat >"$f"
  [ -s "$f" ] || { rm -f "$f"; return 0; }
  local nokler; nokler="$(cut -d= -f1 "$f" | paste -sd'|')"
  pct exec "$CTID" -- touch /opt/labdeck-data/labdeck.env
  pct exec "$CTID" -- sed -i -E "/^(${nokler})=/d" /opt/labdeck-data/labdeck.env
  pct push "$CTID" "$f" /tmp/labdeck-ny.env
  pct exec "$CTID" -- bash -c 'cat /tmp/labdeck-ny.env >> /opt/labdeck-data/labdeck.env && rm /tmp/labdeck-ny.env && chmod 600 /opt/labdeck-data/labdeck.env'
  rm -f "$f"
}

# ── Skjold Cloud ──
if [ -n "$SKJOLD_CLOUD_KEY$STACK_BOLIG$SKJOLD_CLOUD_REMOTE_NAME" ]; then
  { [ -n "$SKJOLD_CLOUD_KEY" ] && echo "SKJOLD_CLOUD_KEY=${SKJOLD_CLOUD_KEY}"
    [ -n "$STACK_BOLIG" ] && echo "STACK_BOLIG=${STACK_BOLIG}"
    [ -n "$SKJOLD_CLOUD_REMOTE_NAME" ] && echo "SKJOLD_CLOUD_REMOTE_NAME=${SKJOLD_CLOUD_REMOTE_NAME}"; true; } | skriv_env
  if [ -n "$SKJOLD_CLOUD_KEY" ]; then ok "Skjold Cloud satt opp – se ☰ → Skjold Cloud i Stack"
  else msg "Ingen koblingsnøkkel: lim den inn under ☰ → Secrets → Skjold Cloud i Stack (navnene er lagret)"; fi
fi

# ── Finn tjenester automatisk: Proxmox-token (kun lesing) + valgfritt Unraid ──
UNRAID_URL="${UNRAID_URL:-}"; UNRAID_API_KEY="${UNRAID_API_KEY:-}"
if [ -t 0 ] && [ -z "${UNATTENDED:-}" ] && [ -z "$UNRAID_URL" ] && [ -z "${NO_PVE_TOKEN:-}" ]; then
  echo -e "\n  Har du en Unraid-server Stack skal finne containere og VM-er på? (Enter = hopp over)"
  read -rp "  Unraid-adresse (f.eks. http://192.168.1.20): " UNRAID_URL
  [ -n "$UNRAID_URL" ] && read -rsp "  Unraid API-nøkkel (Innstillinger → Management Access → API Keys): " UNRAID_API_KEY && echo
fi
if [ -z "${NO_PVE_TOKEN:-}" ]; then
  msg "Lager Proxmox API-token (kun lesing) så Stack finner CT-er og VM-er"
  pveum user add labdeck@pve --comment "Skjold Stack" >/dev/null 2>&1 || true
  pveum acl modify / --users labdeck@pve --roles PVEAuditor >/dev/null
  pveum user token remove labdeck@pve dash >/dev/null 2>&1 || true
  TOKEN="$(pveum user token add labdeck@pve dash --privsep 0 --output-format json | sed -n 's/.*"value"[^"]*"\([^"]*\)".*/\1/p')"
  PVE_IP="$(hostname -I | awk '{print $1}')"
  { echo "PROXMOX_URL=https://${PVE_IP}:8006"; echo "PROXMOX_TOKEN=labdeck@pve!dash=${TOKEN}"
    [ -n "$UNRAID_URL" ] && echo "UNRAID_URL=${UNRAID_URL}"; [ -n "$UNRAID_API_KEY" ] && echo "UNRAID_API_KEY=${UNRAID_API_KEY}"; true; } | skriv_env
  ok "Proxmox${UNRAID_URL:+ og Unraid} koblet til – bruk «⌕ finn nye tjenester» i redigeringsmodus"
fi
pct exec "$CTID" -- systemctl restart labdeck

IP="$(pct exec "$CTID" -- hostname -I | awk '{print $1}')"
SFX=""; [ "$PORT" = 80 ] || SFX=":$PORT"
echo -e "\n ${GN}Ferdig!${CL}"
if [ "$MDNS" = 1 ]; then
  echo -e "  Åpne ${YW}http://${HOSTNAME}.local${SFX}${CL}   (eller http://${IP}${SFX})"
  echo "  .local virker på Mac, iPhone, Windows og Linux på samme nett. Android og andre VLAN:"
  echo "  bruk IP-en, eller lag en DNS-oppføring (f.eks. ${HOSTNAME}.lan) i AdGuard/Pi-hole."
else
  echo -e "  Åpne ${YW}http://${IP}${SFX}${CL}"
fi
echo
echo "  Oppdatere senere:   pct exec $CTID -- update-stack"
echo "  Secrets (valgfritt): /opt/labdeck-data/labdeck.env i containeren, så 'systemctl restart labdeck'"
echo "  Data ligger i:      /opt/labdeck-data (config.json + secrets.json)"
