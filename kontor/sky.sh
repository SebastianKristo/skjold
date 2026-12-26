# Skjold Kontor · Skjold Cloud: kobler Kontor til Skjold Cloud med SKJOLD_CLOUD_KEY og gir adressen kontor.<domene>
# gjennom en Cloudflare-tunnel. Samme mønster som Skjold Backup (backup/cloud.js) og Drive (drive/server/src/cloud.ts):
#   POST /api/cloud/pair/auto (nøkkelen, kind skjold-kontor, fast instance_id) → server_id, server_secret og tunnel-token
#   cloudflared med tokenet (TUNNEL_TOKEN i miljøet, aldri som argument); Skjold Cloud peker tunnelen til 127.0.0.1:9980
#   PUT /api/cloud/servers/<id> ved hver oppstart (navn, versjon og adressene)
#
# Kjøres av busybox sh, fordi motorens image ikke har skall, Python eller Node. HTTPS går gjennom openssl s_client, som
# finnes i imaget, med sertifikatsjekk mot /etc/ssl/certs/ca-certificates.crt. Svarene leses med sed (feltene vi trenger
# er enkle strenger).
#
#   sh sky.sh kobl          kobler til (eller bruker koblingen fra før). Skriver Kontor-adressen på linje 1 og Drive-
#                           adressene (fra Skjold Cloud) på linje 2. Venter høyst KONTOR_SKY_VENT sekunder (standard 45).
#   sh sky.sh vakt <adr> <drive>
#                           i bakgrunnen: kobler til når nettet kommer, melder fra om adressene og holder cloudflared
#                           i gang. Kommer det en ny adresse etter at motoren startet, startes containeren på nytt.
#                           Hvert 5. minutt hentes Drive-adressene på kontoen på nytt; er de endret, startes
#                           containeren på nytt når ingen dokumenter er åpne (motoren leser dem bare ved start).
#
# Alt lagres i <KONTOR_DATA>/skjold-cloud (standard /data, modus 600). Nøkkelen selv lagres ikke, bare en hash av den.
# Hemmelighetene skrives aldri til loggen.
B=/skjold/busybox
DATA=${KONTOR_DATA:-/data}
# Adressen til Skjold Cloud. Ingen adresse er innebygd: sett SKJOLD_CLOUD_URL sammen med SKJOLD_CLOUD_KEY.
CLOUD=$(printf %s "${SKJOLD_CLOUD_URL:-}" | $B sed 's#/*$##')
CA=${SKJOLD_CA_FIL:-/etc/ssl/certs/ca-certificates.crt}
CLOUDFLARED=${CLOUDFLARED_BIN:-/usr/bin/cloudflared}
PORT=9980
FELT="instance_id nokkel server_id server_secret tunnel_token url hostname drive avvist"

logg() { echo "[Skjold Cloud] $*" >&2; }
naa() { $B date +%s; }

if [ -z "$CLOUD" ]; then
  logg "SKJOLD_CLOUD_URL er ikke satt (adressen til Skjold Cloud, f.eks. https://hjem.example.org). Kontor kjører uten Skjold Cloud."
  exit 2
fi

# Mappa for tilstanden. Kan ikke motoren skrive i /data (ingen volum), brukes hjemmemappa: da får en ny container
# også en ny server i Skjold Cloud, så legg til volumet.
if ! { $B mkdir -p "$DATA" 2>/dev/null && [ -w "$DATA" ]; }; then
  DATA=${HOME:-/opt/cool}/.skjold-cloud
  $B mkdir -p "$DATA"
fi
FIL=$DATA/skjold-cloud
TMP=$($B mktemp -d)
trap '$B rm -rf "$TMP"' EXIT

les() { [ -f "$FIL" ] && $B sed -n "s/^$1=//p" "$FIL" | $B head -n 1; }
last() { for n in $FELT; do eval "S_$n=\$(les $n)"; done; }
lagre() {
  ( umask 077
    for n in $FELT; do eval "printf '%s=%s\n' $n \"\$S_$n\""; done > "$FIL.tmp" ) && $B mv -f "$FIL.tmp" "$FIL"
}
# Godtar bare verdier som passer mønsteret (ingen linjeskift eller anførselstegn i fila).
passer() { printf %s "$2" | $B grep -Eqx "$1"; }
sha() { printf %s "$1" | $B sha256sum | $B cut -d' ' -f1; }
# JSON-streng med \ og " beskyttet, uten kontrolltegn.
jstr() { printf '"%s"' "$(printf %s "$1" | $B tr -d '\000-\037' | $B sed 's/\\/\\\\/g; s/"/\\"/g')"; }
# Første strengverdi for nøkkelen i svaret (feltene er unike i svarene fra Skjold Cloud).
jverdi() { $B tr -d '\n' < "$2" | $B sed -n 's/.*"'"$1"'"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p'; }
jsann() { $B tr -d '\n' < "$2" | $B grep -Eq '"'"$1"'"[[:space:]]*:[[:space:]]*true'; }

