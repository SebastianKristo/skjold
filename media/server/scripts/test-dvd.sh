#!/bin/sh
# Debian integration test. Requires the server's GStreamer dependencies plus
# ffmpeg, fonts-dejavu-core, dvdauthor and genisoimage. No library media is used.
set -eu
helper="$(dirname "$(realpath "$0")")/../helpers/dvd.py"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$work"
export VIDEO_FORMAT=PAL
makeclip(){
 ffmpeg -loglevel error -y -f lavfi -i "color=$1:s=720x576:r=25:d=$2" -f lavfi -i "sine=frequency=442:duration=$2" -vf "drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='$3':x=140:y=155:fontsize=48:fontcolor=white,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='$4':x=140:y=347:fontsize=48:fontcolor=white" -target pal-dvd -aspect 4:3 -ac 2 "$5.mpg"
}
makeclip navy 4 NORSK ENGLISH menu
makeclip red 10 RED '' red
ffmpeg -loglevel error -y -i red.mpg -f lavfi -i "sine=frequency=880:duration=10" -map 0:v -map 0:a -map 1:a -target pal-dvd -c:v copy -ac 2 -ar 48000 dual.mpg
python3 - <<'PY'
from PIL import Image, ImageDraw
for name,color in [('normal','black'),('high','yellow'),('selected','red')]:
 im=Image.new('RGB',(720,576),'black')
 for y in [140,332]: ImageDraw.Draw(im).rectangle([120,y,604,y+84],outline=color,width=6)
 im.save(name+'.png')
PY
echo '<subpictures><stream><spu start="00:00:00.00" end="00:00:03.99" image="normal.png" highlight="high.png" select="selected.png" transparent="000000" force="yes"><button name="a" x0="110" y0="130" x1="620" y1="230" down="b"/><button name="b" x0="110" y0="310" x1="620" y1="430" up="a"/></spu></stream></subpictures>' > sub.xml
spumux sub.xml < menu.mpg > m.mpg
echo '<dvdauthor dest="disc"><vmgm/><titleset><menus><video format="pal" aspect="4:3"/><pgc entry="root"><vob file="m.mpg" pause="inf"/><button name="a">audio=0; jump title 1;</button><button name="b">audio=1; jump title 1;</button></pgc></menus><titles><audio lang="no"/><audio lang="en"/><pgc><vob file="dual.mpg"/><post>call menu;</post></pgc></titles></titleset></dvdauthor>' > dvd.xml
dvdauthor -x dvd.xml
genisoimage -quiet -dvd-video -o sample.iso disc
for expected in 442 880; do
  if [ "$expected" = 442 ]; then
    source="$work/sample.iso"
    controls() { echo '{"action":"click","x":0.4,"y":0.32}'; }
  else
    source="$work/disc"
    controls() { echo '{"action":"down"}'; sleep 0.5; echo '{"action":"enter"}'; }
  fi
  (sleep 2; controls; sleep 4) | timeout 10 python3 "$helper" "$source" > audioframes
  python3 - "$expected" <<'PY'
import array, struct, sys
samples = array.array('h')
with open('audioframes','rb') as f:
    while header := f.read(5):
        kind, length = struct.unpack('>BI', header)
        payload = f.read(length)
        if kind == 2:
            samples.frombytes(payload)
left = samples[-96000::2]
hz = sum(a < 0 <= b for a, b in zip(left, left[1:]))
print('Selected DVD audio track (Hz)', hz)
assert abs(hz - int(sys.argv[1])) <= 3
PY
done
