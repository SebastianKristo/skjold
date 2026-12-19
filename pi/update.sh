#!/usr/bin/env bash
# Pultforsterker – oppdater en Pi som allerede er installert (uten å kjøre hele install.sh).
#   cd ~/skjold && git pull && bash pi/update.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
# Kontroller skjermbrukeren før vi flytter kildepekeren eller starter tjenester på nytt.
SKJERM=0
if [ "${KI_AMP_DISPLAY:-}" = bar958 ] || [ "${KI_AMP_BOARD:-}" = s1f ] || [ "${SKJOLD_UI_LAYOUT:-}" = radio ] || grep -qsE "^(KI_AMP_DISPLAY=bar958|KI_AMP_BOARD=s1f|SKJOLD_UI_LAYOUT=radio)" /etc/ki-amp.env || [ -f /etc/systemd/system/skjold-ui.service ]; then
  SKJERM=1
  sudo bash "$SRC/install_skjold_ui.sh" "${SUDO_USER:-${USER:-root}}" --sjekk-tilgang
fi
sudo mkdir -p /usr/local/share/ki-amp && (cd "$SRC/.." && pwd) | sudo tee /usr/local/share/ki-amp/src >/dev/null   # kildetreet, for oppdatering fra appen

# Raspberry Pi eller vanlig PC/Proxmox-LXC (pi/install_x86.sh): Pi-steg (I²C, USB-gadget, Blåtann) hoppes over på x86
IS_PI=0; [ -r /proc/device-tree/model ] && grep -qi "raspberry" /proc/device-tree/model 2>/dev/null && IS_PI=1

echo "== Programmer og tjenester"
# I2C for OLED (Pi OS leverer det avslått) og moduler via modules-load.d (Debian 13)
# I²C (OLED/hovedkort) – ikke på S1 rev F, der GPIO 2/3 er USB-knappen og av/på-lyset
S1F_ENV=0; grep -q '^KI_AMP_BOARD=s1f' /etc/ki-amp.env 2>/dev/null && S1F_ENV=1
[ "$IS_PI" = 0 ] || [ "$S1F_ENV" = 1 ] || [ -e /dev/i2c-1 ] || { sudo raspi-config nonint do_i2c 0 2>/dev/null; sudo modprobe i2c-dev 2>/dev/null; } || true
if [ "$S1F_ENV" = 1 ] && systemctl is-enabled --quiet skjold-os 2>/dev/null; then
  sudo systemctl disable --now skjold-os 2>/dev/null; sudo systemctl mask skjold-os 2>/dev/null
  echo "  S1 rev F: Skjold OS (skjermen til hovedkortet) er slått av – skjold-ui tegner skjermen"
fi
if [ "$S1F_ENV" = 1 ] && grep -qE '^dtparam=i2c_arm=on' /boot/firmware/config.txt 2>/dev/null; then
  sudo sed -i -E 's/^dtparam=i2c_arm=on$/#dtparam=i2c_arm=on/' /boot/firmware/config.txt
  echo "  S1 rev F: I²C slått av igjen (GPIO 2/3 er knapp og lys) – gjelder etter omstart"
