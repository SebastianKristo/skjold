#!/usr/bin/env bash
# Skjold – herding i Cloudflare: stopper skannere, roboter og gjetting av passord før de når tunnelene.
#
#   bash install/cloudflare/herd.sh --dry-run        # viser hva som ville blitt gjort, endrer ingenting
#   bash install/cloudflare/herd.sh                  # legger inn reglene og innstillingene
#   bash install/cloudflare/herd.sh --angre          # fjerner reglene og setter innstillingene tilbake
#
# Lager (og oppdaterer) dette i sonen (standard skjold-lab.com), alltid merket «skjold-herding» i beskrivelsen:
#   1. WAF-regel «skannerstier»: blokkerer /wp-login.php, /.env, /.git, /phpmyadmin, /cgi-bin, /vendor/phpunit, *.php …
#   2. WAF-regel «roboter»: blokkerer kjente skanneverktøy (masscan, zgrab, nikto, sqlmap, nuclei …) på user-agent
#   3. WAF-regel «land» (valgfri, av som standard): «managed challenge» for land (--land) og/eller nettverk (--asn)
#   4. Grense på innlogging (rate limiting): for mange forsøk fra samme IP → blokkert en stund
#   5. Innstillinger: Bot Fight Mode, Security Level, Always Use HTTPS, TLS 1.2+, TLS 1.3 og HSTS
#
# Reglene gjelder hele sonen, altså alle *.skjold-lab.com. Regler du har laget selv, røres ikke. Kjør skriptet så
# ofte du vil: det bytter bare ut sine egne regler. Se README.md ved siden av for hvilken API-nøkkel du trenger.
#
# Trenger: bash, curl og jq. Nøkkelen leses fra CF_API_TOKEN eller spørres om (vises ikke, lagres ikke).
set -euo pipefail

API="https://api.cloudflare.com/client/v4"
MERKE="skjold-herding"
SONE="${CF_SONE:-skjold-lab.com}"
TORR=0
ANGRE=0
LAND=""
ASN=""
BOTKAMP=1
NIVA="medium"
HSTS_ALDER=15552000   # 180 dager

hjelp() {
  sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'
  cat <<'EOF'

Valg:
  --dry-run              vis hva som ville blitt gjort (leser fra Cloudflare hvis nøkkelen er satt, endrer ingenting)
  --sone <domene>        sonen (standard skjold-lab.com, eller CF_SONE)
  --land CN,RU           managed challenge for disse landene (ISO-koder). Av som standard
  --asn 12345,67890      managed challenge for disse nettverkene (AS-numre). Av som standard
  --uten-botkamp         ikke slå på Bot Fight Mode (slå den av igjen hvis den er på fra før via skriptet)
  --sikkerhetsniva <n>   off, essentially_off, low, medium (standard) eller high
  --angre                fjern reglene og sett innstillingene tilbake til slik de var før første kjøring
  -h, --help             denne teksten
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run|--torrkjoring) TORR=1 ;;
    --sone) SONE="${2:?--sone trenger et domene}"; shift ;;
    --land) LAND="${2:?--land trenger landkoder}"; shift ;;
    --asn) ASN="${2:?--asn trenger AS-numre}"; shift ;;
    --uten-botkamp) BOTKAMP=0 ;;
    --sikkerhetsniva) NIVA="${2:?--sikkerhetsniva trenger en verdi}"; shift ;;
    --angre) ANGRE=1 ;;
    -h|--help) hjelp; exit 0 ;;
    *) echo "Ukjent valg: $1 (se --help)" >&2; exit 2 ;;
  esac
  shift
done

say() { printf '\033[1;33m== %s\033[0m\n' "$*"; }
ok() { printf '  \033[32m✓\033[0m %s\n' "$*"; }
adv() { printf '  \033[33m!\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31mFEIL: %s\033[0m\n' "$*" >&2; exit 1; }

command -v curl >/dev/null || die "trenger curl"
command -v jq >/dev/null || die "trenger jq (Mac: brew install jq, Debian/Ubuntu: apt install jq, Unraid: finnes fra 6.12)"
case "$NIVA" in off|essentially_off|low|medium|high) ;; *) die "ukjent sikkerhetsnivå: $NIVA" ;; esac

