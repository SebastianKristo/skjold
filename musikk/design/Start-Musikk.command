#!/bin/zsh
# Egen iPhone-app for design. Bruk et lokalt Release-bygg for iOS Simulator.
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/opt/node@22/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
id=no.kristo.skjold.musikk.studio
grunnlag="${1:-$PWD/.visning.ios/SkjoldKlang.app}"
[[ -f "$grunnlag/SkjoldKlang" ]] || { echo "Oppgi stien til SkjoldKlang.app fra Release-iphonesimulator."; exit 1; }
[[ "$(plutil -extract DTPlatformName raw "$grunnlag/Info.plist")" == iphonesimulator ]] || exit 1
[[ ! -e "$grunnlag/SkjoldKlang.debug.dylib" ]] || { echo "Velg Release i Xcode."; exit 1; }
tmp=$(mktemp -d "$PWD/.visning.pakke.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
app="$tmp/MusikkStudio.app"
mkdir "$app"
rsync -a --exclude='/Watch' --exclude='/PlugIns' --exclude='/_CodeSignature' --exclude='/ip.txt' --exclude='/main.jsbundle' --exclude='/assets' "$grunnlag/" "$app/"
node studio.cjs "$app"
plutil -replace CFBundleIdentifier -string "$id" "$app/Info.plist"
plutil -replace CFBundleDisplayName -string 'Musikk Studio' "$app/Info.plist"
plutil -remove CFBundleURLTypes "$app/Info.plist" 2>/dev/null || true
for f in "$app"/Frameworks/*.framework; do
  codesign --force --sign - --timestamp=none "$f"
done
codesign --force --sign - --timestamp=none "$app"
codesign --verify --deep "$app"
if [[ -n "${STUDIO_UT:-}" ]]; then
  [[ ! -e "$STUDIO_UT" && "$STUDIO_UT" == *.app ]] || exit 1
  mv "$app" "$STUDIO_UT"
  exit 0
fi
udid=$(xcrun simctl list devices available -j | node -e '
const d=Object.entries(JSON.parse(require("fs").readFileSync(0)).devices)
 .filter(([k])=>k.includes(".iOS-")).flatMap(([,v])=>v).filter(x=>x.name.startsWith("iPhone"));
const aktiv=d.find(x=>x.state==="Booted") || d[0];
if(!aktiv)throw Error("Ingen iPhone i Xcode.");
console.log(aktiv.udid);')
open -b com.apple.dt.Devices || open -a Simulator
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
xcrun simctl launch --terminate-running-process "$udid" "$id"
