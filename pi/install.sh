#!/usr/bin/env bash
# Pultforsterker v2 – installasjon på Raspberry Pi OS Lite (64-bit, Bookworm+)
# Kjør som vanlig bruker:  bash install.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
sudo mkdir -p /usr/local/share/ki-amp && (cd "$SRC/.." && pwd) | sudo tee /usr/local/share/ki-amp/src >/dev/null
# KI_AMP_OUT=dac        : I2S-DAC / hovedkort (standard)
# KI_AMP_OUT=headphones : TEST uten hovedkort – lyd ut på Pi 4 sin 3,5 mm-kontakt (bcm2835 Headphones, 16 bit)
# KI_AMP_BOARD=main     : hovedkort rev B (PCM5102A + PCM1808 på I2S, lydkortet heter «pultamp», TFT/touch mulig)
# KI_AMP_DISPLAY=tft    : 2,8" SPI TFT (KI_AMP_TFT=ili9341|st7789v) med touch i stedet for OLED
# KI_AMP_BOARD=node     : Skjold Node (Pi 4/3B, lyd på 3,5 mm, OLED 128×32 på I²C eies av Skjold OS, potmeter via ADS1115). Gir alltid KI_AMP_OUT=headphones.
#                         Ingen S1-skjermprogram, USB-gadget eller AUX; vertsnavnet beholdes; config.txt-blokken legges inn av
#                         skjold/node/driver/installer_node.sh. KI_AMP_NAME=… = navn i AirPlay/Spotify/Bluetooth/Lyrion.
# KI_AMP_BOARD=kit      : Skjold Kit – ferdige moduler: GY-PCM5102 (I2S) + TPA3116D2-modul, relé på GPIO 27 (jumper H), DAC XSMT på GPIO 26,
#                         AUX 1/2 fra to USB-lydkort (Behringer UCA202). Ingen knapper/skjerm – appen/HA styrer alt.
# KI_AMP_CORE=1        : Skjold Core – ren Raspberry Pi uten kasse, knapper eller skjerm (som node, men uten GPIO)
# KI_AMP_SPOTIFY=0      : uten Spotify Connect (librespot)
# KI_AMP_PLEX=1         : med Plex-spiller (Plexamp headless, krever Plex Pass) – se pi/install_plex.sh. KI_PLEX_PLAYER=caldera = Caldera Music
# KI_AMP_SKJOLD_OS=0    : S1 (main) beholder det gamle skjermprogrammet i stedet for Skjold OS (skjold/os)
# KI_AMP_BOARD=touch    : Skjold Touch – Pi 4 + 7″ DSI-berøringsskjerm (800 × 480) + PCM5122 DAC HAT (RCA + 3,5 mm).
#                         KI_AMP_TOUCH_GPIO=1: i stedet ReSpeaker Lite på I²S, av/på-bryter, volumhjul og LED-stripe
#                         (pi/config/touch_pins.yaml, oppsett i pi/tools/touch_hw_setup.sh).
#                         Som Node uten GPIO (KI_AMP_NODE_GPIO=0), men lyd på DAC-en og skjermen er touch-UI-et i kiosk
#                         (pi/install_touch.sh). Ikke gjettet: KI_TOUCH_DAC_OVERLAY (standard hifiberry-dacplus-std) og
#                         KI_TOUCH_DSI_OVERLAY (tom = Pi OS finner skjermen selv med display_auto_detect=1).
BOARD_SEL="${KI_AMP_BOARD:-}"
# Touch lagres som KI_AMP_BOARD=node + KI_AMP_PRODUCT=touch: kjøres installasjonen igjen med det (f.eks. fra ki-amp.env),
# er det fortsatt en Touch – ellers ble DAC-en slått av og lyden sendt til Pi-ens 3,5 mm-utgang
{ [ "$BOARD_SEL" = node ] || [ -z "$BOARD_SEL" ]; } && grep -qs '^KI_AMP_PRODUCT=touch' /etc/ki-amp.env && [ "${KI_AMP_CORE:-0}" != 1 ] && BOARD_SEL=touch
[ "$BOARD_SEL" = node ] && KI_AMP_OUT=headphones
TOUCH=0; [ "$BOARD_SEL" = touch ] && TOUCH=1 && KI_AMP_OUT=dac
# KI_AMP_BOARD=s1f      : Skjold S1 rev F – som Kit (PCM5102 + TPA3116 bak relé, 2 × UCA202) + knapper/volumhjul/LED (pi/config/s1f_pins.yaml),
#                         USB-gadget for PC 1/2 og 4,58″ HDMI-skjerm. SPI er AV (GPIO 9–11 er volumhjulet).
S1F=0; [ "$BOARD_SEL" = s1f ] && S1F=1 && BOARD_SEL=kit
OUT="${KI_AMP_OUT:-dac}"; SPOTIFY="${KI_AMP_SPOTIFY:-1}"; NAME_SEL="${KI_AMP_NAME:-}"; SKJOLD_OS="${KI_AMP_SKJOLD_OS:-1}"; DISPLAY_SEL="${KI_AMP_DISPLAY:-oled}"; TFT_SEL="${KI_AMP_TFT:-ili9341}"
CORE="${KI_AMP_CORE:-0}"; [ "$CORE" = 1 ] && BOARD_SEL=node && KI_AMP_OUT=headphones && OUT=headphones && PB_CORE_NAME="Skjold Core"
[ "$BOARD_SEL" = node ] && [ -z "$NAME_SEL" ] && NAME_SEL="${PB_CORE_NAME:-Skjold Node}"   # Node: standardnavn i AirPlay/Spotify/Blåtann
[ "$TOUCH" = 1 ] && [ -z "$NAME_SEL" ] && NAME_SEL="Skjold Touch"
if [ "$OUT" = headphones ]; then PB_CARD=Headphones; PB_DEV="plughw:Headphones"; PB_FMT=S16LE
elif [ "$BOARD_SEL" = main ]; then PB_CARD=pultamp; PB_DEV="hw:pultamp"; PB_FMT=S32LE
else PB_CARD=sndrpihifiberry; PB_DEV="hw:sndrpihifiberry"; PB_FMT=S32LE; fi

