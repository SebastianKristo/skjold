#!/usr/bin/env bash
# Lager ikonene til katalogen (butikk/ikoner/*.png, 192 x 192) fra merkene til hver app.
#
#   bash butikk/verktoy/lag-ikoner.sh
#
# Kildene leses med «git show HEAD:<sti>», så det virker også i en delvis utsjekk. Trenger ImageMagick.
# Kildene er app-ikonene med hvit bakgrunn (docs/produkter/logo/lag-hvite-ikoner.mjs), så katalogen viser de samme ikonene
# som telefonen.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
UT=butikk/ikoner
mkdir -p "$UT"
IM=$(command -v magick || command -v convert) || { echo "Trenger ImageMagick (magick eller convert)." >&2; exit 1; }

# ikon-navn  kilde (appikonet som PNG, helst 512 px eller større)
while read -r navn kilde; do
  [ -z "$navn" ] && continue
  git show "HEAD:$kilde" | "$IM" png:- -resize 192x192 -strip "PNG32:$UT/$navn.png"
  echo "$UT/$navn.png  ←  $kilde"
done <<'LISTE'
skjold        skjold/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png
musikk        musikk/app/assets/icon.png
media         media/apps/apple/Resources/Assets.xcassets/AppIcon.appiconset/icon-ios-1024.png
bilder        bilder/app/assets/icon.png
drive         drive/app/assets/icon.png
dokument      kontor/app/assets/dokument/icon.png
regneark      kontor/app/assets/regneark/icon.png
presentasjon  kontor/app/assets/presentasjon/icon.png
skriv         skriv/apps/mobile/assets/icon-only.png
notat         notat/assets/icon-only.png
bifrost       nettleser/merke/ikon-android-1024.png
pakker        pakker-android/assets/icon.png
finans        finans-app/icons/light.png
skjoldlab     lab/public/icons/app-icon-512.png
kalender      lab/apps/ios/Kalender/Resources/KalAssets.xcassets/AppIcon.appiconset/icon-1024.png
huske         lab/apps/ios/Huske/Resources/HuskeAssets.xcassets/AppIcon.appiconset/icon-1024.png
torget        butikk/merke/skjold-torget-app-ikon.png
hugin         hugin/android/app/src/main/res/drawable-nodpi/hugin.png
torden        torden/merke/skjold-torden-app-ikon.png
ikoner        ikoner/png/skjold_ikoner.png
LISTE
