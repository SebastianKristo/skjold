# Skjold Kontor: gjør enkle miljøvariabler om til innstillinger for motoren (coolwsd), og start den.
# Kjøres av busybox sh (motorens image har ikke noe skall).
#
#   KONTOR_ADRESSE   adressen nettleserne bruker, f.eks. https://kontor.eksempel.no (tom: den som brukes i forespørselen)
#   DRIVE_INTERN     adressen motoren når Skjold Drive på (WOPI), f.eks. http://skjold-drive:8484. Bare den får åpne filer.
#                    Flere adresser skilles med komma.
#   DRIVE_ADRESSE    adressen til Drive i nettleseren, f.eks. https://drive.eksempel.no. Bare den får vise redigeringen
#                    i en ramme (iframe). Flere skilles med mellomrom.
#   KONTOR_HJEMMEMODUS  true (standard): ingen velkomst- og tilbakemeldingsvinduer, men høyst 20 tilkoblinger og 10 åpne
#                    dokumenter samtidig (motorens hjemmemodus). false: ingen grense, men vinduene kommer.
#   KONTOR_NETT      IPv4, IPv6 eller all (standard all). Sett IPv4 hvis motoren ikke starter («Failed to listen»).
#   KONTOR_ADMIN_BRUKER / KONTOR_ADMIN_PASSORD  valgfri innlogging til motorens adminside (/browser/dist/admin/admin.html)
#   extra_params     flere innstillinger rett til motoren (--o:navn=verdi), som i motorens eget image.
B=/skjold/busybox
set -e

set -- --o:ssl.enable=false
if [ -n "$KONTOR_ADRESSE" ]; then
  vert=$(echo "$KONTOR_ADRESSE" | $B sed -E 's#^[a-zA-Z]+://##; s#/.*$##')
  set -- "$@" "--o:server_name=$vert"
  case "$KONTOR_ADRESSE" in https://*) set -- "$@" --o:ssl.termination=true ;; *) set -- "$@" --o:ssl.termination=false ;; esac
fi

# WOPI-vertene (Skjold Drive). coolwsd leser aliasgroupN fra miljøet (--use-env-vars).
if [ -n "$DRIVE_INTERN" ]; then
  i=1
  for v in $(echo "$DRIVE_INTERN" | $B tr ',' ' '); do
    export "aliasgroup$i=$v"
    i=$((i + 1))
  done
fi

if [ -n "$DRIVE_ADRESSE" ]; then
  set -- "$@" "--o:net.content_security_policy=frame-ancestors $DRIVE_ADRESSE"
fi

set -- "$@" "--o:home_mode.enable=${KONTOR_HJEMMEMODUS:-true}" "--o:net.proto=${KONTOR_NETT:-all}"
# Norsk ordbok og grensesnitt som standard (brukeren kan bytte i motoren).
export dictionaries="${dictionaries:-nb_NO nn_NO en_GB en_US de_DE sv_SE da_DK}"
[ -n "$KONTOR_ADMIN_BRUKER" ] && export username="$KONTOR_ADMIN_BRUKER"
[ -n "$KONTOR_ADMIN_PASSORD" ] && export password="$KONTOR_ADMIN_PASSORD"

# Samme valg som motorens eget image, pluss våre. extra_params leses av coolwsd selv.
exec /usr/bin/coolwsd --use-env-vars \
  --o:sys_template_path=/opt/cool/systemplate \
  --o:child_root_path=/opt/cool/child-roots \
  --o:file_server_root_path=/usr/share/coolwsd \
  --o:cache_files.path=/opt/cool/cache \
  --o:logging.color=false \
  --o:stop_on_config_change=true \
  "$@"
