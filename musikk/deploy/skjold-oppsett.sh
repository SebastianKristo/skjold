#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
#  Skjold Lab – oppsett av Skjold Musikk og Hytte på en Proxmox-vert
#
#  Kjør i Shell på Proxmox-verten (som root). Skriptet spør om det det trenger,
#  husker svarene (i /root/.skjold-oppsett, bare lesbar for root) og kan kjøres
#  på nytt så mange ganger du vil.
#
#    1) Hovedserver (hjem)     – slå på reserve-servere i en Skjold-container du har
#    2) Reserveserver (hytte)  – ny container med Skjold Musikk, Navidrome og tunnel
#    3) Hytte                  – backup og speiling av musikken, koblet til Skjold
#    4) Oppdater               – hent nyeste versjon og start på nytt
#    5) Status                 – hvem leder, tunnel, Navidrome, speiling
#
#  Se docs/oppsett.md for en forklaring av hvert steg.
#
#  Koden hentes fra SebastianKristo/skjold (mappa musikk/, offentlig, ingen token).
#  Eldre installasjoner i /opt/skjold-klang (fra skjold-klang) brukes der de finnes, men får ikke flere oppdateringer.
# ─────────────────────────────────────────────────────────────────────────────
set -uo pipefail

REPO="SebastianKristo/skjold"
HYTTE_INSTALL="https://raw.githubusercontent.com/SebastianKristo/glass-dash/backup-gui/extras/backup-gui/install.sh"
STATE="/root/.skjold-oppsett"
SRC_DIR="/opt/skjold"
APP_DIR="$SRC_DIR/musikk"
NY_APP_DIR="$APP_DIR"
GAMMEL_APP_DIR="/opt/skjold-klang"

# ── utseende ─────────────────────────────────────────────────────────────────
B=$'\e[1m'; D=$'\e[2m'; R=$'\e[0m'; G=$'\e[32m'; Y=$'\e[33m'; RD=$'\e[31m'; C=$'\e[36m'
step() { echo; echo "${B}${C}━━ $* ${R}"; }
ok()   { echo "  ${G}✓${R} $*"; }
info() { echo "  ${D}$*${R}"; }
warn() { echo "  ${Y}!${R} $*"; }
die()  { echo; echo "  ${RD}✗ $*${R}"; exit 1; }

# ── lagrede svar ─────────────────────────────────────────────────────────────
touch "$STATE" && chmod 600 "$STATE"
# shellcheck disable=SC1090
source "$STATE"
remember() { # remember NAVN VERDI
  local k=$1 v=$2
  grep -v "^$k=" "$STATE" > "$STATE.tmp" 2>/dev/null || true
  printf '%s=%q\n' "$k" "$v" >> "$STATE.tmp"
  mv "$STATE.tmp" "$STATE" && chmod 600 "$STATE"
  printf -v "$k" '%s' "$v"
}

