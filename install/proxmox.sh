#!/usr/bin/env bash
# Skjold på Proxmox – én kommando, meny for hva du vil ha:
#
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
#
#   1. Skjold Core    lyd ut fra serverens lydkort (LXC med AirPlay 2, Spotify Connect, Lyrion-spiller og web-UI)
#   2. Skjold Musikk  musikkserveren med appene (Docker i en egen LXC), med Navidrome (musikkbiblioteket) innebygd,
#                     sammen med Lyrion (multirom for Skjold-enhetene og Squeezebox) og
#                     eventuelt Portainer og Yubal
#
#   3. Reserve på hytta  Docker i Skjold Backup-LXC-en på hytta, med reservecontainerne for Drive, Skriv, Notat,
#                     Bilder og Stack (stoppet til hytta tar over). Se docs/reserve.md.
#   4. Brannmur på hytta  Proxmox-brannmur for Skjold Backup-LXC-en: inn bare fra hjemmenettet (nettsiden og
#                     reservetjenestene) og Tailscale, og eventuelt ingen vei ut til resten av hjemmenettet.
#                     Se docs/SIKKERHET.md.
#   5. Backup-mål     gjør denne maskinen til et backupsted (ny backup-PC eller hytta): Proxmox Backup Server med
#                     datastore, opprydding og verifisering, Tailscale, og Skjold Backup for filene. Kjører
#                     install/backup-maal.sh. Se docs/backup.md.
#
# Velger du begge, kobles de sammen: Skjold Core spiller via Lyrion i Musikk-containeren, og Skjold Musikk kan spille
# på alle Skjold-enhetene. Alt kan også styres med miljøvariabler (uten meny), se install/README.md.
set -euo pipefail

RAW="${SKJOLD_RAW:-https://raw.githubusercontent.com/SebastianKristo/skjold/main}"
# Skjold Core hentes fra pult-forsterker til overgangen (docs/MIGRERING.md), så enhetene får oppdateringer derfra som før.
REPO="${SKJOLD_REPO:-https://github.com/SebastianKristo/pult-forsterker.git}"
YES="${SKJOLD_YES:-0}"
say() { printf '\033[1;33m== %s\033[0m\n' "$*"; }
die() { printf '\033[1;31mFEIL: %s\033[0m\n' "$*" >&2; exit 1; }
have_ui() { [ "$YES" != 1 ] && command -v whiptail >/dev/null && [ -t 0 ]; }
ask() {   # ask <spørsmål> <standard>
  if have_ui; then whiptail --title "Skjold" --inputbox "$1" 10 74 "$2" 3>&1 1>&2 2>&3 || exit 1; else echo "$2"; fi
}
pw() { openssl rand -base64 24 | tr -d '/+=' | cut -c1-24; }
askhemmelig() {   # askhemmelig <spørsmål> <standard> – vises ikke på skjermen
  if have_ui; then whiptail --title "Skjold" --passwordbox "$1" 11 74 "$2" 3>&1 1>&2 2>&3 || exit 1; else echo "$2"; fi
}

[ "$(id -u)" = 0 ] || die "kjør som root på Proxmox-verten"
command -v pveversion >/dev/null || die "dette er ikke en Proxmox VE-vert (fant ikke pveversion)"
say "Proxmox $(pveversion | head -n1)"

# ---------- hva skal installeres ----------
VALG="${SKJOLD_VALG:-core musikk media navidrome lyrion}"
if have_ui && [ -z "${SKJOLD_VALG:-}" ]; then
  VALG=$(whiptail --title "Skjold – installasjon" --separate-output --checklist \
    "Hva vil du installere? (mellomrom velger, Enter fortsetter)\n\nSkjold Core trengs bare hvis serveren selv skal spille lyd (lydkort, HDMI eller USB).\nSkriv og Notat får en egen container, med nattlige kopier klare for Skjold Backup." 29 78 16 \
    core      "Skjold Core – lyd ut fra serveren (egen LXC)"            ON \
    musikk    "Skjold Musikk – musikkserveren og appene (Docker-LXC)"   ON \
    media     "  Skjold Media – filmer og serier (i samme LXC)"          ON \
    navidrome "  Navidrome – musikkbiblioteket (inni Skjold Musikk)"     ON \
    lyrion    "  Lyrion – multirom for Skjold og Squeezebox"             ON \
    stack     "  Skjold Stack – dashbord for homelabben (Glance-basert)"   OFF \
    bilder    "  Skjold Bilder – bilder og video (Immich-basert)"          OFF \
    drive     "  Skjold Drive – filer, deling, synk og WebDAV"             OFF \
    glimt     "  Skjold Glimt – KI-chat mot din egen Ollama"              OFF \
    portainer "  Portainer – styr containerne i nettleseren"             OFF \
    yubal     "  Yubal – hent musikk fra YouTube Music"                  OFF \
    skriv     "Skjold Skriv – LaTeX-rapporter (Dokument-LXC)"           OFF \
    notat     "Skjold Notat – notater og databaser (Dokument-LXC)"      OFF \
    reserve   "Reserve på hytta – Docker i Skjold Backup-LXC-en"         OFF \
    brannmur  "Brannmur for Skjold Backup-LXC-en (hytta)"               OFF \
    backupmaal "Backup-mål – PBS, Tailscale og Skjold Backup (backup-PC)" OFF \
    3>&1 1>&2 2>&3) || exit 1
  VALG=$(echo "$VALG" | tr '\n' ' ')
