#!/usr/bin/env bash
# Lager Chromium-utgaven av Skjold Bifrost for Mac av en ferdig Ungoogled Chromium. Ingenting kompileres.
#
#   ./lag.sh                       # siste Ungoogled Chromium for Mac (arm64), må kjøres på macOS
#   ./lag.sh --dmg FIL             # bruk en .dmg du har lastet ned selv
#
# Bygger på Ungoogled Chromium (github.com/ungoogled-software) og Chromium. Ikke laget eller støttet av Google.
# Det som legges på: navn og ikon, språkfilene sier «Skjold Bifrost», temaet (tema/), utvidelsen
# (nettleser/utvidelse, gjort om til Manifest V3 av utvidelse.py) og ferdige innstillinger (innstillinger.json).
# Resultatet: nettleser/ut/skjold-bifrost-chromium-mac.dmg og chromium-versjon-mac.txt.
# SKJOLD_VERSJON=1.4 ./lag.sh bygger inn versjonsnummeret. Uten: lokalt bygg (0.1).
set -euo pipefail

HER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UT="$HER/../ut"
ARB="$UT/arbeid-chromium"
NAVN="Skjold Bifrost"
ARK="${ARK:-arm64}"
DMG=""
while [ $# -gt 0 ]; do
  case "$1" in
    --dmg) DMG="$2"; shift 2 ;;
    *) echo "Ukjent valg: $1" >&2; exit 2 ;;
  esac
done
VERSJON="${SKJOLD_VERSJON:-0.1}"

si() { printf '\033[1;33m›\033[0m %s\n' "$*"; }
stopp() { printf 'Feil: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || stopp "Mac-utgaven må lages på macOS (hdiutil, plutil, iconutil, codesign)"
rm -rf "$ARB" && mkdir -p "$ARB/mnt" "$ARB/dmg" "$UT"

if [ -z "$DMG" ]; then
  si "Finner siste Ungoogled Chromium for Mac ($ARK)"
  auth=()
  [ -n "${GITHUB_TOKEN:-}" ] && auth=(-H "Authorization: Bearer $GITHUB_TOKEN")
  curl -fsSL ${auth[@]+"${auth[@]}"} -o "$ARB/utgivelse.json" \
    https://api.github.com/repos/ungoogled-software/ungoogled-chromium-macos/releases/latest
  jq -r '.assets[].name' "$ARB/utgivelse.json"
  url="$(jq -r --arg ark "$ARK" '[.assets[] | select(.name | test("_" + $ark + "[-_.].*\\.dmg$"))] | .[0].browser_download_url // empty' "$ARB/utgivelse.json")"
  [ -n "$url" ] || stopp "fant ingen .dmg for $ARK i siste utgivelse"
  DMG="$ARB/chromium.dmg"
  si "Laster ned $(basename "$url")"
  curl -fsSL -o "$DMG" "$url"
fi

si "Åpner .dmg"
hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$ARB/mnt" "$DMG" >/dev/null
kilde="$(find "$ARB/mnt" -maxdepth 1 -name '*.app' | head -n1)"
[ -n "$kilde" ] || { hdiutil detach "$ARB/mnt" >/dev/null; stopp "fant ingen .app i .dmg-en"; }
app="$ARB/dmg/$NAVN.app"
ditto "$kilde" "$app"
hdiutil detach "$ARB/mnt" >/dev/null

plist="$app/Contents/Info.plist"
CR_VERSJON="$(plutil -extract CFBundleShortVersionString raw "$plist")"
CR_PROGRAM="$(plutil -extract CFBundleExecutable raw "$plist")"
si "Chromium $CR_VERSJON ($CR_PROGRAM)"

si "Navn"
plutil -replace CFBundleName -string "$NAVN" "$plist"
plutil -replace CFBundleDisplayName -string "$NAVN" "$plist"
plutil -replace CFBundleIdentifier -string "no.kristo.skjold.bifrost" "$plist"
# Navnet i menylinjen og Finder står også i InfoPlist.strings for hvert språk.
while IFS= read -r -d '' f; do
  if plutil -convert xml1 "$f" 2>/dev/null; then
    sed -i '' "s/Chromium/$NAVN/g" "$f"
    plutil -convert binary1 "$f"
  fi
done < <(find "$app/Contents/Resources" -name InfoPlist.strings -print0)
# Menyene og innstillingene («Om Chromium», «Avslutt Chromium») henter navnet fra språkfilene.
find "$app/Contents/Frameworks" -path '*.lproj/locale.pak' -print0 | xargs -0 python3 "$HER/merk_pak.py"

si "Ikon"
ikonfil="$(plutil -extract CFBundleIconFile raw "$plist" 2>/dev/null || echo app.icns)"
case "$ikonfil" in *.icns) ;; *) ikonfil="$ikonfil.icns" ;; esac
sett="$ARB/skjold.iconset"
mkdir -p "$sett"
for s in 16 32 128 256 512; do
  sips -z "$s" "$s" "$HER/../merke/ikon-1024.png" --out "$sett/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$HER/../merke/ikon-1024.png" --out "$sett/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$sett" -o "$app/Contents/Resources/$ikonfil"