echo "== 1/9  Oppdaterer systemet"
# En installasjon som ble avbrutt (strøm, omstart midt i apt) etterlater dpkg halvferdig – da feiler alt med
# «dpkg was interrupted». Rydd opp først, så installasjonen ved første oppstart kommer seg videre av seg selv.
sudo DEBIAN_FRONTEND=noninteractive dpkg --configure -a || true
sudo DEBIAN_FRONTEND=noninteractive apt-get -y -f install || true
sudo apt-get update && sudo apt-get -y full-upgrade
sudo timedatectl set-timezone Europe/Oslo 2>/dev/null || true

echo "== 2/9  config.txt: I2S-DAC, I2C, USB-gadget (dwc2), serial console av"
CFG=/boot/firmware/config.txt; [ -f "$CFG" ] || CFG=/boot/config.txt
if [ "$BOARD_SEL" = node ]; then
  # Node (OLED-utgave): dtparam=i2c/spi/audio + gpio=… kommer fra skjold/node/config/config.txt.node (installer_node.sh).
  # Ingen dwc2/spi0-1cs her – SPI skal være AV (GPIO7 = SPI0 CE1 er knappen ▶▶). OLED + ADS1115 ligger på I²C1 (GPIO2/3).
  sudo sed -i 's/^dtoverlay=hifiberry-dac/#dtoverlay=hifiberry-dac/' "$CFG"
  sudo sed -i -E '/^dtparam=spi=on$/d; /^dtoverlay=spi0-1cs/d' "$CFG"
  grep -qxF 'dtparam=audio=on' "$CFG" || echo 'dtparam=audio=on' | sudo tee -a "$CFG"
  grep -qxF 'dtparam=i2c_arm=on' "$CFG" || echo 'dtparam=i2c_arm=on' | sudo tee -a "$CFG"
  if [ "$CORE" != 1 ] && command -v raspi-config >/dev/null 2>&1; then sudo raspi-config nonint do_i2c 0 || true; fi
  # daemonen (system-python) leser potmeteret via ADS1115 med smbus2
  sudo apt-get -y install --no-install-recommends python3-smbus2 i2c-tools >/dev/null || true
  LINES='enable_uart=0'
elif [ "$TOUCH" = 1 ]; then
  # Skjold Touch: PCM5122 (I²S + I²C) og Pi-ens 3,5 mm, ingen USB-gadget/SPI. Skjermen (DSI) finner Pi OS selv.
  # Pi-ens 3,5 mm står på også: «Lydutgang» på Touch kan velge den, og Auto bruker den når DAC-kortet mangler
  # Med LED-stripe eller ReSpeaker Lite (touch_pins.yaml, aktiv) setter tools/touch_hw_setup.sh opp lyd og SPI i steg 9:
  # da ingen analoglyd (ødelegger stripen), SPI på og ingen DAC-overlay (ReSpeaker sitter på I²S-pinnene)
  TOUCH_HW=$(bash "$SRC/tools/touch_hw_setup.sh" --sjekk 2>/dev/null || echo 0)
  sudo sed -i 's/^dtoverlay=hifiberry-dac$/#dtoverlay=hifiberry-dac/' "$CFG"
  if [ "$TOUCH_HW" != 1 ]; then
    sudo sed -i 's/^#dtparam=audio=on/dtparam=audio=on/' "$CFG"
    grep -qxF 'dtparam=audio=on' "$CFG" || echo 'dtparam=audio=on' | sudo tee -a "$CFG"
    sudo sed -i -E '/^dtparam=spi=on$/d; /^dtoverlay=spi0-1cs/d' "$CFG"
  fi
  grep -qE '^display_auto_detect=1' "$CFG" || echo 'display_auto_detect=1' | sudo tee -a "$CFG"
  grep -qE '^dtoverlay=vc4-kms-v3d' "$CFG" || echo 'dtoverlay=vc4-kms-v3d' | sudo tee -a "$CFG"
  LINES="dtparam=i2c_arm=on enable_uart=0${KI_TOUCH_DSI_OVERLAY:+ dtoverlay=$KI_TOUCH_DSI_OVERLAY}"
  [ "$TOUCH_HW" = 1 ] || LINES="dtoverlay=${KI_TOUCH_DAC_OVERLAY:-hifiberry-dacplus-std} $LINES"
elif [ "$S1F" = 1 ]; then
  sudo sed -i 's/^dtparam=audio=on/#dtparam=audio=on/' "$CFG"
  sudo sed -i -E '/^dtparam=spi=on$/d; /^dtoverlay=spi0-1cs/d' "$CFG"   # GPIO 9/10/11 = volumhjulet
  sudo sed -i -E 's/^dtparam=i2c_arm=on$/#dtparam=i2c_arm=on/' "$CFG"      # GPIO 2/3 = USB-knappen og av/på-lyset
  # Reléet til forsterkeren holdes lavt (av) fra fastvaren starter, så høyttalerne ikke lager lyder mens Pi-en starter
  PF=/etc/skjold/s1f_pins.yaml; [ -f "$PF" ] || PF="$SRC/config/s1f_pins.yaml"
  RELAY=$(sed -n 's/^relay: *\([0-9][0-9]*\).*/\1/p' "$PF" | head -n1); RELAY=${RELAY:-27}
  sudo sed -i -E '/^# skjold-rele/{N;d}' "$CFG"   # config.txt tåler ikke kommentar på samme linje
  # høytrigget relé (relay_active_high: true): pinnen lav. Lavtrigget (false): pinnen slippes (modulen trekker IN opp = av)
  if grep -qE '^relay_active_high: *false' "$PF"; then RMODE=ip,pn; else RMODE=op,dl; fi
  printf '# skjold-rele (holdes av under oppstart)\ngpio=%s=%s\n' "$RELAY" "$RMODE" | sudo tee -a "$CFG" >/dev/null
  LINES='dtoverlay=hifiberry-dac dtoverlay=dwc2,dr_mode=peripheral enable_uart=0 hdmi_force_hotplug:0=1'
