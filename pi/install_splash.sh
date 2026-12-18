#!/usr/bin/env bash
# Skjold-oppstartsskjerm (Plymouth) fra strømmen kommer på til kiosken er oppe, i stedet for regnbuen og tekst fra Linux.
# Animert: gløden kommer, stolpene vokser ned én etter én og midtstolpen lyser gull, så «SKJOLD», enhetsnavnet og tre
# prikker som puster (pi/touch/skjold.script, bildene i pi/touch/oppstart). Omstart og avslutning får egen tekst.
# Brukes av Skjold Touch og S1 (skjermene). Trygg å kjøre flere ganger: gjør ingenting når alt allerede er på plass.
# KI_SPLASH=0 i /etc/ki-amp.env hopper over.
#   sudo bash pi/install_splash.sh
set -uo pipefail
[ "$(id -u)" = 0 ] || { echo "Kjør som root (sudo)" >&2; exit 1; }
HER="$(cd "$(dirname "$0")" && pwd)"
grep -q '^KI_SPLASH=0' /etc/ki-amp.env 2>/dev/null && { echo "  Oppstartsskjerm: slått av (KI_SPLASH=0)"; exit 0; }
# Panelet kan stå på høykant (S1: 400 × 960, dreid 90° i nettleseren): bildene dreies likt, så logoen blir vannrett
ROT="$(sed -n 's/^KI_SPLASH_ROTATE=//p' /etc/ki-amp.env 2>/dev/null | tail -1)"
[ -n "$ROT" ] || ROT="$(sed -n 's/^SKJOLD_UI_ROTATE=//p' /etc/ki-amp.env 2>/dev/null | tail -1)"
case "$ROT" in 90|180|270) LOGO="$HER/touch/oppstart-$ROT.png" ;; *) ROT=0; LOGO="$HER/touch/oppstart.png" ;; esac
[ -d "$HER/touch/oppstart" ] || [ -f "$LOGO" ] || { echo "Oppstartsskjerm: mangler bildene i $HER/touch" >&2; exit 0; }

endret=0
if ! command -v plymouth-set-default-theme >/dev/null 2>&1; then
  apt-get install -y -qq plymouth plymouth-themes >/dev/null 2>&1 || { echo "Oppstartsskjerm: fikk ikke installert plymouth – hopper over."; exit 0; }
  endret=1
fi

T=/usr/share/plymouth/themes/skjold
# Enhetsnavnet står under logoen. Navnet skriver daemonen i /var/lib/ki-amp/navn når det endres; ellers KI_AMP_NAME.
# KI_SPLASH_NAVN=0 i /etc/ki-amp.env gir bare logoen.
NAVN="$(cat /var/lib/ki-amp/navn 2>/dev/null | head -n1)"
[ -n "$NAVN" ] || NAVN="$(sed -n 's/^KI_AMP_NAME=//p' /etc/ki-amp.env 2>/dev/null | tail -1 | tr -d '"')"
grep -q '^KI_SPLASH_NAVN=0' /etc/ki-amp.env 2>/dev/null && NAVN=""
NY="$(mktemp -d)"
# Det animerte temaet: bildene skaleres til panelet og dreies, navnet tegnes, og skjold.script lages (skjold_splash.py)
if ! python3 "$HER/skjold_splash.py" tema "$HER/touch/oppstart" "$NY" --navn "$NAVN" --rot "$ROT" >/dev/null 2>&1; then
  # Reserve (uten Pillow): stillbildet som før, med logoen dreid på forhånd og en rolig «pust»
  echo "  Oppstartsskjerm: fikk ikke laget det animerte temaet – bruker stillbildet"
  find "$NY" -mindepth 1 -delete
  cp "$LOGO" "$NY/logo.png"
  cat > "$NY/skjold.script" <<'P'
// Skjold: logoen midt på svart, og en rolig «pust» så det synes at noe skjer (reserve uten det animerte temaet)
Window.SetBackgroundTopColor(0.043, 0.043, 0.047);
Window.SetBackgroundBottomColor(0.043, 0.043, 0.047);
logo = Image("logo.png");
skala = Math.Min(Window.GetWidth() * 0.88 / logo.GetWidth(), Window.GetHeight() * 0.8 / logo.GetHeight());
if (skala > 1) skala = 1;
logo = logo.Scale(logo.GetWidth() * skala, logo.GetHeight() * skala);
s = Sprite(logo);
s.SetX(Window.GetWidth() / 2 - logo.GetWidth() / 2);
s.SetY(Window.GetHeight() / 2 - logo.GetHeight() / 2);
t = 0;
fun refresh() {
  global.t = global.t + 1;
  s.SetOpacity(0.72 + 0.28 * Math.Sin(global.t / 22));
}
Plymouth.SetRefreshFunction(refresh);
fun nothing(a, b) { }
Plymouth.SetMessageFunction(nothing);
P
fi
# Skjermer som viser et negativt bilde (SKJOLD_UI_INVERTER=1, se pi/skjold_ui/README.md): snu oppstartsskjermen også
INV="$(sed -n 's/^SKJOLD_UI_INVERTER=//p' /etc/ki-amp.env 2>/dev/null | tail -1 | tr -d '"' | tr '[:upper:]' '[:lower:]')"
case "$INV" in 1|ja|true|on) python3 "$HER/tools/snu_splash.py" "$NY" || true ;; esac
printf '[Plymouth Theme]\nName=Skjold\nDescription=Skjold\nModuleName=script\n\n[script]\nImageDir=%s\nScriptFile=%s/skjold.script\n' "$T" "$T" > "$NY/skjold.plymouth"
if ! diff -rq "$NY" "$T" >/dev/null 2>&1; then
  rm -rf "$T" && mkdir -p "$T" && cp -a "$NY"/. "$T"/ && chmod -R a+rX "$T"
  endret=1