# kall METODE STI [KROPP] [AUTHORIZATION] → $KODE (0 = fikk ikke kontakt) og svaret i $TMP/svar.
# HTTP/1.0, så svaret kommer uten «chunked» og forbindelsen lukkes etterpå.
kall() {
  url=$CLOUD$2
  proto=${url%%://*}; rest=${url#*://}; vp=${rest%%/*}
  vei=/${rest#*/}; [ "$rest" = "$vp" ] && vei=/
  case $vp in *:*) vert=${vp%:*}; vport=${vp##*:} ;; *) vert=$vp; vport=443; [ "$proto" = http ] && vport=80 ;; esac
  ( umask 077
    printf '%s %s HTTP/1.0\r\nHost: %s\r\nAccept: application/json\r\nUser-Agent: skjold-kontor\r\n' "$1" "$vei" "$vp"
    [ -n "$4" ] && printf 'Authorization: %s\r\n' "$4"
    if [ -n "$3" ]; then
      printf %s "$3" > "$TMP/kropp"
      printf 'Content-Type: application/json\r\nContent-Length: %s\r\n\r\n' "$($B wc -c < "$TMP/kropp")"
      $B cat "$TMP/kropp"
    else printf '\r\n'; fi ) > "$TMP/inn"
  : > "$TMP/ut"
  if [ "$proto" = https ]; then
    prox=${HTTPS_PROXY:-$https_proxy}
    if [ -n "$prox" ]; then prox=${prox#*://}; prox=${prox##*@}; prox=${prox%%/*}; fi
    $B timeout 20 openssl s_client -quiet -connect "$vert:$vport" -servername "$vert" -verify_return_error \
      -verify_hostname "$vert" -CAfile "$CA" ${prox:+-proxy "$prox"} < "$TMP/inn" > "$TMP/ut" 2> "$TMP/feil"
  else
    $B timeout 20 $B nc "$vert" "$vport" < "$TMP/inn" > "$TMP/ut" 2> "$TMP/feil"
  fi
  $B rm -f "$TMP/inn" "$TMP/kropp"
  KODE=$($B head -n 1 "$TMP/ut" | $B sed -n 's#^HTTP/[0-9.]* \([0-9][0-9][0-9]\).*#\1#p')
  [ -n "$KODE" ] || KODE=0
  $B sed '1,/^\r*$/d' "$TMP/ut" > "$TMP/svar"
  $B rm -f "$TMP/ut"
}

nokkel() { printf %s "$SKJOLD_CLOUD_KEY" | $B tr -d ' \t\r\n'; }
# Koblingen gjelder for denne nøkkelen og denne Skjold Cloud. Byttes en av dem, kobler Kontor til på nytt.
nokkelhash() { sha "$CLOUD $(nokkel)"; }
koblet() { [ -n "$S_server_id" ] && [ -n "$S_server_secret" ] && [ "$S_nokkel" = "$(nokkelhash)" ]; }

egne_ip() { $B hostname -i 2>/dev/null | $B tr ' ' '\n' | $B grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' | $B grep -v '^127\.'; }
# De interne adressene: SKJOLD_LOCAL_URL eller containerens IP, og navnet på Docker-nettet (standard skjold-kontor)
# når det peker på denne containeren. Drive finner Kontor på dem uten oppsett.
lokal() {
  if [ -n "$SKJOLD_LOCAL_URL" ]; then printf '%s\n' "$SKJOLD_LOCAL_URL" | $B sed 's#/*$##'
  else ip=$(egne_ip | $B head -n 1); [ -n "$ip" ] && printf 'http://%s:%s\n' "$ip" "$PORT"; fi
  navn=${KONTOR_INTERN_NAVN:-skjold-kontor}
  passer '[a-z0-9][a-z0-9_.-]*' "$navn" || return 0
  svar=$($B timeout 3 $B nslookup "$navn" 2>/dev/null | $B sed -n '/^Name:/,$p' | $B grep -oE '[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+')
  for a in $svar; do egne_ip | $B grep -qx "$a" && { printf 'http://%s:%s\n' "$navn" "$PORT"; return 0; }; done
  return 0
}
info() {
  lj=""
  for l in $(lokal); do passer 'https?://[^"\\ ]+' "$l" && lj="$lj${lj:+,}$(jstr "$l")"; done
  printf '"name":%s,"version":%s,"port":%s,"upstream":"127.0.0.1","urls":{"remote":%s,"local":[%s]},"redirect_uris":[]' \
    "$(jstr "${SKJOLD_CLOUD_NAME:-Skjold Kontor}")" "$(jstr "${SKJOLD_KONTOR_VERSJON##*:}")" "$PORT" "$(jstr "$1")" "$lj"
}
fjern() {
  case "${SKJOLD_CLOUD_REMOTE:-}" in 0|av|nei|false|off|AV|Nei|False|Off) printf '{"enabled":false}' ;;
    *) printf '{"name":%s}' "$(jstr "$(printf %s "${SKJOLD_CLOUD_REMOTE_NAME:-kontor}" | $B tr 'A-Z' 'a-z')")" ;; esac
}
feiltekst() { t=$(jverdi error_description "$TMP/svar"); [ -n "$t" ] || t=$(jverdi error "$TMP/svar"); printf %s "${t:-HTTP $KODE}"; }

# Én kobling med nøkkelen. 0 = koblet, 1 = prøv igjen senere (nett, 429, 5xx), 2 = avvist (ikke prøv igjen).
kobl_en() {
  k=$(nokkel); h=$(nokkelhash)
  if ! passer 'skk_[A-Za-z0-9_-]{8,200}' "$k"; then logg "SKJOLD_CLOUD_KEY skal starte med skk_. Kontor kjører uten Skjold Cloud."; return 2; fi
  if [ "$S_avvist" = "$h" ]; then logg "Nøkkelen er avvist av Skjold Cloud. Lag en ny koblingsnøkkel og bytt SKJOLD_CLOUD_KEY."; return 2; fi
  if [ -z "$S_instance_id" ]; then
    S_instance_id=$($B tr -dc 'A-Za-z0-9' < /dev/urandom | $B head -c 32)
    lagre
  fi
  kall POST /api/cloud/pair/auto "{\"kind\":\"skjold-kontor\",$(info ""),\"instance_id\":\"$S_instance_id\",\"remote\":$(fjern)}" "Bearer $k"
  case $KODE in
    200)
      id=$(jverdi server_id "$TMP/svar"); hemmelig=$(jverdi server_secret "$TMP/svar")
      if ! passer 'srv_[a-z0-9]+' "$id" || ! passer 'sks_[A-Za-z0-9_-]+' "$hemmelig"; then logg "Skjold Cloud svarte uten server_id."; return 1; fi
      S_server_id=$id; S_server_secret=$hemmelig; S_nokkel=$h; S_avvist=""
      S_tunnel_token=""; S_url=""; S_hostname=""
      if jsann enabled "$TMP/svar"; then
        t=$(jverdi tunnel_token "$TMP/svar"); u=$(jverdi url "$TMP/svar" | $B sed 's#/*$##'); v=$(jverdi hostname "$TMP/svar")
        passer '[A-Za-z0-9+/=_.-]+' "$t" && S_tunnel_token=$t
        passer 'https://[a-z0-9.-]+(:[0-9]+)?' "$u" && S_url=$u
        passer '[a-z0-9.-]+' "$v" && S_hostname=$v
        [ -n "$S_tunnel_token" ] || logg "Skjold Cloud ga ingen tunnel. Kontor er koblet, men uten Skjold-adresse."
      else
        f=$(jverdi error "$TMP/svar")
        logg "Koblet, men uten Skjold-adresse${f:+: $f}. (Bare administratorer i Skjold Cloud får adresse.)"
      fi
      lagre
      e=$(jverdi email "$TMP/svar")
      logg "Koblet til Skjold Cloud${e:+ som $e}${S_url:+. Adressen er $S_url}."
      return 0 ;;
    401)
      S_avvist=$h; lagre
      logg "Kobling avvist (401): nøkkelen er ugyldig. Prøver ikke igjen før SKJOLD_CLOUD_KEY er byttet."
      return 2 ;;
    0) logg "Fikk ikke kontakt med Skjold Cloud ($CLOUD)."; return 1 ;;
    429|5??) logg "Skjold Cloud svarte $KODE: $(feiltekst)"; return 1 ;;
    *) logg "Skjold Cloud avviste koblingen ($KODE): $(feiltekst)"; return 2 ;;
  esac
}