fi
har() { case " $VALG " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }
har core || har musikk || har skriv || har notat || har reserve || har brannmur || har backupmaal || die "ingenting valgt"
if ! har musikk; then for x in media navidrome lyrion stack bilder drive glimt portainer yubal; do har "$x" && echo "Merk: $x installeres bare sammen med Skjold Musikk – hopper over." >&2; done; fi

# Bare brannmuren og/eller backup-målet: ingen ny tjeneste-container, så bro og lagring trengs ikke her.
BARE_BRANNMUR=0
if ! { har core || har musikk || har skriv || har notat || har reserve; }; then BARE_BRANNMUR=1; fi
if [ "$BARE_BRANNMUR" = 0 ]; then
BRIDGE=$(ask "Nettverksbro (samme nett som telefonene og høyttalerne, for AirPlay og mDNS):" "${SKJOLD_BRIDGE:-vmbr0}")
STORAGE="${SKJOLD_STORAGE:-$(pvesm status -content rootdir 2>/dev/null | awk 'NR>1 && $3=="active" {print $1; exit}')}"
STORAGE=$(ask "Lagring for containerne:" "${STORAGE:-local-lvm}")

# Backup: alt unntatt filmene og seriene. Databasekopier hver natt i data-mappene på verten (Skjold Backup henter dem
# over Tailscale), og en lokal kopi hit. Bruk helst en annen disk. Tom = ingen lokal kopi.
# Skjold Cloud: med en koblingsnøkkel kobler alle tjenestene seg til selv (innlogging med Skjold, flis og Skjold-adresse).
SKY_KEY=$(askhemmelig "Skjold Cloud-nøkkel (valgfri). Lag den på hjem.skjold-lab.com/cloud → «Koble servere automatisk», så kobler alle tjenestene seg til av seg selv. La stå tom for å hoppe over:" "${SKJOLD_CLOUD_KEY:-}")
case "$SKY_KEY" in ""|skk_*) ;; *) echo "Merk: nøkkelen skal starte med skk_ – hopper over den." >&2; SKY_KEY="" ;; esac

BACKUP_HOST=$(ask "Mappe på verten for lokal backup (helst en annen disk, tom = ingen):" "${SKJOLD_BACKUP_DIR-/mnt/skjold-backup}")
MP_BACKUP_M=(); MP_BACKUP_D=()
if [ -n "$BACKUP_HOST" ]; then
  mkdir -p "$BACKUP_HOST" && chown 100000:100000 "$BACKUP_HOST"   # rot i de uprivilegerte containerne
  MP_BACKUP_M=(--mp3 "$BACKUP_HOST,mp=/backup"); MP_BACKUP_D=(--mp1 "$BACKUP_HOST,mp=/backup")
fi
fi