fi
[ "$IS_PI" = 0 ] || [ -f /etc/modules-load.d/ki-amp.conf ] || printf 'dwc2\ni2c-dev\n' | sudo tee /etc/modules-load.d/ki-amp.conf >/dev/null
sudo install -m 755 "$SRC/ki_amp_daemon.py" "$SRC/oled_display.py" "$SRC/oled_small.py" /usr/local/bin/
sudo install -m 644 "$SRC/skjold_homekit.py" "$SRC/skjold_s1f.py" "$SRC/skjold_rec.py" "$SRC/skjold_roomeq.py" "$SRC/skjold_intercom.py" "$SRC/skjold_recognize.py" "$SRC/skjold_doorbell.py" "$SRC/skjold_routines.py" "$SRC/skjold_safeupdate.py" "$SRC/skjold_logos.py" "$SRC/skjold_homelayout.py" "$SRC/skjold_ma.py" "$SRC/skjold_nrk.py" "$SRC/skjold_cloud.py" "$SRC/skjold_programs.py" "$SRC/skjold_speakerprofiles.py" /usr/local/bin/   # Apple Hjem (HomeKit), Skjold S1 rev F
sudo install -m 644 "$SRC/skjold_xtc.py" "$SRC/skjold_spatial.py" "$SRC/skjold_placement.py" /usr/local/bin/ && sudo install -d /usr/local/bin/skjold_sync && sudo install -m 644 "$SRC"/skjold_sync/*.py /usr/local/bin/skjold_sync/   # romlig stereo, synkron multiroom, trådløs sub
sudo install -m 644 "$SRC/skjold_extras.py" /usr/local/bin/   # Roon, Plexamp, backup, automatisk standby, Skjold Wrapped
sudo install -m 644 "$SRC/skjold_smartradio.py" "$SRC/skjold_home_extras.py" "$SRC/skjold_pluginstore.py" "$SRC/skjold_health.py" "$SRC/skjold_libtag.py" "$SRC/skjold_ask.py" "$SRC/skjold_podsum.py" "$SRC/skjold_vinyl.py" /usr/local/bin/   # smart radio, helse, lydtagger, «Spill noe til …», podkastsammendrag
sudo install -m 644 "$SRC/skjold_nfc.py" "$SRC/skjold_hjul.py" "$SRC/skjold_hylle.py" "$SRC/skjold_rost.py" "$SRC/skjold_medialib.py" "$SRC/skjold_duck.py" "$SRC/skjold_security.py" "$SRC/skjold_quiz.py" "$SRC/skjold_abs.py" "$SRC/skjold_qhist.py" "$SRC/skjold_bassmgmt.py" "$SRC/skjold_airplay.py" "$SRC/skjold_ytm.py" "$SRC/skjold_touch.py" "$SRC/skjold_setupnet.py" "$SRC/skjold_ha.py" /usr/local/bin/   # Skjold Kassett (NFC) og Skjold Hjul (fjernkontroll)
sudo install -m 644 "$SRC"/skjold_*.py /usr/local/bin/   # alle Skjold-modulene, så en ny modul aldri glemmes (skjold_esphome manglet og stoppet ki-amp)

# Intercom, låtgjenkjenning (fpcalc/Chromaprint), dørklokke, rutiner og trygg oppdatering (helsesjekk + tilbakerulling)
command -v fpcalc >/dev/null || sudo apt-get -y install --no-install-recommends libchromaprint-tools >/dev/null 2>&1 || true
sudo install -m 644 "$SRC/skjold-healthcheck.service" /etc/systemd/system/skjold-healthcheck.service
[ -d /etc/logrotate.d ] && sudo install -m 644 "$SRC/skjold.logrotate" /etc/logrotate.d/skjold   # CamillaDSP-loggen vokser ellers uten grense
sudo mkdir -p /var/lib/skjold/rollback && sudo systemctl daemon-reload && sudo systemctl enable skjold-healthcheck.service >/dev/null 2>&1 || true
sudo mkdir -p /usr/local/share/ki-amp/logos/nrk /var/lib/ki-amp/logos && sudo install -m 644 "$SRC"/logos/nrk/*.svg "$SRC"/logos/nrk/*.png /usr/local/share/ki-amp/logos/nrk/   # innebygde NRK-logoer for /api/logo
sudo mkdir -p /usr/local/share/ki-amp && sudo install -m 644 "$SRC/config/s1f_pins.yaml" /usr/local/share/ki-amp/s1f_pins.yaml
sudo install -m 644 "$SRC/config/touch_pins.yaml" /usr/local/share/ki-amp/touch_pins.yaml   # Skjold Touch: bryter, volumhjul, LED-stripe, ReSpeaker
bash "$SRC/install_webapp.sh"   # ny web-app fra siste skjold-v*-utgivelse (ikke den gamle pi/webapp)
sudo install -m 755 "$SRC/ki-usb-gadget.sh" /usr/local/bin/ki-usb-gadget.sh
sudo install -m 755 "$SRC/ki-squeezelite-start" /usr/local/bin/ki-squeezelite-start
sudo mkdir -p /usr/local/share/ki-amp/sounds && sudo install -m 644 "$SRC"/sounds/*.wav /usr/local/share/ki-amp/sounds/   # ferdiginnspilte talemeldinger
sudo install -m 755 "$SRC/tft_screen.py" /usr/local/bin/tft_screen.py
for u in ki-amp.service oled-display.service camilladsp.service shairport-sync.service ki-usb-audio.service ki-squeezelite.service ki-aux1.service ki-aux2.service; do
  sudo install -m 644 "$SRC/$u" /etc/systemd/system/$u
done
# AirPlay-oppsettet: behold navnet og den unike AirPlay-ID-en (ellers het enheten «Pultforsterker» med ny ID en stund
# etter hver oppdatering, og shairport-sync startet på nytt flere ganger mens daemonen reparerte fila)
SPS_CONF=/etc/shairport-sync.conf
SPS_NAVN=$(sed -n 's/^[[:space:]]*name = "\(.*\)";.*/\1/p' "$SPS_CONF" 2>/dev/null | head -1 || true)
SPS_ID=$(grep -m1 -E '^[[:space:]]*airplay_device_id' "$SPS_CONF" 2>/dev/null || true)
sudo install -m 644 "$SRC/shairport-sync.conf" "$SPS_CONF"
if [ -n "$SPS_NAVN" ]; then SPS_NAVN_E=$(printf '%s' "$SPS_NAVN" | sed 's/[&|\\]/\\&/g'); sudo sed -i "s|^\([[:space:]]*name = \)\"[^\"]*\";|\1\"$SPS_NAVN_E\";|" "$SPS_CONF"; fi
if [ -n "$SPS_ID" ] && ! grep -q airplay_device_id "$SPS_CONF"; then
  SPS_ID_E=$(printf '%s' "$SPS_ID" | sed 's/[&|\\]/\\&/g'); sudo sed -i "0,/^[[:space:]]*name = /s|^\([[:space:]]*name = .*\)$|\1\n$SPS_ID_E|" "$SPS_CONF"