# Landkoder og AS-numre sjekkes, så de ikke kan bryte uttrykket.
LAND=$(printf '%s' "$LAND" | tr '[:lower:]' '[:upper:]' | tr -d ' ')
ASN=$(printf '%s' "$ASN" | tr -d ' ')
[ -z "$LAND" ] || [[ "$LAND" =~ ^[A-Z]{2}(,[A-Z]{2})*$ ]] || die "--land må være landkoder som CN,RU"
[ -z "$ASN" ] || [[ "$ASN" =~ ^[0-9]+(,[0-9]+)*$ ]] || die "--asn må være tall som 12345,67890"

TOKEN="${CF_API_TOKEN:-}"
if [ -z "$TOKEN" ] && [ -t 0 ] && { [ "$TORR" = 0 ] || [ "$ANGRE" = 1 ]; }; then
  read -rsp "Cloudflare API-nøkkel (vises ikke): " TOKEN; echo
fi
if [ -z "$TOKEN" ] && [ "$TORR" = 0 ]; then die "mangler API-nøkkel (CF_API_TOKEN eller skriv den inn)"; fi

# ---------- API ----------
# cf <metode> <sti> [json] → setter KODE (HTTP-status) og SVAR (JSON). Nøkkelen sendes via en fil-deskriptor, så
# den ikke synes i prosesslista.
KODE=0; SVAR=""
cf() {
  local m=$1 p=$2 d=${3-} ut
  local args=(-sS -X "$m" -H "Content-Type: application/json" -w $'\n%{http_code}' --max-time 30)
  [ -n "$d" ] && args+=(--data "$d")
  ut=$(curl "${args[@]}" -H @<(printf 'Authorization: Bearer %s\n' "$TOKEN") "$API$p") || { KODE=0; SVAR='{}'; return 1; }
  KODE=${ut##*$'\n'}; SVAR=${ut%$'\n'*}
  [ "$(jq -r '.success // false' <<<"$SVAR" 2>/dev/null)" = true ]
}
feiltekst() { jq -r '[.errors[]? | "\(.code): \(.message)"] | join("; ")' <<<"$SVAR" 2>/dev/null || echo "HTTP $KODE"; }

# skriv <metode> <sti> <json> <hva> – endrer, eller viser i tørrkjøring
skriv() {
  if [ "$TORR" = 1 ]; then
    printf '  [tørrkjøring] %s %s\n' "$1" "$2"
    jq . <<<"$3" 2>/dev/null | sed 's/^/      /' || printf '      %s\n' "$3"
    return 0
  fi
  if cf "$1" "$2" "$3"; then ok "$4"; return 0; fi
  adv "$4 feilet: $(feiltekst)"
  return 1
}

# ---------- reglene ----------
STI='http.request.uri.path'
LSTI="lower($STI)"
# Skannere leter etter PHP, WordPress, admin-verktøy og hemmeligheter. Skjold bruker ingen av delene.
SKANN_DELER=(/wp-login.php /wp-admin /wp-content /wp-includes /xmlrpc.php /phpmyadmin /pma/ /myadmin /adminer
  /cgi-bin /vendor/phpunit /boaform /hnap1 /owa/ /autodiscover/ /solr/ /manager/html /server-status)
# Punktfiler og -mapper rett under roten (/dav/ og /api/ i Drive kan ha slike filer, så bare roten og kjente
# rammeverkmapper sjekkes).
SKANN_START=(/.env /.git /.svn /.hg /.aws /.ssh /.docker /.ds_store /.vscode /.idea /.htaccess /.htpasswd /.npmrc
  /backup.sql /dump.sql /wp-config /app/.env /backend/.env /laravel/.env /api/.env /admin/.env)
# Filnavn i Drive går i spørrestrengen (?sti=…), ikke i stien, så disse treffer ikke Drive. WebDAV (/dav/) er unntatt.
SKANN_SLUTT=(.php .php5 .phtml .asp .aspx .jsp)

uttrykk_skann() {
  local d=() x
  for x in "${SKANN_DELER[@]}"; do d+=("$LSTI contains \"$x\""); done
  for x in "${SKANN_START[@]}"; do d+=("starts_with($LSTI, \"$x\")"); done
  for x in "${SKANN_SLUTT[@]}"; do d+=("ends_with($LSTI, \"$x\")"); done
  local IFS='|'; local s="${d[*]}"
  printf '(not starts_with(%s, "/dav/")) and (%s)' "$STI" "${s//|/ or }"
}

ROBOTER=(masscan zgrab nikto sqlmap nmap nuclei wpscan dirbuster gobuster feroxbuster ffuf whatweb wfuzz
  censysinspect "expanse, a palo alto" internetmeasurement netsystemsresearch leakix l9explore l9tcpid
  "fuzz faster" zmeu morfeus jorgee)
uttrykk_roboter() {
  local d=() x
  for x in "${ROBOTER[@]}"; do d+=("lower(http.user_agent) contains \"$x\""); done
  local IFS='|'; local s="${d[*]}"
  printf '(%s) and not cf.client.bot' "${s//|/ or }"
}

uttrykk_land() {
  local d=()
  [ -n "$LAND" ] && d+=("ip.src.country in {\"${LAND//,/\" \"}\"}")
  [ -n "$ASN" ] && d+=("ip.src.asnum in {${ASN//,/ }}")
  local IFS='|'; local s="${d[*]}"
  printf '(%s) and not cf.client.bot' "${s//|/ or }"
}

# Innlogging: stiene der passord, passkey og koder prøves. /api/auth/* som helhet er for bredt: appene spør
# /api/auth/device/poll og QR-status hvert 2. sekund, og ville blitt stengt ute.
INN_STIER=(/api/auth/login /api/login /login /inn /oauth/token /api/auth/public/passkey/login
  /api/auth/passkey/login/verify /api/auth/exchange /api/auth/public/skjold/exchange /api/auth/skjold/token-exchange
  /Users/AuthenticateByName /users/authenticatebyname)
inn_sett() { local x s=""; for x in "${INN_STIER[@]}"; do s+=" \"$x\""; done; printf '{%s }' "$s"; }
# Full: bare POST, og også /api/inn/* og passordet til delte lenker i Drive (/api/public/<token>/access).
uttrykk_inn_full() {
  printf '(http.request.method eq "POST") and (%s in %s or starts_with(%s, "/api/inn/") or (starts_with(%s, "/api/public/") and ends_with(%s, "/access")))' \
    "$STI" "$(inn_sett)" "$STI" "$STI" "$STI"
}
# Enkel: bare stien (Free-planen tillater ikke metode og funksjoner i grenser for forespørsler).
uttrykk_inn_enkel() { printf '(%s in %s)' "$STI" "$(inn_sett)"; }

regel() {   # regel <navn> <handling> <uttrykk> → JSON
  jq -nc --arg d "$MERKE: $1" --arg a "$2" --arg e "$3" '{description:$d, action:$a, expression:$e, enabled:true}'
}

VARE_REGLER=$(jq -nc --argjson a "$(regel skannerstier block "$(uttrykk_skann)")" \
  --argjson b "$(regel roboter block "$(uttrykk_roboter)")" '[$a,$b]')
if [ -n "$LAND$ASN" ]; then
  VARE_REGLER=$(jq -c --argjson c "$(regel land managed_challenge "$(uttrykk_land)")" '. + [$c]' <<<"$VARE_REGLER")
fi

# ---------- sone ----------
SONE_ID=""; PLAN="ukjent"
if [ -n "$TOKEN" ]; then
  say "Sjekker nøkkelen og sonen $SONE"
  cf GET /user/tokens/verify || die "nøkkelen virker ikke: $(feiltekst)"
  ok "nøkkelen er gyldig"
  if [ -n "${CF_SONE_ID:-}" ]; then
    SONE_ID=$CF_SONE_ID
  elif cf GET "/zones?name=$SONE"; then
    SONE_ID=$(jq -r '.result[0].id // empty' <<<"$SVAR")
  fi
  if [ -z "$SONE_ID" ]; then
    echo "  Fant ikke sonen ${SONE} med nøkkelen ($(feiltekst 2>/dev/null || echo ukjent feil))."
    echo "  Sjekk at nøkkelen har «Zone → Zone → Read» med «Include → Specific zone → ${SONE}»."
    echo "  Eller lim inn Zone ID (Cloudflare → ${SONE} → Overview, nede til høyre under «API»)."
    [ -t 0 ] || die "fant ikke sonen ${SONE}"
    printf '  Zone ID: '; read -r SONE_ID
    [ -n "$SONE_ID" ] || die "fant ikke sonen ${SONE}"
  fi
  if cf GET "/zones/$SONE_ID"; then
    PLAN=$(jq -r '.result.plan.legacy_id // "free"' <<<"$SVAR")
  else
    die "nøkkelen får ikke lese sonen ($(feiltekst)). Den trenger «Zone → Zone → Read» for ${SONE}."
  fi
  ok "sonen finnes (plan: $PLAN)"
else
  say "Tørrkjøring uten nøkkel: viser bare reglene (ingen kontakt med Cloudflare)"
fi
Z="/zones/${SONE_ID:-<sone-id>}"

LAGER="${SKJOLD_HERDING_DIR:-$HOME/.skjold-herding}"
FORRIGE="$LAGER/$SONE-forrige.json"

# legg_inn_fase <fase> <våre regler som JSON-liste> <hva> – bytter ut våre regler, beholder alle andre
legg_inn_fase() {
  local fase=$1 vaare=$2 hva=$3 andre='[]'
  if [ -n "$SONE_ID" ]; then
    if cf GET "$Z/rulesets/phases/$fase/entrypoint"; then
      andre=$(jq -c --arg m "$MERKE" '[.result.rules // [] | .[]
        | select(((.description // "") | startswith($m)) | not)
        | {id, ref, action, expression, description, enabled, action_parameters, ratelimit, logging}
        | with_entries(select(.value != null))]' <<<"$SVAR")
    elif [ "$KODE" != 404 ]; then
      adv "kunne ikke lese $fase: $(feiltekst)"; return 1
    fi
  fi
  local n; n=$(jq 'length' <<<"$andre")
  [ "$n" = 0 ] || ok "beholder $n egne regler i $fase"
  skriv PUT "$Z/rulesets/phases/$fase/entrypoint" "$(jq -nc --argjson v "$vaare" --argjson a "$andre" '{rules: ($v + $a)}')" "$hva"
}

# ---------- angre ----------
if [ "$ANGRE" = 1 ]; then
  [ -n "$SONE_ID" ] || die "--angre trenger nøkkelen"
  say "Fjerner reglene merket «${MERKE}»"
  legg_inn_fase http_request_firewall_custom '[]' "WAF-reglene fjernet" || true
  legg_inn_fase http_ratelimit '[]' "grensen på innlogging fjernet" || true
  if [ -f "$FORRIGE" ]; then
    say "Setter innstillingene tilbake fra $FORRIGE"
    for s in security_level always_use_https min_tls_version tls_1_3 security_header; do
      v=$(jq -c --arg s "$s" '.[$s] // empty' "$FORRIGE")
      [ -n "$v" ] && skriv PATCH "$Z/settings/$s" "$(jq -nc --argjson v "$v" '{value:$v}')" "$s tilbake" || true
    done
    v=$(jq -c 'if has("fight_mode") then .fight_mode else empty end' "$FORRIGE")
    [ -n "$v" ] && { skriv PUT "$Z/bot_management" "$(jq -nc --argjson v "$v" '{fight_mode:$v}')" "Bot Fight Mode tilbake" || true; }
    [ "$TORR" = 1 ] || mv "$FORRIGE" "$FORRIGE.brukt-$(date +%Y%m%d%H%M%S)"
  else
    adv "fant ikke $FORRIGE – innstillingene står som de er. Endre dem i Cloudflare om nødvendig."
  fi
  exit 0
fi

# ---------- 1–3: WAF-regler ----------
say "WAF-regler (custom rules)"
ok "skannerstier: blokker"
ok "roboter: blokker kjente skanneverktøy"
if [ -n "$LAND$ASN" ]; then ok "land/nettverk: managed challenge for ${LAND:+land $LAND }${ASN:+AS $ASN}"
else ok "land/nettverk: av (bruk --land og/eller --asn)"; fi
legg_inn_fase http_request_firewall_custom "$VARE_REGLER" "WAF-reglene lagt inn" \
  || adv "Free-planen har 5 egne regler. Har du mange fra før, slett noen, eller legg inn reglene for hånd (README.md)."

# ---------- 4: grense på innlogging ----------
say "Grense på innlogging (rate limiting)"
# Forsøk: period/forespørsler/timeout. Free tillater bare 10 s / 10 s og ett uttrykk på stien; Pro og over mer.
case "$PLAN" in
  enterprise|business) FORSOK=("60 10 600 full" "60 10 60 full" "10 5 10 full" "10 5 10 enkel") ;;
  pro) FORSOK=("60 10 600 full" "60 10 60 full" "10 5 10 full" "10 5 10 enkel") ;;
  *) FORSOK=("10 5 10 enkel" "10 5 10 full") ;;
esac
LAGT=0
for f in "${FORSOK[@]}"; do
  read -r per ant tid typ <<<"$f"
  if [ "$typ" = full ]; then e=$(uttrykk_inn_full); else e=$(uttrykk_inn_enkel); fi
  r=$(jq -nc --arg d "$MERKE: innlogging" --arg e "$e" --argjson p "$per" --argjson n "$ant" --argjson t "$tid" \
    '[{description:$d, action:"block", expression:$e, enabled:true,
       ratelimit:{characteristics:["cf.colo.id","ip.src"], period:$p, requests_per_period:$n, mitigation_timeout:$t}}]')
  echo "  prøver: $ant forsøk per $per s per IP → blokkert i $tid s ($typ)"
  if legg_inn_fase http_ratelimit "$r" "grensen på innlogging lagt inn"; then LAGT=1; break; fi
  [ "$TORR" = 1 ] && break