# ---------- Skjold Musikk (Docker-LXC) ----------
MUSIKK_IP=""
if har musikk; then
  MCT="${SKJOLD_MUSIKK_CTID:-$(pvesh get /cluster/nextid)}"
  MCT=$(ask "Container-ID for Skjold Musikk:" "$MCT")
  pct status "$MCT" >/dev/null 2>&1 && die "container $MCT finnes allerede (SKJOLD_MUSIKK_CTID)"
  MUSIC_HOST=$(ask "Mappe med musikken din på Proxmox-verten (monteres i containeren som /musikk):" "${SKJOLD_MUSIC_DIR:-/mnt/musikk}")
  [ -d "$MUSIC_HOST" ] || { mkdir -p "$MUSIC_HOST"; echo "Lagde $MUSIC_HOST (tom). Legg musikken der, eller monter en share dit." >&2; }
  MP_MEDIA=()
  if har media; then
    MEDIA_HOST=$(ask "Mappe med filmer og serier på verten (undermappene movies og tv; monteres som /media):" "${SKJOLD_MEDIA_DIR:-/mnt/media}")
    [ -d "$MEDIA_HOST" ] || { mkdir -p "$MEDIA_HOST/movies" "$MEDIA_HOST/tv"; echo "Lagde $MEDIA_HOST (tom)." >&2; }
    MP_MEDIA=(--mp1 "$MEDIA_HOST,mp=/media")
  fi
  MP_BILDER=(); MINNE=2048
  if har bilder; then
    BILDER_HOST=$(ask "Mappe på verten for bildene i Skjold Bilder (opplasting fra telefonen; monteres som /bilder):" "${SKJOLD_BILDER_DIR:-/mnt/bilder}")
    [ -d "$BILDER_HOST" ] || { mkdir -p "$BILDER_HOST" && chown 101000:101000 "$BILDER_HOST"; echo "Lagde $BILDER_HOST (tom)." >&2; }
    MP_BILDER=(--mp4 "$BILDER_HOST,mp=/bilder"); MINNE=5120   # maskinlæringen bruker ca. 2,5 GB
  fi
  MP_DRIVE=()
  if har drive; then
    DRIVE_HOST=$(ask "Mappe på verten for filene i Skjold Drive (én mappe per bruker; monteres som /drive):" "${SKJOLD_DRIVE_DIR:-/mnt/drive}")
    [ -d "$DRIVE_HOST" ] || { mkdir -p "$DRIVE_HOST" && chown 101000:101000 "$DRIVE_HOST"; echo "Lagde $DRIVE_HOST (tom)." >&2; }
    MP_DRIVE=(--mp5 "$DRIVE_HOST,mp=/drive")
  fi
  OLLAMA=""
  if har glimt; then
    OLLAMA=$(ask "Adressen til Ollama for Skjold Glimt (flere skilles med komma; kan endres i appen senere):" "${SKJOLD_OLLAMA_URL:-http://192.168.1.20:11434}")
  fi
  DATA_HOST=$(ask "Mappe på verten for dataene til Musikk, Media og Stack (Skjold Backup tar backup av denne):" "${SKJOLD_DATA_DIR:-/mnt/skjold-data}")
  mkdir -p "$DATA_HOST" && chown 100000:100000 "$DATA_HOST"
  DISK=$(ask "Diskstørrelse for Musikk-containeren (GB, Skjold Media trenger plass til bilder og transkoding):" "${SKJOLD_MUSIKK_DISK:-32}")

  say "Henter Debian-mal"
  pveam update >/dev/null || true
  TPL=$(pveam available --section system | awk '{print $2}' | grep -E '^debian-1[23]-standard_.*amd64' | sort -V | tail -n1)
  [ -n "$TPL" ] || die "fant ingen Debian 12/13-mal (pveam available)"
  TSTORE="${SKJOLD_TEMPLATE_STORAGE:-local}"
  pveam list "$TSTORE" | grep -q "$TPL" || pveam download "$TSTORE" "$TPL"

  say "Lager container $MCT (skjold-musikk)"
  pct create "$MCT" "$TSTORE:vztmpl/$TPL" --hostname skjold-musikk --cores 2 --memory "$MINNE" --swap 512 \
    --rootfs "$STORAGE:$DISK" --net0 "name=eth0,bridge=$BRIDGE,ip=dhcp" --features nesting=1,keyctl=1 \
    --unprivileged 1 --onboot 1 --ostype debian --description "Skjold Musikk (Docker): Skjold Musikk, Navidrome, Lyrion" \
    --mp0 "$MUSIC_HOST,mp=/musikk" "${MP_MEDIA[@]}" --mp2 "$DATA_HOST,mp=/opt/skjold/data" "${MP_BACKUP_M[@]}" "${MP_BILDER[@]}" "${MP_DRIVE[@]}"
  pct start "$MCT"
  for _ in $(seq 30); do pct exec "$MCT" -- getent hosts deb.debian.org >/dev/null 2>&1 && break; sleep 2; done

  KPW="${KLANG_PASSWORD:-$(pw)}"
  SERVICES="skjold-musikk skjold-nattkopi"
  har media && SERVICES="$SERVICES skjold-media"
  har lyrion && SERVICES="$SERVICES lyrion"
  har yubal && SERVICES="$SERVICES yubal"
  har stack && SERVICES="$SERVICES skjold-stack"
  # Navidrome kjører inne i skjold-musikk (ingen egen container). Uten valget startes den ikke.
  NAVI_INNE=false; har navidrome && NAVI_INNE=true

  say "Installerer Docker og Skjold Musikk i containeren (2–5 min)"
  pct exec "$MCT" -- env DEBIAN_FRONTEND=noninteractive RAW="$RAW" KPW="$KPW" SERVICES="$SERVICES" NAVI_INNE="$NAVI_INNE" LOKAL="${BACKUP_HOST:+/backup}" BILDER="$(har bilder && echo 1 || echo 0)" DRIVE="$(har drive && echo 1 || echo 0)" GLIMT="$(har glimt && echo 1 || echo 0)" OLLAMA="$OLLAMA" SKY_KEY="$SKY_KEY" \
    PORTAINER="$(har portainer && echo 1 || echo 0)" bash -s <<'INNE'
set -e
apt-get update -qq && apt-get install -y -qq curl ca-certificates openssl >/dev/null
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh >/dev/null
mkdir -p /opt/skjold && cd /opt/skjold
curl -fsSL "$RAW/install/compose/docker-compose.yml" -o docker-compose.yml
# Hemmelighetene skal aldri ligge lesbare for andre, heller ikke et øyeblikk: lag filene med 600 før de fylles.
install -m 600 /dev/null .env
cat > .env <<EOF
KLANG_PASSWORD=$KPW
MUSIC_DIR=/musikk
MEDIA_DIR=/media
VERT_IP=$(hostname -I | awk '{print $1}')
SKJOLD_DATA=/opt/skjold/data
NAVIDROME_INNEBYGD=$NAVI_INNE
LOKAL_BACKUP_DIR=${LOKAL:-/opt/skjold/lokal-backup}
COMPOSE_PROFILES=$(case " $SERVICES " in *" yubal "*) echo yubal ;; esac)
SKJOLD_CLOUD_KEY=$SKY_KEY
EOF
chmod 600 .env
[ -n "$LOKAL" ] || { mkdir -p lokal-backup/skjold && touch lokal-backup/skjold/.ikke-backup; }
# shellcheck disable=SC2086
docker compose up -d $SERVICES
if [ "$BILDER" = 1 ]; then
  curl -fsSL "$RAW/install/compose/docker-compose.bilder.yml" -o docker-compose.bilder.yml
  install -m 600 /dev/null .env.bilder
  # Én container med databasen og maskinlæringen inni: ingen passord. Samme BILDER_DATA som før, så en database fra det
  # gamle oppsettet (bilder-db) brukes som den er.
  printf 'BILDER_DIR=/bilder\nBILDER_DATA=/opt/skjold/data/bilder\nLOKAL_BACKUP_DIR=%s\nTZ=Europe/Oslo\nSKJOLD_CLOUD_KEY=%s\n' \
    "${LOKAL:-/opt/skjold/lokal-backup}" "$SKY_KEY" > .env.bilder
  chmod 600 .env.bilder
  [ -n "$LOKAL" ] || { mkdir -p lokal-backup/bilder && touch lokal-backup/bilder/.ikke-backup; }
  # --remove-orphans: stopper og fjerner de gamle bilder-db og bilder-ml (dataene blir liggende) før den nye starter.
  docker compose -p skjold-bilder -f docker-compose.bilder.yml --env-file .env.bilder up -d --remove-orphans