elif [ "$OUT" = headphones ]; then
  grep -qxF 'dtparam=audio=on' "$CFG" || echo 'dtparam=audio=on' | sudo tee -a "$CFG"
  sudo sed -i 's/^dtoverlay=hifiberry-dac/#dtoverlay=hifiberry-dac/' "$CFG"
  LINES='dtparam=i2c_arm=on dtoverlay=spi0-1cs,no_miso dtoverlay=dwc2,dr_mode=peripheral enable_uart=0'
elif [ "$BOARD_SEL" = main ]; then
  sudo sed -i 's/^dtparam=audio=on/#dtparam=audio=on/; s/^dtoverlay=hifiberry-dac$/#dtoverlay=hifiberry-dac/; s/^dtoverlay=spi0-1cs,no_miso$/#dtoverlay=spi0-1cs,no_miso/' "$CFG"
  sudo apt-get -y install --no-install-recommends device-tree-compiler >/dev/null
  # KI_AMP_I2S=dac: frittstående PCM5102-modul uten PCM1808 – Pi-en lager I2S-klokka selv (ki-pultamp-dac)
  OV=ki-pultamp-i2s; [ "${KI_AMP_I2S:-}" = dac ] && OV=ki-pultamp-dac
  sudo sed -i '/^dtoverlay=ki-pultamp-i2s$/d; /^dtoverlay=ki-pultamp-dac$/d' "$CFG"
  dtc -@ -I dts -O dtb -o /tmp/$OV.dtbo "$SRC/$OV.dts" && sudo install -m 644 /tmp/$OV.dtbo /boot/firmware/overlays/
  LINES="dtoverlay=$OV dtparam=i2c_arm=on dtparam=spi=on dtoverlay=dwc2,dr_mode=peripheral enable_uart=0"
  if [ "$DISPLAY_SEL" = tft ]; then   # TFT på SPI0 CE0 (DC 5, RST 6), touch på CE1 (IRQ 17)
    sudo sed -i '/^dtoverlay=fbtft,/d; /^dtoverlay=ads7846,/d' "$CFG"
    echo "dtoverlay=fbtft,spi0-0,$TFT_SEL,dc_pin=5,reset_pin=6,rotate=90,speed=32000000" | sudo tee -a "$CFG"
    echo "dtoverlay=ads7846,cs=1,penirq=17,penirq_pull=2,speed=50000,keep_vref_on=1,swapxy=1,xmin=200,xmax=3900,ymin=200,ymax=3900,pmax=255,xohms=150" | sudo tee -a "$CFG"
  fi
else
  sudo sed -i 's/^dtparam=audio=on/#dtparam=audio=on/' "$CFG"
  LINES='dtoverlay=hifiberry-dac dtparam=i2c_arm=on dtoverlay=spi0-1cs,no_miso dtoverlay=dwc2,dr_mode=peripheral enable_uart=0'
fi
[ "$BOARD_SEL" = node ] || sudo sed -i 's/^dtoverlay=spi0-1cs$/dtoverlay=spi0-1cs,no_miso/' "$CFG"   # GPIO 9 (MISO) brukes til BT-LED på hovedkortet
for line in $LINES; do
  # bare dwc2 respekteres hvis den er kommentert ut for hånd – Pi OS leverer «#dtparam=i2c_arm=on» som standard
  case "$line" in dtoverlay=dwc2*) grep -qxF "#$line" "$CFG" && { echo "  hopper over $line (kommentert ut for hånd)"; continue; } ;; esac
  grep -qxF "$line" "$CFG" || echo "$line" | sudo tee -a "$CFG"
done
sudo sed -i 's/ console=serial0,115200//' /boot/firmware/cmdline.txt 2>/dev/null || true
# /etc/modules leses ikke lenger på Debian 13 – bruk modules-load.d
if [ "$BOARD_SEL" = node ] || [ "$TOUCH" = 1 ]; then printf 'i2c-dev\n'; else printf 'dwc2\ni2c-dev\n'; fi | sudo tee /etc/modules-load.d/ki-amp.conf >/dev/null
[ "$S1F" = 1 ] || sudo raspi-config nonint do_i2c 0 2>/dev/null || true   # /dev/i2c-1 for OLED (ikke S1 rev F: GPIO 2/3 er knapp og lys)
sudo modprobe i2c-dev 2>/dev/null || true
sudo raspi-config nonint do_serial_hw 1 2>/dev/null || true   # frigjør GPIO 14/15 til X9C

echo "== 3/9  Pakker"
sudo apt-get -y install --no-install-recommends \
  build-essential git autoconf automake libtool pkg-config \
  libpopt-dev libconfig-dev libasound2-dev avahi-daemon libavahi-client-dev \
  libssl-dev libsoxr-dev libplist-dev libsodium-dev libavutil-dev libavcodec-dev \
  libavformat-dev uuid-dev libgcrypt-dev xxd alsa-utils libplist-utils libglib2.0-dev \
  bluez bluez-alsa-utils python3-dbus \
  python3-pip python3-pil python3-smbus python3-smbus2 python3-evdev python3-numpy i2c-tools python3-aiohttp python3-zeroconf python3-gpiozero python3-websocket python3-spidev python3-paho-mqtt curl gnupg unzip ffmpeg cifs-utils smbclient

