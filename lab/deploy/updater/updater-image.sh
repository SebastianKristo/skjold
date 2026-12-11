# shellcheck shell=bash
# Image-modus for updateren (UPDATE_MODE=image). Lastes av updater.sh og bruker låsen, hjerteslaget, vakten (run_watched/
# step_run), statusfilene, historikken, versjonslista og ryddingen derfra. Brukes der Skjoldlab kjører det ferdige imaget fra
# ghcr.io (Unraid), og det ikke finnes kildekode eller compose-filer å bygge fra.
#
# Slik virker en oppdatering:
#  1. docker pull $IMAGE (med tidsavbrudd, nye forsøk ved nettfeil, «Prøv igjen» og «Avbryt» fra appen).
#  2. Hovedcontaineren ($TARGET_CONTAINER) leses med docker inspect og lagres i data/update/image/container.json.
#  3. Den stoppes og får navnet <navn>-forrige. En ny container lages gjennom Docker-API-et med nøyaktig samme oppsett
#     (miljø, monteringer, porter, nettverk med fast IP, restart-policy, etiketter …), bare med det nye imaget, og startes.
#  4. Helsesjekk (/healthz inne i containeren, eller HEALTH_URL). Svarer den ikke innen HEALTH_TIMEOUT, slettes den nye
#     containeren, den gamle får navnet tilbake og startes igjen, og $IMAGE peker på det gamle imaget igjen.
#  5. Går alt bra, slettes den gamle containeren. Imaget som kjørte før, beholdes som <repo>:forrige (tilbakerulling med ett
#     trykk), og historikken får {sha, version, at, dbSchema, imageId, digest}.
# Tidligere versjoner: imaget slås opp i updaterens egen historikk (image-id hvis det fortsatt finnes lokalt, ellers digest fra
# ghcr.io), eller versjonstaggen <repo>:<x.y.z> som publiseres for hver versjon. Serveren sender bare id, action, og ved
# tilbakerulling en semver som MÅ finnes i versions.json. Image, container og alt annet kommer fra miljøet til updateren.

IMG_REPO="${IMAGE%:*}"
IMG="$IMAGE"; PREV_IMG="$IMG_REPO:forrige"
IMGD="$UPD/image"
OLD_SUFFIX="-forrige"
HEALTH_JS="fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
mkdir -p "$IMGD" 2>/dev/null || true