basic() { printf 'Basic %s' "$(printf '%s:%s' "$S_server_id" "$S_server_secret" | $B base64 | $B tr -d '\n')"; }

# Drive-serverne på samme konto: Skjold-adressen (remote) og de interne adressene (local), så motoren godtar dem
# (WOPI-verter og frame-ancestors) uten at noen fyller inn noe.
hent_drive() {
  kall GET "/api/cloud/servers/$S_server_id/naboer?kind=skjold-drive" "" "$(basic)"
  [ "$KODE" = 200 ] || return 0
  d=$($B tr -d '\n' < "$TMP/svar" | $B grep -oE '"(remote|local)"[[:space:]]*:[[:space:]]*("[^"]*"|\[[^]]*\])' | $B grep -oE 'https?://[^"]*' \
    | $B sed 's#/*$##' | $B grep -Ex 'https?://[a-z0-9.-]+(:[0-9]+)?' | $B sort -u | $B tr '\n' ' ' | $B sed 's/ *$//')
  [ "$d" = "$S_drive" ] || { S_drive=$d; lagre; }
}

# Meld fra om navn, versjon og adressene. 401: Skjold Cloud kjenner ikke serveren lenger.
meld() {
  kall PUT "/api/cloud/servers/$S_server_id" "{$(info "$S_url")}" "$(basic)"
  case $KODE in
    200) return 0 ;;
    401) logg "Skjold Cloud kjenner ikke igjen Kontor lenger. Kobler til på nytt med nøkkelen."; return 2 ;;
    *) logg "Fikk ikke oppdatert adressene i Skjold Cloud ($KODE)."; return 1 ;;
  esac
}

