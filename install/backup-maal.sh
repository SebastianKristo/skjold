#!/usr/bin/env bash
# Skjold backup-mål: gjør en Proxmox-PC klar til å ta imot backup. Brukes på den nye backup-PC-en og på hytta.
#
#   SKJOLD_STED=backup2 bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/backup-maal.sh)"
#
# eller valget «Backup-mål» i install/proxmox.sh. Hele veiledningen: docs/backup.md.
#
# Hvert steg sjekker først om det alt er gjort, så skriptet kan kjøres igjen når som helst.
#
#   1. Tailscale på verten (navnet pbs-<sted>). Proxmox Backup Server (PBS) nås over tailnetet på port 8007.
#   2. PBS fra Proxmox' egen pakkebrønn (pbs-no-subscription), ved siden av Proxmox VE på samme maskin.
#   3. Datastoren «skjold» i et eget ZFS-datasett (atime på, GC trenger det), med ZFS-snapshots på verten (sanoid).
#   4. Jobbene i PBS: opprydding (prune), søppeltømming (GC) og verifisering (verify), spredt utover natta.
#   5. Rollen:
#        primær  tar imot backup fra Proxmox hjemme. Brukeren skjold-hjem@pbs får et token som BARE kan ta backup
#                (DatastoreBackup): det kan ikke slette, rydde eller lese andres backuper.
#        kopi    henter (pull) fra en annen PBS hver natt med et lese-token (DatastoreReader). Slettinger der følger
#                ikke med hit (remove-vanished av). Kilden har ingen nøkkel hit.
#      For hvert sted som skal hente herfra (SKJOLD_PBS_SYNK_TIL), lages et eget lese-token: skjold-synk@pbs!<sted>.
#   6. Skjold Backup (filer og databaser) i en egen LXC, med backup/install.sh og Tailscale-navnet <sted>.
#   7. Skriver ut det du legger inn hjemme og på det andre stedet: fingeravtrykket og tokenene (vises bare én gang).
#
# Valg (miljøvariabler). Uten dem spørres det, med forslag (SKJOLD_YES=1: ingen spørsmål).
#   SKJOLD_STED=backup2              navnet på stedet (små bokstaver): backup2, hytta …
#   SKJOLD_PBS_ROLLE=primær          primær eller kopi
#   SKJOLD_PBS_SYNK_TIL=hytta        steder som skal hente herfra (mellomrom mellom). Tom = ingen
#   SKJOLD_PBS_KILDE=pbs-backup2     kopi: adressen til PBS-en det hentes fra (Tailscale-navn eller IP)
#   SKJOLD_PBS_KILDE_FINGERAVTRYKK=… kopi: fingeravtrykket fra kilden (skrives ut der)
#   SKJOLD_PBS_KILDE_HEMMELIGHET=…   kopi: hemmeligheten til skjold-synk@pbs!<sted> fra kilden
#   SKJOLD_PBS_SYNK_TID=03:00        kopi: når det hentes
#   SKJOLD_PBS_DATASETT=rpool/pbs-skjold   ZFS-datasettet (standard <første pool>/pbs-skjold)
#   SKJOLD_PBS_STI=/mnt/pbs-skjold   mappe for datastoren når verten ikke har ZFS
#   SKJOLD_PBS_SNAP="daily=14 weekly=4"     ZFS-snapshots av datastoren på verten. Tom = ingen
#   SKJOLD_PBS_EPOST=eier@eksempel.no       e-post til root@pam for varsler fra PBS (feilet jobb, verify)
#   SKJOLD_PBS_MAKS_TIMER=36         varsle når nyeste backup av en VM/LXC er eldre enn dette (skjold-pbs-sjekk)
#   SKJOLD_PBS_VARSEL_URL=https://ntfy.sh/hemmelig-emne   varsel dit (ntfy eller webhook), i tillegg til e-post
#   SKJOLD_PBS_PING_URL=https://status.eksempel.no/api/push/…   ping når alt er ferskt (Uptime Kuma push, Healthchecks)
#   SKJOLD_SKJOLD_BACKUP=1           0 = ikke installer Skjold Backup-LXC-en
#   TS_AUTHKEY=tskey-auth-…          Tailscale på verten uten nettleser (helst med tag:pbs)
#   TS_AUTHKEY_BACKUP=tskey-auth-…   Tailscale i Skjold Backup-LXC-en (standard samme som TS_AUTHKEY)
#   SKJOLD_CLOUD_KEY=skk_…           kobler Skjold Backup til Skjold Cloud
set -uo pipefail
RAW="${SKJOLD_RAW:-https://raw.githubusercontent.com/SebastianKristo/skjold/main}"
YES="${SKJOLD_YES:-0}"
STORE=skjold
LOGG=/var/log/skjold-backup-maal.log
: > "$LOGG" 2>/dev/null || LOGG=/dev/null