# Historikken i image-modus: en oppføring gjelder når den har en git-sha (fra imagets etikett) eller en image-id.
history_entries() {
  jq -c 'if type=="object" and (.entries|type)=="array" then [.entries[] | select(type=="object" and
    (((.sha // "")|test("^[0-9a-f]{40}$")) or ((.imageId // "")|test("^sha256:[0-9a-f]{64}$"))))] else [] end' "$HISTORY" 2>/dev/null || echo '[]'
}

# Helsesjekk: uten egen HEALTH_URL spørres containeren selv (samme sjekk som HEALTHCHECK i imaget), så det virker uansett
# nettverk (bridge, br0 med egen IP eller host). Stopper tidlig hvis containeren har stoppet.
wait_healthy() {
  local deadline=$(( $(date +%s) + HEALTH_TIMEOUT ))
  while [ "$(date +%s)" -lt "$deadline" ]; do
    if [ -n "$HEALTH_URL_SET" ]; then
      curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1 && return 0
    else
      timeout -k 2 10 docker exec "$TARGET_CONTAINER" node -e "$HEALTH_JS" >/dev/null 2>&1 && return 0
    fi
    [ "$(docker inspect -f '{{.State.Status}}' "$TARGET_CONTAINER" 2>/dev/null)" = exited ] && return 1
    sleep "$HEALTH_SLEEP"
  done
  return 1
}

# Lager en container fra JSON (samme form som Docker-API-et /containers/create). Skriver id-en på stdout.
docker_api_create() { # navn body-fil
  local out id
  out=$(curl -sS --max-time 60 --unix-socket "$DOCKER_SOCK" -H 'Content-Type: application/json' -X POST \
    --data-binary "@$2" "http://localhost/containers/create?name=$1" 2>>"$LOG") || return 1
  id=$(printf '%s' "$out" | jq -r '.Id // empty' 2>/dev/null)
  if [[ ! "$id" =~ ^[0-9a-f]{12,64}$ ]]; then log "Docker svarte: $(printf '%s' "$out" | head -c 400)"; return 1; fi
  printf '%s' "$id"
}

# Monteringen på /data (kilden på verten) for en container, eller tomt.
data_source() { docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$2\"}}{{.Source}}{{end}}{{end}}" "$1" 2>/dev/null | head -n 1; }

# Ved oppstart: rett opp en jobb som ble avbrutt midt i byttet, og sjekk at vi deler datamappen med Skjoldlab.
image_check_setup() {
  local self_id target_id mine theirs
  if ! docker inspect "$TARGET_CONTAINER" >/dev/null 2>&1 && docker inspect "$TARGET_CONTAINER$OLD_SUFFIX" >/dev/null 2>&1; then
    say "Fant $TARGET_CONTAINER$OLD_SUFFIX uten $TARGET_CONTAINER (avbrutt bytte). Gir den navnet tilbake og starter den."
    docker rename "$TARGET_CONTAINER$OLD_SUFFIX" "$TARGET_CONTAINER" >/dev/null 2>&1 && docker start "$TARGET_CONTAINER" >/dev/null 2>&1 || say "Klarte ikke å starte $TARGET_CONTAINER igjen."
  fi
  target_id=$(docker inspect -f '{{.Id}}' "$TARGET_CONTAINER" 2>/dev/null || true)
  if [ -z "$target_id" ]; then say "Fant ikke containeren $TARGET_CONTAINER ennå. Sjekk TARGET_CONTAINER."; return 0; fi
  [ -n "$SELF" ] && self_id=$(docker inspect -f '{{.Id}}' "$SELF" 2>/dev/null || true)
  [[ "$target_id" =~ ^[0-9a-f]{64}$ ]] || { say "Fant ikke containeren $TARGET_CONTAINER ennå. Sjekk TARGET_CONTAINER."; return 0; }
  [[ "${self_id:-}" =~ ^[0-9a-f]{64}$ ]] || self_id=""
  [ -n "${self_id:-}" ] && [ "$self_id" = "$target_id" ] && die "TARGET_CONTAINER peker på updateren selv. Sett navnet på Skjoldlab-containeren."
  # Samme datamappe: ellers ser serveren aldri hjerteslaget, og «Oppdater nå» virker ikke.
  mine=""; [ -n "${self_id:-}" ] && mine=$(data_source "$self_id" "$DATA_PATH")
  theirs=$(data_source "$target_id" /data)
  if [ -n "$mine" ] && [ -n "$theirs" ] && [ "${mine%/}" != "${theirs%/}" ]; then
    die "Datamappen er feil: updateren har $mine på $DATA_PATH, men $TARGET_CONTAINER har $theirs på /data. Bruk samme mappe."
  fi
  image_seed || true
}

# Leser versjon, git-sha, databaseskjema og digest for et image. Setter M_ID, M_VERSION, M_SHA, M_DBSCHEMA, M_DIGEST.
image_meta() { # ref
  M_ID=""; M_VERSION=""; M_SHA=""; M_DBSCHEMA=""; M_DIGEST=""
  local j wd cid d
  j=$(docker image inspect "$1" 2>/dev/null | jq -c '.[0] // empty' 2>/dev/null)
  [ -n "$j" ] || return 1
  M_ID=$(printf '%s' "$j" | jq -r '.Id // empty'); [[ "$M_ID" =~ ^sha256:[0-9a-f]{64}$ ]] || { M_ID=""; return 1; }
  M_SHA=$(printf '%s' "$j" | jq -r '.Config.Labels["org.opencontainers.image.revision"] // empty'); [[ "$M_SHA" =~ ^[0-9a-f]{40}$ ]] || M_SHA=""
  M_VERSION=$(printf '%s' "$j" | jq -r '.Config.Labels["org.opencontainers.image.version"] // empty' | sed 's/^v//'); semver_ok "$M_VERSION" || M_VERSION=""
  M_DIGEST=$(printf '%s' "$j" | jq -r --arg r "$IMG_REPO@" '[.RepoDigests[]? | select(startswith($r))][0] // empty')
  [[ "$M_DIGEST" =~ ^[a-z0-9][a-z0-9._/-]{0,200}@sha256:[0-9a-f]{64}$ ]] || M_DIGEST=""
  # CHANGELOG.md og DB_SCHEMA leses fra filene i imaget (containeren lages, men startes aldri).
  wd=$(printf '%s' "$j" | jq -r '.Config.WorkingDir // empty'); [[ "$wd" =~ ^/[A-Za-z0-9._/-]*$ ]] || wd=/app
  d=$(mktemp -d "${TMPDIR:-/tmp}/homelab-meta.XXXXXX") || return 0
  cid=$(docker create "$M_ID" 2>>"$LOG" | tail -n 1)
  if [[ "$cid" =~ ^[0-9a-f]{12,64}$ ]]; then
    docker cp "$cid:${wd%/}/CHANGELOG.md" "$d/CHANGELOG.md" >/dev/null 2>&1 || true
    docker cp "$cid:${wd%/}/server/system/update.js" "$d/update.js" >/dev/null 2>&1 || true
    docker rm -f -v "$cid" >/dev/null 2>&1 || true   # -v: imaget har VOLUME /data, ingen anonyme volumer blir liggende
    [ -n "$M_VERSION" ] || M_VERSION=$(sed -n -E 's/^## *\[? *[vV]?([0-9]+\.[0-9]+\.[0-9]+).*/\1/p' "$d/CHANGELOG.md" 2>/dev/null | head -n 1)
    M_DBSCHEMA=$(sed -n -E 's/^export const DB_SCHEMA = ([0-9]{1,6}).*/\1/p' "$d/update.js" 2>/dev/null | head -n 1)
  fi
  rm -rf "$d"
  semver_ok "$M_VERSION" || M_VERSION=""
  return 0
}

history_entry() { # → JSON for oppføringen med M_*
  jq -cn --arg sha "$M_SHA" --arg version "$M_VERSION" --argjson at "$(now_ms)" --arg db "$M_DBSCHEMA" --arg id "$M_ID" --arg dg "$M_DIGEST" \
    '{sha:(if $sha=="" then null else $sha end), version:(if $version=="" then null else $version end), at:$at,
      dbSchema:(if $db=="" then null else ($db|tonumber) end), imageId:$id, digest:(if $dg=="" then null else $dg end)}'
}

# Første gang: imaget som kjører nå legges i historikken (så «Gå tilbake» har noe å gå tilbake til etter første oppdatering).
image_seed() {
  [ "$(history_entries | jq 'length')" = 0 ] || return 0
  local cur; cur=$(docker inspect -f '{{.Image}}' "$TARGET_CONTAINER" 2>/dev/null || true)
  [[ "$cur" =~ ^sha256:[0-9a-f]{64}$ ]] || return 0
  image_meta "$cur" || return 0
  write_history "[$(history_entry)]"
  [ -n "$M_VERSION" ] && jq -n --arg sha "$M_SHA" --arg version "$M_VERSION" --argjson at "$(now_ms)" '{sha:(if $sha=="" then null else $sha end), version:$version, at:$at}' \
    >"$UPD/.installed.tmp" && mv -f "$UPD/.installed.tmp" "$UPD/installed.json"
  write_versions
  return 0
}

# docker pull med vakt, tidsavbrudd og nye forsøk ved nettfeil. → 0, 124 (tidsavbrudd), 130 (avbrutt) eller feilkoden.
image_pull() { # ref
  local try=1 rc
  while :; do
    log "docker pull $1"
    step_run "$DOWNLOAD_TIMEOUT" docker pull "$1"; rc=$?
    case "$rc" in 0|124|130) return "$rc" ;; esac
    [ "$try" -ge "$NET_TRIES" ] && return "$rc"
    log "Hentingen feilet (forsøk $try av $NET_TRIES). Prøver igjen om $(( NET_RETRY_S * try )) s."
    sleep $(( NET_RETRY_S * try ))
    try=$(( try + 1 ))
  done
}
pull_failed() { # rc
  case "$1" in
    130) fail_code cancelled "Avbrutt under hentingen. Ingenting er endret – ${FROM_VERSION:-forrige versjon} kjører som før." ;;
    124) fail_code timeout "Hentingen brukte mer enn $(( DOWNLOAD_TIMEOUT / 60 )) min og ble stoppet. Ingenting er endret." ;;
    *) local cause; cause=$(guess_cause); fail_code "${cause:-network}" "Kunne ikke hente imaget fra ${IMG_REPO%%/*}. Ingenting er endret.${cause:+ $(cause_text "$cause")}" ;;
  esac
}

