#!/bin/bash
# Gir Skjold-containerne i Unraid riktig ikon (logoene i install/unraid/).
# Unraid husker ikonet fra da containeren ble lagt inn: i malen (templates-user) og i et mellomlager.
# Skriptet skriver riktig ikonadresse i malene og tømmer mellomlageret for disse containerne.
# Kjør i Unraid-terminalen, og ta så «Force update» (eller Edit → Apply) på containerne, så de får det nye ikonet:
#   bash <(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/riktige-ikoner.sh)
set -euo pipefail
MALER=/boot/config/plugins/dockerMan/templates-user
URL=https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid
# Containere som bruker en annen tjenestes logo
declare -A IKON=( [skjold-drive-lager]=skjold-drive [skjold-docker-les]=skjold-stack [skjold-docker-proxy]=skjold-oppdaterer [skjold-vpn]=skjold-media )
[ -d "$MALER" ] || { echo "Fant ikke $MALER. Kjør skriptet på Unraid."; exit 1; }
endret=0
for mal in "$MALER"/my-skjold-*.xml "$MALER"/my-lyrion.xml; do
  [ -f "$mal" ] || continue
  navn=$(sed -n 's:.*<Name>\(.*\)</Name>.*:\1:p' "$mal" | head -n1)
  [ -n "$navn" ] || continue
  ikon="${IKON[$navn]:-$navn}"
  adresse="$URL/$ikon.png"
  if ! curl -fsSI "$adresse" >/dev/null 2>&1; then echo "– $navn: ingen egen logo i repoet, hopper over"; continue; fi
  if grep -q "<Icon>$adresse</Icon>" "$mal"; then echo "✓ $navn har riktig ikon"; else
    cp "$mal" "$mal.før-ikon"
    if grep -q "<Icon>" "$mal"; then sed -i "s#<Icon>.*</Icon>#<Icon>$adresse</Icon>#" "$mal"; else sed -i "s#</Container>#  <Icon>$adresse</Icon>\n</Container>#" "$mal"; fi
    echo "↻ $navn → $ikon.png (kopi av malen: $(basename "$mal").før-ikon)"; endret=$((endret+1))
  fi
  # Mellomlageret Unraid viser ikonet fra. Det lastes ned på nytt neste gang siden åpnes.
  for d in /var/lib/docker/unraid/images /usr/local/emhttp/state/plugins/dynamix.docker.manager/images; do
    [ -f "$d/$navn-icon.png" ] && rm -f -- "$d/$navn-icon.png"
  done
done
echo
echo "Ferdig: $endret maler endret. Ta «Force update» (eller Edit → Apply) på containerne som ble endret, og last Docker-siden på nytt."