ok()    { printf '  \033[32m✓\033[0m %s\n' "$*"; }
nei()   { printf '  \033[31m✗\033[0m %s\n' "$*"; }
info()  { printf '    %s\n' "$*"; }
tittel(){ printf '\n\033[1;33m== %s\033[0m\n' "$*"; }
stopp() { nei "$1"; [ -n "${2:-}" ] && info "Gjør dette: $2"; info "Hele loggen: $LOGG"; exit 1; }
kjør()  { "$@" >>"$LOGG" 2>&1; }
have_ui() { [ "$YES" != 1 ] && command -v whiptail >/dev/null && [ -t 0 ]; }
ask() {          # ask <spørsmål> <standard>
  if have_ui; then whiptail --title "Skjold backup-mål" --inputbox "$1" 12 76 "$2" 3>&1 1>&2 2>&3 || exit 1; else echo "$2"; fi
}
askhemmelig() {  # vises ikke på skjermen
  if have_ui; then whiptail --title "Skjold backup-mål" --passwordbox "$1" 12 76 "$2" 3>&1 1>&2 2>&3 || exit 1; else echo "$2"; fi
}
pbm() { proxmox-backup-manager "$@"; }

echo "Skjold backup-mål · Proxmox Backup Server, Tailscale og Skjold Backup"
[ "$(id -u)" = 0 ] || stopp "Kjør som root på Proxmox-verten." "logg inn som root (eller sudo -i) og kjør igjen"
command -v pveversion >/dev/null || stopp "Dette er ikke en Proxmox VE-vert." "kjør kommandoen i Proxmox-skallet (Datacenter → verten → Shell)"

# ── Valgene ──────────────────────────────────────────────────────────────────
STED=$(ask "Navnet på dette backupstedet (små bokstaver, f.eks. backup2 eller hytta):" "${SKJOLD_STED:-backup2}")
[[ "$STED" =~ ^[a-z][a-z0-9-]{0,30}$ ]] || stopp "Ugyldig navn: $STED" "bruk små bokstaver, tall og bindestrek (f.eks. backup2)"
ROLLE="${SKJOLD_PBS_ROLLE:-}"
if [ -z "$ROLLE" ] && have_ui; then
  ROLLE=$(whiptail --title "Skjold backup-mål" --menu "Hva skal Proxmox Backup Server her gjøre?" 15 76 2 \
    primær "Ta imot backup av VM-er og LXC-er fra Proxmox hjemme" \
    kopi   "Hente en kopi fra en annen PBS hver natt (pull)" 3>&1 1>&2 2>&3) || exit 1
