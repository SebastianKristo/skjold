#!/usr/bin/env bash
# Skjold – sikkerhetssjekk for Unraid (og annen Docker-vert). Leser bare; endrer ingenting.
#
#   bash sjekk-sikkerhet.sh            # i Unraid-terminalen (som root)
#   bash sjekk-sikkerhet.sh --kort     # bare det som bør fikses
#
# Ser etter:
#   * containere som kjører som root, har Docker-socketen, er privilegerte, eller mangler no-new-privileges,
#     cap_drop og grenser på prosesser og minne
#   * mapper med filmer, musikk og bilder som er montert med skrivetilgang der de bare trenger lesing
#   * databaser på nettverket skjold (eller et annet nettverk med vei ut) i stedet for det interne skjold-db
#   * porter som er publisert på verten
#   * Unraid-maler (templates-user) som mangler herdingen
#   * SMB-delinger som er åpne for alle (public), og SSH-nøkler uten begrensning
#   * backupene (arkivet til Skjold Backup og den lokale nattkopien) delt over SMB, der en PC med løsepengevirus kan
#     kryptere dem, og hyttas nøkkel uten lesetilgangen (command=)
#
# ✗ = bør fikses, ! = vurder, ✓ = i orden, · = til informasjon. Se docs/SIKKERHET.md for hva du gjør med det.
# Avslutter med 1 hvis noe står med ✗, ellers 0.
set -u

KORT=0
[ "${1:-}" = "--kort" ] && KORT=1
MALER="${SKJOLD_MALER:-/boot/config/plugins/dockerMan/templates-user}"
DELINGER="${SKJOLD_DELINGER:-/boot/config/shares}"

FEIL=0; VURDER=0
if [ -t 1 ]; then R=$'\033[31m'; G=$'\033[32m'; Y=$'\033[33m'; B=$'\033[1m'; N=$'\033[0m'; else R=; G=; Y=; B=; N=; fi
tittel() { printf '\n%s== %s%s\n' "$B" "$*" "$N"; }
feil()   { FEIL=$((FEIL + 1)); printf '  %s✗%s %s\n' "$R" "$N" "$*"; }
vurder() { VURDER=$((VURDER + 1)); printf '  %s!%s %s\n' "$Y" "$N" "$*"; }
bra()    { [ "$KORT" = 1 ] || printf '  %s✓%s %s\n' "$G" "$N" "$*"; }
info()   { [ "$KORT" = 1 ] || printf '  · %s\n' "$*"; }

command -v docker >/dev/null || { echo "Fant ikke docker. Kjør skriptet på Unraid (eller en annen Docker-vert)."; exit 2; }
docker info >/dev/null 2>&1 || { echo "Får ikke kontakt med Docker. Kjør som root, og sjekk at Docker er startet."; exit 2; }

# Kjente unntak, så sjekken ikke maser om det som er valgt med vilje.
unntak() {   # unntak <container> <sjekk> → 0 hvis det er greit for denne
  case "$1:$2" in
    lyrion:host|skjold-backup:host|skjold-backup:root|skjold-backup:caps) return 0 ;;   # spillerne / Tailscale-pluginen; leser alle filer
    skjold-kontor:nnp|skjold-kontor:caps) return 0 ;;   # Collabora bruker filrettigheter (forkit), se docs/SIKKERHET.md
    skjold-docker-proxy:sock|skjold-docker-les:sock) return 0 ;;   # proxyene skal ha socketen
    skjold-docker-proxy:root|skjold-docker-les:root|skjold-oppdaterer:root) return 0 ;;   # root uten rettigheter (cap_drop ALL)
  esac
  return 1
}
er_db() { [[ "$1" =~ (postgres|pgvector|mariadb|mysql|mongo|redis|valkey|influxdb|couchdb) ]]; }

declare -A INTERN=()
for n in $(docker network ls --format '{{.Name}}'); do
  INTERN[$n]=$(docker network inspect -f '{{.Internal}}' "$n" 2>/dev/null)
done

tittel "Nettverk"
if [ -n "${INTERN[skjold-db]+x}" ]; then
  if [ "${INTERN[skjold-db]}" = true ]; then bra "skjold-db finnes og er internt (ingen vei ut)"
  else feil "skjold-db finnes, men er IKKE internt. Lag det på nytt: docker network rm skjold-db && docker network create --internal skjold-db"; fi