echo "== 4/9  ALSA dmix → loopback → CamillaDSP (loudness + digitalt volum) → DAC"
sed "s/sndrpihifiberry/$PB_CARD/g" "$SRC/asound.conf" | sudo tee /etc/asound.conf >/dev/null
echo snd-aloop | sudo tee /etc/modules-load.d/aloop.conf >/dev/null
echo 'options snd-aloop index=5 pcm_substreams=1' | sudo tee /etc/modprobe.d/aloop.conf >/dev/null
sudo modprobe snd-aloop index=5 pcm_substreams=1 || true
CDSP_VER=v2.0.3
cd /tmp && rm -f camilladsp.tar.gz && curl -L -o camilladsp.tar.gz \
  "https://github.com/HEnquist/camilladsp/releases/download/${CDSP_VER}/camilladsp-linux-aarch64.tar.gz"
sudo tar -xzf camilladsp.tar.gz -C /usr/local/bin camilladsp && sudo chmod 755 /usr/local/bin/camilladsp
sudo mkdir -p /etc/camilladsp
sed -e "s#hw:sndrpihifiberry#$PB_DEV#" -e "/playback:/s/S32LE/$PB_FMT/" "$SRC/camilladsp.yml" | sudo tee /etc/camilladsp/config.yml >/dev/null
sudo install -m 644 "$SRC/camilladsp.service" /etc/systemd/system/camilladsp.service
sudo systemctl daemon-reload && sudo systemctl enable --now camilladsp

echo "== 5/9  NQPTP + Shairport Sync (AirPlay 2)"
B="$(mktemp -d)" && cd "$B" && git clone https://github.com/mikebrady/nqptp.git
cd nqptp && autoreconf -fi && ./configure --with-systemd-startup && make -j"$(nproc)" && sudo make install
sudo systemctl enable --now nqptp
B="$(mktemp -d)" && cd "$B" && git clone https://github.com/mikebrady/shairport-sync.git
cd shairport-sync && autoreconf -fi
./configure --sysconfdir=/etc --with-alsa --with-soxr --with-avahi --with-ssl=openssl \
            --with-airplay-2 --with-metadata --with-pipe --with-dbus-interface
make -j"$(nproc)" && sudo make install
sudo install -m 644 "$SRC/shairport-sync.conf" /etc/shairport-sync.conf
[ -n "$NAME_SEL" ] && sudo sed -i "s/^\(\s*name = \)\"[^\"]*\";/\1\"${NAME_SEL//[\"\/]/}\";/" /etc/shairport-sync.conf
sudo install -m 644 "$SRC/shairport-sync-dbus.conf" /etc/dbus-1/system.d/shairport-sync-dbus.conf
sudo systemctl reload dbus 2>/dev/null || true
sudo systemctl reload dbus 2>/dev/null || true   # D-Bus-policy fra make install
id shairport-sync >/dev/null 2>&1 || sudo useradd -r -M -g audio -s /usr/sbin/nologin shairport-sync
sudo install -m 644 "$SRC/shairport-sync.service" /etc/systemd/system/shairport-sync.service   # 5.x legger ikke inn unit selv
sudo systemctl daemon-reload && sudo systemctl enable --now shairport-sync

echo "== 6/9  Bluetooth A2DP-mottak (bluealsa + parring uten PIN)"
OLDHOST=$(hostname)
# Behold vertsnavnet hvis det er valgt (Skjold Flasher, Node, eller satt for hånd) – bare standardnavnet byttes til pultamp
if [ "$BOARD_SEL" != node ] && { [ "$OLDHOST" = raspberrypi ] || [ -z "$OLDHOST" ]; }; then
sudo hostnamectl set-hostname pultamp 2>/dev/null || true
# /etc/hosts må kjenne det nye navnet, ellers klager sudo «unable to resolve host»
if grep -q "^127.0.1.1" /etc/hosts; then
  sudo sed -i "s/^127.0.1.1.*/127.0.1.1\tpultamp/" /etc/hosts 2>/dev/null
else
  echo -e "127.0.1.1\tpultamp" | sudo tee -a /etc/hosts >/dev/null 2>&1
fi
fi
KI_AMP_NAME="$NAME_SEL" bash "$SRC/ki-bluetooth-setup.sh"

echo "== 6b    Lyrion-radio (Squeezelite)"
sudo apt-get -y install --no-install-recommends squeezelite >/dev/null
# Debians egen squeezelite-tjeneste (spiller «<vertsnavn>» på standardutgangen) må aldri kjøre ved siden av ki-squeezelite:
# den holder lydkanalen opptatt og dukker opp som en ekstra spiller i Lyrion. disable alene stopper ikke SysV-skriptet ved
# oppstart, så den maskeres også.
sudo systemctl disable --now squeezelite 2>/dev/null || true; sudo systemctl mask squeezelite 2>/dev/null || true
sudo install -m 755 "$SRC/ki-squeezelite-start" /usr/local/bin/ki-squeezelite-start
sudo install -m 644 "$SRC/ki-squeezelite.service" /etc/systemd/system/ki-squeezelite.service
sudo systemctl daemon-reload && sudo systemctl enable --now ki-squeezelite

echo "== 6c    Spotify Connect (librespot fra raspotify-pakken)"
if [ "$SPOTIFY" = 1 ]; then
  # dtcooper/raspotify: apt-repo med ferdigbygd librespot for armhf/arm64. Vi bruker bare binærfila – egen tjeneste
  # (ki-spotify) så lyden går samme vei som de andre kildene (ALSA «spotify» → dmix → loopback → CamillaDSP).
  sudo install -d -m 755 /usr/share/keyrings
  # alt i betingelsen: er nøkkelserveren nede, skal bare Spotify hoppes over – ikke hele installasjonen (set -e)
  if curl -fsSL https://dtcooper.github.io/raspotify/key.asc | sudo gpg --dearmor --yes -o /usr/share/keyrings/raspotify-archive-keyrings.gpg \
     && echo 'deb [signed-by=/usr/share/keyrings/raspotify-archive-keyrings.gpg] https://dtcooper.github.io/raspotify raspotify main' \
        | sudo tee /etc/apt/sources.list.d/raspotify.list >/dev/null \
     && sudo apt-get update && sudo apt-get -y install --no-install-recommends raspotify; then
    sudo systemctl disable --now raspotify 2>/dev/null || true; sudo systemctl mask raspotify 2>/dev/null || true   # pakkens egen tjeneste – vi bruker ki-spotify
    sudo install -m 755 "$SRC/ki-spotify-event" /usr/local/bin/ki-spotify-event
    sudo install -m 644 "$SRC/ki-spotify.service" /etc/systemd/system/ki-spotify.service
    sudo mkdir -p /var/cache/ki-spotify
    sudo systemctl daemon-reload && sudo systemctl enable --now ki-spotify
  else
    echo "ADVARSEL: raspotify/librespot kunne ikke installeres – Spotify Connect er av"; SPOTIFY=0
  fi
