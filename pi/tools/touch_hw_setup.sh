#!/usr/bin/env bash
# BSD sed krever en egen tom endelse for å redigere uten sikkerhetskopi.
SED_I=(-i)
if [[ "$(uname -s)" == Darwin ]]; then SED_I=(-i ''); fi
# Skjold Touch: config.txt, overlay, rpi_ws281x og lyd for av/på-bryter, LED-stripe og ReSpeaker Lite.
# Leser pi/config/touch_pins.yaml (eller /etc/skjold/touch_pins.yaml) via skjold_touch_hw.py. Gjør ingenting uten
# «aktiv: true» i fila eller KI_AMP_TOUCH_GPIO=1 i /etc/ki-amp.env. Kjøres av install.sh og update.sh.
#   bash pi/tools/touch_hw_setup.sh            sett opp alt (idempotent)
#   bash pi/tools/touch_hw_setup.sh --sjekk    skriver 1 hvis stripe eller ReSpeaker er satt opp, ellers 0
# Testene bruker CFG=<fil> SUDO= TOUCH_HW_BARE_CONFIG=1 (bare config.txt, ingen systemendringer).
set -euo pipefail
HER="$(cd "$(dirname "$0")/.." && pwd)"
SUDO="${SUDO-sudo}"
CFG="${CFG:-/boot/firmware/config.txt}"; [ -f "$CFG" ] || [ ! -f /boot/config.txt ] || CFG=/boot/config.txt
ENVF="${KI_AMP_ENV_FILE:-/etc/ki-amp.env}"
# /etc/ki-amp.env er bare lesbar for root
TG="${KI_AMP_TOUCH_GPIO-$($SUDO sed -n 's/^KI_AMP_TOUCH_GPIO=//p' "$ENVF" 2>/dev/null | tail -n1)}"
INFO="$(KI_AMP_TOUCH_GPIO="$TG" python3 "$HER/skjold_touch_hw.py" sh 2>/dev/null || true)"
verdi() { printf '%s\n' "$INFO" | sed -n "s/^$1=//p" | head -n1; }
AKTIV="$(verdi AKTIV)"; STRIPE="$(verdi STRIPE)"; RESPEAKER="$(verdi RESPEAKER)"

if [ "${1:-}" = --sjekk ]; then
  if [ "$STRIPE" = 1 ] || [ "$RESPEAKER" = 1 ]; then echo 1; else echo 0; fi
  exit 0
fi
if [ "$AKTIV" != 1 ]; then
  echo "  Touch: ingen aktiv touch_pins.yaml (aktiv: true eller KI_AMP_TOUCH_GPIO=1) – hopper over"
  exit 0
fi
echo "  Touch: stripe=$STRIPE respeaker=$RESPEAKER (pinner fra $(verdi FIL))"
OMSTART=0

# ---------------------------------------------------------------- config.txt
if [ -f "$CFG" ] && { [ "$STRIPE" = 1 ] || [ "$RESPEAKER" = 1 ]; }; then
  FOR="$(md5sum "$CFG" | cut -d' ' -f1)"
  # Pi-ens analoge lyd (PWM) ødelegger signalet til stripen, og ReSpeaker trenger den ikke
  $SUDO sed "${SED_I[@]}" -E 's/^dtparam=audio=on$/dtparam=audio=off/' "$CFG"
  LINJER="dtparam=audio=off"
  if [ "$STRIPE" = 1 ]; then
    # stripen bruker SPI0 MOSI (GPIO 10). Fast kjerneklokke, ellers blir fargene feil når CPU-en skalerer
    $SUDO sed "${SED_I[@]}" -E '/^core_freq=/{/^core_freq=500$/!d; }; /^core_freq_min=/{/^core_freq_min=500$/!d; }' "$CFG"
    # spi0-0cs: SPI0 tar ikke GPIO 7 og 8 (CE1/CE0). Volumhjulet bruker dem, og stripen trenger bare MOSI.
    LINJER="$LINJER dtparam=spi=on dtoverlay=spi0-0cs core_freq=500 core_freq_min=500"
  fi
  if [ "$RESPEAKER" = 1 ]; then
    # ett lydkort på I²S: DAC-kortets overlay (PCM5122) av når ReSpeaker sitter på pinnene
    $SUDO sed "${SED_I[@]}" -E 's/^(dtoverlay=(hifiberry-[a-z0-9-]+|ki-pultamp-(i2s|dac)))$/#\1/' "$CFG"
    LINJER="$LINJER dtoverlay=ki-respeaker"
  fi
  MANGLER=""
  for l in $LINJER; do grep -qxF "$l" "$CFG" || MANGLER="$MANGLER $l"; done
  if [ -n "$MANGLER" ]; then
    MERKE="# Skjold Touch: LED-stripe og ReSpeaker Lite (pi/tools/touch_hw_setup.sh)"
    grep -qxF "$MERKE" "$CFG" || echo "$MERKE" | $SUDO tee -a "$CFG" >/dev/null
    for l in $MANGLER; do echo "$l" | $SUDO tee -a "$CFG" >/dev/null; done
  fi
  [ "$FOR" = "$(md5sum "$CFG" | cut -d' ' -f1)" ] || { OMSTART=1; echo "  Touch: config.txt endret"; }