fi
if [ "$DRIVE" = 1 ]; then
  curl -fsSL "$RAW/install/compose/docker-compose.drive.yml" -o docker-compose.drive.yml
  install -m 600 /dev/null .env.drive
  printf 'DRIVE_DIR=/drive\nDRIVE_DATA=/opt/skjold/data/drive\nLOKAL_BACKUP_DIR=%s\nSKJOLD_LOCAL_URL=http://%s:8484\nTZ=Europe/Oslo\nSKJOLD_CLOUD_KEY=%s\n' \
    "${LOKAL:-/opt/skjold/lokal-backup}" "$(hostname -I | awk '{print $1}')" "$SKY_KEY" > .env.drive
  chmod 600 .env.drive
  # Imaget kjører som uid 1000 (node).
  mkdir -p /opt/skjold/data/drive && { chown 1000:1000 /opt/skjold/data/drive /drive || true; }
  [ -n "$LOKAL" ] || { mkdir -p lokal-backup/drive && touch lokal-backup/drive/.ikke-backup; }
  docker compose -p skjold-drive -f docker-compose.drive.yml --env-file .env.drive up -d
fi
if [ "$GLIMT" = 1 ]; then
  curl -fsSL "$RAW/install/compose/docker-compose.glimt.yml" -o docker-compose.glimt.yml
  install -m 600 /dev/null .env.glimt
  printf 'OLLAMA_URL=%s\nGLIMT_DATA=/opt/skjold/data/glimt\nLOKAL_BACKUP_DIR=%s\nSKJOLD_LOCAL_URL=http://%s:8686\nTZ=Europe/Oslo\nSKJOLD_CLOUD_KEY=%s\n' \
    "$OLLAMA" "${LOKAL:-/opt/skjold/lokal-backup}" "$(hostname -I | awk '{print $1}')" "$SKY_KEY" > .env.glimt
  chmod 600 .env.glimt
  mkdir -p /opt/skjold/data/glimt
  [ -n "$LOKAL" ] || { mkdir -p lokal-backup/glimt && touch lokal-backup/glimt/.ikke-backup; }
  docker compose -p skjold-glimt -f docker-compose.glimt.yml --env-file .env.glimt up -d
fi
if [ "$PORTAINER" = 1 ]; then
  docker volume create portainer_data >/dev/null
  docker run -d --name portainer --restart=always -p 9443:9443 -v /var/run/docker.sock:/var/run/docker.sock \
    -v portainer_data:/data portainer/portainer-ce:lts >/dev/null
fi
INNE
  MUSIKK_IP=$(pct exec "$MCT" -- hostname -I 2>/dev/null | awk '{print $1}')

  # Koble Skjold Musikk til Lyrion i samme container (spill på Skjold-enhetene og Squeezebox fra appene)
  if har lyrion && [ -n "$MUSIKK_IP" ]; then
    say "Kobler Skjold Musikk til Lyrion"
    for _ in $(seq 40); do curl -fsS "http://$MUSIKK_IP:4747/api/health" >/dev/null 2>&1 && break; sleep 3; done
    # Passordet går inn på stdin, ikke på kommandolinjen (den kan alle på verten se med ps).
    TOKEN=$(printf '{"password":"%s"}' "$KPW" | curl -fsS -H 'Content-Type: application/json' --data-binary @- "http://$MUSIKK_IP:4747/api/auth/login" 2>/dev/null \
      | sed -n 's/.*"token":"\([^"]*\)".*/\1/p' || true)
    if [ -n "$TOKEN" ]; then
      curl -fsS -X PUT -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
        -d "{\"lmsUrl\":\"http://$MUSIKK_IP:9000\",\"streamBase\":\"http://$MUSIKK_IP:4747\"}" \
        "http://$MUSIKK_IP:4747/api/outputs/settings" >/dev/null || echo "Merk: kunne ikke legge inn Lyrion i Skjold Musikk – gjør det under Innstillinger → Avspillingsenheter." >&2
    fi
  fi
fi

