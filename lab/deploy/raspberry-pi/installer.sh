#!/usr/bin/env bash
# Søkeskjermen for Verksted på en Raspberry Pi 3 (eller nyere) med Raspberry Pi OS Lite (Bookworm eller nyere).
# Pi-en starter rett i søket i fullskjerm: Chromium i kiosk-modus inni cage (en Wayland-skjerm for én app), uten skrivebord.
# Pi-en er en tynn klient: databasen ligger på serveren, og ingenting lagres på Pi-en utenom innloggingen (cookien).
#
# Bruk (på Pi-en, som brukeren som skal eie skjermen):
#   sudo ./installer.sh http://192.168.1.10:3000          # serverens adresse på hjemmenettet
#   sudo ./installer.sh http://192.168.1.10:3000 lys      # lyst tema (standard er mørkt)
#   sudo ./installer.sh --fjern                            # slå av kiosken og gå tilbake til vanlig innlogging
# Kjøres på nytt for å bytte adresse. Se README.md.
set -euo pipefail

ENHET=verksted-sok
ENV_FIL=/etc/verksted-sok.env
TJENESTE=/etc/systemd/system/$ENHET.service

feil() { echo "Feil: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || feil "kjør med sudo"
BRUKER="${SUDO_USER:-}"
[ -n "$BRUKER" ] && [ "$BRUKER" != root ] || feil "kjør med sudo fra brukeren som skal eie skjermen (ikke som root)"

if [ "${1:-}" = "--fjern" ]; then
  systemctl disable --now "$ENHET" 2>/dev/null || true
  rm -f "$TJENESTE" "$ENV_FIL"
  systemctl daemon-reload
  systemctl enable --now getty@tty1 2>/dev/null || true
  echo "Kiosken er fjernet. Vanlig innlogging på skjermen er tilbake."
  exit 0
fi

SERVER="${1:-}"
[ -n "$SERVER" ] || feil "oppgi serverens adresse, f.eks.: sudo ./installer.sh http://192.168.1.10:3000"
SERVER="${SERVER%/}"
case "$SERVER" in http://*|https://*) ;; *) SERVER="http://$SERVER" ;; esac
TEMA="${2:-}"
URL="$SERVER/verksted/sok"
[ "$TEMA" = "lys" ] && URL="$URL?tema=lys"

echo "==> Pakker (cage og Chromium)"
apt-get update -qq
apt-get install -y -qq cage curl >/dev/null
if apt-cache show chromium >/dev/null 2>&1; then CHROMIUM_PAKKE=chromium; else CHROMIUM_PAKKE=chromium-browser; fi
apt-get install -y -qq "$CHROMIUM_PAKKE" >/dev/null
CHROMIUM="$(command -v chromium || command -v chromium-browser)" || feil "fant ikke Chromium etter installasjonen"

echo "==> Sjekker at serveren svarer på $SERVER"
if ! curl -fsS -o /dev/null --max-time 8 "$SERVER/login"; then
  echo "    Advarsel: fikk ikke svar fra $SERVER/login nå. Kiosken prøver igjen ved oppstart." >&2
fi

echo "==> Oppsett i $ENV_FIL"
cat >"$ENV_FIL" <<EOF
# Søkeskjermen for Verksted. Endre adressen her og kjør: sudo systemctl restart $ENHET
VERKSTED_URL=$URL
# Norsk tastatur i kiosken
XKB_DEFAULT_LAYOUT=no
EOF
chmod 644 "$ENV_FIL"

echo "==> Tjenesten $ENHET (cage + Chromium på skjerm 1, som $BRUKER)"
cat >"$TJENESTE" <<EOF
[Unit]
Description=Verksted: søkeskjerm (Chromium i kiosk-modus)
After=systemd-user-sessions.service network-online.target plymouth-quit-wait.service
Wants=network-online.target
Conflicts=getty@tty1.service
After=getty@tty1.service

[Service]
Type=simple
User=$BRUKER
PAMName=login
TTYPath=/dev/tty1
TTYReset=yes
TTYVHangup=yes
TTYVTDisallocate=yes
StandardInput=tty-fail
StandardOutput=journal
StandardError=journal
UtmpIdentifier=tty1
UtmpMode=user
EnvironmentFile=$ENV_FIL
# Profilen (og innloggingen) ligger i brukerens hjemmemappe og overlever omstart.
ExecStart=/usr/bin/cage -s -- $CHROMIUM --kiosk --ozone-platform=wayland --noerrdialogs --disable-infobars --no-first-run \\
  --disable-session-crashed-bubble --disable-features=Translate,MediaRouter --password-store=basic --overscroll-history-navigation=0 \\
  --check-for-update-interval=31536000 --disk-cache-size=33554432 \${VERKSTED_URL}
Restart=always
RestartSec=3

[Install]
WantedBy=graphical.target
EOF

# Skjermen skal ikke slukke av seg selv (konsollens skjermsparer)
CMDLINE=/boot/firmware/cmdline.txt; [ -f "$CMDLINE" ] || CMDLINE=/boot/cmdline.txt
if [ -f "$CMDLINE" ] && ! grep -q "consoleblank=0" "$CMDLINE"; then sed -i '1 s/$/ consoleblank=0/' "$CMDLINE"; fi

systemctl daemon-reload
systemctl disable getty@tty1 2>/dev/null || true
systemctl set-default graphical.target >/dev/null
systemctl enable "$ENHET" >/dev/null
systemctl restart "$ENHET"

echo
echo "Ferdig. Skjermen viser $URL."
echo "Første gang: logg inn med brukernavn og passord på skjermen. Pi-en huskes som pålitelig enhet på hjemmenettet."
echo "Logg:   journalctl -u $ENHET -f"
echo "Fjern:  sudo ./installer.sh --fjern"