fi

echo "== Talemeldinger"
bash "$SRC/ki-voice-setup.sh"
sudo mkdir -p /usr/local/share/ki-amp/sounds && sudo install -m 644 "$SRC"/sounds/*.wav /usr/local/share/ki-amp/sounds/   # ferdiginnspilte talemeldinger

echo "== 7/9  USB-lyd (Pi-en blir et USB-lydkort for PC-en via USB-C bak)"
if [ "$BOARD_SEL" = node ]; then echo "  Node: hopper over USB-gadget og AUX"; else
sudo install -m 755 "$SRC/ki-usb-gadget.sh" /usr/local/bin/ki-usb-gadget.sh
sudo install -m 644 "$SRC/ki-usb-audio.service" /etc/systemd/system/ki-usb-audio.service
sudo install -m 644 "$SRC/ki-aux1.service" "$SRC/ki-aux2.service" /etc/systemd/system/
if [ "$BOARD_SEL" = main ]; then sudo systemctl enable ki-aux1 ki-aux2; fi   # AUX 1 (I2S-ADC) og AUX 2 (USB-kodek) bare på hovedkortet
if [ "$BOARD_SEL" = kit ]; then
  # Kit: AUX 1 og AUX 2 fra hvert sitt USB-lydkort (UCA202/PCM2902 heter «CODEC» og «CODEC_1» i ALSA).
  # Bytter de plass, endre KI_AMP_AUX1_DEV/KI_AMP_AUX2_DEV i /etc/ki-amp.env (f.eks. plughw:CODEC_1) og kjør bash pi/install.sh på nytt.
  A1=$(sudo sed -n 's/^KI_AMP_AUX1_DEV=//p' /etc/ki-amp.env 2>/dev/null | tail -n1)
  A2=$(sudo sed -n 's/^KI_AMP_AUX2_DEV=//p' /etc/ki-amp.env 2>/dev/null | tail -n1)
  if [ "$S1F" = 1 ]; then   # S1 rev F: faste navn fra udev (port → UCA_AUX1/2), UCA202 #1 er også hodetelefonutgangen
    bash "$SRC/tools/s1f_uca202_udev.sh" || echo "  UCA202: koble til begge og kjør sudo bash pi/tools/s1f_uca202_udev.sh"
    A1=${A1:-plughw:UCA_AUX1}; A2=${A2:-plughw:UCA_AUX2}
  fi
  A1=${A1:-plughw:CODEC}; A2=${A2:-plughw:CODEC_1}
  for n in 1 2; do
    D=$([ $n = 1 ] && echo "$A1" || echo "$A2")
    sudo mkdir -p /etc/systemd/system/ki-aux$n.service.d
    printf '[Unit]\nDescription=Skjold Kit – AUX %s (USB-lydkort %s) -> miks\n[Service]\nExecStart=\nExecStart=/usr/bin/alsaloop -C %s -P aux%s -r 48000 -f S16_LE -c 2 -t 50000 -S 0\n' "$n" "$D" "$D" "$n" \
      | sudo tee /etc/systemd/system/ki-aux$n.service.d/kit.conf >/dev/null
  done
  sudo systemctl daemon-reload; sudo systemctl enable ki-aux1 ki-aux2
  [ "$S1F" = 1 ] && sudo systemctl enable ki-usb-audio   # S1 rev F: PC 1/PC 2 via USB-gadget + UGREEN-switch
else
sudo systemctl enable ki-usb-audio   # Kit: USB-C er strøminngangen – ingen USB-gadget
fi
fi

echo "== 8/9  OLED (SSD1309 2,42\")"
if [ "$BOARD_SEL" = node ]; then
  # Node: ingen OLED, men oled_display.py kjører som metadata-tjeneste (KI_AMP_DISPLAY=none): AirPlay-/Blåtann-metadata,
  # albumbilde og AirPlay-klientnavn → /run/pultamp_status.json → daemonen → Skjold OS.
  echo "  Node: bare metadata-tjenesten (skjermen styres av Skjold OS / installer_node.sh)"
  sudo install -m 755 "$SRC/oled_display.py" /usr/local/bin/oled_display.py
  sudo install -m 644 "$SRC/oled-display.service" /etc/systemd/system/oled-display.service
else
sudo pip3 install --break-system-packages luma.oled
sudo install -m 755 "$SRC/oled_display.py" /usr/local/bin/oled_display.py
sudo install -m 644 "$SRC/oled_small.py" "$SRC/tft_screen.py" /usr/local/bin/
sudo install -m 644 "$SRC/oled-display.service" /etc/systemd/system/oled-display.service
fi

echo "== 9/9  KI-daemon (knapper, relé, volum, LED, HTTP-API, mDNS)"
sudo install -m 755 "$SRC/ki_amp_daemon.py" /usr/local/bin/ki_amp_daemon.py
sudo install -m 644 "$SRC/skjold_homekit.py" "$SRC/skjold_rec.py" "$SRC/skjold_roomeq.py" "$SRC/skjold_intercom.py" "$SRC/skjold_recognize.py" "$SRC/skjold_doorbell.py" "$SRC/skjold_routines.py" "$SRC/skjold_safeupdate.py" "$SRC/skjold_logos.py" "$SRC/skjold_homelayout.py" "$SRC/skjold_ma.py" "$SRC/skjold_nrk.py" "$SRC/skjold_cloud.py" "$SRC/skjold_programs.py" "$SRC/skjold_speakerprofiles.py" /usr/local/bin/   # Apple Hjem (HomeKit)
sudo install -m 644 "$SRC/skjold_xtc.py" "$SRC/skjold_spatial.py" "$SRC/skjold_placement.py" /usr/local/bin/ && sudo install -d /usr/local/bin/skjold_sync && sudo install -m 644 "$SRC"/skjold_sync/*.py /usr/local/bin/skjold_sync/   # romlig stereo, synkron multiroom, trådløs sub
sudo install -m 644 "$SRC/skjold_extras.py" /usr/local/bin/   # Roon, Plexamp, backup, automatisk standby, Skjold Wrapped
sudo install -m 644 "$SRC/skjold_smartradio.py" "$SRC/skjold_home_extras.py" "$SRC/skjold_pluginstore.py" "$SRC/skjold_health.py" "$SRC/skjold_libtag.py" "$SRC/skjold_ask.py" "$SRC/skjold_podsum.py" "$SRC/skjold_vinyl.py" /usr/local/bin/   # smart radio, helse, lydtagger, «Spill noe til …», podkastsammendrag
sudo install -m 644 "$SRC/skjold_nfc.py" "$SRC/skjold_hjul.py" "$SRC/skjold_hylle.py" "$SRC/skjold_rost.py" "$SRC/skjold_medialib.py" "$SRC/skjold_duck.py" "$SRC/skjold_security.py" "$SRC/skjold_quiz.py" "$SRC/skjold_abs.py" "$SRC/skjold_qhist.py" "$SRC/skjold_bassmgmt.py" "$SRC/skjold_airplay.py" "$SRC/skjold_ytm.py" "$SRC/skjold_touch.py" "$SRC/skjold_setupnet.py" "$SRC/skjold_ha.py" /usr/local/bin/   # Skjold Kassett (NFC) og Skjold Hjul (fjernkontroll)
sudo install -m 644 "$SRC"/skjold_*.py /usr/local/bin/   # alle Skjold-modulene, så en ny modul aldri glemmes (skjold_esphome manglet og stoppet ki-amp)

# Intercom, låtgjenkjenning (fpcalc/Chromaprint), dørklokke, rutiner og trygg oppdatering (helsesjekk + tilbakerulling)
command -v fpcalc >/dev/null || sudo apt-get -y install --no-install-recommends libchromaprint-tools >/dev/null 2>&1 || true
sudo install -m 644 "$SRC/skjold-healthcheck.service" /etc/systemd/system/skjold-healthcheck.service
sudo mkdir -p /var/lib/skjold/rollback && sudo systemctl daemon-reload && sudo systemctl enable skjold-healthcheck.service >/dev/null 2>&1 || true
sudo mkdir -p /usr/local/share/ki-amp/logos/nrk /var/lib/ki-amp/logos && sudo install -m 644 "$SRC"/logos/nrk/*.svg "$SRC"/logos/nrk/*.png /usr/local/share/ki-amp/logos/nrk/   # innebygde NRK-logoer for /api/logo
sudo install -m 644 "$SRC/skjold_s1f.py" /usr/local/bin/skjold_s1f.py   # Skjold S1 rev F: knapper, LED, nattmodus
sudo mkdir -p /usr/local/share/ki-amp && sudo install -m 644 "$SRC/config/s1f_pins.yaml" /usr/local/share/ki-amp/s1f_pins.yaml
sudo install -m 644 "$SRC/config/touch_pins.yaml" /usr/local/share/ki-amp/touch_pins.yaml   # Skjold Touch: bryter, volumhjul, LED-stripe, ReSpeaker
sudo pip3 install --break-system-packages -q "HAP-python==4.9.2" >/dev/null 2>&1 || echo "HAP-python ble ikke installert – Apple Hjem er av"
python3 -c "import bluezero" 2>/dev/null || sudo pip3 install --break-system-packages -q "bluezero==0.9.1" >/dev/null 2>&1 || true   # Wi-Fi-oppsett over Bluetooth (Improv)
python3 -c "import cryptography" 2>/dev/null || sudo apt-get install -y -q python3-cryptography >/dev/null 2>&1 || true   # Skjold Cloud (AES-GCM)
python3 -c "import mutagen" 2>/dev/null || sudo apt-get install -y -q python3-mutagen >/dev/null 2>&1 || true   # Platesamling (FLAC-tagger)
bash "$SRC/ki-ytm-setup.sh"   # YouTube Music innebygd (ytmusicapi + yt-dlp + deno)
sudo mkdir -p /usr/local/share/skjold-matter && sudo cp -r "$SRC/matter/package.json" "$SRC/matter/package-lock.json" "$SRC/matter/index.js" "$SRC/matter/mapping.js" "$SRC/matter/skjold-matter.service" "$SRC/matter/install.sh" "$SRC/matter/uninstall.sh" /usr/local/share/skjold-matter/   # Matter-pluginen (installeres når den slås på)
[ -f /var/lib/ki-amp/matter.on ] && { sudo bash /usr/local/share/skjold-matter/install.sh || echo "ADVARSEL: Skjold Matter ble ikke oppdatert" >&2; }
bash "$SRC/install_webapp.sh"   # web-app: lokal dist > siste skjold-web-*.zip > pi/webapp
sudo install -m 644 "$SRC/ki-amp.service" /etc/systemd/system/ki-amp.service
[ -f /etc/ki-amp.env ] || sudo install -m 600 "$SRC/ki-amp.env" /etc/ki-amp.env
if [ "$TOUCH" = 1 ]; then   # Touch: Node-oppførsel (digitalt volum) uten GPIO, lyd på DAC-en, produkt «touch»
  sudo sed -i -e "s#^KI_AMP_DSP_PLAYBACK=.*#KI_AMP_DSP_PLAYBACK=$PB_DEV#" -e '/^KI_AMP_DSP_FORMAT=/d' -e 's/^KI_AMP_BOARD=.*/KI_AMP_BOARD=node/' \
    -e '/^KI_AMP_NODE_GPIO=/d' -e '/^KI_AMP_PRODUCT=/d' -e '/^KI_AMP_DISPLAY=/d' /etc/ki-amp.env
  printf 'KI_AMP_DSP_FORMAT=%s\nKI_AMP_NODE_GPIO=0\nKI_AMP_PRODUCT=touch\nKI_AMP_DISPLAY=none\n' "$PB_FMT" | sudo tee -a /etc/ki-amp.env >/dev/null
  # KI_AMP_TOUCH_GPIO=1: bryter, lys, volumhjul, LED-stripe og ReSpeaker Lite fra touch_pins.yaml
  if [ -n "${KI_AMP_TOUCH_GPIO:-}" ]; then sudo sed -i '/^KI_AMP_TOUCH_GPIO=/d' /etc/ki-amp.env; echo "KI_AMP_TOUCH_GPIO=$KI_AMP_TOUCH_GPIO" | sudo tee -a /etc/ki-amp.env >/dev/null; fi
  bash "$SRC/tools/touch_hw_setup.sh" || echo "ADVARSEL: Touch-maskinvaren ble ikke satt opp (bash pi/tools/touch_hw_setup.sh)" >&2