fi
PB_CARD=$(sudo grep -oP "^KI_AMP_DSP_PLAYBACK=(plug)?hw:\K[^,]+" /etc/ki-amp.env || echo sndrpihifiberry); sed "s/sndrpihifiberry/$PB_CARD/g" "$SRC/asound.conf" | sudo tee /etc/asound.conf >/dev/null   # per-kilde-nivåer (softvol)
sudo install -m 644 "$SRC/shairport-sync-dbus.conf" /etc/dbus-1/system.d/shairport-sync-dbus.conf
sudo systemctl reload dbus 2>/dev/null || true
# nye nøkler i ki-amp.env legges til uten å røre dine verdier
while IFS= read -r line; do
  k="${line%%=*}"; [[ "$line" =~ ^KI_AMP_[A-Z_]+= ]] || continue
  sudo grep -q "^$k=" /etc/ki-amp.env || echo "$line" | sudo tee -a /etc/ki-amp.env >/dev/null
done < "$SRC/ki-amp.env"
# Skjold Touch med bryter, LED-stripe eller ReSpeaker Lite (touch_pins.yaml): config.txt, overlay, rpi_ws281x og lyd
if sudo grep -qs "^KI_AMP_PRODUCT=touch" /etc/ki-amp.env; then
  bash "$SRC/tools/touch_hw_setup.sh" || echo "ADVARSEL: Touch-maskinvaren ble ikke satt opp (bash pi/tools/touch_hw_setup.sh)" >&2
fi

echo "== Shairport Sync med fjernkontroll (D-Bus)"
if ! shairport-sync -V 2>&1 | grep -qi dbus; then
  sudo apt-get -y install --no-install-recommends libglib2.0-dev >/dev/null
  B="$(mktemp -d)" && cd "$B" && git clone -q https://github.com/mikebrady/shairport-sync.git && cd shairport-sync
  autoreconf -fi >/dev/null 2>&1
  ./configure -q --sysconfdir=/etc --with-alsa --with-soxr --with-avahi --with-ssl=openssl \
    --with-airplay-2 --with-metadata --with-pipe --with-dbus-interface
  make -s -j"$(nproc)" && sudo make -s install
  sudo systemctl reload dbus || true
  cd "$SRC"
else
  echo "  allerede bygget med D-Bus"
fi

echo "== Bluetooth"
if [ "$IS_PI" = 1 ]; then bash "$SRC/ki-bluetooth-setup.sh"; else echo "  hoppes over (ikke Raspberry Pi)"; fi

echo "== Talemeldinger"
bash "$SRC/ki-voice-setup.sh"