fi
ROLLE="${ROLLE:-primær}"
case "$ROLLE" in primær|primaer) ROLLE=primær ;; kopi) ;; *) stopp "Ukjent rolle: $ROLLE" "bruk SKJOLD_PBS_ROLLE=primær eller kopi" ;; esac
if [ "$ROLLE" = primær ]; then SYNK_STANDARD=hytta; else SYNK_STANDARD=""; fi
SYNK_TIL=$(ask "Steder som skal hente en kopi herfra (mellomrom mellom, tom = ingen):" "${SKJOLD_PBS_SYNK_TIL-$SYNK_STANDARD}")
for s in $SYNK_TIL; do [[ "$s" =~ ^[a-z][a-z0-9-]{0,30}$ ]] || stopp "Ugyldig stedsnavn: $s"; done
if [ "$ROLLE" = kopi ]; then
  KILDE=$(ask "Adressen til PBS-en det skal hentes fra (Tailscale-navn eller IP):" "${SKJOLD_PBS_KILDE:-pbs-backup2}")
  [[ "$KILDE" =~ ^[A-Za-z0-9.:-]{1,253}$ ]] || stopp "Ugyldig adresse: $KILDE"
  FP_KILDE=$(ask "Fingeravtrykket til kilden (skrevet ut der, «Fingeravtrykk»):" "${SKJOLD_PBS_KILDE_FINGERAVTRYKK:-}")
  HEMM_KILDE=$(askhemmelig "Hemmeligheten til skjold-synk@pbs!$STED fra kilden (vises ikke):" "${SKJOLD_PBS_KILDE_HEMMELIGHET:-}")
  SYNK_TID="${SKJOLD_PBS_SYNK_TID:-03:00}"
  KILDE_NAVN=$(printf '%s' "${KILDE%%.*}" | tr '[:upper:]' '[:lower:]' | sed 's/^pbs-//' | tr -c 'a-z0-9\n-' '-')
fi
SNAP="${SKJOLD_PBS_SNAP-daily=14 weekly=4}"

# ── 1. Tailscale på verten ───────────────────────────────────────────────────
tittel "1. Tailscale"
TS_NAVN="pbs-$STED"
if ! command -v tailscale >/dev/null; then
  kjør sh -c 'curl -fsSL https://tailscale.com/install.sh | sh' || stopp "Fikk ikke installert Tailscale." "sjekk at verten når tailscale.com"
fi
kjør systemctl enable --now tailscaled || true
TS_STATUS=$(tailscale status --json 2>/dev/null | grep -m1 '"BackendState"' | grep -oE '"[A-Za-z]+",?$' | tr -d '",')
if [ "$TS_STATUS" != Running ] && [ -n "${TS_AUTHKEY:-}" ]; then
  [[ "$TS_AUTHKEY" =~ ^tskey-[A-Za-z0-9_-]{10,200}$ ]] || stopp "TS_AUTHKEY ser ikke riktig ut (skal starte med tskey-)."
  # Ingen Tailscale SSH og ingen ruter: verten skal bare svare på 8007, og ACL-en bestemmer hvem som når den.
  kjør tailscale up --authkey="$TS_AUTHKEY" --hostname="$TS_NAVN" --ssh=false --accept-routes=false && TS_STATUS=Running
fi
if [ "$TS_STATUS" = Running ]; then ok "Tailscale er logget inn: $(tailscale ip -4 2>/dev/null | head -1) ($(tailscale status --json 2>/dev/null | grep -m1 '"HostName"' | cut -d'"' -f4))"
else nei "Tailscale er ikke logget inn ennå."; info "Gjør dette: tailscale up --hostname=$TS_NAVN --ssh=false, åpne lenken, og gi maskinen taggen tag:pbs (docs/backup.md steg 2)"; fi

