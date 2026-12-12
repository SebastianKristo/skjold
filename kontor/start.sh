# Skjold Kontor: gjør enkle miljøvariabler om til innstillinger for motoren (coolwsd), og start den.
# Kjøres av busybox sh (motorens image har ikke noe skall).
#
#   KONTOR_ADRESSE   adressen nettleserne bruker, f.eks. https://kontor.eksempel.no (tom: den som brukes i forespørselen)
#   DRIVE_INTERN     adressen motoren når Skjold Drive på (WOPI), standard http://skjold-drive:8484. Flere skilles med
#                    komma. Motoren godtar filer fra disse, fra DRIVE_ADRESSE, fra https://drive.<resten> når
#                    KONTOR_ADRESSE er https://kontor.<resten> (standardadressen, som for Skriv og Notat), og fra
#                    Drive-serverne på samme konto i Skjold Cloud. Da virker det også når Drive sender sin egen
#                    adresse (den nettleseren bruker) som WOPISrc.
#   DRIVE_ADRESSE    adressen til Drive i nettleseren, f.eks. https://drive.eksempel.no. Bare den får vise redigeringen
#                    i en ramme (iframe). Flere skilles med mellomrom eller komma. Tom: https://drive.<resten> når
#                    KONTOR_ADRESSE er https://kontor.<resten>. Drive-adressene på samme konto i Skjold Cloud (Skjold-
#                    adressen og de interne) kommer alltid i tillegg.
#   KONTOR_HJEMMEMODUS  true (standard): ingen velkomst- og tilbakemeldingsvinduer, men høyst 20 tilkoblinger og 10 åpne
#                    dokumenter samtidig (motorens hjemmemodus). false: ingen grense, men vinduene kommer.
#   KONTOR_NETT      IPv4, IPv6 eller all (standard all). Sett IPv4 hvis motoren ikke starter («Failed to listen»).
#   KONTOR_ADMIN_BRUKER / KONTOR_ADMIN_PASSORD  valgfri innlogging til motorens adminside (/browser/dist/admin/admin.html)
#   KONTOR_SPRAK     språkene for stavekontroll, orddeling og synonymer (standard «nb_NO nn_NO en_US en_GB sv_SE
#                    da_DK de_DE»). Færre språk gir litt raskere oppstart.
#   KONTOR_FORHANDSSTART  hvor mange motorprosesser som står klare for nye dokumenter (motorens standard er 4)
#   extra_params     flere innstillinger rett til motoren (--o:navn=verdi), som i motorens eget image.
#   SKJOLD_CLOUD_KEY koblingsnøkkelen fra Skjold Cloud (samme som i de andre Skjold-containerne). Da kobler Kontor seg
#                    selv til Skjold Cloud og får adressen https://kontor.<domene> gjennom en tunnel (sky.sh), og
#                    KONTOR_ADRESSE blir den når den er tom. Uten nøkkel: som før.
#   KONTOR_DATA      mappa for koblingen til Skjold Cloud (standard /data). Legg et volum her, så beholder Kontor
#                    adressen når containeren lages på nytt.
#   KONTOR_SKY_VENT  hvor mange sekunder motoren venter på Skjold Cloud ved første kobling (standard 45)
B=/skjold/busybox
set -e

# Imaget starter som root bare for å gi datamappa til motorens bruker (cool). Resten kjører som cool, som før.
if [ "$($B id -u)" = 0 ]; then
  D=${KONTOR_DATA:-/data}
  $B mkdir -p "$D" 2>/dev/null && $B chown cool:cool "$D" 2>/dev/null || true
  export HOME=/opt/cool
  exec $B setuidgid cool $B sh "$0" "$@"
fi

# Skjold Cloud: adressen kontor.<domene> uten oppsett i Cloudflare. Venter på koblingen (høyst KONTOR_SKY_VENT s),
# så motoren starter med riktig adresse. Kommer adressen senere, starter sky.sh containeren på nytt.
if [ -n "$SKJOLD_CLOUD_KEY" ]; then
  sky=$($B sh /skjold/sky.sh kobl) || sky=""
  SKY_ADRESSE=$(echo "$sky" | $B sed -n 1p)
  SKY_DRIVE=$(echo "$sky" | $B sed -n 2p)
  if [ -n "$KONTOR_ADRESSE" ]; then export KONTOR_ADRESSE_EGEN=1; else KONTOR_ADRESSE=$SKY_ADRESSE; fi
  $B sh /skjold/sky.sh vakt "$SKY_ADRESSE" "$SKY_DRIVE" &
fi

set -- --o:ssl.enable=false
if [ -n "$KONTOR_ADRESSE" ]; then
  vert=$(echo "$KONTOR_ADRESSE" | $B sed -E 's#^[a-zA-Z]+://##; s#/.*$##')
  set -- "$@" "--o:server_name=$vert"
  case "$KONTOR_ADRESSE" in https://*) set -- "$@" --o:ssl.termination=true ;; *) set -- "$@" --o:ssl.termination=false ;; esac
