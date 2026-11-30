#!/usr/bin/env bash
# Skjold på Proxmox – én kommando, meny for hva du vil ha:
#
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
#
#   1. Skjold Core    lyd ut fra serverens lydkort (LXC med AirPlay 2, Spotify Connect, Lyrion-spiller og web-UI)
#   2. Skjold Musikk  musikkserveren med appene (Docker i en egen LXC), sammen med
#                     Navidrome (musikkbiblioteket), Lyrion (multirom for Skjold-enhetene og Squeezebox) og
#                     eventuelt Portainer og Yubal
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
    "Hva vil du installere? (mellomrom velger, Enter fortsetter)\n\nSkjold Core trengs bare hvis serveren selv skal spille lyd (lydkort, HDMI eller USB).\nSkriv og Notat får en egen container, med nattlige kopier klare for Skjold Backup." 26 78 13 \
    core      "Skjold Core – lyd ut fra serveren (egen LXC)"            ON \
    musikk    "Skjold Musikk – musikkserveren og appene (Docker-LXC)"   ON \
    media     "  Skjold Media – filmer og serier (i samme LXC)"          ON \
    navidrome "  Navidrome – musikkbiblioteket (i Musikk-LXC)"           ON \
    lyrion    "  Lyrion – multirom for Skjold og Squeezebox"             ON \
    stack     "  Skjold Stack – dashbord for homelabben (Glance-basert)"   OFF \
    bilder    "  Skjold Bilder – bilder og video (Immich-basert)"          OFF \
    drive     "  Skjold Drive – filer, deling, synk og WebDAV"             OFF \
    portainer "  Portainer – styr containerne i nettleseren"             OFF \
    yubal     "  Yubal – hent musikk fra YouTube Music"                  OFF \
    skriv     "Skjold Skriv – LaTeX-rapporter (Dokument-LXC)"           OFF \
    notat     "Skjold Notat – notater og databaser (Dokument-LXC)"      OFF \
    3>&1 1>&2 2>&3) || exit 1
  VALG=$(echo "$VALG" | tr '\n' ' ')
fi
har() { case " $VALG " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }
har core || har musikk || har skriv || har notat || die "ingenting valgt"
if ! har musikk; then for x in media navidrome lyrion stack bilder drive portainer yubal; do har "$x" && echo "Merk: $x installeres bare sammen med Skjold Musikk – hopper over." >&2; done; fi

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
  har navidrome && SERVICES="$SERVICES navidrome"
  har lyrion && SERVICES="$SERVICES lyrion"
  har yubal && SERVICES="$SERVICES yubal"
  har stack && SERVICES="$SERVICES skjold-stack"
  NAVI_URL=""; har navidrome && NAVI_URL="http://navidrome:4533"

  say "Installerer Docker og Skjold Musikk i containeren (2–5 min)"
  pct exec "$MCT" -- env DEBIAN_FRONTEND=noninteractive RAW="$RAW" KPW="$KPW" SERVICES="$SERVICES" NAVI_URL="$NAVI_URL" LOKAL="${BACKUP_HOST:+/backup}" BILDER="$(har bilder && echo 1 || echo 0)" DRIVE="$(har drive && echo 1 || echo 0)" BPW="$(pw)" SKY_KEY="$SKY_KEY" \
    PORTAINER="$(har portainer && echo 1 || echo 0)" bash -s <<'INNE'
set -e
apt-get update -qq && apt-get install -y -qq curl ca-certificates openssl >/dev/null
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh >/dev/null
mkdir -p /opt/skjold && cd /opt/skjold
curl -fsSL "$RAW/install/compose/docker-compose.yml" -o docker-compose.yml
cat > .env <<EOF
KLANG_PASSWORD=$KPW
MUSIC_DIR=/musikk
MEDIA_DIR=/media
VERT_IP=$(hostname -I | awk '{print $1}')
SKJOLD_DATA=/opt/skjold/data
NAVIDROME_URL=$NAVI_URL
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
  printf 'BILDER_DB_PASSORD=%s\nBILDER_DIR=/bilder\nBILDER_DATA=/opt/skjold/data/bilder\nLOKAL_BACKUP_DIR=%s\nTZ=Europe/Oslo\nSKJOLD_CLOUD_KEY=%s\n' \
    "$BPW" "${LOKAL:-/opt/skjold/lokal-backup}" "$SKY_KEY" > .env.bilder
  chmod 600 .env.bilder
  [ -n "$LOKAL" ] || { mkdir -p lokal-backup/bilder && touch lokal-backup/bilder/.ikke-backup; }
  docker compose -p skjold-bilder -f docker-compose.bilder.yml --env-file .env.bilder up -d