# ── 2. Proxmox Backup Server ─────────────────────────────────────────────────
tittel "2. Proxmox Backup Server"
if ! command -v proxmox-backup-manager >/dev/null; then
  KODENAVN=$(. /etc/os-release && echo "${VERSION_CODENAME:-}")
  [ -n "$KODENAVN" ] || stopp "Fant ikke Debian-versjonen (/etc/os-release)."
  NOKKEL=""
  for f in /usr/share/keyrings/proxmox-archive-keyring.gpg "/etc/apt/trusted.gpg.d/proxmox-release-$KODENAVN.gpg"; do [ -f "$f" ] && { NOKKEL="$f"; break; }; done
  [ -n "$NOKKEL" ] || stopp "Fant ikke Proxmox-nøkkelen for pakkebrønnen." "sjekk at dette er en vanlig Proxmox VE-installasjon (apt update virker)"
  echo "deb [signed-by=$NOKKEL] http://download.proxmox.com/debian/pbs $KODENAVN pbs-no-subscription" > /etc/apt/sources.list.d/skjold-pbs-no-subscription.list
  kjør apt-get update || stopp "apt-get update feilet." "se loggen; sjekk internett på verten"
  kjør env DEBIAN_FRONTEND=noninteractive apt-get install -y proxmox-backup-server || stopp "Fikk ikke installert Proxmox Backup Server." "se loggen"
  ok "Installerte Proxmox Backup Server ($KODENAVN, pbs-no-subscription)"
else
  ok "Proxmox Backup Server finnes ($(dpkg-query -W -f='${Version}' proxmox-backup-server 2>/dev/null))"
fi
kjør systemctl enable --now proxmox-backup proxmox-backup-proxy || true
FP=$(pbm cert info 2>/dev/null | grep -oiE '([0-9a-f]{2}:){31}[0-9a-f]{2}' | head -1)
[ -n "$FP" ] && ok "Fingeravtrykk: $FP" || nei "Fant ikke fingeravtrykket (proxmox-backup-manager cert info)."

# ── 3. Datastoren ────────────────────────────────────────────────────────────
tittel "3. Datastoren «$STORE»"
DATASETT=""
if pbm datastore show "$STORE" >/dev/null 2>&1; then
  STI=$(pbm datastore show "$STORE" --output-format json 2>/dev/null | grep -oE '"path": *"[^"]+"' | cut -d'"' -f4)
  ok "Datastoren finnes ($STI)"
  [ -n "$STI" ] && DATASETT=$(zfs list -H -o name,mountpoint 2>/dev/null | awk -v m="$STI" '$2==m{print $1; exit}')
else
  POOL=$(zpool list -H -o name 2>/dev/null | head -1)
  if [ -n "${SKJOLD_PBS_DATASETT:-}" ] || [ -n "$POOL" ]; then
    DATASETT="${SKJOLD_PBS_DATASETT:-$POOL/pbs-skjold}"
    # atime på: søppeltømmingen i PBS bruker tilgangstiden til å se hvilke biter som er i bruk.
    zfs list -H "$DATASETT" >/dev/null 2>&1 || kjør zfs create -o atime=on -o relatime=on -o compression=lz4 "$DATASETT" \
      || stopp "Fikk ikke laget ZFS-datasettet $DATASETT." "sett SKJOLD_PBS_DATASETT=<pool>/pbs-skjold til en pool som finnes"
    STI=$(zfs get -H -o value mountpoint "$DATASETT")
  else
    STI="${SKJOLD_PBS_STI:-/mnt/pbs-skjold}"; mkdir -p "$STI"
    nei "Ingen ZFS på verten: datastoren ligger i $STI, uten snapshots på verten."
  fi
  kjør pbm datastore create "$STORE" "$STI" --gc-schedule 'sun 05:00' --comment "Skjold ($STED)" \
    || stopp "Fikk ikke laget datastoren i $STI." "mappa må være tom; se loggen"
  ok "Laget datastoren $STORE i $STI"
fi

# ZFS-snapshots av datastoren på verten: dekker at noen med admin i PBS (ikke root på verten) sletter backuper.
if [ -n "$DATASETT" ] && [ -n "$SNAP" ]; then
  command -v sanoid >/dev/null || kjør apt-get install -y -qq sanoid
  if command -v sanoid >/dev/null; then
    mkdir -p /etc/sanoid; touch /etc/sanoid/sanoid.conf
    sed -i '/^# >>> skjold-pbs >>>$/,/^# <<< skjold-pbs <<<$/d' /etc/sanoid/sanoid.conf
    {
      echo '# >>> skjold-pbs >>>'
      echo "[$DATASETT]"
      echo '	use_template = skjold_pbs'
      echo '[template_skjold_pbs]'
      echo '	frequently = 0'
      echo '	hourly = 0'
      for x in $SNAP; do echo "	${x%%=*} = ${x#*=}"; done
      echo '	autosnap = yes'
      echo '	autoprune = yes'
      echo '# <<< skjold-pbs <<<'
    } >> /etc/sanoid/sanoid.conf
    kjør systemctl enable --now sanoid.timer || true
    ok "ZFS-snapshots av $DATASETT ($SNAP)"
  else nei "Fikk ikke installert sanoid (ingen snapshots av datastoren)."; fi