else
  vurder "nettverket skjold-db finnes ikke. Lag det: docker network create --internal skjold-db (og flytt databasene dit)"
fi
[ -n "${INTERN[skjold]+x}" ] && info "skjold finnes (vanlig nettverk med vei ut, for tjenestene og tunnelene)"

# shellcheck disable=SC2016  # Go-maler for docker inspect, ikke skallvariabler
FORMAT='{{.Name}}|{{.Config.Image}}|{{.Config.User}}|{{.HostConfig.Privileged}}|{{.HostConfig.NetworkMode}}|{{json .HostConfig.SecurityOpt}}|{{json .HostConfig.CapDrop}}|{{json .HostConfig.CapAdd}}|{{.HostConfig.ReadonlyRootfs}}|{{.HostConfig.PidsLimit}}|{{.HostConfig.Memory}}|{{range .Mounts}}{{.Source}}>{{.Destination}}>{{.RW}};{{end}}|{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}|{{range $p, $b := .NetworkSettings.Ports}}{{if $b}}{{range $b}}{{.HostIp}}:{{.HostPort}}->{{$p}} {{end}}{{end}}{{end}}'

mapfile -t IDS < <(docker ps -q)
[ "${#IDS[@]}" -gt 0 ] || { echo "Ingen containere kjører."; exit 0; }
PORTER=()
tittel "Containere (${#IDS[@]} som kjører)"
while IFS='|' read -r navn image bruker priv nett secopt capdrop capadd ro pids minne monteringer nettverk porter; do
  navn=${navn#/}
  printf '\n  %s%s%s  (%s)\n' "$B" "$navn" "$N" "$image"
  [ "$priv" = true ] && feil "privilegert (--privileged): har i praksis hele verten"

  # Docker-socketen gir full kontroll over verten, også montert :ro.
  if grep -Eq '(^|;)(/var)?/run/docker\.sock>' <<<"$monteringer"; then
    if unntak "$navn" sock; then bra "har Docker-socketen (proxy, forventet)"
    else feil "har Docker-socketen (full kontroll over Unraid, også med :ro). Bruk skjold-docker-les/-proxy"; fi
  fi

  # Root: brukeren i imaget, og hva prosessene faktisk kjører som.
  rotprosesser=$(docker top "$navn" -eo uid 2>/dev/null | awk 'NR>1 && $1==0' | wc -l)
  if [ "${rotprosesser:-0}" -gt 0 ]; then
    if unntak "$navn" root; then info "kjører som root ($rotprosesser prosesser), forventet"
    elif grep -q '"ALL"' <<<"$capdrop" && [ "$capadd" = "null" ]; then info "kjører som root, men uten rettigheter (cap_drop ALL)"
    else vurder "kjører som root ($rotprosesser prosesser${bruker:+, USER=$bruker})"; fi
  else
    bra "kjører ikke som root"
  fi

  if grep -q 'no-new-privileges' <<<"$secopt"; then bra "no-new-privileges"
  elif unntak "$navn" nnp; then info "uten no-new-privileges (forventet)"
  else vurder "mangler no-new-privileges (--security-opt no-new-privileges=true)"; fi

  if [ "$capdrop" = "null" ] || [ "$capdrop" = "[]" ]; then
    if unntak "$navn" caps; then info "beholder Dockers standardrettigheter (forventet)"
    else vurder "beholder alle Dockers standardrettigheter (ingen --cap-drop)"; fi
  else
    bra "cap_drop: $(tr -d '[]"' <<<"$capdrop")${capadd:+$( [ "$capadd" != null ] && printf ', cap_add: %s' "$(tr -d '[]"' <<<"$capadd")")}"
  fi
  [ "$ro" = true ] && bra "skrivebeskyttet rotfilsystem (--read-only)"
  if [ "${pids:-0}" -gt 0 ] 2>/dev/null; then bra "grense på prosesser: $pids"; else vurder "ingen grense på prosesser (--pids-limit)"; fi
  if [ "${minne:-0}" -gt 0 ] 2>/dev/null; then bra "grense på minne: $((minne / 1048576)) MB"; else vurder "ingen grense på minne (--memory)"; fi

  if [ "$nett" = host ]; then
    if unntak "$navn" host; then info "vertens nettverk (forventet)"
    else vurder "vertens nettverk (--network host): når hele hjemmenettet og alle porter på Unraid"; fi
  fi

  # Mapper som bare skal leses.
  IFS=';' read -ra mm <<<"$monteringer"
  for m in "${mm[@]}"; do
    [ -n "$m" ] || continue
    kilde=${m%%>*}; rest=${m#*>}; mal=${rest%%>*}; rw=${rest##*>}
    case "$mal" in
      /media|/media/*|/music|/musikk|/bibliotek|/bibliotek/*|/immich|/external|/kilde)
        [ "$rw" = true ] && vurder "$kilde → $mal har skrivetilgang. Tjenesten trenger bare å lese: legg til :ro" ;;
    esac
    case "$kilde" in
      /|/boot|/boot/*|/etc|/etc/*|/root|/root/*|/mnt|/mnt/user|/mnt/user/) [ "$rw" = true ] && feil "$kilde → $mal er montert med skrivetilgang (hele verten eller arrayet)" ;;
    esac
  done

  # Databaser hører hjemme på det interne nettverket.
  if er_db "$image"; then
    for n in $nettverk; do
      if [ "${INTERN[$n]:-false}" = true ]; then bra "database på internt nettverk: $n"
      else feil "database på nettverket $n (har vei ut og kan nås av alle der). Flytt til skjold-db"; fi
    done
    [ -n "$porter" ] && feil "databasen har publiserte porter: $porter"
  fi

  if [ -n "$porter" ]; then
    info "publiserte porter: $porter"
    for p in $porter; do PORTER+=("$navn $p"); done
  fi
done < <(docker inspect -f "$FORMAT" "${IDS[@]}" 2>/dev/null)

tittel "Publiserte porter på Unraid"
if [ "${#PORTER[@]}" -eq 0 ]; then bra "ingen containere publiserer porter"; else
  for p in "${PORTER[@]}"; do
    case "$p" in
      *0.0.0.0:*|*:::*) info "$p (alle nettkort: hele hjemmenettet når den)" ;;
      *) info "$p" ;;
    esac
  done
  info "Tunnelene trenger ingen publiserte porter. Det som bare brukes gjennom Skjold-adressen, kan stå uten port."
fi
if command -v ss >/dev/null; then
  lytt=$(ss -tlnH 2>/dev/null | awk '{print $4}' | grep -Ev '^(127\.|\[::1\]|::1)' | sort -u | tr '\n' ' ')
  [ -n "$lytt" ] && info "verten lytter på: $lytt"
fi

tittel "Unraid-maler ($MALER)"
if [ -d "$MALER" ]; then
  for f in "$MALER"/my-*.xml; do
    [ -e "$f" ] || continue
    navn=$(sed -n 's:.*<Name>\(.*\)</Name>.*:\1:p' "$f" | head -1)
    [ -n "$navn" ] || navn=$(basename "$f" .xml)
    ep=$(sed -n 's:.*<ExtraParams>\(.*\)</ExtraParams>.*:\1:p' "$f" | head -1)
    nett=$(sed -n 's:.*<Network>\(.*\)</Network>.*:\1:p' "$f" | head -1)
    repo=$(sed -n 's:.*<Repository>\(.*\)</Repository>.*:\1:p' "$f" | head -1)
    mangler=()
    grep -q 'no-new-privileges' <<<"$ep" || unntak "$navn" nnp || mangler+=("no-new-privileges")
    grep -q -- '--cap-drop' <<<"$ep" || unntak "$navn" caps || mangler+=("--cap-drop")
    grep -q -- '--pids-limit' <<<"$ep" || mangler+=("--pids-limit")
    grep -Eq -- '--memory|-m ' <<<"$ep" || mangler+=("--memory")
    if grep -Eq 'Target="(/var)?/run/docker\.sock"|>(/var)?/run/docker\.sock</Config>' "$f" && ! unntak "$navn" sock; then feil "$navn: malen monterer Docker-socketen"; fi
    if er_db "$repo" && [ "$nett" != skjold-db ]; then feil "$navn: databasen er på nettverket ${nett:-?}, ikke skjold-db"; fi
    if [ "${#mangler[@]}" -gt 0 ]; then vurder "$navn: mangler ${mangler[*]} i Extra Parameters"
    else bra "$navn: herdet"; fi
  done
else
  info "fant ikke $MALER (ikke Unraid?)"
fi

# Delingene backupene ligger på: arkivet til skjold-backup (/arkiv), den lokale nattkopien (/lokal) og «backup».
declare -A BACKUPDELING=([backup]=1)
for c in skjold-backup skjold-nattkopi; do
  # shellcheck disable=SC2016  # Go-mal
  while read -r kilde; do
    [[ "$kilde" =~ ^/mnt/(user|user0|disk[0-9]+|cache|[a-z0-9_-]+)/([^/]+) ]] && BACKUPDELING[${BASH_REMATCH[2]}]=1
  done < <(docker inspect "$c" --format '{{range .Mounts}}{{if or (eq .Destination "/arkiv") (eq .Destination "/lokal")}}{{println .Source}}{{end}}{{end}}' 2>/dev/null)
done

tittel "SMB-delinger"
if [ -d "$DELINGER" ]; then
  for f in "$DELINGER"/*.cfg; do
    [ -e "$f" ] || continue
    d=$(basename "$f" .cfg)
    # Unraid skriver .cfg med CRLF: fjern \r, ellers blir verdiene feil og utskriften rotete.
    eksport=$(tr -d '\r' <"$f" | sed -n 's/^shareExport="\(.*\)"/\1/p'); sikkerhet=$(tr -d '\r' <"$f" | sed -n 's/^shareSecurity="\(.*\)"/\1/p')
    [ "$eksport" = "-" ] && { bra "$d: ikke delt over SMB"; continue; }
    if [ -n "${BACKUPDELING[$d]+x}" ]; then
      # En PC med løsepengevirus og skrivetilgang til delingen kan kryptere backupene. Lesing alene er greit.
      if [ "$sikkerhet" = public ]; then feil "$d: backupene ligger her, og alle på nettet kan skrive. Sett Export til «No» (Shares → $d → SMB)"
      else vurder "$d: backupene ligger her, og delingen er delt over SMB. En PC med løsepengevirus og skrivetilgang kan kryptere dem. Sett Export til «No», eller gi alle bare lesetilgang"; fi
      continue
    fi
    case "$sikkerhet" in
      public) feil "$d: delt over SMB som «Public» (alle på nettet kan lese og skrive). Bruk Secure eller Private" ;;
      secure) bra "$d: Secure (alle kan lese, bare utvalgte skrive)" ;;
      private) bra "$d: Private" ;;
      *) info "$d: ${sikkerhet:-ukjent} sikkerhet" ;;
    esac
  done
  info "SMB skal aldri være åpent mot internett (ingen portvideresending av 445 i ruteren)."
else
  info "fant ikke $DELINGER (ikke Unraid?)"
fi

tittel "SSH-nøkler"
for ak in /root/.ssh/authorized_keys /boot/config/ssh/root/authorized_keys; do
  [ -f "$ak" ] || continue
  n=$(grep -Evc '^\s*(#|$)' "$ak"); ub=$(grep -Ev '^\s*(#|$)' "$ak" | grep -Evc '(^|,)from=')
  if [ "$ub" -gt 0 ]; then vurder "$ak: $ub av $n nøkler kan brukes fra hvor som helst. Legg til from=\"100.64.0.0/10\" (bare Tailscale)"
  else bra "$ak: alle $n nøklene er begrenset med from="; fi
  # Hyttas nøkkel (Skjold Backup lager den med navnet «hytte») skal bare kunne lese: command= med skjold-les.
  hn=$(grep -Ev '^\s*(#|$)' "$ak" | grep -Ec ' hytte$')
  hl=$(grep -Ev '^\s*(#|$)' "$ak" | grep -E ' hytte$' | grep -c 'skjold-les')
  if [ "$hn" -gt "$hl" ]; then
    feil "$ak: hyttas nøkkel har full tilgang (root). Tar noen over hytta, kan de slette alt her. Bruk Skjold Backup → Innstillinger → Sikkerhet → «Kopier til Unraid» (bare lesing)"
  elif [ "$hn" -gt 0 ]; then bra "$ak: hyttas nøkkel kan bare lese (skjold-les)"; fi
done

echo
printf '%sResultat:%s %s bør fikses, %s å vurdere.\n' "$B" "$N" "$FEIL" "$VURDER"
echo "Hva du gjør med det: docs/SIKKERHET.md. Skriptet har ikke endret noe."
[ "$FEIL" -eq 0 ]