elif [ "$BOARD_SEL" = node ]; then
  sudo sed -i -e "s#^KI_AMP_DSP_PLAYBACK=.*#KI_AMP_DSP_PLAYBACK=$PB_DEV#" -e '/^KI_AMP_DSP_FORMAT=/d' -e 's/^KI_AMP_BOARD=.*/KI_AMP_BOARD=node/' /etc/ki-amp.env
  echo "KI_AMP_DSP_FORMAT=$PB_FMT" | sudo tee -a /etc/ki-amp.env >/dev/null
elif [ "$OUT" = headphones ]; then
  sudo sed -i -e "s#^KI_AMP_DSP_PLAYBACK=.*#KI_AMP_DSP_PLAYBACK=$PB_DEV#" -e '/^KI_AMP_DSP_FORMAT=/d' /etc/ki-amp.env
  echo "KI_AMP_DSP_FORMAT=$PB_FMT" | sudo tee -a /etc/ki-amp.env >/dev/null
  sudo sed -i 's/^KI_AMP_BOARD=.*/KI_AMP_BOARD=test/' /etc/ki-amp.env      # testbenk-pinner (knapper/LED rett på Pi-en)
elif [ "$BOARD_SEL" = kit ]; then
  sudo sed -i -e "s#^KI_AMP_DSP_PLAYBACK=.*#KI_AMP_DSP_PLAYBACK=$PB_DEV#" -e 's/^KI_AMP_BOARD=.*/KI_AMP_BOARD=kit/' -e 's/^KI_AMP_LEVELS=.*/KI_AMP_LEVELS=1/' -e '/^KI_AMP_DISPLAY=/d' -e '/^RELAY_ACTIVE_LOW=/d' /etc/ki-amp.env
  grep -q '^KI_AMP_LEVELS=' /etc/ki-amp.env || echo "KI_AMP_LEVELS=1" | sudo tee -a /etc/ki-amp.env >/dev/null
  printf 'KI_AMP_DISPLAY=none\nRELAY_ACTIVE_LOW=0\n' | sudo tee -a /etc/ki-amp.env >/dev/null   # ingen skjerm (bare metadata), relé i H-modus
  if [ "$S1F" = 1 ]; then   # skjermen (960 × 320 HDMI) tegnes av skjold-ui, ikke oled_display
    # Skjold OS (skjermen til hovedkortet rev B) hører ikke hjemme på rev F: den drar med seg ki-amp og står i veien
    systemctl list-unit-files skjold-os.service >/dev/null 2>&1 && { sudo systemctl disable --now skjold-os 2>/dev/null; sudo systemctl mask skjold-os 2>/dev/null; } || true
    sudo sed -i 's/^KI_AMP_BOARD=.*/KI_AMP_BOARD=s1f/; /^KI_AMP_PRODUCT=/d' /etc/ki-amp.env
    echo "KI_AMP_PRODUCT=s1" | sudo tee -a /etc/ki-amp.env >/dev/null
    grep -q '^KI_AMP_HP_DEV=' /etc/ki-amp.env || echo "KI_AMP_HP_DEV=plughw:UCA_AUX1" | sudo tee -a /etc/ki-amp.env >/dev/null
  fi
