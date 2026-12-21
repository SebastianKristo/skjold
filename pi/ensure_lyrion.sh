#!/usr/bin/env bash
# BSD sed krever en egen tom endelse for å redigere uten sikkerhetskopi.
SED_I=(-i)
if [[ "$(uname -s)" == Darwin ]]; then SED_I=(-i ''); fi
# Skjold S1: sørg for at det finnes en Lyrion Music Server (radio, YouTube Music og biblioteker går via Lyrion).
# Kalles av install.sh og update.sh. På Pi 4/5 installeres Lyrion alltid (også Touch/Node) som reserve når
# hovedserveren ikke svarer. Ellers gjøres ingenting når
#   - enheten er Node, Touch eller testbenk (de bruker en server på nettet),
#   - KI_AMP_LYRION=0 eller KI_AMP_LMS_SERVER peker på en annen maskin i /etc/ki-amp.env,
#   - en annen Lyrion-server svarer på nettet (da brukes den, så rom kan grupperes på samme server).
# Ellers installeres Lyrion her (pi/install_lyrion.sh) og KI_AMP_LMS_SERVER=127.0.0.1 settes.
# Skjold Core på PC/Proxmox (pi/install_x86.sh, KI_AMP_PLATFORM=x86) har KI_AMP_BOARD=node, men sin egen Lyrion:
# den behandles som S1.
set -uo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
ENV="${KI_AMP_ENV_FILE:-/etc/ki-amp.env}"   # kan overstyres i testene
val() { sudo sed -n "s/^$1=//p" "$ENV" 2>/dev/null | tail -1; }
BOARD="${KI_AMP_BOARD:-$(val KI_AMP_BOARD)}"; PRODUCT="$(val KI_AMP_PRODUCT)"
# Core er ingen Node her: ellers ble Lyrion-serveren som install_x86.sh installerte, slått av ved hver oppdatering
[ "$PRODUCT" = core ] && [ "$(val KI_AMP_PLATFORM)" = x86 ] && BOARD=core
[ "$BOARD" = test ] && { echo "  Lyrion: ikke på testbenken"; exit 0; }
[ "${KI_AMP_LYRION:-$(val KI_AMP_LYRION)}" = 0 ] && { echo "  Lyrion: slått av (KI_AMP_LYRION=0)"; exit 0; }
LMS="$(val KI_AMP_LMS_SERVER)"
# Finnes det allerede en Lyrion-server på nettet? (Lyrions UDP-oppdagelse, port 3483) Skriver adressen, eller ingenting.
annen_server() {
  [ -n "${KI_AMP_TEST_ANNEN+x}" ] && { printf '%s' "$KI_AMP_TEST_ANNEN"; return; }   # testene
  python3 - <<'PY'
import socket
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1); s.settimeout(3)
try:
    s.sendto(b"eIPAD\0NAME\0JSON\0", ("255.255.255.255", 3483)); print(s.recvfrom(1024)[1][0])
except OSError:
    pass
PY
}
# Pi 4/5 (nok minne): installer Lyrion her også som reserve. Når hovedserveren (KI_AMP_LMS_SERVER) ikke svarer,
# bytter daemonen og Squeezelite til den innebygde, og tilbake når hovedserveren er der igjen.
PI45=0; grep -qE "Raspberry Pi (4|5|Compute Module (4|5))" /proc/device-tree/model 2>/dev/null && PI45=1
# bare med nok minne (≥ 3 GB): Lyrion bruker ~300 MB, og Touch/Node trenger resten til Chromium og YouTube Music (yt-dlp)
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo 2>/dev/null || echo 0)
[ "${MEM_MB:-0}" -ge 2900 ] || PI45=0
# KI_AMP_LYRION_RESERVE=1 i /etc/ki-amp.env: behold/installer reserveserveren også med mindre minne (f.eks. Touch med 2 GB),
# =0: aldri reserveserver her.
RES="${KI_AMP_LYRION_RESERVE:-$(val KI_AMP_LYRION_RESERVE)}"
[ "$RES" = 1 ] && grep -qE "Raspberry Pi (4|5|Compute Module (4|5))" /proc/device-tree/model 2>/dev/null && PI45=1
[ "$RES" = 0 ] && PI45=0
if [ "$PI45" = 1 ] && ! dpkg -s lyrionmusicserver >/dev/null 2>&1; then
  echo "  Pi 4/5: installerer Lyrion Music Server som reserve (innebygd)"
  sudo bash "$SRC/install_lyrion.sh" || echo "ADVARSEL: Lyrion ble ikke installert – prøv: sudo bash pi/install_lyrion.sh" >&2