echo "== Lyrion-radio (Squeezelite)"
bash "$SRC/ensure_lyrion.sh" || true   # S1: egen Lyrion-server når ingen finnes på nettet (Node/Touch/Core hoppes over)
command -v ffmpeg >/dev/null || sudo apt-get -y install --no-install-recommends ffmpeg >/dev/null   # /api/play announce, radioopptak
command -v mount.cifs >/dev/null && command -v smbclient >/dev/null || sudo apt-get -y install --no-install-recommends cifs-utils smbclient >/dev/null   # radioopptak til SMB/NAS
python3 -c "import paho.mqtt" 2>/dev/null || sudo apt-get -y install --no-install-recommends python3-paho-mqtt >/dev/null || true   # MQTT-bro
python3 -c "import pyhap" 2>/dev/null || sudo pip3 install --break-system-packages -q "HAP-python==4.9.2" >/dev/null 2>&1 || true   # Apple Hjem (HomeKit)
python3 -c "import bluezero" 2>/dev/null || sudo pip3 install --break-system-packages -q "bluezero==0.9.1" >/dev/null 2>&1 || true   # Wi-Fi-oppsett over Bluetooth (Improv)
python3 -c "import cryptography" 2>/dev/null || sudo apt-get install -y -q python3-cryptography >/dev/null 2>&1 || true   # Skjold Cloud (AES-GCM)
python3 -c "import cairosvg" 2>/dev/null || sudo apt-get install -y -q python3-cairosvg >/dev/null 2>&1 || true   # SVG-logoer → PNG for appene
python3 -c "import mutagen" 2>/dev/null || sudo apt-get install -y -q python3-mutagen >/dev/null 2>&1 || true   # Platesamling (FLAC-tagger)
bash "$SRC/ki-ytm-setup.sh"   # YouTube Music innebygd (ytmusicapi + yt-dlp + deno)
sudo mkdir -p /usr/local/share/skjold-matter && sudo cp -r "$SRC/matter/package.json" "$SRC/matter/package-lock.json" "$SRC/matter/index.js" "$SRC/matter/mapping.js" "$SRC/matter/skjold-matter.service" "$SRC/matter/install.sh" "$SRC/matter/uninstall.sh" /usr/local/share/skjold-matter/   # Matter-pluginen (installeres når den slås på)
[ -f /var/lib/ki-amp/matter.on ] && { sudo bash /usr/local/share/skjold-matter/install.sh || echo "ADVARSEL: Skjold Matter ble ikke oppdatert" >&2; }
command -v squeezelite >/dev/null || sudo apt-get -y install --no-install-recommends squeezelite >/dev/null
sudo systemctl disable --now squeezelite 2>/dev/null || true; sudo systemctl mask squeezelite 2>/dev/null || true   # Debians egen tjeneste – se install.sh
# raspotify-pakkens egen tjeneste: vi bruker bare librespot-fila (ki-spotify). Kjørte den også, fantes enheten to ganger
# i Spotify. Maskert, så en pakkeoppdatering ikke slår den på igjen.
if [ -f /lib/systemd/system/raspotify.service ] || [ -f /usr/lib/systemd/system/raspotify.service ]; then
  sudo systemctl disable --now raspotify 2>/dev/null || true; sudo systemctl mask raspotify 2>/dev/null || true
fi
sudo systemctl daemon-reload
sudo systemctl enable --now ki-squeezelite
# Kjernetjenestene skal starte ved oppstart. Hver for seg: én manglende enhet skal ikke stoppe de andre
# (på Proxmox/x86 ble enable kjørt før enhetsfilene fantes, så ki-amp og camilladsp startet ikke etter omstart).
sudo systemctl daemon-reload
for s in ki-amp camilladsp oled-display; do
  [ -f "/etc/systemd/system/$s.service" ] && { sudo systemctl enable "$s" >/dev/null 2>&1 || echo "ADVARSEL: kunne ikke slå på $s ved oppstart" >&2; }
done
# Hver for seg: en AirPlay- eller skjermtjeneste som ikke starter (f.eks. på PC/Proxmox) skal ikke rulle tilbake hele
# oppdateringen. ki-amp må starte – feiler den, feiler oppdateringen (og rulles tilbake).
for s in shairport-sync oled-display ki-squeezelite; do
  sudo systemctl restart "$s" || echo "ADVARSEL: $s startet ikke på nytt (journalctl -u $s)" >&2
done
sudo systemctl restart ki-amp
sleep 2
# bare visning, og med tidsfrist: sed leser hele utdataen, så en kommando som henger (bluetoothctl uten bluetoothd)
# ville stoppet oppdateringen. Skal aldri få oppdateringen til å «feile» og rulles tilbake.
timeout 60 bash "$SRC/ki-diag.sh" 2>/dev/null | sed -n '1,12p' || true
echo "Ferdig."