elif [ "$BOARD_SEL" = main ]; then
  sudo sed -i -e "s#^KI_AMP_DSP_PLAYBACK=.*#KI_AMP_DSP_PLAYBACK=$PB_DEV#" -e 's/^KI_AMP_BOARD=.*/KI_AMP_BOARD=main/' -e "s/^KI_AMP_DISPLAY=.*/KI_AMP_DISPLAY=$DISPLAY_SEL/" -e "s/^KI_AMP_TFT=.*/KI_AMP_TFT=$TFT_SEL/" -e 's/^KI_AMP_LEVELS=.*/KI_AMP_LEVELS=1/' /etc/ki-amp.env
  echo "== TESTMODUS: lyd ut på 3,5 mm-kontakten. Sett volum på jacken: amixer -c Headphones sset PCM 100%"
fi
[ "$CORE" = 1 ] || bash "$SRC/ensure_lyrion.sh"   # S1: egen Lyrion-server når ingen finnes på nettet
sudo sed -i '/^KI_AMP_SPOTIFY=/d' /etc/ki-amp.env && echo "KI_AMP_SPOTIFY=$SPOTIFY" | sudo tee -a /etc/ki-amp.env >/dev/null
if [ -n "$NAME_SEL" ]; then sudo sed -i '/^KI_AMP_NAME=/d' /etc/ki-amp.env && echo "KI_AMP_NAME=$NAME_SEL" | sudo tee -a /etc/ki-amp.env >/dev/null; fi
# KI_AMP_MONO=1 (Skjold Radio, ett element): CamillaDSP summerer L+R. KI_AMP_MONO=0 slår det av igjen.
if [ -n "${KI_AMP_MONO:-}" ]; then sudo sed -i '/^KI_AMP_MONO=/d' /etc/ki-amp.env && echo "KI_AMP_MONO=$KI_AMP_MONO" | sudo tee -a /etc/ki-amp.env >/dev/null; fi
sudo systemctl daemon-reload
OS_INST="$SRC/../skjold/os/install.sh"
if [ "$TOUCH" = 1 ]; then
  # Skjold Touch: skjermen er touch-UI-et (web-appens touch.html) i cage + Chromium på 7″-skjermen
  echo "== Skjold Touch: kiosk på berøringsskjermen"
  sudo systemctl enable --now oled-display ki-amp   # oled-display = bare metadata (ingen skjerm her)
  sudo bash "$SRC/install_touch.sh" "${SUDO_USER:-${KI_TOUCH_USER:-$USER}}" || echo "ADVARSEL: touch-skjermen ble ikke installert – kjør sudo bash pi/install_touch.sh" >&2