# ---------- Skjold Skriv og Skjold Notat (Dokument-LXC med Docker) ----------
DOK_IP=""
if har skriv || har notat; then
  DCT="${SKJOLD_DOK_CTID:-$(pvesh get /cluster/nextid)}"
  DCT=$(ask "Container-ID for Skjold Skriv/Notat:" "$DCT")
  pct status "$DCT" >/dev/null 2>&1 && die "container $DCT finnes allerede (SKJOLD_DOK_CTID)"
  DDISK=$(ask "Diskstørrelse for dokument-containeren (GB, TeX Live tar ~4 GB):" "${SKJOLD_DOK_DISK:-24}")
  DOK_HOST=$(ask "Mappe på Proxmox-verten for dokumentene (denne tar Skjold Backup backup av):" "${SKJOLD_DOK_DIR:-/mnt/skjold-dokumenter}")
  mkdir -p "$DOK_HOST" && chown 100000:100000 "$DOK_HOST"   # rot i den uprivilegerte containeren
  pveam update >/dev/null || true
  TPL=$(pveam available --section system | awk '{print $2}' | grep -E '^debian-1[23]-standard_.*amd64' | sort -V | tail -n1)
  [ -n "$TPL" ] || die "fant ingen Debian 12/13-mal (pveam available)"
  TSTORE="${SKJOLD_TEMPLATE_STORAGE:-local}"
  pveam list "$TSTORE" | grep -q "$TPL" || pveam download "$TSTORE" "$TPL"
  say "Lager container $DCT (skjold-dokumenter)"
  pct create "$DCT" "$TSTORE:vztmpl/$TPL" --hostname skjold-dokumenter --cores 2 --memory 3072 --swap 1024 \
    --rootfs "$STORAGE:$DDISK" --net0 "name=eth0,bridge=$BRIDGE,ip=dhcp" --features nesting=1,keyctl=1 \
    --unprivileged 1 --onboot 1 --ostype debian --description "Skjold Skriv og Skjold Notat (Docker). Data på verten i $DOK_HOST – ta backup med Skjold Backup." \
    --mp0 "$DOK_HOST,mp=/opt/skjold-dok/data" "${MP_BACKUP_D[@]}"
  pct start "$DCT"
  for _ in $(seq 30); do pct exec "$DCT" -- getent hosts deb.debian.org >/dev/null 2>&1 && break; sleep 2; done
  DSERV="skjold-nattkopi"
  har skriv && DSERV="$DSERV skriv"
  # Skjold Notat er én container (databasen, API-et, web-appen og backupen).
  har notat && DSERV="$DSERV notat"
  say "Installerer Docker, Skjold Skriv og Skjold Notat i containeren (5–10 min: TeX Live er stort)"
  pct exec "$DCT" -- env DEBIAN_FRONTEND=noninteractive RAW="$RAW" DSERV="$DSERV" DBPW="$(pw)" HEMM="$(pw)$(pw)" LOKAL="${BACKUP_HOST:+/backup}" SKY_KEY="$SKY_KEY" bash -s <<'DOKINNE'
set -e
apt-get update -qq && apt-get install -y -qq curl ca-certificates openssl >/dev/null
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh >/dev/null
mkdir -p /opt/skjold-dok && cd /opt/skjold-dok
curl -fsSL "$RAW/install/compose/docker-compose.dokumenter.yml" -o docker-compose.yml
install -m 600 /dev/null .env
printf 'NOTAT_DB_PASSORD=%s\nNOTAT_HEMMELIGHET=%s\nDOK_DATA=/opt/skjold-dok/data\nLOKAL_BACKUP_DIR=%s\nSKJOLD_CLOUD_KEY=%s\n' "$DBPW" "$HEMM" "${LOKAL:-/opt/skjold-dok/lokal-backup}" "$SKY_KEY" > .env
chmod 600 .env
[ -n "$LOKAL" ] || { mkdir -p lokal-backup/dokumenter && touch lokal-backup/dokumenter/.ikke-backup; }
# Skjold Notat lager databasekopien i data/hytte selv; skjold-nattkopi kopierer SQLite (Skriv) og speiler data-mappa.
# shellcheck disable=SC2086
docker compose up -d $DSERV
DOKINNE
  DOK_IP=$(pct exec "$DCT" -- hostname -I 2>/dev/null | awk '{print $1}')
fi

# ---------- Reserve på hytta (Docker i Skjold Backup-LXC-en) ----------
# Skjold Backup styrer reservecontainerne med docker compose i samme LXC (ingen SSH, ingen ekstra LXC). Containerne står
# stoppet til hytta tar over. Se docs/reserve.md.
if har reserve; then
  RCT=$(ask "Container-ID for Skjold Backup på hytta (reserven kjører i samme LXC):" "${SKJOLD_RESERVE_CTID:-103}")
  pct status "$RCT" >/dev/null 2>&1 || die "fant ikke container $RCT. Installer Skjold Backup først (én kommando på verten: bash -c \"\$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/backup/install.sh)\")."
  pct exec "$RCT" -- test -f /opt/backup-gui/server.js || die "CT $RCT har ikke Skjold Backup (/opt/backup-gui). Installer den først (CTID=$RCT og backup/install.sh på verten)."
  RDIR=$(ask "Mappa for kopiene i containeren (Skjold Backup: DEST_ROOT/reserve):" "${SKJOLD_RESERVE_DIR:-/mnt/unraid/reserve}")
  NOTAT_H=$(askhemmelig "NOTAT_HEMMELIGHET fra hjemme (MARG_SECRET i skjold-notat). Tom = fyll inn senere i /opt/skjold-reserve/.env:" "${NOTAT_HEMMELIGHET:-}")
  # Skjold Musikk har sin egen klynge: den kjører hele tiden her som reserve og tar over selv (docs/reserve.md).
  KKEY=$(askhemmelig "Skjold Musikk på hytta: KLANG_CLUSTER_KEY (samme som i skjold-musikk hjemme). Tom = hopp over Musikk:" "${KLANG_CLUSTER_KEY:-}")
  KPEERS=""; NDPW=""
  if [ -n "$KKEY" ]; then
    HYTTE_TS=$(pct exec "$RCT" -- tailscale ip -4 2>/dev/null | head -n1 || true)
    HJEM_TS=$(ask "Tailscale-IP-en til Unraid hjemme:" "${SKJOLD_HJEM_TS:-100.64.0.2}")
    KPEERS=$(ask "KLANG_CLUSTER_PEERS (likt hjemme og her; hjem først):" "${KLANG_CLUSTER_PEERS:-hjem=http://$HJEM_TS:4748|http://$HJEM_TS:4747,hytta=http://${HYTTE_TS:-100.64.0.3}:4748|http://${HYTTE_TS:-100.64.0.3}:4747}")
    NDPW=$(askhemmelig "Navidrome-passordet (samme som NAVIDROME_PASSWORD hjemme):" "${NAVIDROME_PASSWORD:-}")
  fi
  if pct config "$RCT" | grep -q '^unprivileged: 1'; then FEAT="nesting=1,keyctl=1"; else FEAT="nesting=1"; fi
  if ! pct config "$RCT" | grep -q '^features:.*nesting=1'; then
    say "Slår på $FEAT i CT $RCT (Docker trenger det) og starter den på nytt"
    pct set "$RCT" --features "$FEAT"
    pct reboot "$RCT"
    for _ in $(seq 30); do pct exec "$RCT" -- getent hosts deb.debian.org >/dev/null 2>&1 && break; sleep 2; done
  fi
  say "Installerer Docker og reservecontainerne i CT $RCT (stoppet til hytta tar over)"
  pct exec "$RCT" -- env DEBIAN_FRONTEND=noninteractive RAW="$RAW" RDIR="$RDIR" NOTAT_H="$NOTAT_H" NPW="$(pw)$(pw)" KKEY="$KKEY" KPEERS="$KPEERS" NDPW="$NDPW" bash -s <<'RESERVE'
