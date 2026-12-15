#!/usr/bin/env bash
# Lager et Xcode-arkiv (.xcarchive) av en ferdig Mac-app som ikke er bygget med Xcode (Tauri, Electron).
# Da kan `xcodebuild -exportArchive` signere den med Apples skybaserte sertifikat og laste den opp til TestFlight,
# akkurat som for Xcode-appene. Ingen egne sertifikater trengs, bare API-nøkkelen (ASC_KEY_*).
#
#   bash scripts/testflight/mac-arkiv.sh <App.app> <bundle-id> <versjon> <bygg> <type> <ut.xcarchive>
#
#   type = tauri | electron (Electron trenger flere rettigheter, og hjelpeprogrammene arver sandkassen).
#
# Appen får samme bundle-ID som iPhone/iPad-appen (universelt kjøp: én app i App Store Connect, med plattformen macOS
# i tillegg). Mac App Store krever sandkasse, så appen får App Sandbox med nett ut og tilgang til filer brukeren
# velger selv. Signaturen her er midlertidig («-»); exportArchive bytter den ut med teamets.
set -euo pipefail

APP_INN=$1; BUNDLE=$2; VERSJON=$3; BYGG=$4; TYPE=$5; ARKIV=$6
[ -d "$APP_INN" ] || { echo "::error title=Mac-arkiv::Fant ikke appen $APP_INN"; exit 1; }

NAVN=$(basename "$APP_INN" .app)
rm -rf "$ARKIV"
mkdir -p "$ARKIV/Products/Applications"
APP="$ARKIV/Products/Applications/$NAVN.app"
# ditto tar vare på symlenkene i Electron-rammeverkene.
ditto "$APP_INN" "$APP"

PL="$APP/Contents/Info.plist"
pb() { /usr/libexec/PlistBuddy -c "$1" "$PL"; }
settStreng() { pb "Set :$1 $2" 2>/dev/null || pb "Add :$1 string $2"; }
settStreng CFBundleIdentifier "$BUNDLE"
settStreng CFBundleShortVersionString "$VERSJON"
settStreng CFBundleVersion "$BYGG"
pb "Print :LSApplicationCategoryType" >/dev/null 2>&1 || pb "Add :LSApplicationCategoryType string public.app-category.productivity"
# Appene bruker bare vanlig HTTPS (unntatt fra eksportreglene), så Apple spør ikke om kryptering ved hver opplasting.
pb "Delete :ITSAppUsesNonExemptEncryption" 2>/dev/null || true
pb "Add :ITSAppUsesNonExemptEncryption bool false"
# Mac App Store vil ha minst macOS 11 for universelle apper (arm64 + x86_64).
MIN=$(pb "Print :LSMinimumSystemVersion" 2>/dev/null || echo "")
case "$MIN" in ""|10.*) settStreng LSMinimumSystemVersion 11.0 ;; esac

RETT="$RUNNER_TEMP/rettigheter-$BUNDLE.plist"
ARV="$RUNNER_TEMP/rettigheter-arv-$BUNDLE.plist"
EKSTRA=""
if [ "$TYPE" = electron ]; then
  # Electron (Chromium) trenger JIT og en app-gruppe med team-ID foran for sin egen kommunikasjon mellom prosessene.
  # network.server: «Logg inn med Skjold» tar imot svaret på en lokal adresse (127.0.0.1). Uten den gir listen() EPERM.
  EKSTRA="
  <key>com.apple.security.network.server</key><true/>
  <key>com.apple.security.cs.allow-jit</key><true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
  <key>com.apple.security.application-groups</key><array><string>${TEAM_ID:?TEAM_ID mangler}.$BUNDLE</string></array>"
fi
if [ "$BUNDLE" = no.kristo.skjold.musikk ] && [ "$TYPE" = tauri ]; then
  # Skjold Musikk for Mac leter på nettet Mac-en er på (cast): mDNS lytter på port 5353, og Lyrion (UDP) og
  # DLNA-spillerne (SSDP) svarer til en egen port. Sandkassen krever network.server for å ta imot.
  EKSTRA="$EKSTRA
  <key>com.apple.security.network.server</key><true/>"
fi
cat > "$RETT" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.app-sandbox</key><true/>
  <key>com.apple.security.network.client</key><true/>
  <key>com.apple.security.files.user-selected.read-write</key><true/>
  <key>com.apple.security.files.downloads.read-write</key><true/>
  <key>com.apple.security.print</key><true/>$EKSTRA
</dict>
</plist>
EOF
cat > "$ARV" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.app-sandbox</key><true/>
  <key>com.apple.security.inherit</key><true/>
</dict>
</plist>
EOF

# Signer innenfra og ut: løse Mach-O-filer, så rammeverk og hjelpeprogrammer (dypest først), til slutt selve appen.
# Alt inni appen arver sandkassen fra den.
erMachO() { [[ $(file -b "$1") == *Mach-O* ]]; }
while IFS= read -r -d '' f; do
  if erMachO "$f"; then codesign --force --sign - --entitlements "$ARV" "$f"; fi
done < <(find "$APP/Contents" -type f \( -path "*/Frameworks/*" -o -path "*/Resources/*" -o -path "*/Helpers/*" \) \
  \( -name "*.dylib" -o -name "*.node" -o -name "*.so" -o -perm -u+x \) -print0)
while IFS= read -r b; do
  codesign --force --sign - --entitlements "$ARV" "$b"
done < <(find "$APP/Contents" -depth \( -name "*.app" -o -name "*.framework" -o -name "*.xpc" -o -name "*.appex" \) -type d | awk '{ print length, $0 }' | sort -rn | cut -d' ' -f2-)
codesign --force --sign - --entitlements "$RETT" "$APP"
codesign --verify --deep --strict "$APP"
# Les rettighetene inn i en variabel først: med pipefail kan «| grep -q» gi SIGPIPE til codesign og en falsk feil.
RETTIGHETER=$(codesign -d --entitlements - "$APP" 2>/dev/null || true)
grep -q app-sandbox <<<"$RETTIGHETER" || { echo "::error title=Mac-arkiv::Appen mangler sandkassen"; exit 1; }

# Arkivets egen Info.plist: det exportArchive trenger for å kjenne igjen appen.
cat > "$ARKIV/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>ApplicationProperties</key>
  <dict>
    <key>ApplicationPath</key><string>Applications/$NAVN.app</string>
    <key>Architectures</key><array><string>arm64</string><string>x86_64</string></array>
    <key>CFBundleIdentifier</key><string>$BUNDLE</string>
    <key>CFBundleShortVersionString</key><string>$VERSJON</string>
    <key>CFBundleVersion</key><string>$BYGG</string>
    <key>SigningIdentity</key><string>-</string>
    <key>Team</key><string>${TEAM_ID:-}</string>
  </dict>
  <key>ArchiveVersion</key><integer>2</integer>
  <key>CreationDate</key><date>$(date -u +%Y-%m-%dT%H:%M:%SZ)</date>
  <key>Name</key><string>$NAVN</string>
  <key>SchemeName</key><string>$NAVN</string>
</dict>
</plist>
EOF
echo "Arkivet er klart: $ARKIV ($BUNDLE $VERSJON ($BYGG))"
