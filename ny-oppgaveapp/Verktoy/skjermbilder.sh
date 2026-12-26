#!/bin/bash
# Tar bilder av alle skjermene i simulatoren. Bruk: skjermbilder.sh <Snart.app> <mappe>
set -u
app=$1; ut=$2; mkdir -p "$ut"
id=no.kristo.skjold.huske
ta() { # telefon navn argumenter...
  local t=$1 n=$2; shift 2
  xcrun simctl terminate "$t" $id >/dev/null 2>&1
  xcrun simctl launch "$t" $id -demo "$@" >/dev/null || { echo "MANGLER $n"; return; }
  for _ in 1 2 3 4 5; do # en blank skjerm gir en svært liten fil: appen har ikke åpnet ennå
    sleep 3; xcrun simctl io "$t" screenshot --type=jpeg "$ut/$n.jpg" >/dev/null 2>&1
    sips -Z 1000 -s format jpeg -s formatOptions 55 "$ut/$n.jpg" --out /tmp/prov.jpg >/dev/null 2>&1
    [ "$(stat -f %z /tmp/prov.jpg)" -gt 15000 ] && return
  done; echo "BLANK $n"
}
klar() { xcrun simctl boot "$1" 2>/dev/null; xcrun simctl bootstatus "$1" >/dev/null; xcrun simctl install "$1" "$app"
  xcrun simctl status_bar "$1" override --time 9:41 --batteryState charged --batteryLevel 100 2>/dev/null; }
stor="iPhone 17 Pro Max"; liten="iPhone 17e"
xcrun simctl list devices available | grep -q "$liten (" || liten="iPhone 16e"
xcrun simctl shutdown all 2>/dev/null
klar "$stor"; echo "$(date +%T) klar"
for s in idag planlagt lister sok liste mappe kolonner smart oppgave ny nyliste nysmart innstillinger innlogging glimt utseende varsler sveip widgeter hjelp om intro; do ta "$stor" "$s-lys" -skjerm $s -tema lys; done
ta "$stor" tolket-lys -skjerm nytekst -tema lys -tekst "Middag hos mormor søndag kl. 18"
ta "$stor" konflikt-lys -skjerm nytekst -tema lys -tekst "Møte i dag og i morgen"
ta "$stor" kjentdomene-lys -skjerm innlogging -domene eksempel.no -tema lys
ta "$stor" konto-lys -skjerm konto -konto -tema lys
ta "$stor" innlogget-lys -skjerm innstillinger -konto -glimt-test -tema lys
echo "$(date +%T) stor ferdig"; xcrun simctl shutdown "$stor"; klar "$liten"
for s in idag planlagt lister sok liste mappe oppgave ny innstillinger innlogging intro; do ta "$liten" "$s-mork" -skjerm $s -tema mork; done
ta "$liten" idag-system -skjerm idag
ta "$liten" tom -antall 0 -tema lys
ta "$liten" mange -antall 500 -skjerm planlagt -tema lys
ta "$liten" mangelister -antall 500 -tema lys
xcrun simctl ui "$liten" content_size accessibility-extra-large
for s in idag planlagt lister mappe oppgave ny innstillinger innlogging intro liste; do ta "$liten" "$s-stortekst" -skjerm $s -tema lys; done
echo "$(date +%T) liten ferdig"
# Små utgaver i loggen, så de kan leses uten å laste ned vedlegget.
for f in "$ut"/*.jpg; do
  sips -Z 1000 -s format jpeg -s formatOptions 55 "$f" --out /tmp/liten.jpg >/dev/null
  echo "BILDE $(basename "$f" .jpg) $(base64 -i /tmp/liten.jpg | tr -d '\n')"
done
exit 0
