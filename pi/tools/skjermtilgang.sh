#!/usr/bin/env bash
# Kjøres som root. Test samme arbeidsmappe og program som skjold-ui.service.
set -euo pipefail
bruker="${1:?Mangler skjermbruker}"
rot="$(cd "$(dirname "$0")/../.." && pwd -P)"

kan_starte() {
  runuser -u "$bruker" -- /bin/sh -c 'cd "$1/pi" && test -r skjold_ui/__main__.py' sh "$rot" 2>/dev/null
}

if kan_starte; then exit 0; fi

# Overgangen fra pult-forsterker bruker mkdtemp (root, 0700). Gi bare passering
# til skjermbrukeren. Oppdatereren gjenoppretter eier og gruppe med chown -R.
if [[ "$rot" =~ ^/opt/skjold/skjold-src-[a-z0-9_]{8}$ ]] &&
   [ -f "$rot/pi/skjold-kilde" ] && [ "$(stat -c '%u:%a' "$rot")" = 0:700 ]; then
  if ! command -v setfacl >/dev/null; then
    apt-get install -y -qq --no-install-recommends acl
  fi
  setfacl -m "u:$(id -u "$bruker"):--x" "$rot"
  if kan_starte; then exit 0; fi
fi
echo "Skjold-skjermen kan ikke åpne $rot/pi/skjold_ui/__main__.py som $bruker. Beholder gjeldende tjeneste." >&2
exit 1