fi

# ── 4. Jobbene: prune, GC og verify ──────────────────────────────────────────
tittel "4. Opprydding, søppeltømming og verifisering"
# Tidene er spredt: hjemme tas backup kl. 01:00, kopien hentes 03:00, Skjold Backup henter filer 04:00–05:30.
if [ "$ROLLE" = primær ]; then PRUNE='04:00'; GC='sun 05:00'; VERIFY='sat 06:00'; BEHOLD=(--keep-daily 14 --keep-weekly 8 --keep-monthly 12)
else PRUNE='07:00'; GC='sun 08:00'; VERIFY='sun 10:00'; BEHOLD=(--keep-daily 14 --keep-weekly 8 --keep-monthly 12 --keep-yearly 2); fi
kjør pbm datastore update "$STORE" --gc-schedule "$GC" || true
if pbm prune-job show skjold-rydd >/dev/null 2>&1; then ok "Opprydding finnes (skjold-rydd)"
else kjør pbm prune-job create skjold-rydd --store "$STORE" --schedule "$PRUNE" "${BEHOLD[@]}" && ok "Opprydding hver dag $PRUNE (${BEHOLD[*]})" || nei "Fikk ikke laget oppryddingen (se loggen)"; fi
ok "Søppeltømming (GC): $GC"
if pbm verify-job show skjold-sjekk >/dev/null 2>&1; then ok "Verifisering finnes (skjold-sjekk)"
else kjør pbm verify-job create skjold-sjekk --store "$STORE" --schedule "$VERIFY" --ignore-verified true --outdated-after 30 \
  && ok "Verifisering $VERIFY (nye backuper, og alt på nytt etter 30 dager)" || nei "Fikk ikke laget verifiseringen (se loggen)"; fi
if [ -n "${SKJOLD_PBS_EPOST:-}" ]; then
  kjør pbm user update root@pam --email "$SKJOLD_PBS_EPOST" && ok "Varsler fra PBS går til $SKJOLD_PBS_EPOST (sjekk e-postoppsettet, docs/backup.md steg 8)"
fi

# ── 4b. Friskhetssjekken (skjold-pbs-sjekk) ──────────────────────────────────
# PBS varsler når en jobb feiler, men ikke når backupene bare har sluttet å komme. Denne sjekken gjør det, to ganger
# om dagen: nyeste backup i hver gruppe (VM/LXC) må være yngre enn MAKS_TIMER. Grupper uten backup på 30 dager regnes
# som avsluttet (slettet VM). Varselet går til e-posten til root@pam (samme vei som PBS) og til VARSEL_URL.
KONF=/etc/skjold-pbs-sjekk.conf
GML_MAKS=""; GML_VARSEL=""; GML_PING=""
if [ -f "$KONF" ]; then
  GML_MAKS=$(sed -n 's/^MAKS_TIMER=//p' "$KONF"); GML_VARSEL=$(sed -n "s/^VARSEL_URL='\(.*\)'$/\1/p" "$KONF"); GML_PING=$(sed -n "s/^PING_URL='\(.*\)'$/\1/p" "$KONF")