set -e
apt-get update -qq && apt-get install -y -qq curl ca-certificates rsync openssh-client >/dev/null
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh >/dev/null
# Skjold Backup med reservemodulen (lager reservenøkkelen ved oppstart)
command -v update-backup-gui >/dev/null && { update-backup-gui >/dev/null 2>&1 || true; sleep 3; }
mkdir -p /opt/skjold-reserve "$RDIR" && cd /opt/skjold-reserve
curl -fsSL "$RAW/install/compose/docker-compose.reserve.yml" -o docker-compose.reserve.yml
NOKKEL=$(node -e 'try{process.stdout.write(require("/opt/backup-gui/data/config.json").reserve.nokkel||"")}catch(e){}' 2>/dev/null || true)
if [ ! -f .env ]; then
  umask 077
  printf 'RESERVE_DIR=%s
RESERVE_VAKT=http://host.docker.internal:8090
RESERVE_NOKKEL=%s
NOTAT_HEMMELIGHET=%s
NOTAT_DB_PASSORD=%s
DRIVE_PUID=99
DRIVE_PGID=100
TZ=Europe/Oslo
' \
    "$RDIR" "$NOKKEL" "$NOTAT_H" "$NPW" > .env
  umask 022
fi
# Hent imagene nå, så overtakelsen går fort. Ingenting startes.
docker compose -f docker-compose.reserve.yml --profile reserve pull -q || echo "Merk: fikk ikke hentet alle imagene nå. De hentes ved overtakelse." >&2
# Skjold Musikk: egen klynge som kjører hele tiden (reserve til hjem er borte). Musikken speiles av Skjold Backup.
if [ -n "$KKEY" ] && ! grep -q '^KLANG_CLUSTER_KEY=' .env; then
  HKEY=$(node -e 'try{process.stdout.write(require("/opt/backup-gui/data/config.json").skjoldKey||"")}catch(e){}' 2>/dev/null || true)
  umask 077
  printf 'COMPOSE_PROFILES=musikk\nKLANG_CLUSTER_NODE=hytta\nKLANG_CLUSTER_PEERS=%s\nKLANG_CLUSTER_KEY=%s\nKLANG_HYTTE_KEY=%s\nNAVIDROME_USER=admin\nNAVIDROME_PASSWORD=%s\nMUSIKK_DIR=%s/musikk/musikk\n' \
    "$KPEERS" "$KKEY" "$HKEY" "$NDPW" "$RDIR" >> .env
  umask 022
  mkdir -p "$RDIR/musikk/musikk"
  docker compose -f docker-compose.reserve.yml up -d
fi
RESERVE
  RESERVE_IP=$(pct exec "$RCT" -- hostname -I 2>/dev/null | awk '{print $1}')
fi

