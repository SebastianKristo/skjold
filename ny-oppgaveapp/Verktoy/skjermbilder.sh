#!/bin/bash
# Tar bilder av alle skjermene i simulatoren. Bruk: skjermbilder.sh <Snart.app> <mappe>
set -u
app=$1; ut=$2; mkdir -p "$ut"
id=no.kristo.snart
ta() { # telefon navn argumenter...
  local t=$1 n=$2; shift 2
  xcrun simctl terminate "$t" $id >/dev/null 2>&1
  xcrun simctl launch "$t" $id -demo "$@" >/dev/null && sleep 3 && xcrun simctl io "$t" screenshot --type=jpeg "$ut/$n.jpg" >/dev/null 2>&1 || echo "MANGLER $n"
}
klar() { xcrun simctl boot "$1" 2>/dev/null; xcrun simctl bootstatus "$1" >/dev/null; xcrun simctl install "$1" "$app"
  xcrun simctl status_bar "$1" override --time 9:41 --batteryState charged --batteryLevel 100 2>/dev/null; }
stor="iPhone 17 Pro Max"; liten="iPhone 17e"
xcrun simctl list devices available | grep -q "$liten (" || liten="iPhone 16e"
klar "$stor"; klar "$liten"
for s in idag planlagt lister sok liste kolonner smart oppgave ny nyliste nysmart innstillinger utseende varsler sveip widgeter hjelp om intro; do ta "$stor" "$s-lys" -skjerm $s -tema lys; done
for s in idag planlagt lister sok liste oppgave ny innstillinger intro; do ta "$liten" "$s-mork" -skjerm $s -tema mork; done
ta "$liten" tom -antall 0 -tema lys
ta "$liten" mange -antall 500 -skjerm planlagt -tema lys
ta "$liten" mangelister -antall 500 -tema lys
xcrun simctl ui "$liten" content_size accessibility-extra-large
for s in idag planlagt lister oppgave ny; do ta "$liten" "$s-stortekst" -skjerm $s -tema lys; done
exit 0