# ask NAVN "Spørsmål" [standard]   – vanlig svar (vises)
ask() {
  local k=$1 q=$2 def=${3:-${!1:-}} a
  read -r -p "  $q${def:+ ${D}[$def]${R}}: " a < /dev/tty
  a=${a:-$def}
  remember "$k" "$a"
}
# secret NAVN "Spørsmål" regex "forklaring"   – hemmelig (vises ikke), sjekkes mot mønster
secret() {
  local k=$1 q=$2 re=$3 hint=$4 a
  if [ -n "${!k:-}" ]; then
    read -r -p "  $q ${D}[lagret – Enter for å beholde]${R}: " -s a < /dev/tty; echo
    [ -z "$a" ] && return 0
  else
    read -r -p "  $q: " -s a < /dev/tty; echo
  fi
  a=$(printf '%s' "$a" | tr -d '\r\n' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
  # Limt inn to ganger? Behold én.
  local half=$(( ${#a} / 2 ))
  if [ $(( ${#a} % 2 )) -eq 0 ] && [ "$half" -gt 8 ] && [ "${a:0:$half}" = "${a:$half}" ]; then a=${a:0:$half}; warn "Det var limt inn to ganger – bruker én."; fi
  if ! [[ $a =~ $re ]]; then warn "Det ser ikke riktig ut ($hint). Prøv igjen."; secret "$k" "$q" "$re" "$hint"; return; fi
  remember "$k" "$a"
}
yes_no() { local a; read -r -p "  $1 ${D}[J/n]${R}: " a < /dev/tty; [[ ! $a =~ ^[nN] ]]; }

# ── Proxmox-hjelpere ─────────────────────────────────────────────────────────
need_pve() { command -v pct >/dev/null || die "Kjør dette i Shell på Proxmox-verten."; [ "$(id -u)" = 0 ] || die "Kjør som root."; }
in_ct() { pct exec "$1" -- bash -lc "$2"; }
ct_exists() { pct status "$1" >/dev/null 2>&1; }

wait_net() { # vent til containeren har nett
  local i; for i in $(seq 1 30); do in_ct "$1" 'getent hosts deb.debian.org >/dev/null' 2>/dev/null && return 0; sleep 2; done
  die "CT $1 fikk ikke nett. Sjekk nettverket (vmbr0/DHCP) og DNS i containeren."
}

tun_on() { # Tailscale trenger /dev/net/tun
  local conf=/etc/pve/lxc/$1.conf
  if grep -q "dev/net/tun" "$conf"; then return 0; fi
  info "Gir CT $1 tilgang til /dev/net/tun (for Tailscale) …"
  pct stop "$1" >/dev/null 2>&1 || true
  printf '%s\n' 'lxc.cgroup2.devices.allow: c 10:200 rwm' 'lxc.mount.entry: /dev/net/tun dev/net/tun none bind,create=file' >> "$conf"
  pct start "$1"; wait_net "$1"
}

tailscale_in() { # tailscale_in CT vertsnavn  → setter TS_IP
  local ct=$1 hn=$2
  tun_on "$ct"
  if ! in_ct "$ct" 'command -v tailscale >/dev/null'; then
    info "Installerer Tailscale i CT $ct …"
    in_ct "$ct" 'curl -fsSL https://tailscale.com/install.sh | sh >/dev/null 2>&1' || die "Tailscale-installasjonen feilet i CT $ct."
  fi
  if ! in_ct "$ct" 'tailscale ip -4 >/dev/null 2>&1'; then
    echo "  ${B}Logg inn i Tailscale:${R} åpne lenken som kommer under, og godkjenn maskinen."
    if [ -n "${TS_AUTHKEY:-}" ]; then in_ct "$ct" "tailscale up --hostname=$hn --auth-key=$TS_AUTHKEY"
    else in_ct "$ct" "tailscale up --hostname=$hn"; fi
  fi
  TS_IP=$(in_ct "$ct" 'tailscale ip -4 | head -1' | tr -d '\r')
  [ -n "$TS_IP" ] || die "Fikk ingen Tailscale-adresse i CT $ct."
  ok "CT $ct er på Tailscale: ${B}$TS_IP${R} ($hn)"
}

new_ct() { # new_ct VARNAVN vertsnavn kjerner minne_MB disk_GB docker(0/1)
  local var=$1 hn=$2 cores=$3 mem=$4 disk=$5 docker=$6 id storage tpl
  id=${!var:-}
  if [ -z "$id" ] || ! ct_exists "$id"; then id=$(pvesh get /cluster/nextid); fi
  ask "${var}" "CT-nummer for $hn (finnes den, brukes den som den er)" "$id"
  id=${!var}
  ct_exists "$id" && { ok "CT $id finnes allerede – bruker den."; return 0; }
  storage=$(pvesm status -content rootdir 2>/dev/null | awk 'NR>1 && $3=="active"{print $1; exit}')
  ask CT_STORAGE "Lagring for containerdisken" "${CT_STORAGE:-${storage:-local-lvm}}"
  info "Henter Debian-mal …"
  pveam update >/dev/null 2>&1 || true
  tpl=$(pveam available --section system | awk '/debian-13-standard/{print $2}' | sort -V | tail -1)
  [ -n "$tpl" ] || tpl=$(pveam available --section system | awk '/debian-12-standard/{print $2}' | sort -V | tail -1)
  [ -n "$tpl" ] || die "Fant ingen Debian-mal (pveam available)."
  pveam list local 2>/dev/null | grep -q "$tpl" || pveam download local "$tpl" >/dev/null || die "Fikk ikke lastet ned $tpl."
  info "Lager CT $id ($hn) …"
  pct create "$id" "local:vztmpl/$tpl" --hostname "$hn" --cores "$cores" --memory "$mem" --swap 512 \
    --rootfs "$CT_STORAGE:$disk" --net0 name=eth0,bridge=vmbr0,ip=dhcp --unprivileged 1 \
    --features "nesting=1,keyctl=1" --onboot 1 --timezone host >/dev/null || die "pct create feilet."
  printf '%s\n' 'lxc.cgroup2.devices.allow: c 10:200 rwm' 'lxc.mount.entry: /dev/net/tun dev/net/tun none bind,create=file' >> "/etc/pve/lxc/$id.conf"
  pct start "$id"; wait_net "$id"
  in_ct "$id" 'apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl ca-certificates git nano >/dev/null'
  if [ "$docker" = 1 ]; then
    info "Installerer Docker …"
    in_ct "$id" 'curl -fsSL https://get.docker.com | sh >/dev/null 2>&1' || die "Docker-installasjonen feilet."
  fi
  ok "CT $id ($hn) er klar"
}

mount_dir() { # mount_dir CT vertssti containersti
  local ct=$1 host=$2 inside=$3 conf=/etc/pve/lxc/$1.conf n
  mkdir -p "$host"
  grep -q "^mp[0-9]*: $host,mp=$inside" "$conf" && return 0
  for n in 0 1 2 3 4 5 6 7 8 9; do grep -q "^mp$n:" "$conf" || break; done
  pct stop "$ct" >/dev/null 2>&1 || true
  pct set "$ct" "-mp$n" "$host,mp=$inside" >/dev/null
  pct start "$ct"; wait_net "$ct"
  ok "$host er koblet til CT $ct som $inside"
}

# ── felles svar ──────────────────────────────────────────────────────────────
# Velger mappa i containeren: /opt/skjold/musikk, eller den eldre /opt/skjold-klang hvis bare den finnes.
finn_app() { # finn_app CT
  APP_DIR="$NY_APP_DIR"
  if ! in_ct "$1" "[ -f $NY_APP_DIR/docker-compose.proxmox.yml ]" 2>/dev/null \
     && in_ct "$1" "[ -f $GAMMEL_APP_DIR/docker-compose.proxmox.yml ]" 2>/dev/null; then
    APP_DIR="$GAMMEL_APP_DIR"
    warn "CT $1 bruker $GAMMEL_APP_DIR fra skjold-klang, som ikke får flere oppdateringer. Se docs/proxmox.md («Flytte en eldre installasjon»)."
  fi
}
ask_cluster() {
  if [ -z "${CLUSTER_KEY:-}" ]; then
    if yes_no "Lage en ny klyngenøkkel? (Nei = lim inn den du har fra før)"; then
      remember CLUSTER_KEY "$(openssl rand -hex 32)"; ok "Ny klyngenøkkel laget og lagret."
      warn "Skriv den i passordbehandleren: ${B}$CLUSTER_KEY${R}"
    fi
  fi
  secret CLUSTER_KEY "Klyngenøkkel (64 tegn, lik på alle stedene)" '^[0-9a-f]{64}$' "64 tegn 0-9/a-f"
  secret TUNNEL_TOKEN "Cloudflare-token for tunnelen skjold-musikk" '^ey[A-Za-z0-9+/_=-]{100,}$' "lang streng som begynner med ey"
}
ask_peers() { # ask_peers dette_stedet egen_ip
  local me=$1 myip=$2
  echo "  Stedene i prioritert rekkefølge (først = foretrukket leder), f.eks. ${D}hjem=100.64.0.10,stromstad=100.64.0.20${R}"
  local def=${PEERS_SIMPLE:-}
  if [ -z "$def" ]; then def="$me=$myip"; fi
  # Sørg for at dette stedet står med riktig IP
  if ! echo ",$def," | grep -q ",$me="; then def="$def,$me=$myip"; fi
  def=$(echo "$def" | sed -E "s/(^|,)$me=[^,]*/\1$me=$myip/")
  ask PEERS_SIMPLE "Steder" "$def"
  PEERS=$(echo "$PEERS_SIMPLE" | tr -d ' ' | awk -F, '{for(i=1;i<=NF;i++){split($i,a,"="); printf "%s%s=http://%s:4748", (i>1?",":""), a[1], a[2]}}')
  echo "$PEERS" | grep -q "^$me=\|,$me=" || die "«$me» mangler i lista over steder."
}

setenv() { # setenv fil NØKKEL VERDI   – erstatter eller legger til, tåler alle tegn
  K="$2" V="$3" awk 'BEGIN{d=0} index($0, ENVIRON["K"] "=")==1 {print ENVIRON["K"] "=" ENVIRON["V"]; d=1; next} {print} END{if(!d) print ENVIRON["K"] "=" ENVIRON["V"]}' "$1" > "$1.new" && mv "$1.new" "$1"
}
getenv() { awk -v k="$2=" 'index($0,k)==1{print substr($0,length(k)+1)}' "$1" | tail -1; }

clone_app() { # clone_app CT
  local ct=$1
  finn_app "$ct"
  if in_ct "$ct" "[ -f $APP_DIR/docker-compose.proxmox.yml ]"; then
    in_ct "$ct" "cd $APP_DIR && git pull -q" && ok "Hentet nyeste versjon"
  else
    # Repoet er offentlig: ingen token. Bare mappa musikk/ hentes (sparse checkout).
    in_ct "$ct" "git clone -q --filter=blob:none --sparse https://github.com/$REPO $SRC_DIR && git -C $SRC_DIR sparse-checkout set musikk" \
      || die "Fikk ikke klonet $REPO."
    ok "Koden ligger i $APP_DIR"
  fi
}

auto_update() { # auto_update CT compose-fil minutt: alle stedene følger GitHub og oppdaterer seg selv
  in_ct "$1" "cd $APP_DIR && bash deploy/auto-oppdatering.sh installer $2 $3" >/dev/null \
    && ok "Automatisk oppdatering er på (følger GitHub, hvert 5. min)" \
    || warn "Fikk ikke slått på automatisk oppdatering i CT $1."
}

# ── 1) hovedserver ───────────────────────────────────────────────────────────
setup_home() {
  step "Hovedserver (hjem)"
  ask HOME_CT "CT-nummeret der Skjold Musikk kjører" "${HOME_CT:-104}"
  ct_exists "$HOME_CT" || die "Fant ikke CT $HOME_CT."
  finn_app "$HOME_CT"
  in_ct "$HOME_CT" "[ -f $APP_DIR/docker-compose.proxmox.yml ]" || die "Fant ikke Skjold Musikk ($NY_APP_DIR) i CT $HOME_CT."
  ask NODE_NAME "Navnet på dette stedet" "${NODE_NAME:-hjem}"
  tailscale_in "$HOME_CT" "skjold-$NODE_NAME"; remember HOME_IP "$TS_IP"
  ask_cluster
  ask_peers "$NODE_NAME" "$HOME_IP"

  local tmp; tmp=$(mktemp)
  pct pull "$HOME_CT" "$APP_DIR/.env" "$tmp" || die "Fant ikke .env i CT $HOME_CT."
  setenv "$tmp" COMPOSE_PROFILES klynge
  setenv "$tmp" KLANG_CLUSTER_NODE "$NODE_NAME"
  setenv "$tmp" KLANG_CLUSTER_PEERS "$PEERS"
  setenv "$tmp" KLANG_CLUSTER_KEY "$CLUSTER_KEY"
  setenv "$tmp" CLOUDFLARE_TUNNEL_TOKEN "$TUNNEL_TOKEN"
  pct push "$HOME_CT" "$tmp" "$APP_DIR/.env" --perms 600; rm -f "$tmp"
  ok ".env oppdatert"

  info "Bygger og starter (et par minutter) …"
  in_ct "$HOME_CT" "cd $APP_DIR && git pull -q; docker compose -f docker-compose.proxmox.yml up -d --build >/dev/null" || die "docker compose feilet."
  wait_cluster "$HOME_CT"
  auto_update "$HOME_CT" docker-compose.proxmox.yml 0
  echo
  ok "Hjem er satt opp. Adresse for de andre stedene: ${B}$NODE_NAME=$HOME_IP${R}"
}

# ── 2) reserveserver ─────────────────────────────────────────────────────────
setup_reserve() {
  step "Reserveserver"
  ask NODE_NAME "Navnet på dette stedet (små bokstaver, f.eks. stromstad)" "${NODE_NAME:-}"
  [[ $NODE_NAME =~ ^[a-z0-9-]+$ ]] || die "Bruk bare små bokstaver, tall og bindestrek i navnet."
  ask MUSIC_HOST_DIR "Mappa på denne verten der musikken speiles til (av Hytte)" "${MUSIC_HOST_DIR:-$(default_music_dir)}"
  new_ct SKJOLD_CT "skjold-musikk" 4 4096 20 1
  mount_dir "$SKJOLD_CT" "$MUSIC_HOST_DIR" /mnt/musikk
  chown 100000:100000 "$MUSIC_HOST_DIR" 2>/dev/null || true
  tailscale_in "$SKJOLD_CT" "skjold-$NODE_NAME"; remember SKJOLD_IP "$TS_IP"
  clone_app "$SKJOLD_CT"

  step "Innstillinger"
  ask_cluster
  ask_peers "$NODE_NAME" "$SKJOLD_IP"
  ask NAVIDROME_USER "Navidrome-brukernavn (samme som hjemme)" "${NAVIDROME_USER:-}"
  secret NAVIDROME_PASS "Navidrome-passord (samme som hjemme)" '^.{4,}$' "minst 4 tegn"
  hytte_detect

  local tmp; tmp=$(mktemp)
  if in_ct "$SKJOLD_CT" "[ -f $APP_DIR/.env ]"; then pct pull "$SKJOLD_CT" "$APP_DIR/.env" "$tmp"; else pct pull "$SKJOLD_CT" "$APP_DIR/deploy/reserve.env.example" "$tmp"; fi
  # Tomt med vilje: brukerne kommer fra hjem, og da rører ikke reserven admin-passordet.
  setenv "$tmp" KLANG_PASSWORD ""
  setenv "$tmp" KLANG_CLUSTER_NODE "$NODE_NAME"
  setenv "$tmp" KLANG_CLUSTER_PEERS "$PEERS"
  setenv "$tmp" KLANG_CLUSTER_KEY "$CLUSTER_KEY"
  setenv "$tmp" NAVIDROME_URL "http://navidrome:4533"
  setenv "$tmp" NAVIDROME_USER "$NAVIDROME_USER"
  setenv "$tmp" NAVIDROME_PASSWORD "$NAVIDROME_PASS"
  setenv "$tmp" MUSIC_DIR /mnt/musikk
  setenv "$tmp" CLOUDFLARE_TUNNEL_TOKEN "$TUNNEL_TOKEN"
  if [ -n "${HYTTE_URL:-}" ] && [ -n "${HYTTE_KEY:-}" ]; then setenv "$tmp" KLANG_HYTTE_URL "$HYTTE_URL"; setenv "$tmp" KLANG_HYTTE_KEY "$HYTTE_KEY"; fi
  pct push "$SKJOLD_CT" "$tmp" "$APP_DIR/.env" --perms 600; rm -f "$tmp"
  ok ".env skrevet"

  info "Bygger og starter (3–5 minutter første gang) …"
  in_ct "$SKJOLD_CT" "cd $APP_DIR && docker compose -f docker-compose.reserve.yml up -d --build >/dev/null" || die "docker compose feilet."
  navidrome_admin "$SKJOLD_CT"
  in_ct "$SKJOLD_CT" "docker restart skjold-klang >/dev/null"
  wait_cluster "$SKJOLD_CT"
  auto_update "$SKJOLD_CT" docker-compose.reserve.yml 2
  [ -n "${HYTTE_CT:-}" ] && hytte_link
  echo
  ok "Reserven ${B}$NODE_NAME${R} er satt opp ($SKJOLD_IP)."
  echo "  Husk: legg ${B}$NODE_NAME=$SKJOLD_IP${R} inn i «Steder» hjemme også (kjør valg 1 der)."
}

default_music_dir() {
  local mp
  for c in ${HYTTE_CT:-} $(pct list | awk 'NR>1{print $1}'); do
    mp=$(grep -E '^mp[0-9]+: .*,mp=/mnt/unraid' "/etc/pve/lxc/$c.conf" 2>/dev/null | head -1 | sed -E 's/^mp[0-9]+: ([^,]+),.*/\1/')
    [ -n "$mp" ] && { echo "$mp/speil/musikk"; return; }
  done
  echo "/srv/skjold/speil/musikk"
}

navidrome_admin() { # lag admin-brukeren første gang, og sjekk innloggingen
  local ct=$1 tmp ju jp
  ju=${NAVIDROME_USER//\\/\\\\}; ju=${ju//\"/\\\"}
  jp=${NAVIDROME_PASS//\\/\\\\}; jp=${jp//\"/\\\"}
  tmp=$(mktemp)
  cat > "$tmp" <<EOS
U=$(printf %q "$NAVIDROME_USER"); P=$(printf %q "$NAVIDROME_PASS"); J=$(printf %q "{\"username\":\"$ju\",\"password\":\"$jp\"}")
for i in \$(seq 1 30); do curl -fs http://localhost:4533/ping >/dev/null && break; sleep 2; done
code=\$(curl -s -o /dev/null -w '%{http_code}' -X POST http://localhost:4533/auth/createAdmin -H 'content-type: application/json' -d "\$J")
[ "\$code" = 200 ] && echo created
curl -s -G http://localhost:4533/rest/ping --data-urlencode "u=\$U" --data-urlencode "p=\$P" -d v=1.16.1 -d c=oppsett -d f=json | grep -q '"ok"' && echo login-ok
EOS
  pct push "$ct" "$tmp" /root/.nd-oppsett.sh --perms 600; rm -f "$tmp"
  local out; out=$(in_ct "$ct" 'bash /root/.nd-oppsett.sh; rm -f /root/.nd-oppsett.sh')
  echo "$out" | grep -q created && ok "Navidrome-brukeren $NAVIDROME_USER er laget"
  if echo "$out" | grep -q login-ok; then ok "Navidrome godtar brukernavn og passord"
  else warn "Navidrome godtar ikke $NAVIDROME_USER med det passordet. Rett det i Navidrome (Users) eller kjør valg 2 på nytt med riktig passord."; fi
}

wait_cluster() { # vis hva klyngen sier
  local ct=$1 i line
  info "Venter på at stedene finner hverandre (opptil 90 s) …"
  for i in $(seq 1 45); do
    line=$(in_ct "$ct" "docker logs --since 5m skjold-klang 2>&1 | grep -E 'klynge' | tail -1" 2>/dev/null)
    if echo "$line" | grep -qE 'er nå leder|følger '; then ok "${line#*] }"; return 0; fi
    if in_ct "$ct" "docker logs --since 1m skjold-klang 2>&1 | grep -q 'Error\|feil:'" 2>/dev/null; then break; fi
    sleep 2
  done
  warn "Ingen bekreftelse ennå. Siste linjer fra Skjold:"
  in_ct "$ct" "docker logs --tail 8 skjold-klang 2>&1" | sed 's/^/    /'
}

# ── 3) Hytte ─────────────────────────────────────────────────────────────────
hytte_detect() { # finn Hytte på denne verten
  local c
  if [ -z "${HYTTE_CT:-}" ]; then
    for c in $(pct list | awk 'NR>1{print $1}'); do in_ct "$c" '[ -f /opt/backup-gui/server.js ]' 2>/dev/null && { remember HYTTE_CT "$c"; break; }; done
  fi
  [ -n "${HYTTE_CT:-}" ] || return 0
  remember HYTTE_KEY "$(in_ct "$HYTTE_CT" "node -e 'console.log(require(\"/opt/backup-gui/data/config.json\").skjoldKey||\"\")'" 2>/dev/null | tr -d '\r')"
  local ip; ip=$(in_ct "$HYTTE_CT" 'tailscale ip -4 2>/dev/null | head -1' | tr -d '\r')
  [ -n "$ip" ] && remember HYTTE_URL "http://$ip:8090"
  [ -n "$HYTTE_KEY" ] && ok "Fant Hytte i CT $HYTTE_CT (${HYTTE_URL:-uten Tailscale})"
}

setup_hytte() {
  step "Hytte (backup og speiling av musikken)"
  hytte_detect
  if [ -z "${HYTTE_CT:-}" ]; then
    ask BACKUP_DIR "Mappa på verten der backup og speiling skal lagres" "${BACKUP_DIR:-/backup/unraid}"
    new_ct HYTTE_CT "hytte-backup" 2 1024 8 0
    mount_dir "$HYTTE_CT" "$BACKUP_DIR" /mnt/unraid
    chown 100000:100000 "$BACKUP_DIR" 2>/dev/null || true
  fi
  ask NODE_NAME "Navnet på dette stedet" "${NODE_NAME:-}"
  tailscale_in "$HYTTE_CT" "hytte-$NODE_NAME"
  info "Installerer/oppdaterer Hytte …"
  CTID=$HYTTE_CT bash -c "$(curl -fsSL "$HYTTE_INSTALL")" >/dev/null || die "Hytte-installasjonen feilet."
  sleep 3; hytte_detect
  ok "Hytte kjører: ${B}$HYTTE_URL${R} (velg passord første gang du åpner den)"

  step "Speiling av musikken"
  echo "  Hvor ligger musikken som skal speiles hit? (Tailscale-IP til maskinen, og mappa der)"
  ask MUSIC_SRC_HOST "Maskin (Tailscale-IP)" "${MUSIC_SRC_HOST:-${HOME_IP:-}}"
  ask MUSIC_SRC_PATH "Mappe" "${MUSIC_SRC_PATH:-/srv/musikk}"
  local pub; pub=$(in_ct "$HYTTE_CT" 'cat /opt/backup-gui/data/id_ed25519.pub' | tr -d '\r')
  echo
  echo "  ${B}Kjør dette én gang på maskinen med musikken${R} (Shell på Proxmox hjemme), så Hytte får hente:"
  echo
  echo "    mkdir -p /root/.ssh && chmod 700 /root/.ssh && grep -qF '${pub##* }' /root/.ssh/authorized_keys 2>/dev/null || echo '$pub' >> /root/.ssh/authorized_keys; chmod 600 /root/.ssh/authorized_keys"
  echo
  read -r -p "  Trykk Enter når det er gjort … " _ < /dev/tty
  if in_ct "$HYTTE_CT" "ssh -i /opt/backup-gui/data/id_ed25519 -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=/opt/backup-gui/data/known_hosts root@$MUSIC_SRC_HOST 'test -d $MUSIC_SRC_PATH'"; then
    ok "Hytte når $MUSIC_SRC_HOST:$MUSIC_SRC_PATH"
  else
    warn "Hytte kommer ikke inn på $MUSIC_SRC_HOST (eller mappa finnes ikke). Sjekk kommandoen over og kjør valg 3 på nytt."
  fi
  hytte_config "mirror"
  hytte_link
}

hytte_config() { # skriv rett i Hyttes oppsett (speiling og/eller Skjold-kobling), og start den på nytt
  local what=$1
  in_ct "$HYTTE_CT" "systemctl stop backup-gui; node -e '
    const fs=require(\"fs\"), f=\"/opt/backup-gui/data/config.json\", c=JSON.parse(fs.readFileSync(f,\"utf8\"));
    const what=process.argv[1], host=process.argv[2], path=process.argv[3], url=process.argv[4], key=process.argv[5];
    if (what===\"mirror\") {
      c.nodes=c.nodes||{}; c.nodes[host]=Object.assign({}, c.nodes[host], {host, user:\"root\", port:22});
      c.mirrors=(c.mirrors||[]).filter(m=>m.id!==\"musikk\");
      c.mirrors.push({id:\"musikk\", node:host, path, every:15, delete:false, skjold:true, enabled:true, created:Date.now()});
    }
    if (what===\"link\") { c.skjold={url, key}; }
    fs.writeFileSync(f, JSON.stringify(c,null,2));
  ' '$what' '${MUSIC_SRC_HOST:-}' '${MUSIC_SRC_PATH:-}' 'http://${SKJOLD_IP:-}:4748' '${CLUSTER_KEY:-}'; systemctl start backup-gui" \
    && ok "Hytte: $( [ "$what" = mirror ] && echo "speiler $MUSIC_SRC_HOST:$MUSIC_SRC_PATH hvert 15. min" || echo "koblet til Skjold Musikk")"
}

hytte_link() {
  [ -n "${HYTTE_CT:-}" ] && [ -n "${SKJOLD_IP:-}" ] && [ -n "${CLUSTER_KEY:-}" ] || return 0
  hytte_config "link"
}

# ── 4) oppdater ──────────────────────────────────────────────────────────────
update_all() {
  step "Oppdaterer"
  local c f
  for c in $(pct list | awk 'NR>1 && $2=="running"{print $1}'); do
    finn_app "$c" 2>/dev/null
    if in_ct "$c" "[ -f $APP_DIR/docker-compose.proxmox.yml ]" 2>/dev/null; then
      f="docker-compose.proxmox.yml"; in_ct "$c" "[ -f $APP_DIR/.env ] && grep -q '^MUSIC_DIR=' $APP_DIR/.env" && f="docker-compose.reserve.yml"
      info "Skjold Musikk i CT $c ($f) …"
      in_ct "$c" "cd $APP_DIR && git pull -q && docker compose -f $f up -d --build >/dev/null" && ok "CT $c oppdatert"
      in_ct "$c" "systemctl is-enabled -q skjold-oppdatering.timer" 2>/dev/null || {
        if [ "$f" = docker-compose.reserve.yml ]; then auto_update "$c" "$f" 2; else auto_update "$c" "$f" 0; fi; }
    fi
    if in_ct "$c" '[ -x /usr/local/bin/update-backup-gui ]' 2>/dev/null; then
      in_ct "$c" '/usr/local/bin/update-backup-gui' >/dev/null && ok "Hytte i CT $c oppdatert"
    fi
  done
}

# ── 5) status ────────────────────────────────────────────────────────────────
status() {
  step "Status"
  local c
  for c in $(pct list | awk 'NR>1 && $2=="running"{print $1}'); do
    if in_ct "$c" "docker ps --format '{{.Names}}' 2>/dev/null | grep -q skjold-klang" 2>/dev/null; then
      echo "  ${B}CT $c – Skjold Musikk${R}"
      in_ct "$c" "docker logs --since 30m skjold-klang 2>&1 | grep klynge | tail -3" | sed 's/^/    /'
      in_ct "$c" "docker logs skjold-tunnel 2>&1 | grep -o 'Registered tunnel connection.*location=[a-z0-9]*' | tail -1" | sed 's/^/    tunnel: /'
    fi
    if in_ct "$c" '[ -f /opt/backup-gui/data/config.json ]' 2>/dev/null; then
      echo "  ${B}CT $c – Hytte${R}"
      in_ct "$c" "node -e 'const c=require(\"/opt/backup-gui/data/config.json\"); for (const m of c.mirrors||[]) console.log(\"    speil\", m.id+\":\", m.last ? m.last.status+\" – \"+m.last.message : \"ikke kjørt ennå\")'"
    fi
  done
}

# ── meny ─────────────────────────────────────────────────────────────────────
need_pve
cat <<EOF

${B}Skjold Lab – oppsett${R}   ${D}($(hostname), svar lagres i $STATE)${R}

  ${B}1${R}  Hovedserver (hjem)     – slå på reserve-servere for Skjold Musikk du har
  ${B}2${R}  Reserveserver (hytte)  – ny container med Skjold Musikk, Navidrome og tunnel
  ${B}3${R}  Hytte                  – backup og speiling av musikken hit
  ${B}4${R}  Oppdater alt           – nyeste versjon av Skjold og Hytte på denne verten
  ${B}5${R}  Status

  ${D}På en hytte: kjør 3 først (Hytte og speiling), så 2.${R}
EOF
read -r -p "  Velg: " CHOICE < /dev/tty
case "$CHOICE" in
  1) setup_home ;;
  2) setup_reserve ;;
  3) setup_hytte ;;
  4) update_all ;;
  5) status ;;
  *) die "Ukjent valg." ;;
esac
echo
