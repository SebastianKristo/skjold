#!/usr/bin/env bash
# Sjekker at en .dmg har Skjold-vinduet: en bakgrunn (.background/ fra Tauri og electron-builder, .background.tiff fra
# dmgbuild) og Finder-oppsettet i .DS_Store.
#   sjekk-dmg.sh <fil.dmg> ...      (macOS; feiler hvis noe mangler)
set -euo pipefail
feil=0
for dmg in "$@"; do
  mnt="$(mktemp -d)"
  hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$mnt" "$dmg" >/dev/null
  bg="$(find "$mnt" -maxdepth 2 -type f -path "$mnt/.background*" 2>/dev/null | head -n1 || true)"
  if [ -n "$bg" ] && [ -s "$mnt/.DS_Store" ]; then
    echo "OK: $(basename "$dmg"): ${bg#"$mnt"/} ($(wc -c < "$bg" | tr -d ' ') byte) og .DS_Store ($(wc -c < "$mnt/.DS_Store" | tr -d ' ') byte)"
    ls -A "$mnt"
  else
    echo "::error::$(basename "$dmg") mangler bakgrunn eller .DS_Store (Skjold-vinduet)"
    ls -lA "$mnt"
    feil=1
  fi
  hdiutil detach "$mnt" >/dev/null || hdiutil detach -force "$mnt" >/dev/null || true
done
exit "$feil"