# Finner imaget for en oppføring i historikken: image-id lokalt, ellers digest, ellers versjonstaggen. Setter RESOLVED.
resolve_entry() { # json-oppføring
  RESOLVED=""
  local id dg ver rc
  id=$(printf '%s' "$1" | jq -r '.imageId // empty'); dg=$(printf '%s' "$1" | jq -r '.digest // empty'); ver=$(printf '%s' "$1" | jq -r '.version // empty')
  if [[ "$id" =~ ^sha256:[0-9a-f]{64}$ ]] && docker image inspect "$id" >/dev/null 2>&1; then RESOLVED="$id"; return 0; fi
  if [[ "$dg" =~ ^[a-z0-9][a-z0-9._/-]{0,200}@sha256:[0-9a-f]{64}$ ]] && [ "${dg%@*}" = "$IMG_REPO" ]; then
    image_pull "$dg"; rc=$?
    [ "$rc" = 0 ] && { RESOLVED="$dg"; return 0; }
    [ "$rc" = 124 ] || [ "$rc" = 130 ] && return "$rc"
  fi
  semver_ok "$ver" || return 1
  image_pull "$IMG_REPO:$ver"; rc=$?
  [ "$rc" = 0 ] && RESOLVED="$IMG_REPO:$ver"
  return "$rc"
}

