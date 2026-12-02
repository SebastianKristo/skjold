#!/bin/sh
# Skjold Jord for LOLIN32: STL-er (stl/ for utskrift, asm/ montert), sjekk, 3MF og bilder.
# Uten skjerm: xvfb-run -a sh lag_jord_lolin32.sh. Med stiftlister: STIFTER=1 sh lag_jord_lolin32.sh
cd "$(dirname "$0")"
SC=skjold_jord_lolin32.scad
D=""; [ -n "$STIFTER" ] && D="-D stifter=true"
mkdir -p stl asm render
for p in kropp lokk logo pakning mansjett plugg propp spyd; do openscad -q $D -D "part=\"$p\"" -o "stl/$p.stl" $SC & done
for p in kropp lokk logo pakning mansjett plugg propp spyd sensor kort batteri phplugg usbkabel binders sensor_sveip kort_sveip batteri_sveip; do
  openscad -q $D -D "part=\"A_$p\"" -o "asm/$p.stl" $SC &
done
wait
python3 sjekk_jord_lolin32.py || exit 1
python3 lag_3mf_jord_lolin32.py
R="openscad -q $D --colorscheme=Tomorrow --imgsize=1400,1400 --projection=p"
$R --camera=32,11,40,62,0,32,300 -D 'part="samlet"' -o render/samlet.png $SC &
$R --camera=32,11,30,62,0,32,380 -D 'part="eksplodert"' -o render/eksplodert.png $SC &
$R --camera=32,11,50,40,0,25,200 -D 'part="inni"' -o render/inni.png $SC &
$R --camera=32,11,20,62,0,212,300 -D 'part="samlet"' -o render/bak.png $SC &
$R --camera=32,11,20,240,0,30,260 -D 'part="samlet"' -o render/under.png $SC &
wait