# ---------- Brannmur for Skjold Backup-LXC-en (hytta) ----------
# Proxmox-brannmuren foran LXC-en: inn bare fra hjemmenettet på hytta (nettsiden 8090 og reservetjenestene) og
# Tailscale (UDP 41641). Trafikken i Tailscale-tunnelen styres av ACL-ene (install/tailscale/acl.hujson), ikke her.
# Valgfritt: ingen vei ut til resten av hjemmenettet, bare ruteren (DNS). Ut på internett er åpent (Tailscale,
# Cloudflare-tunnelen ved overtakelse, oppdateringer).
if har brannmur; then
  FCT=$(ask "Container-ID for Skjold Backup (brannmuren gjelder denne):" "${SKJOLD_BRANNMUR_CTID:-${SKJOLD_RESERVE_CTID:-103}}")
  pct status "$FCT" >/dev/null 2>&1 || die "fant ikke container $FCT"
  FLAN=$(ask "Hjemmenettet på hytta (CIDR) som får åpne Skjold Backup og reservetjenestene:" "${SKJOLD_BRANNMUR_LAN:-192.168.1.0/24}")
  [[ "$FLAN" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}/[0-9]{1,2}$ ]] || die "ugyldig nett: $FLAN (skriv f.eks. 192.168.1.0/24)"
  FUT="${SKJOLD_BRANNMUR_UT_LAN:-tillat}"
  if have_ui && [ -z "${SKJOLD_BRANNMUR_UT_LAN:-}" ]; then
    whiptail --title "Skjold – brannmur" --defaultno --yesno "Steng Skjold Backup ute fra resten av hjemmenettet på hytta?\n\nDa når LXC-en bare ruteren (DNS) og internett, ikke andre maskiner på nettet. Henter den backup fra en NAS på hytta-nettet (ikke via Tailscale), svar Nei." 13 74 && FUT=blokker
  fi
  GW=$(pct exec "$FCT" -- ip route show default 2>/dev/null | awk '/default/ {print $3; exit}' || true)
  FW="/etc/pve/firewall/$FCT.fw"
  if [ -f "$FW" ]; then
    KOPI="/root/skjold-brannmur-$FCT-$(date +%Y%m%d%H%M%S).fw"
    cp "$FW" "$KOPI"; echo "Tok vare på den gamle brannmuren i $KOPI" >&2
  fi
  say "Skriver $FW (inn: hjemmenettet og Tailscale; ut: ${FUT})"
  {
    echo "[OPTIONS]"
    echo "enable: 1"
    echo "policy_in: DROP"
    echo "policy_out: ACCEPT"
    echo "macfilter: 1"
    echo
    echo "[RULES]"
    echo "IN ACCEPT -source $FLAN -p tcp -dport 8090 -log nolog # Skjold Backup fra hjemmenettet"
    echo "IN ACCEPT -source $FLAN -p tcp -dport 2283,4533,4747,7575,8080,8081,8484 -log nolog # reservetjenestene"
    echo "IN ACCEPT -p udp -dport 41641 -log nolog # Tailscale direkte"
    echo "IN ACCEPT -source $FLAN -p icmp -log nolog # ping fra hjemmenettet"
    if [ "$FUT" = blokker ]; then
      [ -n "$GW" ] && echo "OUT ACCEPT -dest $GW -log nolog # ruteren og DNS"
      echo "OUT DROP -dest 10.0.0.0/8 -log nolog # ikke resten av hjemmenettet"
      echo "OUT DROP -dest 172.16.0.0/12 -log nolog"
      echo "OUT DROP -dest 192.168.0.0/16 -log nolog"
    fi
  } > "$FW"
  # Slå på brannmuren på nettkortene til LXC-en (firewall=1).
  pct config "$FCT" | sed -n 's/^\(net[0-9]*\): \(.*\)$/\1 \2/p' | while read -r NETT VERDI; do
    case ",$VERDI," in
      *,firewall=1,*) ;;
      *) NY=$(printf '%s' "$VERDI" | sed 's/,firewall=0//'); pct set "$FCT" "--$NETT" "$NY,firewall=1" && echo "  $NETT: brannmur på" ;;
    esac
  done
  # Brannmuren for containere virker bare når den er på for hele datasenteret.
  if ! grep -qs '^enable: *1' /etc/pve/firewall/cluster.fw; then
    PAA="${SKJOLD_BRANNMUR_DATASENTER:-0}"
    if have_ui && [ -z "${SKJOLD_BRANNMUR_DATASENTER:-}" ]; then
      whiptail --title "Skjold – brannmur" --defaultno --yesno "Brannmuren er av for datasenteret, og da virker ikke reglene for LXC-en.\n\nSlå den på nå? Proxmox slipper fortsatt inn web (8006) og SSH fra det lokale nettet (ipset «management»), men sjekk at du når Proxmox fra en annen fane før du lukker denne.\n\nNei = slå den på selv: Datacenter → Firewall → Options → Firewall: Yes." 15 76 && PAA=1
    fi
    if [ "$PAA" = 1 ]; then
      [ -f /etc/pve/firewall/cluster.fw ] && cp /etc/pve/firewall/cluster.fw "/root/skjold-cluster-$(date +%Y%m%d%H%M%S).fw"
      if grep -qs '^\[OPTIONS\]' /etc/pve/firewall/cluster.fw; then
        sed -i '/^enable:/d; /^\[OPTIONS\]/a enable: 1' /etc/pve/firewall/cluster.fw
      else
        printf '[OPTIONS]\nenable: 1\n\n%s' "$(cat /etc/pve/firewall/cluster.fw 2>/dev/null)" > /etc/pve/firewall/cluster.fw
      fi
      echo "  Brannmuren for datasenteret er slått på."
    else
      echo "Merk: slå på brannmuren for datasenteret (Datacenter → Firewall → Options → Firewall: Yes), ellers virker ikke reglene." >&2
    fi
  fi
fi

# ---------- Backup-mål (PBS, Tailscale og Skjold Backup) ----------
# Eget skript, så det også kan kjøres alene. Det spør selv (eller bruker SKJOLD_STED, SKJOLD_PBS_* og TS_AUTHKEY).
if har backupmaal; then
  say "Backup-mål: Proxmox Backup Server, Tailscale og Skjold Backup"
  curl -fsSL "$RAW/install/backup-maal.sh" -o /tmp/skjold-backup-maal.sh || die "fikk ikke hentet install/backup-maal.sh"
  SKJOLD_RAW="$RAW" SKJOLD_YES="$YES" SKJOLD_CLOUD_KEY="${SKY_KEY:-${SKJOLD_CLOUD_KEY:-}}" bash /tmp/skjold-backup-maal.sh \
    || echo "Merk: backup-målet ble ikke helt ferdig. Se over, og kjør valget igjen (det er trygt)." >&2