fi

if [ "${TOUCH_HW_BARE_CONFIG:-0}" = 1 ]; then
  echo "OMSTART=$OMSTART"; exit 0
fi

# ---------------------------------------------------------------- ReSpeaker Lite: overlay, lydkort og mikrofon
if [ "$RESPEAKER" = 1 ]; then
  command -v dtc >/dev/null || $SUDO apt-get -y install --no-install-recommends device-tree-compiler >/dev/null || true
  OV_DIR=/boot/firmware/overlays; [ -d "$OV_DIR" ] || OV_DIR=/boot/overlays
  TMP="$(mktemp -d)"
  if dtc -@ -q -I dts -O dtb -o "$TMP/ki-respeaker.dtbo" "$HER/ki-respeaker.dts"; then
    if ! cmp -s "$TMP/ki-respeaker.dtbo" "$OV_DIR/ki-respeaker.dtbo"; then
      $SUDO install -m 644 "$TMP/ki-respeaker.dtbo" "$OV_DIR/" && OMSTART=1 && echo "  Touch: overlayet ki-respeaker er lagt i $OV_DIR"
    fi
  else
    echo "ADVARSEL: ki-respeaker.dts ble ikke bygget (dtc)" >&2
  fi
  rm -rf "$TMP"
  # CamillaDSP spiller til ReSpeaker (daemonen skriver CamillaDSP-oppsettet fra KI_AMP_DSP_PLAYBACK/FORMAT)
  # ak4554-kodeken i overlayet tar bare S16_LE for avspilling (CamillaDSP: «supported sample formats: [S16LE]»)
  if [ -f "$ENVF" ]; then
    $SUDO sed "${SED_I[@]}" -e '/^KI_AMP_DSP_PLAYBACK=/d' -e '/^SKJOLD_MIC_DEV=/d' "$ENVF"
    $SUDO grep -qE '^KI_AMP_DSP_FORMAT=S16LE$' "$ENVF" || { $SUDO sed "${SED_I[@]}" '/^KI_AMP_DSP_FORMAT=/d' "$ENVF"; echo "KI_AMP_DSP_FORMAT=S16LE" | $SUDO tee -a "$ENVF" >/dev/null; }
    printf 'KI_AMP_DSP_PLAYBACK=hw:respeaker\nSKJOLD_MIC_DEV=skjold_mic\n' | $SUDO tee -a "$ENVF" >/dev/null
  fi
  # /etc/asound.conf: kjeden går til ReSpeaker, og mikrofonen deles (dsnoop) mellom stemmeassistenten og daemonen
  { sed "s/sndrpihifiberry/respeaker/g" "$HER/asound.conf"
    cat <<'A'
# Mikrofonen på ReSpeaker Lite (S16_LE, 48 kHz, 2 like kanaler; vi tar venstre), delt mellom flere programmer. plug gjør om til det de ber om.
pcm.skjold_mic_snoop {
  type dsnoop
  ipc_key 2048
  ipc_perm 0666
  slave { pcm "hw:respeaker"; rate 48000; format S16_LE; channels 2 }
}
pcm.skjold_mic { type plug; slave.pcm "skjold_mic_snoop"; ttable.0.0 1 }
A
  } | $SUDO tee /etc/asound.conf >/dev/null
  # stemmeassistenten (skjold-voice, wyoming-satellite): mikrofon fra ReSpeaker, svar gjennom miksen (CamillaDSP eier kortet)
  SV=/etc/systemd/system/skjold-voice.service
  if [ -f "$SV" ] && ! grep -q 'arecord -D skjold_mic ' "$SV"; then
    $SUDO sed "${SED_I[@]}" -E -e 's#arecord -D [^ ]+ #arecord -D skjold_mic #' -e 's#aplay -D [^ ]+ #aplay -D default #' "$SV"
    $SUDO systemctl daemon-reload && $SUDO systemctl try-restart skjold-voice || true
    echo "  Touch: stemmeassistenten bruker ReSpeaker-mikrofonen (skjold_mic)"
  fi
fi

# ---------------------------------------------------------------- LED-stripe: rpi_ws281x for system-python (ki-amp kjører som root)
if [ "$STRIPE" = 1 ]; then
  python3 -c "import rpi_ws281x" 2>/dev/null || $SUDO pip3 install --break-system-packages -q "rpi_ws281x==5.0.0" >/dev/null 2>&1 \
    || echo "ADVARSEL: rpi_ws281x ble ikke installert – LED-stripen er av (sudo pip3 install --break-system-packages rpi_ws281x)" >&2
fi

if [ "$OMSTART" = 1 ]; then
  $SUDO touch /var/run/reboot-required 2>/dev/null || true
  echo "  Touch: start på nytt for å ta i bruk endringene (sudo reboot)"
fi