fi
MAKS="${SKJOLD_PBS_MAKS_TIMER:-${GML_MAKS:-36}}"; VARSEL="${SKJOLD_PBS_VARSEL_URL:-$GML_VARSEL}"; PING="${SKJOLD_PBS_PING_URL:-$GML_PING}"
[[ "$MAKS" =~ ^[0-9]{1,4}$ ]] || stopp "SKJOLD_PBS_MAKS_TIMER må være et tall (timer)."
for u in "$VARSEL" "$PING"; do [ -z "$u" ] || [[ "$u" =~ ^https?://[^[:space:]\']+$ ]] || stopp "Ugyldig adresse: $u"; done
STI_NAA=$(pbm datastore show "$STORE" --output-format json 2>/dev/null | grep -oE '"path": *"[^"]+"' | cut -d'"' -f4)
umask 077
printf "STED='%s'\nSTI='%s'\nMAKS_TIMER=%s\nVARSEL_URL='%s'\nPING_URL='%s'\n" "$STED" "${STI_NAA:-$STI}" "$MAKS" "$VARSEL" "$PING" > "$KONF"
umask 022
cat >/usr/local/sbin/skjold-pbs-sjekk <<'SJEKK'
#!/bin/bash
# Skjold: varsler når nyeste backup i en gruppe i PBS-datastoren er for gammel. Innstillinger: /etc/skjold-pbs-sjekk.conf
set -uo pipefail
# shellcheck disable=SC1091
. /etc/skjold-pbs-sjekk.conf
NAA=$(date +%s); GAMLE=(); ANTALL=0
while IFS= read -r g; do
  siste=$(find "$g" -mindepth 1 -maxdepth 1 -type d -name '20*' -printf '%f\n' | sort | tail -1)
  [ -n "$siste" ] || continue
  t=$(date -d "$siste" +%s 2>/dev/null) || continue
  timer=$(( (NAA - t) / 3600 ))
  [ "$timer" -gt $((30 * 24)) ] && continue
  ANTALL=$((ANTALL + 1))
  [ "$timer" -gt "$MAKS_TIMER" ] && GAMLE+=("${g#"$STI"/} ($timer t)")
done < <(find "$STI" -path "$STI/.chunks" -prune -o -type d -regextype posix-extended -regex '.*/(vm|ct|host)/[^/]+' -print 2>/dev/null)
if [ "${#GAMLE[@]}" -gt 0 ]; then
  TITTEL="Skjold PBS ($STED): ${#GAMLE[@]} backup(er) er utdatert"
  TEKST="Eldre enn $MAKS_TIMER timer: ${GAMLE[*]}. Sjekk backupjobben hjemme, Tailscale og synk-jobben."
  logger -t skjold-pbs-sjekk "$TITTEL: $TEKST"
  command -v sendmail >/dev/null && printf 'Subject: %s\n\n%s\n' "$TITTEL" "$TEKST" | sendmail root
  [ -n "$VARSEL_URL" ] && curl -fsS -m 10 -H "Title: $TITTEL" -H 'Priority: 4' -d "$TEKST" "$VARSEL_URL" >/dev/null
  exit 1
fi
logger -t skjold-pbs-sjekk "$ANTALL grupper, alle yngre enn $MAKS_TIMER timer"
[ -n "$PING_URL" ] && curl -fsS -m 10 "$PING_URL" >/dev/null
exit 0
SJEKK
chmod 755 /usr/local/sbin/skjold-pbs-sjekk
cat >/etc/systemd/system/skjold-pbs-sjekk.service <<'U'
[Unit]
Description=Skjold: sjekk at backupene i PBS er ferske

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/skjold-pbs-sjekk
U
cat >/etc/systemd/system/skjold-pbs-sjekk.timer <<'U'
[Unit]
Description=Skjold: sjekk at backupene i PBS er ferske (08:10 og 20:10)

[Timer]
OnCalendar=*-*-* 08,20:10:00
Persistent=true

[Install]
WantedBy=timers.target
U
kjør systemctl daemon-reload; kjør systemctl enable --now skjold-pbs-sjekk.timer || true
ok "Friskhetssjekk 08:10 og 20:10: varsel når nyeste backup er eldre enn $MAKS timer${VARSEL:+ (også til varsel-adressen)}"

# ── 5. Brukere og tokens ─────────────────────────────────────────────────────
tittel "5. Tilganger (rolle: $ROLLE)"
NYE_TOKENS=()
finnes_bruker() { pbm user list --output-format json 2>/dev/null | grep -qE "\"userid\": *\"$1\""; }
lag_bruker() { finnes_bruker "$1" || kjør pbm user create "$1" --comment "$2" || stopp "Fikk ikke laget brukeren $1."; }
lag_token() {    # lag_token <bruker> <navn> <rolle>: rettigheten gis både brukeren og tokenet (PBS bruker det minste av dem)
  local u="$1" n="$2" r="$3" ut verdi
  kjør pbm acl update "/datastore/$STORE" "$r" --auth-id "$u" || stopp "Fikk ikke gitt $u rollen $r."
  if pbm user list-tokens "$u" --output-format json 2>/dev/null | grep -qE "\"tokenid\": *\"$u!$n\""; then
    ok "Tokenet $u!$n finnes ($r). Hemmeligheten vises bare da det ble laget."
    info "Ny hemmelighet: proxmox-backup-manager user delete-token $u $n, og kjør skriptet igjen."
  else
    ut=$(pbm user generate-token "$u" "$n" --output-format json 2>>"$LOGG") || stopp "Fikk ikke laget tokenet $u!$n."
    verdi=$(printf '%s' "$ut" | grep -oE '"value": *"[^"]+"' | cut -d'"' -f4)
    NYE_TOKENS+=("$u!$n=$verdi")
    ok "Laget tokenet $u!$n ($r)"
  fi
  kjør pbm acl update "/datastore/$STORE" "$r" --auth-id "$u!$n" || stopp "Fikk ikke gitt $u!$n rollen $r."
}
if [ "$ROLLE" = primær ]; then
  lag_bruker skjold-hjem@pbs "Proxmox hjemme: bare ta backup"
  lag_token skjold-hjem@pbs pve DatastoreBackup
fi
if [ -n "$SYNK_TIL" ]; then
  lag_bruker skjold-synk@pbs "Andre PBS-er som henter en kopi herfra: bare lese"
  for s in $SYNK_TIL; do lag_token skjold-synk@pbs "$s" DatastoreReader; done
fi

# ── 5b. Kopi: hent fra kilden hver natt (pull) ───────────────────────────────
if [ "$ROLLE" = kopi ]; then
  if pbm remote show "$KILDE_NAVN" >/dev/null 2>&1; then ok "Kilden $KILDE_NAVN finnes"
  elif [ -z "$FP_KILDE" ] || [ -z "$HEMM_KILDE" ]; then
    nei "Mangler fingeravtrykket eller hemmeligheten fra kilden: ingen henting satt opp."
    info "Gjør dette: kjør skriptet på kilden først (med SKJOLD_PBS_SYNK_TIL=$STED), og så her igjen med det den skrev ut"
  else
    [[ "$FP_KILDE" =~ ^([0-9A-Fa-f]{2}:){31}[0-9A-Fa-f]{2}$ ]] || stopp "Fingeravtrykket ser ikke riktig ut (32 par med kolon mellom)."
    kjør pbm remote create "$KILDE_NAVN" --host "$KILDE" --auth-id "skjold-synk@pbs!$STED" --password "$HEMM_KILDE" --fingerprint "$FP_KILDE" \
      && ok "La til kilden $KILDE_NAVN ($KILDE)" || stopp "Fikk ikke lagt til kilden $KILDE." "sjekk adressen, fingeravtrykket og at Tailscale-ACL-en slipper hit til $KILDE:8007"
  fi
  if pbm remote show "$KILDE_NAVN" >/dev/null 2>&1; then
    if pbm sync-job show "skjold-fra-$KILDE_NAVN" >/dev/null 2>&1; then ok "Henting fra $KILDE_NAVN finnes"
    else
      # remove-vanished av: det som slettes på kilden, blir liggende her til vår egen opprydding tar det.
      kjør pbm sync-job create "skjold-fra-$KILDE_NAVN" --store "$STORE" --remote "$KILDE_NAVN" --remote-store "$STORE" \
        --schedule "$SYNK_TID" --remove-vanished false --comment "Skjold: kopi fra $KILDE_NAVN (pull)" \
        && ok "Henter fra $KILDE_NAVN hver natt $SYNK_TID (pull, slettinger følger ikke med)" || nei "Fikk ikke laget hentingen (se loggen)"
    fi
  fi
fi

# ── 6. Skjold Backup (filer og databaser) ────────────────────────────────────
tittel "6. Skjold Backup"
if [ "${SKJOLD_SKJOLD_BACKUP:-1}" = 1 ]; then
  if curl -fsSL "$RAW/backup/install.sh" -o /tmp/skjold-backup-install.sh 2>>"$LOGG"; then
    TS_NAVN="$STED" TS_AUTHKEY="${TS_AUTHKEY_BACKUP:-${TS_AUTHKEY:-}}" SKJOLD_CLOUD_KEY="${SKJOLD_CLOUD_KEY:-}" bash /tmp/skjold-backup-install.sh \
      || nei "Skjold Backup ble ikke ferdig (se over og /var/log/skjold-backup-install.log)."
  else nei "Fikk ikke hentet backup/install.sh."; fi
else info "Hopper over (SKJOLD_SKJOLD_BACKUP=0)."; fi

# ── 7. Det du legger inn andre steder ────────────────────────────────────────
tittel "Ferdig: legg inn dette"
ADR=$(tailscale status --json 2>/dev/null | grep -m1 '"DNSName"' | cut -d'"' -f4 | sed 's/\.$//')
ADR="${ADR:-$(hostname -I | awk '{print $1}')}"
echo "  PBS:            https://$ADR:8007   (logg inn som root@pam, «Linux PAM»)"
echo "  Fingeravtrykk:  ${FP:-ukjent}"
if [ "${#NYE_TOKENS[@]}" -gt 0 ]; then
  echo
  echo "  Nye hemmeligheter. De vises BARE NÅ: legg dem i passordbehandleren med en gang."
  for t in "${NYE_TOKENS[@]}"; do echo "    ${t%%=*}"; echo "      ${t#*=}"; done
fi
if [ "$ROLLE" = primær ]; then
  echo
  echo "  Hjemme, på Proxmox-verten (Shell). Bytt HEMMELIGHET med tokenet skjold-hjem@pbs!pve over:"
  echo "    pvesm add pbs $STED --server $ADR --datastore $STORE --username 'skjold-hjem@pbs!pve' \\"
  echo "      --password 'HEMMELIGHET' --fingerprint '${FP:-<fingeravtrykk>}' --encryption-key autogen --prune-backups keep-all=1"
  echo "    Ta vare på krypteringsnøkkelen UTENFOR serveren (passordbehandler og papir): docs/backup.md steg 3."
fi
for s in $SYNK_TIL; do
  echo
  echo "  På $s (kopi som henter herfra):"
  echo "    SKJOLD_STED=$s SKJOLD_PBS_ROLLE=kopi SKJOLD_PBS_KILDE=$ADR SKJOLD_PBS_KILDE_FINGERAVTRYKK='${FP:-<fingeravtrykk>}' \\"
  echo "      bash -c \"\$(curl -fsSL $RAW/install/backup-maal.sh)\"     (hemmeligheten til skjold-synk@pbs!$s spørres om, eller SKJOLD_PBS_KILDE_HEMMELIGHET=…)"
done
echo
if [ "$ROLLE" = primær ]; then TAGG=tag:pbs; else TAGG=tag:pbs-kopi; fi
echo "  Tailscale-ACL: gi verten $TS_NAVN taggen $TAGG. Se install/tailscale/acl.hujson."
echo "  Veiledning:     https://github.com/SebastianKristo/skjold/blob/main/docs/backup.md"
echo "  Loggen:         $LOGG"