fi
if [ "$PI45" = 1 ] && dpkg -s lyrionmusicserver >/dev/null 2>&1 && ! systemctl is-enabled lyrionmusicserver >/dev/null 2>&1; then
  sudo systemctl enable --now lyrionmusicserver >/dev/null 2>&1 && echo "  Lyrion: reserveserveren er slått på"
fi
# Reserve-Lyrion som ble installert på en Pi med lite minne (før grensa over): slå den av på Touch/Node, som bruker S1
if [ "$PI45" = 0 ] && { [ "$PRODUCT" = touch ] || [ "$BOARD" = node ]; } && systemctl is-enabled lyrionmusicserver >/dev/null 2>&1; then
  sudo systemctl disable --now lyrionmusicserver >/dev/null 2>&1 && echo "  Lyrion: reserveserveren er slått av (for lite minne, ${MEM_MB} MB)"
fi
case "$BOARD" in node) echo "  Lyrion: Node bruker en server på nettet"; exit 0 ;; esac
# Touch med reserveserver og uten fast server: finn S1 selv (auto), og bruk den innebygde når S1 ikke svarer
if [ "$PRODUCT" = touch ] && [ "$PI45" = 1 ] && [ -z "$LMS" ] && [ -f "$ENV" ]; then
  sudo sed "${SED_I[@]}" '/^KI_AMP_LMS_SERVER=/d' "$ENV" && echo "KI_AMP_LMS_SERVER=auto" | sudo tee -a "$ENV" >/dev/null
  LMS=auto; echo "  Lyrion: Touch finner Lyrion på S1 selv (auto), med den innebygde som reserve"
fi
[ "$PRODUCT" = touch ] && { echo "  Lyrion: Touch bruker en server på nettet${LMS:+ ($LMS)}"; exit 0; }
case "$LMS" in ""|127.0.0.1|localhost|auto) ;; *) echo "  Lyrion: bruker $LMS"; exit 0 ;; esac
if dpkg -s lyrionmusicserver >/dev/null 2>&1; then
  echo "  Lyrion Music Server er installert"
  # Core: eldre oppdateringer slo av serveren (Core ble tatt for en Node). Slå den på igjen – men bare når ingen annen
  # Lyrion-server svarer: bruker Core allerede en server på nettet (f.eks. S1, der Squeezeboxene er koblet til), skal den
  # fortsette med den, ellers forsvinner de spillerne fra appen. Egen server: KI_AMP_LMS_SERVER=127.0.0.1 i /etc/ki-amp.env.
  if [ "$BOARD" = core ] && ! systemctl is-enabled lyrionmusicserver >/dev/null 2>&1; then
    if [ -z "$LMS" ] && ANNEN="$(annen_server)" && [ -n "$ANNEN" ]; then
      echo "  Lyrion: bruker serveren på $ANNEN (den innebygde står av; KI_AMP_LMS_SERVER=127.0.0.1 for å bruke den)"
      exit 0
    fi
    sudo systemctl enable --now lyrionmusicserver >/dev/null 2>&1 && echo "  Lyrion: serveren er slått på igjen"
  fi
else
  ANNEN="$(annen_server)"
  if [ -n "$ANNEN" ]; then echo "  Lyrion: bruker serveren på $ANNEN"; exit 0; fi
  echo "  ingen Lyrion-server på nettet – installerer Lyrion Music Server her"
  sudo bash "$SRC/install_lyrion.sh" || { echo "ADVARSEL: Lyrion ble ikke installert – prøv: sudo bash pi/install_lyrion.sh" >&2; exit 0; }
fi
if [ -z "$LMS" ] && [ -f "$ENV" ]; then
  sudo sed "${SED_I[@]}" '/^KI_AMP_LMS_SERVER=/d' "$ENV" && echo "KI_AMP_LMS_SERVER=127.0.0.1" | sudo tee -a "$ENV" >/dev/null
  sudo systemctl try-restart ki-amp 2>/dev/null || true
fi
exit 0