fi

# Standardadressen til Drive: https://kontor.<resten> → https://drive.<resten> (som standardAdresse i Drive).
STANDARD_DRIVE=""
case "$KONTOR_ADRESSE" in
  https://kontor.*|https://kontor-*) STANDARD_DRIVE="https://drive${vert#kontor}" ;;
esac
# Komma eller mellomrom mellom adressene; motoren vil ha mellomrom.
DRIVE_ADRESSE=$(echo "${DRIVE_ADRESSE:-}" | $B tr ',' ' ' | $B sed 's/  */ /g; s/^ //; s/ $//')
# Tom: standardadressen. Drive-adressene på samme konto i Skjold Cloud kommer alltid i tillegg.
[ -z "$DRIVE_ADRESSE" ] && DRIVE_ADRESSE="$STANDARD_DRIVE"
DRIVE_ADRESSE=$(echo "$DRIVE_ADRESSE ${SKY_DRIVE:-}" | $B tr ' ' '\n' | $B grep . | $B sort -u | $B tr '\n' ' ' | $B sed 's/ *$//')

# WOPI-vertene (Skjold Drive). coolwsd leser aliasgroupN fra miljøet (--use-env-vars). Tom DRIVE_INTERN (satt, men
# tom) betyr ingen intern adresse; mangler den helt, gjelder standarden på nettverket skjold.
DRIVE_INTERN=${DRIVE_INTERN-http://skjold-drive:8484}
i=1
for v in $(echo "$DRIVE_INTERN $STANDARD_DRIVE $DRIVE_ADRESSE ${SKY_DRIVE:-}" | $B tr ',' ' ' | $B tr ' ' '\n' | $B sed 's#/*$##' | $B grep -E '^https?://' | $B sort -u); do
  [ -n "$v" ] || continue
  export "aliasgroup$i=$v"
  i=$((i + 1))
done
# Bare disse WOPI-vertene. Uten liste ville motoren godta den første verten som spør («first»), så den kunne lastes
# til å hente filer fra en hvilken som helst adresse. Sier det fra når listen er tom.
if [ "$i" -gt 1 ]; then
  set -- "$@" "--o:storage.wopi.alias_groups[@mode]=groups"
else
  echo "Skjold Kontor: ingen WOPI-verter (DRIVE_INTERN, DRIVE_ADRESSE og KONTOR_ADRESSE er tomme eller mangler http:// eller https://). Sett DRIVE_INTERN eller DRIVE_ADRESSE." >&2
fi

if [ -n "$DRIVE_ADRESSE" ]; then
  set -- "$@" "--o:net.content_security_policy=frame-ancestors $DRIVE_ADRESSE"
fi

set -- "$@" "--o:home_mode.enable=${KONTOR_HJEMMEMODUS:-true}" "--o:net.proto=${KONTOR_NETT:-all}"
# Stavekontroll, orddeling og synonymer: ordbøkene finnes i motoren (også norsk bokmål og nynorsk), men motoren laster
# bare språkene i allowed_languages. Standarden der har ikke norsk, så uten dette ble ingen norske ord understreket.
# (Miljøvariabelen dictionaries brukes ikke av motoren lenger.) KONTOR_SPRAK overstyrer listen.
SPRAK=${KONTOR_SPRAK:-${dictionaries:-nb_NO nn_NO en_US en_GB sv_SE da_DK de_DE}}
set -- "$@" "--o:allowed_languages=$(echo "$SPRAK" | $B tr ',-' ' _' | $B sed 's/  */ /g; s/^ //; s/ $//')"
# Forhåndsstartede motorprosesser: et dokument åpnes raskere når en prosess står klar (standard 4 i motoren).
[ -n "$KONTOR_FORHANDSSTART" ] && set -- "$@" "--o:num_prespawn_children=$KONTOR_FORHANDSSTART"
[ -n "$KONTOR_ADMIN_BRUKER" ] && export username="$KONTOR_ADMIN_BRUKER"
[ -n "$KONTOR_ADMIN_PASSORD" ] && export password="$KONTOR_ADMIN_PASSORD"
# Motorens adminside (/browser/dist/admin/) er av når det ikke er satt både bruker og passord.
if [ -z "$KONTOR_ADMIN_BRUKER" ] || [ -z "$KONTOR_ADMIN_PASSORD" ]; then
  set -- "$@" --o:admin_console.enable=false
fi

# Samme valg som motorens eget image, pluss våre. extra_params leses av coolwsd selv.
exec /usr/bin/coolwsd --use-env-vars \
  --o:sys_template_path=/opt/cool/systemplate \
  --o:child_root_path=/opt/cool/child-roots \
  --o:file_server_root_path=/usr/share/coolwsd \
  --o:cache_files.path=/opt/cool/cache \
  --o:logging.color=false \
  --o:stop_on_config_change=true \
  "$@"