elif [ "$BOARD_SEL" = node ]; then
  sudo sed -i '/^KI_AMP_DISPLAY=/d' /etc/ki-amp.env && echo "KI_AMP_DISPLAY=none" | sudo tee -a /etc/ki-amp.env >/dev/null
  sudo sed -i '/^KI_AMP_NODE_GPIO=/d' /etc/ki-amp.env
  [ "$CORE" = 1 ] && echo "KI_AMP_NODE_GPIO=0" | sudo tee -a /etc/ki-amp.env >/dev/null   # Core: ingen knapper/LED
  # Skjold OS på Node: SSD1306 128×32 (luma.oled + smbus2 i /opt/skjold/venv installeres av skjold/node/driver/installer_node.sh)
  [ "$CORE" = 1 ] || printf '# Skrevet av pi/install.sh\nSKJOLD_OS_ARGS=--layout node-oled32\n' | sudo tee /etc/default/skjold-os >/dev/null
  sudo systemctl enable --now oled-display ki-amp   # oled-display = bare metadata (ingen skjerm)
  # Node med skjerm: oppstartsskjerm/LED-jag (skjold-early) og «Slått av – trygt å trekke ut» (skjold-shutdown)
  EARLY_INST="$SRC/../skjold/node/early/install_early.sh"
  if [ "$CORE" != 1 ] && [ -f "$EARLY_INST" ]; then sudo bash "$EARLY_INST" || echo "ADVARSEL: skjold-early ble ikke installert" >&2; fi
  # oppdater Skjold OS hvis den allerede er installert (første gang: skjold/node/driver/installer_node.sh)
  if [ "$CORE" != 1 ] && [ -d /opt/skjold/os ] && [ -f "$OS_INST" ]; then sudo bash "$OS_INST" || echo "ADVARSEL: Skjold OS ble ikke oppdatert" >&2; fi
elif [ "$BOARD_SEL" = main ] && [ "$SKJOLD_OS" = 1 ] && [ -f "$OS_INST" ]; then
  # S1: Skjold OS tegner skjermen (OLED 128×64 eller TFT 320×240 via fbtft); oled_display.py blir bare metadata-tjeneste
  echo "== Skjold OS (S1, layout s1-$DISPLAY_SEL)"
  sudo sed -i '/^KI_AMP_DISPLAY=/d' /etc/ki-amp.env && echo "KI_AMP_DISPLAY=none" | sudo tee -a /etc/ki-amp.env >/dev/null
  printf '# Skrevet av pi/install.sh\nSKJOLD_OS_ARGS=--layout s1-%s\n' "$DISPLAY_SEL" | sudo tee /etc/default/skjold-os >/dev/null
  sudo systemctl enable --now oled-display ki-amp
  sudo bash "$OS_INST" || echo "ADVARSEL: Skjold OS ble ikke installert – sett KI_AMP_DISPLAY=$DISPLAY_SEL i /etc/ki-amp.env for den gamle skjermen" >&2
else
  sudo systemctl enable --now oled-display ki-amp
fi

if [ "${KI_AMP_PLEX:-0}" = 1 ]; then
  echo "== Plex-spiller"
  KI_AMP_NAME="$NAME_SEL" bash "$SRC/install_plex.sh" || echo "ADVARSEL: Plex-spilleren ble ikke installert – prøv igjen med bash pi/install_plex.sh" >&2
fi

echo
echo "Ferdig – start på nytt (sudo reboot)."
echo "  AirPlay: «Pultforsterker» på iPhone/Mac   Bluetooth: hold AIRPLAY 2 s, så parr fra telefonen"
echo "  USB: koble PC til USB-C bak – «UAC2 Gadget» dukker opp som lydenhet"
echo "  API: http://$(hostname -I | awk '{print $1}'):8765/api/status"

# skjold-ui: S1 rev F (960 × 320, designets tegnekode) og Skjold Radio (800 × 480, SKJOLD_UI_LAYOUT=radio) – cage + Chromium (pi/skjold_ui)
if [ "${KI_AMP_DISPLAY:-}" = bar958 ] || [ "${KI_AMP_BOARD:-}" = s1f ] || [ "${SKJOLD_UI_LAYOUT:-}" = radio ] || grep -qsE "^(KI_AMP_DISPLAY=bar958|KI_AMP_BOARD=s1f|SKJOLD_UI_LAYOUT=radio)" /etc/ki-amp.env; then
  sudo bash "$SRC/install_skjold_ui.sh" "${SUDO_USER:-$USER}" || echo "ADVARSEL: skjold-ui ble ikke installert" >&2
fi