# skjold-ui: S1 rev F (960 × 320, designets tegnekode) og Skjold Radio (800 × 480, SKJOLD_UI_LAYOUT=radio) – cage + Chromium (pi/skjold_ui)
# (også når skjold-ui allerede er installert for hånd, så tjenestefila følger med oppdateringene)
if [ "$SKJERM" = 1 ]; then
  sudo bash "$(cd "$(dirname "$0")" && pwd)/install_skjold_ui.sh" "${SUDO_USER:-${USER:-root}}" || echo "ADVARSEL: skjold-ui ble ikke installert" >&2
fi

# Oppstartsskjerm med Skjold-logoen (Touch og enheter med skjold-ui-skjerm): ingen Linux-tekst ved oppstart og oppdatering
if grep -qsE "^(KI_AMP_PRODUCT=touch|KI_AMP_DISPLAY=bar958|KI_AMP_BOARD=s1f|SKJOLD_UI_LAYOUT=radio)" /etc/ki-amp.env || [ -f /etc/systemd/system/skjold-ui.service ]; then
  sudo bash "$SRC/install_splash.sh" || true
fi

# Kiosk-tjenestene (Touch) skal logge til journalen, ikke til skjermen, og ta over bildet fra oppstartsskjermen
if [ -f /etc/systemd/system/skjold-touch.service ] && ! grep -q '^StandardOutput=journal' /etc/systemd/system/skjold-touch.service; then
  sudo sed -i -e 's/^StandardInput=tty$/StandardInput=tty\nStandardOutput=journal\nStandardError=journal/' \
    -e 's/^After=systemd-user-sessions.service seatd.service ki-amp.service$/& plymouth-quit.service/' \
    -e "s|^ExecStart=/usr/bin/cage|ExecStartPre=-+/bin/sh -c 'command -v plymouth >/dev/null \&\& plymouth quit --retain-splash \|\| true'\nExecStart=/usr/bin/cage|" \
    /etc/systemd/system/skjold-touch.service
  sudo systemctl daemon-reload
fi

# Skjold Touch: timere fra Home Assistant Assist vises på skjermen (wyoming-satellite --timer-*-command)
if [ -f /etc/systemd/system/skjold-voice.service ] && ! grep -q 'timer-started-command' /etc/systemd/system/skjold-voice.service; then
  sudo install -m 755 "$SRC/skjold-voice-event" /usr/local/bin/skjold-voice-event
  sudo sed -i 's#--error-command "/usr/local/bin/skjold-voice-event error"#--error-command "/usr/local/bin/skjold-voice-event error" --timer-started-command "/usr/local/bin/skjold-voice-event timer-started" --timer-updated-command "/usr/local/bin/skjold-voice-event timer-updated" --timer-cancelled-command "/usr/local/bin/skjold-voice-event timer-cancelled" --timer-finished-command "/usr/local/bin/skjold-voice-event timer-finished"#' /etc/systemd/system/skjold-voice.service
  sudo systemctl daemon-reload && sudo systemctl try-restart skjold-voice || true
elif [ -f /usr/local/bin/skjold-voice-event ]; then
  sudo install -m 755 "$SRC/skjold-voice-event" /usr/local/bin/skjold-voice-event
fi
# Skjold Touch: slå på Pi-ens 3,5 mm (var av), så «Lydutgang» kan velge den. Gjelder etter neste omstart.
# Ikke med LED-stripe eller ReSpeaker Lite (touch_pins.yaml): analoglyden (PWM) ødelegger stripen, og
# touch_hw_setup.sh har satt dtparam=audio=off.
TOUCH_HW=$(bash "$SRC/tools/touch_hw_setup.sh" --sjekk 2>/dev/null || echo 0)
if [ "$TOUCH_HW" != 1 ] && grep -qs "^KI_AMP_PRODUCT=touch" /etc/ki-amp.env && [ -f /boot/firmware/config.txt ] && ! grep -qxF 'dtparam=audio=on' /boot/firmware/config.txt; then
  sudo sed -i 's/^#dtparam=audio=on$/dtparam=audio=on/' /boot/firmware/config.txt
  grep -qxF 'dtparam=audio=on' /boot/firmware/config.txt || echo 'dtparam=audio=on' | sudo tee -a /boot/firmware/config.txt >/dev/null
  sudo touch /var/run/reboot-required 2>/dev/null || true