fi
if [ "$DRIVE" = 1 ]; then
  curl -fsSL "$RAW/install/compose/docker-compose.drive.yml" -o docker-compose.drive.yml
  printf 'DRIVE_DIR=/drive\nDRIVE_DATA=/opt/skjold/data/drive\nLOKAL_BACKUP_DIR=%s\nSKJOLD_LOCAL_URL=http://%s:8484\nTZ=Europe/Oslo\nSKJOLD_CLOUD_KEY=%s\n' \
    "${LOKAL:-/opt/skjold/lokal-backup}" "$(hostname -I | awk '{print $1}')" "$SKY_KEY" > .env.drive
  chmod 600 .env.drive
  # Imaget kjører som uid 1000 (node).
  mkdir -p /opt/skjold/data/drive && { chown 1000:1000 /opt/skjold/data/drive /drive || true; }
  [ -n "$LOKAL" ] || { mkdir -p lokal-backup/drive && touch lokal-backup/drive/.ikke-backup; }
  docker compose -p skjold-drive -f docker-compose.drive.yml --env-file .env.drive up -d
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
    TOKEN=$(curl -fsS -H 'Content-Type: application/json' -d "{\"password\":\"$KPW\"}" "http://$MUSIKK_IP:4747/api/auth/login" 2>/dev/null \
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
  har notat && DSERV="$DSERV notat-db notat-api notat-web notat-backup"
  say "Installerer Docker, Skjold Skriv og Skjold Notat i containeren (5–10 min: TeX Live er stort)"
  pct exec "$DCT" -- env DEBIAN_FRONTEND=noninteractive RAW="$RAW" DSERV="$DSERV" DBPW="$(pw)" HEMM="$(pw)$(pw)" LOKAL="${BACKUP_HOST:+/backup}" SKY_KEY="$SKY_KEY" bash -s <<'DOKINNE'
set -e
apt-get update -qq && apt-get install -y -qq curl ca-certificates openssl >/dev/null
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh >/dev/null
mkdir -p /opt/skjold-dok && cd /opt/skjold-dok
curl -fsSL "$RAW/install/compose/docker-compose.dokumenter.yml" -o docker-compose.yml
printf 'NOTAT_DB_PASSORD=%s\nNOTAT_HEMMELIGHET=%s\nDOK_DATA=/opt/skjold-dok/data\nLOKAL_BACKUP_DIR=%s\nSKJOLD_CLOUD_KEY=%s\n' "$DBPW" "$HEMM" "${LOKAL:-/opt/skjold-dok/lokal-backup}" "$SKY_KEY" > .env
chmod 600 .env
[ -n "$LOKAL" ] || { mkdir -p lokal-backup/dokumenter && touch lokal-backup/dokumenter/.ikke-backup; }
# Uten Notat startes ikke databasen; skjold-nattkopi kopierer da bare Skriv.
# shellcheck disable=SC2086
docker compose up -d $DSERV
DOKINNE
  DOK_IP=$(pct exec "$DCT" -- hostname -I 2>/dev/null | awk '{print $1}')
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
[ -n "$SKY_KEY" ] && echo "  Skjold Cloud:   tjenestene kobler seg til kontoen din av seg selv i løpet av et minutt – se https://hjem.skjold-lab.com/cloud"
if har musikk; then
  echo "  Skjold Musikk:  http://${MUSIKK_IP:-<ip>}:4747   bruker: admin   passord: $KPW"
  echo "                  (passordet står også i /opt/skjold/.env i container $MCT)"
  har media     && echo "  Skjold Media:   http://${MUSIKK_IP:-<ip>}:7979   lag administratoren, eller «Sett opp med Skjold» (kode → Skjold Cloud)"
  har navidrome && echo "  Navidrome:      http://${MUSIKK_IP:-<ip>}:4533   bruker: admin   samme passord – legg musikken i $MUSIC_HOST"
  har lyrion    && echo "  Lyrion:         http://${MUSIKK_IP:-<ip>}:9000   Skjold-enhetene og Squeezebox finner den selv"
  har bilder    && echo "  Skjold Bilder:  http://${MUSIKK_IP:-<ip>}:2283   lag administratoren; appen for iPhone/Android logger inn med adressen"
  har drive     && echo "  Skjold Drive:   http://${MUSIKK_IP:-<ip>}:8484   første konto blir administrator; WebDAV på /dav/ med app-passord"
  har stack     && echo "  Skjold Stack:   http://${MUSIKK_IP:-<ip>}:7575   trykk Rediger for å legge til tjenestene"
  har portainer && echo "  Portainer:      https://${MUSIKK_IP:-<ip>}:9443  lag admin-brukeren innen 5 minutter"
  har yubal     && echo "  Yubal:          http://${MUSIKK_IP:-<ip>}:8000"
  echo "  Appene:         Skjold Musikk (iPhone, iPad, Android, web) og Skjold-appen → kilden «Skjold Musikk» → logg inn med adressen over."
fi
har skriv && echo "  Skjold Skriv:   http://${DOK_IP:-<ip>}:8080   lag administratoren første gang du åpner den"
har notat && echo "  Skjold Notat:   http://${DOK_IP:-<ip>}:8081   første konto blir administrator"
echo "  Backup:         hver natt $( [ -n "${BACKUP_HOST:-}" ] && echo "kopieres alt unntatt filmer og serier til $BACKUP_HOST" || echo "lages databasekopier (ingen lokal kopi valgt)")."
echo "                  Legg mappene inn som jobber i Skjold Backup på hytta (over Tailscale):"
har musikk && echo "                    $DATA_HOST (Musikk, Media, Stack, Bilder-databasen …) og $MUSIC_HOST (musikken)"
har bilder && echo "                    $BILDER_HOST (bildene)"
har drive && echo "                    $DRIVE_HOST (Drive-filene)"
if har skriv || har notat; then
  echo "                    $DOK_HOST (Skriv og Notat). Ta vare på NOTAT_HEMMELIGHET i /opt/skjold-dok/.env."
fi
har core && echo "  Skjold Core:    se adressen over (web-UI på port 8765). Appen finner den automatisk."
echo "  Hjelp:          https://github.com/SebastianKristo/skjold/blob/main/install/README.md"