done
[ "$LAGT" = 1 ] || [ "$TORR" = 1 ] || adv "fikk ikke lagt inn grensen. På Free er det bare plass til én regel; har du en fra før, slett den eller la denne erstatte den (README.md)."

# ---------- 5: innstillinger ----------
say "Innstillinger"
if [ -n "$SONE_ID" ] && [ ! -f "$FORRIGE" ] && [ "$TORR" = 0 ]; then
  # Husk hvordan det var før første kjøring, så --angre kan sette det tilbake.
  mkdir -p "$LAGER" && chmod 700 "$LAGER"
  forrige='{}'
  for s in security_level always_use_https min_tls_version tls_1_3 security_header; do
    cf GET "$Z/settings/$s" && forrige=$(jq -c --arg s "$s" --argjson v "$(jq -c '.result.value' <<<"$SVAR")" '.[$s]=$v' <<<"$forrige") || true
  done
  cf GET "$Z/bot_management" && forrige=$(jq -c --argjson v "$(jq -c '.result.fight_mode // false' <<<"$SVAR")" '.fight_mode=$v' <<<"$forrige") || true
  printf '%s\n' "$forrige" > "$FORRIGE"
  ok "lagret innstillingene slik de var, i $FORRIGE"
fi
skriv PATCH "$Z/settings/security_level" "{\"value\":\"$NIVA\"}" "Security Level: $NIVA" || true
skriv PATCH "$Z/settings/always_use_https" '{"value":"on"}' "Always Use HTTPS: på" || true
skriv PATCH "$Z/settings/min_tls_version" '{"value":"1.2"}' "Minste TLS-versjon: 1.2" || true
skriv PATCH "$Z/settings/tls_1_3" '{"value":"on"}' "TLS 1.3: på" || true
skriv PATCH "$Z/settings/security_header" \
  "$(jq -nc --argjson a "$HSTS_ALDER" '{value:{strict_transport_security:{enabled:true, max_age:$a, include_subdomains:true, preload:false, nosniff:true}}}')" \
  "HSTS: på i $((HSTS_ALDER / 86400)) dager, med underdomener, uten preload" || true
if [ "$BOTKAMP" = 1 ]; then
  skriv PUT "$Z/bot_management" '{"fight_mode":true}' "Bot Fight Mode: på" \
    || adv "slå den på for hånd: Security → Bots → Bot Fight Mode (nøkkelen trenger «Bot Management: Edit»)"
else
  skriv PUT "$Z/bot_management" '{"fight_mode":false}' "Bot Fight Mode: av" || true
fi

echo
say "Ferdig"
[ "$TORR" = 1 ] && echo "  Dette var en tørrkjøring. Ingenting er endret. Kjør uten --dry-run for å legge det inn."
echo "  Sjekk: Security → Events i Cloudflare viser det som blir stoppet (se etter «${MERKE}»)."
echo "  Slutter en app eller enhet å virke: se «Hvis noe slutter å virke» i install/cloudflare/README.md."