fi
# Skjold Touch: usynlig musepeker i kiosken (uten å kjøre install_touch.sh på nytt, som ville nullstilt rotasjonen)
if grep -qs "^KI_AMP_PRODUCT=touch" /etc/ki-amp.env && [ -f /etc/systemd/system/skjold-touch.service ]; then
  TU="$(sed -n 's/^User=//p' /etc/systemd/system/skjold-touch.service | head -1)"; TH="$(getent passwd "$TU" | cut -d: -f6)"
  sudo python3 "$SRC/tools/blank_cursor.py" /usr/share/icons/skjold-blank >/dev/null || true
  [ -f /etc/udev/rules.d/90-skjold-no-cec-pointer.rules ] || { sudo bash "$SRC/tools/kiosk_hardening.sh" && sudo systemctl restart skjold-touch; } || true
  [ -n "$TH" ] && [ ! -e "$TH/.icons/default/cursors/default" ] && sudo -u "$TU" python3 "$SRC/tools/blank_cursor.py" "$TH/.icons/default" >/dev/null || true
  # XDG_RUNTIME_DIR pekte på /run/user/0 (%U = root i en systemtjeneste) – skal være brukerens egen
  if grep -q '^Environment=XDG_RUNTIME_DIR=/run/user/%U' /etc/systemd/system/skjold-touch.service && [ -n "$TU" ]; then
    sudo sed -i "s#^Environment=XDG_RUNTIME_DIR=/run/user/%U#Environment=XDG_RUNTIME_DIR=/run/user/$(id -u "$TU")#" /etc/systemd/system/skjold-touch.service
    sudo systemctl daemon-reload && sudo systemctl restart skjold-touch || true
  fi
  # Chromium-profillåsen har vertsnavnet: fjern den før start, ellers går kiosken i løkke etter navnebytte eller krasj
  if [ -f /usr/local/bin/skjold-touch-ui ] && ! grep -q 'Singleton' /usr/local/bin/skjold-touch-ui; then
    sudo sed -i "0,/^exec /s|^exec |rm -f $TH/.cache/skjold-touch/Singleton*\nexec |" /usr/local/bin/skjold-touch-ui
  fi
  # Ikke åpne en permanent feilside mens API-et starter eller henger.
  if [ -f /usr/local/bin/skjold-touch-ui ]; then
    sudo sed -i '/^for i in .*curl .*8765\/api\/status .*done$/c\until curl -fs --max-time 4 -o /dev/null http://127.0.0.1:8765/api/status; do sleep 1; done' /usr/local/bin/skjold-touch-ui
  fi
  # ingen Google Oversett-boks i kiosken (eldre installasjoner manglet --disable-translate)
  if [ -f /usr/local/bin/skjold-touch-ui ] && ! grep -q -- --disable-translate /usr/local/bin/skjold-touch-ui; then
    sudo sed -i 's/  --noerrdialogs --disable-infobars/  --disable-translate --lang=nb-NO \\\n  --noerrdialogs --disable-infobars/' /usr/local/bin/skjold-touch-ui
    sudo systemctl restart skjold-touch || true
  fi
  # mørkt nettleservindu før touch.html er tegnet (ingen hvit blink etter oppstartsskjermen); gjelder fra neste start
  if [ -f /usr/local/bin/skjold-touch-ui ] && ! grep -q -- --force-dark-mode /usr/local/bin/skjold-touch-ui; then
    sudo sed -i 's/  --noerrdialogs --disable-infobars/  --force-dark-mode --noerrdialogs --disable-infobars/' /usr/local/bin/skjold-touch-ui
  fi
  if ! grep -q WLR_NO_HARDWARE_CURSORS /etc/systemd/system/skjold-touch.service; then
    sudo sed -i 's/^Environment=XCURSOR_SIZE=1$/Environment=XCURSOR_THEME=skjold-blank\nEnvironment=XCURSOR_SIZE=1\nEnvironment=WLR_NO_HARDWARE_CURSORS=1/' /etc/systemd/system/skjold-touch.service
    sudo systemctl daemon-reload && sudo systemctl restart skjold-touch || true
  fi
fi

# Filer laget under oppdateringen (kjørt med sudo eller fra appen som root) tilbake til eieren av kildetreet,
# så «git pull» som vanlig bruker virker etterpå.
KILDE="$(cd "$SRC/.." && pwd)"
sudo chown -R "$(stat -c %U:%G "$KILDE")" "$KILDE" 2>/dev/null || true