kobl() {
  last
  if ! koblet; then
    vent=${KONTOR_SKY_VENT:-45}; slutt=$(( $(naa) + vent )); pause=3
    while :; do
      kobl_en; rc=$?
      [ $rc = 1 ] || break
      [ $(( $(naa) + pause )) -lt "$slutt" ] || { logg "Starter Kontor uten Skjold-adressen nå. Kobler til i bakgrunnen."; break; }
      $B sleep $pause; pause=$((pause * 2))
    done
  fi
  koblet && hent_drive
  printf '%s\n%s\n' "$S_url" "$S_drive"
}

omstart() { logg "$1 Starter Kontor på nytt."; $B kill -TERM 1; exit 0; }

# Er et dokument åpent? Ledige motorprosesser heter kit_spare_*, de andre har et dokument.
opptatt() { $B ps -o comm 2>/dev/null | $B grep '^kit' | $B grep -qv '^kit_spare'; }

# Hvert 5. minutt: nye Drive-adresser på kontoen? Da startes containeren på nytt (når ingen dokumenter er åpne).
sjekk_drive() {
  forrige=$1
  while :; do
    $B sleep "${KONTOR_SKY_SJEKK:-300}"
    hent_drive
    [ "$S_drive" = "$forrige" ] && continue
    if opptatt; then logg "Nye Drive-adresser i Skjold Cloud. Venter til ingen dokumenter er åpne."; continue; fi
    omstart "Nye Drive-adresser i Skjold Cloud: $S_drive."
  done
}

vakt() {
  start=$1; startdrive=$2
  last
  pause=30
  while ! koblet; do
    kobl_en; rc=$?
    [ $rc = 2 ] && exit 0
    [ $rc = 0 ] && break
    logg "Prøver igjen om $pause s."
    $B sleep $pause; pause=$((pause * 2)); [ $pause -gt 1800 ] && pause=1800
  done
  # Adressen motoren startet med (fra Skjold Cloud) stemmer ikke lenger: start på nytt, så den gjelder.
  [ -n "$KONTOR_ADRESSE_EGEN" ] || [ "$S_url" = "$start" ] || omstart "Skjold-adressen er nå $S_url."
  meld; rc=$?
  if [ $rc = 2 ]; then
    S_server_id=""; S_server_secret=""; lagre
    kobl_en && omstart "Koblet på nytt (ny tunnel)."
    exit 0
  fi
  if [ -z "$S_tunnel_token" ] || [ ! -x "$CLOUDFLARED" ]; then
    [ -n "$S_tunnel_token" ] && logg "Fant ikke cloudflared. Skjold-adressen virker ikke."
    sjekk_drive "$startdrive"
  fi
  sjekk_drive "$startdrive" &
  logg "Starter tunnelen til $S_url."
  pause=1
  while :; do
    t0=$(naa)
    TUNNEL_TOKEN=$S_tunnel_token "$CLOUDFLARED" tunnel --no-autoupdate run < /dev/null
    kode=$?
    [ $(( $(naa) - t0 )) -gt 60 ] && pause=1
    logg "cloudflared stoppet (kode $kode). Prøver igjen om $pause s."
    $B sleep $pause; pause=$((pause * 2)); [ $pause -gt 60 ] && pause=60
  done
}

case "$1" in
  kobl) kobl ;;
  vakt) vakt "$2" "$3" ;;
  *) echo "bruk: sh sky.sh kobl | vakt <adresse> <drive-adresser>" >&2; exit 2 ;;
esac