fi

# ---------- Skjold Core (lyd-LXC) ----------
if har core; then
  say "Skjold Core: lyd ut fra serveren"
  curl -fsSL "$RAW/pi/proxmox/skjold-lxc.sh" -o /tmp/skjold-lxc.sh
  SKJOLD_REPO="$REPO" SKJOLD_BRIDGE="$BRIDGE" SKJOLD_STORAGE="$STORAGE" SKJOLD_YES="$YES" bash /tmp/skjold-lxc.sh
fi

# ---------- oppsummering ----------
echo
say "Ferdig"
[ -n "${SKY_KEY:-}" ] && echo "  Skjold Cloud:   tjenestene kobler seg til kontoen din av seg selv i løpet av et minutt – se https://hjem.skjold-lab.com/cloud"
if har musikk; then
  echo "  Skjold Musikk:  http://${MUSIKK_IP:-<ip>}:4747   bruker: admin   passord: $KPW"
  echo "                  (passordet står også i /opt/skjold/.env i container $MCT)"
  har media     && echo "  Skjold Media:   http://${MUSIKK_IP:-<ip>}:7979   lag administratoren, eller «Sett opp med Skjold» (kode → Skjold Cloud)"
  har navidrome && echo "  Navidrome:      http://${MUSIKK_IP:-<ip>}:4533   bruker: admin   samme passord – legg musikken i $MUSIC_HOST"
  har lyrion    && echo "  Lyrion:         http://${MUSIKK_IP:-<ip>}:9000   Skjold-enhetene og Squeezebox finner den selv"
  har bilder    && echo "  Skjold Bilder:  http://${MUSIKK_IP:-<ip>}:2283   lag administratoren; appen for iPhone/Android logger inn med adressen"
  har drive     && echo "  Skjold Drive:   http://${MUSIKK_IP:-<ip>}:8484   første konto blir administrator; WebDAV på /dav/ med app-passord"
  har glimt     && echo "  Skjold Glimt:   http://${MUSIKK_IP:-<ip>}:8686   første konto blir administrator; Ollama: $OLLAMA (OLLAMA_HOST=0.0.0.0 der)"
  har stack     && echo "  Skjold Stack:   http://${MUSIKK_IP:-<ip>}:7575   trykk Rediger for å legge til tjenestene"
  har portainer && echo "  Portainer:      https://${MUSIKK_IP:-<ip>}:9443  lag admin-brukeren innen 5 minutter"
  har yubal     && echo "  Yubal:          http://${MUSIKK_IP:-<ip>}:8000"
  echo "  Appene:         Skjold Musikk (iPhone, iPad, Android, web) og Skjold-appen → kilden «Skjold Musikk» → logg inn med adressen over."
fi
har skriv && echo "  Skjold Skriv:   http://${DOK_IP:-<ip>}:8080   lag administratoren første gang du åpner den"
har notat && echo "  Skjold Notat:   http://${DOK_IP:-<ip>}:8081   første konto blir administrator"
if [ "$BARE_BRANNMUR" = 0 ]; then
echo "  Backup:         hver natt $( [ -n "${BACKUP_HOST:-}" ] && echo "kopieres alt unntatt filmer og serier til $BACKUP_HOST" || echo "lages databasekopier (ingen lokal kopi valgt)")."
echo "                  Legg mappene inn som jobber i Skjold Backup på hytta (over Tailscale):"
har musikk && echo "                    $DATA_HOST (Musikk, Media, Stack, Bilder-databasen …) og $MUSIC_HOST (musikken)"
har bilder && echo "                    $BILDER_HOST (bildene)"
har drive && echo "                    $DRIVE_HOST (Drive-filene)"
if har skriv || har notat; then
  echo "                    $DOK_HOST (Skriv og Notat). Ta vare på NOTAT_HEMMELIGHET i /opt/skjold-dok/.env."
fi
fi
if har reserve; then
  echo "  Reserve:        Docker og reservecontainerne er i CT $RCT (stoppet). Åpne Skjold Backup → Reserve på http://${RESERVE_IP:-<ip>}:8090,"
  echo "                  velg hjem-noden og tjenestene, og slå på «Reserve på». Innstillingene står i /opt/skjold-reserve/.env."
  [ -n "${KKEY:-}" ] && echo "                  Skjold Musikk kjører som reserve i klyngen (port 4747/4748). Lag et musikkspeil til $RDIR/musikk/musikk (Synk → Ny speiling)."
  [ -n "${NOTAT_H:-}" ] || echo "                  Skjold Notat: fyll inn NOTAT_HEMMELIGHET (samme som hjemme) i /opt/skjold-reserve/.env."
fi
if har brannmur; then
  echo "  Brannmur:       CT $FCT slipper bare inn $FLAN (8090 og reservetjenestene) og Tailscale. Ut til hjemmenettet: $FUT."
  echo "                  Rull tilbake: CT $FCT → Firewall → Options → Firewall: No (eller slett $FW)."
fi
har backupmaal && echo "  Backup-mål:     se «Ferdig: legg inn dette» over. Veiledningen: docs/backup.md"
har core && echo "  Skjold Core:    se adressen over (web-UI på port 8765). Appen finner den automatisk."
echo "  Hjelp:          https://github.com/SebastianKristo/skjold/blob/main/install/README.md"