# Body til /containers/create: oppsettet til den gamle containeren med det nye imaget. Miljø, etiketter, kommando osv. som bare
# kom fra det GAMLE imaget fjernes, så det nye imaget gir sine egne. Alt brukeren har satt (Unraid-malen) beholdes.
build_create_body() { # container.json gammelt-image.json
  jq -c --arg image "$IMAGE" --slurpfile img "$2" '
    (($img[0] // {}).Config // {}) as $ic | (.Id // "") as $id | (.HostConfig.NetworkMode // "default") as $nm
    | (.Config // {}
      | .Image = $image
      | ($ic.Env // []) as $ie | .Env = [ (.Env // [])[] | select(. as $e | any($ie[]; . == $e) | not) ]
      | .Labels = ((.Labels // {}) | with_entries(select(.value != (($ic.Labels // {})[.key]))))
      | reduce ("Cmd","Entrypoint","WorkingDir","User","Healthcheck","StopSignal","ExposedPorts","Volumes","OnBuild","Shell") as $k
          (.; if has($k) and .[$k] == $ic[$k] then del(.[$k]) else . end)
      | if (.Hostname // "") == ($id[0:12]) then del(.Hostname) else . end)
    + {HostConfig: (.HostConfig // {})}
    + (if ($nm | test("^(default|bridge|host|none)$|^container:")) then {} else
        {NetworkingConfig: {EndpointsConfig: {($nm): ((.NetworkSettings.Networks[$nm] // {})
          | {IPAMConfig, Links, DriverOpts, Aliases: [ (.Aliases // [])[] | select(. != ($id[0:12])) ]})}}} end)
  ' "$1"
}
# Nett utover det første: «navn<TAB>ip<TAB>alias,alias».
extra_networks() { # container.json
  jq -r '(.Id // "") as $id | (.HostConfig.NetworkMode // "default") as $nm | (.NetworkSettings.Networks // {}) | to_entries[]
    | select(.key != $nm and ($nm != "default" or .key != "bridge"))
    | [.key, (.value.IPAMConfig.IPv4Address // ""), ([(.value.Aliases // [])[] | select(. != ($id[0:12]))] | join(","))] | @tsv' "$1" 2>/dev/null
}
connect_networks() { # container.json ny-id
  local n ip al a args
  while IFS=$'\t' read -r n ip al; do
    [[ "$n" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$ ]] || continue
    args=()
    [[ "$ip" =~ ^[0-9.]{7,15}$ ]] && args+=(--ip "$ip")
    for a in ${al//,/ }; do [[ "$a" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$ ]] && args+=(--alias "$a"); done
    docker network connect "${args[@]}" "$n" "$2" >>"$LOG" 2>&1 || { log "Kunne ikke koble den nye containeren til nettet $n."; return 1; }
  done < <(extra_networks "$1")
  return 0
}

# Setter den gamle containeren tilbake (etter en mislykket start av den nye).
revert_container() {
  [ -n "$NEW_CID" ] && docker rm -f "$NEW_CID" >>"$LOG" 2>&1
  NEW_CID=""
  if [ -n "$RENAMED" ]; then docker rename "$OLD_CID" "$TARGET_CONTAINER" >>"$LOG" 2>&1 || log "Kunne ikke gi den gamle containeren navnet tilbake."; RENAMED=""; fi
  [ -n "$CUR_ID" ] && docker tag "$CUR_ID" "$IMAGE" >>"$LOG" 2>&1
  [ -n "$RESTORED" ] && [ -n "$KEEP_DB" ] && { cat "$KEEP_DB" >"$DATA_PATH/homelab.db"; rm -f "$DATA_PATH/homelab.db-wal" "$DATA_PATH/homelab.db-shm"; log "Databasen er satt tilbake."; }
  timeout -k 10 "$UP_TIMEOUT" docker start "$OLD_CID" >>"$LOG" 2>&1
}

# Én jobb i image-modus. action: update | rollback (target og restore valgfritt) | rollback-image (forrige image).
run_image_job() { # id hvem action [target] [restore]
  JOB_ID="$1"; STARTED=$(now_ms); FINISHED=""; SHA=""; VERSION=""; ACTION=update
  CUR_STATE=""; CUR_STEP=""; PROGRESS_S=""; LAST_LINE=""; STUCK_SINCE=""; CODE=""; DISK_MB=""; RAM_MB=""; ATTEMPT=1; CTRL=""; FROM_VERSION=""
  local kind="${3:-update}" TARGET="${4:-}" RESTORE="${5:-}" FROM_SHA="" NEW_REF="" NEW_ID="" BACKUP="" rc entry h ENTRY
  OLD_CID=""; NEW_CID=""; RENAMED=""; RESTORED=""; KEEP_DB=""; CUR_ID=""
  [ "$kind" = update ] || ACTION=rollback
  : >"$LOG"
  local what=Oppdatering; [ "$kind" = rollback ] && what=Tilbakerulling; [ "$kind" = rollback-image ] && what="Tilbakerulling med ett trykk"
  log "$what $JOB_ID startet (forespurt av ${2:-ukjent}). Image $IMAGE, container $TARGET_CONTAINER."
  check_resources || return

  # Containeren som kjører nå (må finnes, og må kjøre vårt image – updateren rører aldri andre containere).
  docker inspect "$TARGET_CONTAINER" 2>/dev/null | jq '.[0]' >"$IMGD/container.json" 2>/dev/null
  OLD_CID=$(jq -r '.Id // empty' "$IMGD/container.json" 2>/dev/null)
  [[ "$OLD_CID" =~ ^[0-9a-f]{64}$ ]] || { OLD_CID=""; fail "Fant ikke containeren $TARGET_CONTAINER. Sjekk TARGET_CONTAINER i oppsettet til updateren. Ingenting er endret."; return; }
  local cur_ref; cur_ref=$(jq -r '.Config.Image // empty' "$IMGD/container.json")
  if [ "${cur_ref%:*}" != "$IMG_REPO" ] && [ "${cur_ref%@*}" != "$IMG_REPO" ] && [ "$cur_ref" != "$IMG_REPO" ]; then
    fail "Containeren $TARGET_CONTAINER kjører $cur_ref, ikke $IMG_REPO. Updateren rører den ikke. Ingenting er endret."; return
  fi
  CUR_ID=$(jq -r '.Image // empty' "$IMGD/container.json"); [[ "$CUR_ID" =~ ^sha256:[0-9a-f]{64}$ ]] || CUR_ID=""
  image_seed
  write_versions
  entry=$(history_entries | jq -c --arg id "$CUR_ID" '[.[] | select(.imageId == $id)][0] // empty')
  if [ -n "$entry" ]; then FROM_VERSION=$(printf '%s' "$entry" | jq -r '.version // empty'); FROM_SHA=$(printf '%s' "$entry" | jq -r '.sha // empty')
  elif [ -n "$CUR_ID" ] && image_meta "$CUR_ID"; then FROM_VERSION="$M_VERSION"; FROM_SHA="$M_SHA"; fi
  [ -n "$CUR_ID" ] && docker image inspect "$CUR_ID" 2>/dev/null | jq '.[0]' >"$IMGD/old-image.json" 2>/dev/null
  [ -s "$IMGD/old-image.json" ] || echo '{}' >"$IMGD/old-image.json"

  # 1. Hent imaget
  case "$kind" in
    update)
      set_state downloading "Henter nytt image"
      image_pull "$IMAGE"; rc=$?
      [ "$rc" = 0 ] || { pull_failed "$rc"; return; }
      NEW_REF="$IMAGE" ;;
    rollback-image)
      set_state downloading "Finner forrige versjon"
      docker image inspect "$PREV_IMG" >/dev/null 2>&1 || { fail "Updateren har ikke tatt vare på forrige versjon ennå ($PREV_IMG finnes ikke). Bruk «Tidligere versjoner»."; return; }
      NEW_REF="$PREV_IMG" ;;
    rollback)
      if [ -n "$TARGET" ]; then
        set_state downloading "Henter $TARGET"
        jq -e --arg v "$TARGET" 'any(.versions[]?; .version == $v)' "$UPD/versions.json" >/dev/null 2>&1 \
          || { fail "Versjon $TARGET finnes ikke i updaterens liste over tidligere versjoner."; return; }
        entry=$(history_entries | jq -c --arg v "$TARGET" '[.[] | select(.version == $v)][0] // empty')
        [ -n "$entry" ] || entry=$(jq -cn --arg v "$TARGET" '{version:$v}')
        if [ "$RESTORE" = 1 ]; then
          BACKUP=$(backup_for_version "$TARGET")
          [ -n "$BACKUP" ] || { fail "Fant ingen backup fra før oppdateringen fra $TARGET. Velg «Behold dataene mine»."; return; }
          log "Gjenoppretter backup $BACKUP når containeren er stoppet."
        fi
      else
        set_state downloading "Henter forrige versjon"
        entry=$(history_entries | jq -c --arg id "$CUR_ID" '[.[] | select(.imageId != $id)][0] // empty')
        [ -n "$entry" ] || { fail "Fant ingen tidligere versjon å gå tilbake til."; return; }
      fi
      resolve_entry "$entry"; rc=$?
      if [ "$rc" != 0 ] || [ -z "$RESOLVED" ]; then
        case "$rc" in 124|130) pull_failed "$rc" ;; *) fail "Fant ikke imaget for ${TARGET:-forrige versjon} (verken lokalt eller på ${IMG_REPO%%/*}). Ingenting er endret." ;; esac
        return
      fi
      NEW_REF="$RESOLVED" ;;
  esac
  image_meta "$NEW_REF" || { fail "Kunne ikke lese imaget $NEW_REF. Ingenting er endret."; return; }
  NEW_ID="$M_ID"; SHA="$M_SHA"; VERSION="$M_VERSION"
  log "Image: ${VERSION:-ukjent versjon} (${NEW_ID:7:12}${SHA:+, commit ${SHA:0:7}}). Kjører nå: ${FROM_VERSION:-ukjent} (${CUR_ID:7:12})."
  if [ "$NEW_ID" = "$CUR_ID" ]; then
    if [ "$kind" = update ]; then
      CODE=up_to_date
      fail "Imaget på ${IMG_REPO%%/*} er det samme som kjører nå (${FROM_VERSION:-denne versjonen}). Et nytt image bygges noen minutter etter hver endring på GitHub – prøv igjen litt senere. Ingenting er endret."
    else
      fail "Versjon ${VERSION:-${TARGET:-}} kjører allerede."
    fi
    return
  fi

  # 2. Bytt container (samme oppsett, nytt image)
  set_state restarting "Starter ${VERSION:-ny versjon}"
  build_create_body "$IMGD/container.json" "$IMGD/old-image.json" >"$IMGD/create.json" 2>>"$LOG" && [ -s "$IMGD/create.json" ] \
    || { fail "Kunne ikke lese oppsettet til $TARGET_CONTAINER. Ingenting er endret."; return; }
  docker tag "$NEW_ID" "$IMAGE" >>"$LOG" 2>&1 || { fail "Kunne ikke merke imaget som $IMAGE. Ingenting er endret."; return; }
  # En gammel <navn>-forrige fra en tidligere jobb (aldri den som kjører nå) ryddes først.
  local stale; stale=$(docker inspect -f '{{.Id}}' "$TARGET_CONTAINER$OLD_SUFFIX" 2>/dev/null || true)
  [ -n "$stale" ] && [ "$stale" != "$OLD_CID" ] && docker rm -f "$stale" >>"$LOG" 2>&1
  log "docker stop $TARGET_CONTAINER"
  if ! timeout -k 10 $(( STOP_TIMEOUT + 30 )) docker stop -t "$STOP_TIMEOUT" "$OLD_CID" >>"$LOG" 2>&1; then
    docker tag "$CUR_ID" "$IMAGE" >>"$LOG" 2>&1
    fail_code health "Kunne ikke stoppe $TARGET_CONTAINER. Ingenting er endret."; return
  fi
  if [ -n "$BACKUP" ]; then
    local DB="$DATA_PATH/homelab.db"
    KEEP_DB="$DATA_PATH/backups/pre-rollback-$(date +%Y-%m-%dT%H-%M-%S).db"
    if cp -p "$DB" "$KEEP_DB" 2>>"$LOG" && cat "$DATA_PATH/backups/$BACKUP" >"$DB" 2>>"$LOG"; then
      rm -f "$DB-wal" "$DB-shm"; RESTORED=1
      log "Databasen er gjenopprettet fra $BACKUP (kopi av den forrige: $(basename "$KEEP_DB"))."
    else
      [ -f "$KEEP_DB" ] && cat "$KEEP_DB" >"$DB"
      revert_container; fail "Kunne ikke gjenopprette backupen $BACKUP. ${FROM_VERSION:-Den gamle versjonen} kjører som før."; return
    fi
  fi
  docker rename "$OLD_CID" "$TARGET_CONTAINER$OLD_SUFFIX" >>"$LOG" 2>&1 && RENAMED=1 \
    || { revert_container; fail "Kunne ikke gi den gamle containeren et nytt navn. ${FROM_VERSION:-Den gamle versjonen} kjører som før."; return; }
  log "Lager $TARGET_CONTAINER på nytt med samme oppsett (miljø, monteringer, porter, nett, restart, etiketter)."
  NEW_CID=$(docker_api_create "$TARGET_CONTAINER" "$IMGD/create.json")
  local up_ok=1 why=""
  if [[ ! "$NEW_CID" =~ ^[0-9a-f]{12,64}$ ]]; then NEW_CID=""; up_ok=""; why="Kunne ikke lage den nye containeren"
  elif ! connect_networks "$IMGD/container.json" "$NEW_CID"; then up_ok=""; why="Kunne ikke koble den nye containeren til nettet"
  else
    log "docker start $TARGET_CONTAINER"
    step_run "$UP_TIMEOUT" docker start "$NEW_CID"; rc=$?
    case "$rc" in 0) ;; 130) up_ok=""; why="Avbrutt under omstarten"; CODE=cancelled ;; 124) up_ok=""; why="Oppstarten brukte mer enn $UP_TIMEOUT sekunder"; CODE=timeout ;; *) up_ok=""; why="Kunne ikke starte den nye versjonen" ;; esac
  fi

  # 3. Helsesjekk. Ellers: tilbake til containeren vi kom fra.
  if [ -z "$up_ok" ] || ! wait_healthy; then
    [ -n "$up_ok" ] && why="${VERSION:-Ny versjon} svarte ikke innen $HEALTH_TIMEOUT sekunder"
    [ -n "$CODE" ] || CODE=health
    log "$why. Går automatisk tilbake til ${FROM_VERSION:-versjonen som kjørte}."
    docker logs --tail 40 "${NEW_CID:-$TARGET_CONTAINER}" >>"$LOG" 2>&1 || true
    set_state restarting "Går tilbake til ${FROM_VERSION:-forrige versjon}"
    revert_container
    if wait_healthy; then
      local v_new="$VERSION"; SHA="$FROM_SHA"; VERSION="$FROM_VERSION"
      fail "$why. Gikk automatisk tilbake · kjører ${FROM_VERSION:-forrige versjon} som før (${v_new:-det nye imaget} ble ikke tatt i bruk)."
    else
      fail "$why, og den gamle containeren svarte heller ikke. Start $TARGET_CONTAINER i Docker-fanen på Unraid og se loggen."
    fi
    return
  fi
  CODE=""

  # 4. Ferdig: rydd den gamle containeren, behold forrige image, skriv historikk.
  docker rm -f "$OLD_CID" >>"$LOG" 2>&1 || log "Kunne ikke slette den gamle containeren ($TARGET_CONTAINER$OLD_SUFFIX). Slett den for hånd."
  RENAMED=""
  FINISHED=$(now_ms); STUCK_SINCE=""
  if [ -n "$CUR_ID" ] && docker tag "$CUR_ID" "$PREV_IMG" >>"$LOG" 2>&1; then
    write_prev "${FROM_SHA:-}" "$FROM_VERSION"; log "Forrige versjon (${FROM_VERSION:-${CUR_ID:7:12}}) er beholdt som $PREV_IMG."
  fi
  jq -n --arg sha "$SHA" --arg version "$VERSION" --argjson at "$FINISHED" '{sha:(if $sha=="" then null else $sha end), version:(if $version=="" then null else $version end), at:$at}' \
    >"$UPD/.installed.tmp" && mv -f "$UPD/.installed.tmp" "$UPD/installed.json"
  h=$(history_entries); ENTRY=$(history_entry)
  if [ "$kind" = rollback ] && [ -z "$TARGET" ]; then
    # Vanlig «Gå tilbake»: versjonen vi gikk fra fjernes, så neste gang går vi enda ett steg tilbake.
    write_history "$(printf '%s' "$h" | jq -c --argjson e "$ENTRY" --arg cur "$CUR_ID" '[$e] + [.[] | select(.imageId != $e.imageId and .imageId != $cur)]')"
  else
    write_history "$(printf '%s' "$h" | jq -c --argjson e "$ENTRY" '[$e] + [.[] | select(.imageId != $e.imageId)]')"
  fi
  write_versions
  [ -n "$RESTORED" ] && log "update.rollback to=${VERSION:-?} restore=true result=ok"
  [ "$ACTION" = rollback ] && [ -z "$RESTORED" ] && log "update.rollback to=${VERSION:-?} restore=false result=ok"
  log "Ferdig: ${VERSION:-ukjent versjon} (${NEW_ID:7:12})."
  write_status done "Ferdig"
  # Gamle bilder uten navn ryddes (aldri $IMAGE eller $PREV_IMG). Tidligere versjoner hentes igjen fra ghcr.io ved behov.
  timeout -k 10 "$PRUNE_TIMEOUT" docker image prune -f >>"$LOG" 2>&1 || true
  trim_log
  return 0
}

# Forespørslene i image-modus. Staging og Docker-tilgang for Logger finnes bare i kildemodus (Proxmox).
image_dispatch() { # id hvem action target restore
  case "$3" in
    prune) say "Rydder gamle bilder ($1)."; run_prune "$1"; trim_log ;;
    docker-setup)
      DOCKER_JOB="$1"
      write_docker_state failed "Updateren kjører i image-modus (Unraid) og setter ikke opp Docker-tilgangen selv. Legg til en docker-socket-proxy (tecnativa/docker-socket-proxy, bare lesing) og sett DOCKER_HOST i Skjoldlab."
      say "Docker-oppsett finnes ikke i image-modus ($1)." ;;
    stage|promote|discard) say "Staging finnes ikke i image-modus. Ignorerer $3 ($1)." ;;
    rollback-image|rollback|update|retry)
      local a="$3"; [ "$a" = retry ] && a=update
      if [ "$a" = update ]; then say "Starter oppdatering $1 (image-modus)."; else say "Starter tilbakerulling $1 (image-modus)."; fi
      if run_image_job "$1" "$2" "$a" "$4" "$5"; then say "Jobb $1 ferdig."; else say "Jobb $1 feilet."; fi ;;
  esac
}