fi
rm -rf "$NY"
if [ "$(plymouth-set-default-theme 2>/dev/null)" != skjold ]; then plymouth-set-default-theme skjold >/dev/null 2>&1 || true; endret=1; fi

# Kjernen og systemd skriver ikke til skjermen: meldingene går til tty3, og bare feil logges (pi/tools/kjerne_cmdline.py)
CMD=/boot/firmware/cmdline.txt; [ -f "$CMD" ] || CMD=/boot/cmdline.txt
if [ -f "$CMD" ]; then
  [ "$(python3 "$HER/tools/kjerne_cmdline.py" "$CMD" 2>/dev/null)" = endret ] && endret=1
fi
CFG=/boot/firmware/config.txt; [ -f "$CFG" ] || CFG=/boot/config.txt
[ -f "$CFG" ] && { grep -q '^disable_splash=' "$CFG" || { printf '# Skjold: ingen regnbue før oppstartsskjermen\ndisable_splash=1\n' >> "$CFG"; endret=1; }; }

# Kiosken tar over bildet fra oppstartsskjermen uten svart blink:
#  - plymouth-quit.service skal ikke avslutte oppstartsskjermen først (Conflicts), og kiosken venter ikke på at den
#    er borte (ikke After=plymouth-quit-wait.service – det ville vært en vranglås). Kiosken kjører selv
#    «plymouth quit --retain-splash» rett før cage starter, så siste bilde blir stående til nettleseren tegner.
#  - Touch: vent på daemonen mens oppstartsskjermen fortsatt vises, ikke på svart skjerm etterpå.
#  - Ved avslutning stopper kiosken før oppstartsskjermen for omstart/avslutning starter (Before=), så den får skjermen.
# En eldre tjenestefil uten «plymouth quit» krasjer i en løkke (Plymouth holder skjermen); den rettes også her.
# Logger til journalen, ikke til skjermen. Endringene gjelder fra neste oppstart (kiosken startes ikke på nytt her).
VENT="ExecStartPre=-/usr/bin/timeout 60 /bin/sh -c 'until curl -fs -o /dev/null http://127.0.0.1:8765/api/status; do sleep 1; done'"
for U in /etc/systemd/system/skjold-ui.service /etc/systemd/system/skjold-touch.service; do
  [ -f "$U" ] || continue
  for_endring="$(md5sum < "$U")"
  if ! grep -q 'plymouth quit' "$U"; then
    sed -i "0,/^ExecStart=/s|^ExecStart=|ExecStartPre=-+/bin/sh -c 'command -v plymouth >/dev/null \&\& plymouth quit --retain-splash \|\| true'\nExecStart=|" "$U"
    grep -q '^StandardOutput=journal' "$U" || sed -i 's/^StandardInput=tty$/StandardInput=tty\nStandardOutput=journal\nStandardError=journal/' "$U"
  fi
  sed -i '/^After=/s/ plymouth-quit-wait\.service//' "$U"
  if grep -q '^Conflicts=' "$U"; then
    sed -i '/^Conflicts=/{/plymouth-quit\.service/!s/$/ plymouth-quit.service/}' "$U"
  else
    sed -i '0,/^After=/s/^After=.*/&\nConflicts=getty@tty1.service plymouth-quit.service/' "$U"
  fi
  grep -q 'plymouth-reboot\.service' "$U" || sed -i '0,/^Conflicts=/s/^Conflicts=.*/&\nBefore=plymouth-reboot.service plymouth-poweroff.service plymouth-halt.service/' "$U"
  if [ "$(basename "$U")" = skjold-touch.service ] && ! grep -q 'until curl' "$U"; then
    awk -v ny="$VENT" '!f && /plymouth quit/ { print ny; f = 1 } { print }' "$U" > "$U.ny" && cat "$U.ny" > "$U"; rm -f "$U.ny"
  fi
  [ "$for_endring" = "$(md5sum < "$U")" ] || { systemctl daemon-reload; endret=1; }
done

# Ingen påloggingstekst på skjermen når kiosken starter på nytt (oppdatering): tom, svart tty1 uten markør
systemctl disable getty@tty1.service >/dev/null 2>&1 || true
mkdir -p /etc/systemd/system/getty@tty1.service.d
printf '[Service]\nExecStart=\nExecStart=-/bin/true\n' > /etc/systemd/system/getty@tty1.service.d/skjold-tom.conf

if [ "$endret" = 1 ]; then
  command -v update-initramfs >/dev/null && update-initramfs -u >/dev/null 2>&1 || true
  echo "  Oppstartsskjerm: Skjold-logoen er satt opp (synes ved neste omstart)"
else
  echo "  Oppstartsskjerm: på plass"
fi
exit 0