# Ikonet i Assets.car (CFBundleIconName) vinner ellers over .icns-filen.
plutil -remove CFBundleIconName "$plist" 2>/dev/null || true

si "Utvidelsen, temaet og innstillingene"
res="$app/Contents/Resources/skjold"
mkdir -p "$res"
python3 "$HER/utvidelse.py" "$res/utvidelse" "$VERSJON"
cp -R "$HER/tema" "$res/tema"
cp "$HER/innstillinger.json" "$res/innstillinger.json"

# Oppstarteren: egen datamappe (ikke den til Chromium), utvidelsen og temaet, ingen spørsmål ved første start.
cat > "$app/Contents/MacOS/skjold-bifrost" <<START
#!/bin/sh
HER="\$(cd "\$(dirname "\$0")" && pwd)"
RES="\$HER/../Resources/skjold"
DATA="\$HOME/Library/Application Support/Skjold Bifrost"
# Ferdige innstillinger første gang: bokmerkelinjen, hjem-knappen, Google med forslag, norsk.
if [ ! -f "\$DATA/Default/Preferences" ]; then
  mkdir -p "\$DATA/Default"
  cp "\$RES/innstillinger.json" "\$DATA/Default/Preferences"
fi
# Chromium skriver en hurtigbuffer («Cached Theme.pak») inn i temamappen. Den må ikke ligge i appen
# (det bryter signaturen), så temaet kopieres til datamappen ved hver start.
rm -rf "\$DATA/Skjold-tema"
cp -R "\$RES/tema" "\$DATA/Skjold-tema"
exec "\$HER/$CR_PROGRAM" --user-data-dir="\$DATA" \\
  --load-extension="\$RES/utvidelse,\$DATA/Skjold-tema" \\
  --disable-features=DisableLoadExtensionCommandLineSwitch \\
  --no-default-browser-check --no-first-run "\$@"
START
chmod +x "$app/Contents/MacOS/skjold-bifrost"
plutil -replace CFBundleExecutable -string "skjold-bifrost" "$plist"

si "Signerer (ad hoc)"
xattr -cr "$app"
codesign --force --deep -s - "$app"
codesign --verify --deep "$app"

arkiv="$UT/skjold-bifrost-chromium-mac.dmg"
si "Lager $(basename "$arkiv")"
rm -f "$arkiv"
# Med dmgbuild får .dmg-en Skjold-vinduet (docs/produkter/dmg/). Uten: en enkel .dmg, som før.
dmg="$HER/../../docs/produkter/dmg/lag-dmg.sh"
# LES MEG sier hva Bifrost bygger på (Ungoogled Chromium), og ligger i begge utgavene.
cat > "$ARB/dmg/LES MEG.txt" <<TEKST
$NAVN $VERSJON (Chromium-utgaven)

Dra $NAVN til Programmer. Første gang: høyreklikk på appen og velg Åpne.

Bygger på Ungoogled Chromium $CR_VERSJON og Chromium. Den er ikke laget eller støttet av Google.
TEKST
if bash "$dmg" --kan; then
  bash "$dmg" "$app" "$NAVN" "$HER/../merke/dmg-bakgrunn.tiff" "$arkiv" "$app/Contents/Resources/$ikonfil" "$ARB/dmg/LES MEG.txt"
else
  si "dmgbuild mangler (pipx install dmgbuild): lager en enkel .dmg uten Skjold-vinduet"
  ln -s /Applications "$ARB/dmg/Programmer"
  hdiutil create -volname "$NAVN" -srcfolder "$ARB/dmg" -ov -format UDZO "$arkiv" >/dev/null
fi
echo "$CR_VERSJON" > "$UT/chromium-versjon-mac.txt"
rm -rf "$ARB"
si "Ferdig: $arkiv"
