#!/usr/bin/env bash
# Lager Skjold Bifrost av en ferdig Firefox ESR fra Mozilla. Ingenting kompileres.
#
#   ./lag.sh linux                 # tar.gz for Linux (x86_64)
#   ./lag.sh mac                   # .dmg for Mac (må kjøres på macOS)
#   ./lag.sh windows               # .zip for Windows (trenger 7z)
#   ./lag.sh linux --firefox FIL   # bruk en Firefox du har lastet ned selv (ingen nedlasting)
#   ./lag.sh xpi                   # bare utvidelsen
#
# Resultatet havner i nettleser/ut/. Firefox lastes ned på norsk (nb-NO), siste ESR.
# SKJOLD_VERSJON=1.42 ./lag.sh mac  bygger inn versjonsnummeret (oppdatering inne i appen). Uten: lokalt bygg (0).
set -euo pipefail

HER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UT="$HER/ut"
ARB="$UT/arbeid"
CACHE="$UT/cache"
ID="nettleser@skjold-lab.com"
NAVN="Skjold Bifrost"
# Profilmappen beholder det gamle navnet, så profilen (bokmerker, passord, faner) følger med ved oppdatering.
PROFILNAVN="Skjold Nettleser"

PLATTFORM="${1:-}"
shift || true
FIREFOX=""
while [ $# -gt 0 ]; do
  case "$1" in
    --firefox) FIREFOX="$2"; shift 2 ;;
    *) echo "Ukjent valg: $1" >&2; exit 2 ;;
  esac
done

# Versjonen bakes inn i skjold.cfg (pref skjold.versjon) og i manifestet til utvidelsen.
SKJOLD_VERSJON="${SKJOLD_VERSJON:-}"
if [ -n "$SKJOLD_VERSJON" ] && ! printf '%s' "$SKJOLD_VERSJON" | grep -Eq '^[0-9]{1,9}(\.[0-9]{1,9}){0,3}$'; then
  echo "Feil: SKJOLD_VERSJON må være tall med punktum, for eksempel 1.42 (fikk «$SKJOLD_VERSJON»)" >&2
  exit 2
fi

si() { printf '\033[1;33m›\033[0m %s\n' "$*"; }
stopp() { printf 'Feil: %s\n' "$*" >&2; exit 1; }

# 7z på Windows forstår ikke /c/...-stier fra Git Bash.
vinsti() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }

# zip finnes ikke alltid (Git Bash på Windows). Da brukes 7z.
pakk_zip() { # pakk_zip <arkiv> <filer...>  (kjøres i mappen med filene)
  local arkiv="$1"; shift
  rm -f "$arkiv"
  if command -v zip >/dev/null 2>&1; then
    zip -q -r -X "$arkiv" "$@"
  elif command -v 7z >/dev/null 2>&1; then
    7z a -tzip -bd -y "$(vinsti "$arkiv")" "$@" >/dev/null
  else
    stopp "trenger zip eller 7z"
  fi
}

# ---------- utvidelsen ----------

UTVIDELSE_VERSJON="$(sed -nE 's/^[[:space:]]*"version":[[:space:]]*"([^"]+)".*/\1/p' "$HER/utvidelse/manifest.json" | head -n1)"

lag_xpi() {
  mkdir -p "$UT"
  XPI="$UT/$ID.xpi"
  si "Pakker utvidelsen $UTVIDELSE_VERSJON"
  # Testene og package.json skal ikke med. Med SKJOLD_VERSJON får utvidelsen samme versjon som appen,
  # så skjold.cfg installerer den nye utvidelsen i profiler som har en eldre.
  local filer=(manifest.json bakgrunn.html bakgrunn.js lib popup start felles oppdater sidepanel faner)
  local tmp="$UT/xpi-arbeid"
  rm -rf "$tmp" && mkdir -p "$tmp"
  ( cd "$HER/utvidelse" && cp -R "${filer[@]}" "$tmp/" )
  if [ -n "$SKJOLD_VERSJON" ]; then
    sed -E "s/^([[:space:]]*\"version\":[[:space:]]*)\"[^\"]+\"/\1\"$SKJOLD_VERSJON\"/" "$HER/utvidelse/manifest.json" > "$tmp/manifest.json"
    grep -q "\"version\": \"$SKJOLD_VERSJON\"" "$tmp/manifest.json" || stopp "fikk ikke satt versjonen i manifest.json"
  fi
  ( cd "$tmp" && pakk_zip "$XPI" "${filer[@]}" )
  rm -rf "$tmp"
}

# ---------- Firefox ESR ----------

hent_firefox() { # hent_firefox <os for download.mozilla.org> <filending>
  local os="$1" ending="$2"
  if [ -n "$FIREFOX" ]; then
    [ -f "$FIREFOX" ] || stopp "finner ikke $FIREFOX"
    FIL="$FIREFOX"
    FF_VERSJON="$(basename "$FIREFOX" | grep -oE '[0-9]+(\.[0-9]+)+esr' | head -n1 || true)"
    FF_VERSJON="${FF_VERSJON:-ukjent}"
    return
  fi
  mkdir -p "$CACHE"
  FIL="$CACHE/firefox-esr-$os.$ending"
  local url="https://download.mozilla.org/?product=firefox-esr-latest-ssl&os=$os&lang=nb-NO"
  si "Laster ned Firefox ESR ($os)"
  local endelig
  endelig="$(curl -fL --retry 3 --retry-delay 5 -o "$FIL" -w '%{url_effective}' "$url")" || stopp "nedlastingen feilet ($url)"
  FF_VERSJON="$(printf '%s' "$endelig" | sed -nE 's#.*/releases/([0-9.]+esr)/.*#\1#p')"
  FF_VERSJON="${FF_VERSJON:-ukjent}"
  si "Firefox ESR $FF_VERSJON"
}

# Legger Skjold-filene inn i mappen der Firefox har programfilene sine (GreD):
# Linux og Windows: rotmappen. Mac: Contents/Resources.
legg_inn_skjold() { # legg_inn_skjold <mappe>
  local m="$1"
  [ -d "$m" ] || stopp "finner ikke $m"
  mkdir -p "$m/defaults/pref" "$m/distribution/extensions" "$m/chrome"
  cp "$HER/firefox/defaults/pref/autoconfig.js" "$m/defaults/pref/autoconfig.js"
  sed "s/@SKJOLD_VERSJON@/${SKJOLD_VERSJON:-0}/" "$HER/firefox/skjold.cfg" > "$m/skjold.cfg"
  # Oppdatering inne i appen (kjøres av skjold.cfg).
  mkdir -p "$m/oppdatering"
  cp "$HER/firefox/oppdatering/oppdater.sh" "$HER/firefox/oppdatering/oppdater.ps1" "$m/oppdatering/"
  chmod +x "$m/oppdatering/oppdater.sh"
  cp -R "$HER/firefox/chrome/." "$m/chrome/"
  cp "$HER/firefox/distribution/policies.json" "$m/distribution/policies.json"
  cp "$XPI" "$m/distribution/extensions/$ID.xpi"
  egen_profilmappe "$m/application.ini" "${2:-$PROFILNAVN}"
  # Skjold Bifrost-merket i stedet for Firefox sitt: navn, logoer og ikoner (omni.ja).
  si "Gir Firefox Skjold Bifrost-merket"
  local py
  py="$(command -v python3 || command -v python || true)"
  [ -n "$py" ] || stopp "trenger python3 for å bytte merket"
  "$py" "$HER/firefox/merk.py" "$m" "$HER/merke/firefox" || stopp "kunne ikke bytte merket"
}

# Egen profilmappe, helt adskilt fra en vanlig Firefox på samme maskin. Uten dette deler vi profiles.ini
# med Firefox, og Mac kan svare «Profilen Firefox kan ikke lastes». Profile= i [App] bestemmer mappenavnet
# (Mac: ~/Library/Application Support/<navn>, Windows: %APPDATA%\<navn>, Linux: ~/.<navn>).
egen_profilmappe() { # egen_profilmappe <application.ini> <mappenavn>
  local ini="$1" navn="$2"
  [ -f "$ini" ] || stopp "finner ikke $ini"
  grep -v '^Profile=' "$ini" | awk -v p="Profile=$navn" '{ print } /^\[App\]/ { print p }' > "$ini.ny"
  grep -q "^Profile=$navn\$" "$ini.ny" || stopp "fikk ikke satt profilmappe i $ini"
  mv "$ini.ny" "$ini"
}

les_meg() { # les_meg <fil> <plattformtekst>
  cat > "$1" <<EOF
$NAVN ${SKJOLD_VERSJON:-$UTVIDELSE_VERSJON}
$2

$NAVN bygger på Firefox ESR $FF_VERSJON fra Mozilla. Den er ikke laget eller støttet av Mozilla.
Firefox og Firefox-logoen er varemerker for Mozilla Foundation.
Firefox er fri programvare under Mozilla Public License 2.0. Kildekoden finnes hos Mozilla:
https://archive.mozilla.org/pub/firefox/releases/$FF_VERSJON/source/

Skjold-delene (utvidelsen, oppsettet og temaet) er MIT-lisensiert. Se https://skjold-lab.com.
EOF
}

# ---------- Linux ----------

lag_linux() {
  hent_firefox linux64 tar.xz
  rm -rf "$ARB" && mkdir -p "$ARB"
  si "Pakker ut"
  tar -xf "$FIL" -C "$ARB"   # tar finner selv ut om det er .xz eller .bz2
  [ -x "$ARB/firefox/firefox" ] || [ -f "$ARB/firefox/firefox" ] || stopp "fant ikke firefox/firefox i arkivet"
  local rot="$ARB/skjold-nettleser"
  mkdir -p "$rot"
  mv "$ARB/firefox" "$rot/firefox"
  legg_inn_skjold "$rot/firefox" skjold-nettleser
  cp "$HER/merke/ikon-256.png" "$rot/skjold-nettleser.png"

  # Oppstarteren. --name/--class gjør at skrivebordet kjenner igjen vinduet som Skjold Bifrost.
  cat > "$rot/skjold-nettleser" <<'EOF'
#!/bin/sh
HER="$(dirname "$(readlink -f "$0")")"
exec "$HER/firefox/firefox" --name skjold-nettleser --class skjold-nettleser "$@"
EOF
  chmod +x "$rot/skjold-nettleser"

  # .desktop-fil som mal. installer.sh fyller inn riktig sti.
  cat > "$rot/skjold-nettleser.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=Skjold Bifrost
GenericName=Nettleser
Comment=Privat nettleser fra Skjold Lab
Exec=@STI@/skjold-nettleser %u
Icon=@STI@/skjold-nettleser.png
Terminal=false
Categories=Network;WebBrowser;
MimeType=text/html;text/xml;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;
StartupNotify=true
StartupWMClass=skjold-nettleser
Actions=nytt-vindu;privat-vindu;

[Desktop Action nytt-vindu]
Name=Nytt vindu
Exec=@STI@/skjold-nettleser --new-window %u

[Desktop Action privat-vindu]
Name=Nytt privat vindu
Exec=@STI@/skjold-nettleser --private-window %u
EOF

  cat > "$rot/installer.sh" <<'EOF'
#!/bin/sh
# Legger Skjold Bifrost i programmenyen for denne brukeren. Mappen må bli liggende der den er.
set -e
HER="$(cd "$(dirname "$0")" && pwd)"
MAL="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$MAL"
sed "s#@STI@#$HER#g" "$HER/skjold-nettleser.desktop" > "$MAL/skjold-nettleser.desktop"
chmod +x "$MAL/skjold-nettleser.desktop"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$MAL" || true
echo "Skjold Bifrost ligger nå i programmenyen."
EOF
  chmod +x "$rot/installer.sh"

  les_meg "$rot/LES-MEG.txt" "Pakk ut mappen der du vil ha den, og kjør ./installer.sh. Eller start ./skjold-nettleser direkte."
  local arkiv="$UT/skjold-nettleser-linux-x86_64.tar.gz"
  si "Lager $(basename "$arkiv")"
  tar -czf "$arkiv" -C "$ARB" skjold-nettleser
  echo "$FF_VERSJON" > "$UT/firefox-versjon-linux.txt"
  rm -rf "$ARB"
  si "Ferdig: $arkiv"
}

# ---------- Mac ----------

lag_mac() {
  [ "$(uname -s)" = Darwin ] || stopp "Mac-utgaven må lages på macOS (hdiutil, plutil, iconutil, codesign)"
  hent_firefox osx dmg
  rm -rf "$ARB" && mkdir -p "$ARB/mnt" "$ARB/dmg"
  si "Åpner .dmg"
  hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$ARB/mnt" "$FIL" >/dev/null
  local kilde
  kilde="$(find "$ARB/mnt" -maxdepth 1 -name '*.app' | head -n1)"
  [ -n "$kilde" ] || { hdiutil detach "$ARB/mnt" >/dev/null; stopp "fant ingen .app i .dmg-en"; }
  local app="$ARB/dmg/$NAVN.app"
  cp -R "$kilde" "$app"
  hdiutil detach "$ARB/mnt" >/dev/null

  legg_inn_skjold "$app/Contents/Resources"

  si "Navn og ikon"
  local plist="$app/Contents/Info.plist"
  plutil -replace CFBundleName -string "$NAVN" "$plist"
  plutil -replace CFBundleDisplayName -string "$NAVN" "$plist"
  plutil -replace CFBundleIdentifier -string "no.kristo.skjold.nettleser" "$plist"

  # Oppstarter: starter Firefox med vår egen profilmappe, så Firefox aldri spør etter profil
  # («Profil mangler» eller profilvelgeren). Ber noen om en bestemt profil (-P, -profile), slipper vi det gjennom.
  cat > "$app/Contents/MacOS/skjold-bifrost" <<'START'
#!/bin/sh
HER="$(cd "$(dirname "$0")" && pwd)"
PROFIL="$HOME/Library/Application Support/Skjold Nettleser/Profiler/Standard"
for a in "$@"; do
  case "$a" in -P|-p|-profile|--profile|-ProfileManager|--ProfileManager) exec "$HER/firefox" "$@" ;; esac
done
mkdir -p "$PROFIL"
# Firefox starter seg selv på nytt uten oppstarteren (etter oppdatering av utvidelser, «Start på nytt» o.l.).
# Da leser den profiles.ini. Står profilen der som standard, kommer ikke profilvelgeren («Velg brukerprofil»).
INI="$HOME/Library/Application Support/Skjold Nettleser/profiles.ini"
if [ ! -f "$INI" ]; then
  printf '[General]\nStartWithLastProfile=1\nVersion=2\n\n[Profile0]\nName=Standard\nIsRelative=1\nPath=Profiler/Standard\nDefault=1\n' > "$INI"
elif ! grep -q "^Path=Profiler/Standard" "$INI"; then
  # Andre profiler står der fra før. Legg vår til uten å røre dem.
  N=$(grep -c '^\[Profile[0-9]' "$INI")
  printf '\n[Profile%s]\nName=Standard\nIsRelative=1\nPath=Profiler/Standard\n' "$N" >> "$INI"
fi
exec "$HER/firefox" -profile "$PROFIL" "$@"
START
  chmod +x "$app/Contents/MacOS/skjold-bifrost"
  plutil -replace CFBundleExecutable -string "skjold-bifrost" "$plist"
  local ikonfil
  ikonfil="$(plutil -extract CFBundleIconFile raw "$plist" 2>/dev/null || echo firefox.icns)"
  case "$ikonfil" in *.icns) ;; *) ikonfil="$ikonfil.icns" ;; esac
  local sett="$ARB/skjold.iconset"
  mkdir -p "$sett"
  for s in 16 32 128 256 512; do
    sips -z "$s" "$s" "$HER/merke/ikon-1024.png" --out "$sett/icon_${s}x${s}.png" >/dev/null
    sips -z $((s * 2)) $((s * 2)) "$HER/merke/ikon-1024.png" --out "$sett/icon_${s}x${s}@2x.png" >/dev/null
  done
  iconutil -c icns "$sett" -o "$app/Contents/Resources/$ikonfil"
  # Nyere Firefox har ikonet også i Assets.car (CFBundleIconName), og macOS foretrekker det.
  # Fjern nøkkelen, så macOS bruker .icns-filen vår.
  plutil -remove CFBundleIconName "$plist" 2>/dev/null || true
  rm -rf "$sett"

  # Endringene bryter Mozillas signatur. Vi signerer på nytt lokalt (ad hoc).
  si "Signerer (ad hoc)"
  xattr -cr "$app"
  codesign --force --deep -s - "$app"
  codesign --verify --deep "$app"

  local arkiv="$UT/skjold-nettleser-mac.dmg"
  si "Lager $(basename "$arkiv")"
  rm -f "$arkiv"
  # Med dmgbuild får .dmg-en Skjold-vinduet (docs/produkter/dmg/). Uten: en enkel .dmg, som før.
  local dmg="$HER/../docs/produkter/dmg/lag-dmg.sh"
  # LES MEG sier hva Bifrost bygger på (Firefox ESR fra Mozilla), og ligger i begge utgavene.
  les_meg "$ARB/dmg/LES MEG.txt" "Dra $NAVN til Programmer. Første gang: høyreklikk på appen og velg Åpne."
  if bash "$dmg" --kan; then
    bash "$dmg" "$app" "$NAVN" "$HER/merke/dmg-bakgrunn.tiff" "$arkiv" "$app/Contents/Resources/$ikonfil" "$ARB/dmg/LES MEG.txt"
  else
    si "dmgbuild mangler (pipx install dmgbuild): lager en enkel .dmg uten Skjold-vinduet"
    ln -s /Applications "$ARB/dmg/Programmer"
    hdiutil create -volname "$NAVN" -srcfolder "$ARB/dmg" -ov -format UDZO "$arkiv" >/dev/null
  fi
  echo "$FF_VERSJON" > "$UT/firefox-versjon-mac.txt"
  rm -rf "$ARB"
  si "Ferdig: $arkiv"
}

# ---------- Windows ----------

finn_7z() {
  if command -v 7z >/dev/null 2>&1; then echo 7z
  elif [ -x "/c/Program Files/7-Zip/7z.exe" ]; then echo "/c/Program Files/7-Zip/7z.exe"
  else stopp "trenger 7z for å pakke ut Firefox-installasjonen"
  fi
}

lag_windows() {
  hent_firefox win64 exe
  local z
  z="$(finn_7z)"
  rm -rf "$ARB" && mkdir -p "$ARB/ut"
  si "Pakker ut installasjonen"
  "$z" x -bd -y -o"$(vinsti "$ARB/ut")" "$(vinsti "$FIL")" >/dev/null
  [ -d "$ARB/ut/core" ] || stopp "fant ikke core/ i installasjonen"
  local rot="$ARB/$NAVN"
  mkdir -p "$rot"
  mv "$ARB/ut/core" "$rot/firefox"
  legg_inn_skjold "$rot/firefox"

  # Ikonet og navnet på firefox.exe (oppgavelinjen, Alt+Tab). Bruker rcedit fra npm. Går det ikke, beholdes Firefox sitt.
  if command -v npm >/dev/null 2>&1; then
    si "Ikon og navn på firefox.exe"
    if npm install --silent --no-save --prefix "$ARB/rcedit" rcedit@4 >/dev/null 2>&1; then
      node -e '
        const m = require(process.argv[1]); const r = m.rcedit || m.default || m;
        r(process.argv[2], { icon: process.argv[3], "version-string": { ProductName: "Skjold Bifrost", FileDescription: "Skjold Bifrost" } })
          .catch((e) => { console.error("rcedit: " + e.message); process.exit(1); });
      ' "$(vinsti "$ARB/rcedit/node_modules/rcedit")" "$(vinsti "$rot/firefox/firefox.exe")" "$(vinsti "$HER/merke/firefox/ikon.ico")" \
        || echo "Advarsel: fikk ikke byttet ikonet på firefox.exe" >&2
    else
      echo "Advarsel: fikk ikke hentet rcedit, firefox.exe beholder Firefox-ikonet" >&2
    fi
    rm -rf "$ARB/rcedit"
  fi

  # Oppstarter. Firefox gir hver installasjonsmappe sin egen profil, så den blandes ikke med vanlig Firefox.
  printf '@echo off\r\nstart "" "%%~dp0firefox\\firefox.exe" %%*\r\n' > "$rot/$NAVN.cmd"
  les_meg "$ARB/les-meg.tmp" "Pakk ut mappen, for eksempel til C:\\Programmer\\$NAVN, og start «$NAVN.cmd». Lag gjerne en snarvei til den på skrivebordet."
  sed 's/$/\r/' "$ARB/les-meg.tmp" > "$rot/LES MEG.txt"
  rm -f "$ARB/les-meg.tmp"

  local arkiv="$UT/skjold-nettleser-windows-x64.zip"
  si "Lager $(basename "$arkiv")"
  ( cd "$ARB" && pakk_zip "$arkiv" "$NAVN" )
  echo "$FF_VERSJON" > "$UT/firefox-versjon-windows.txt"
  rm -rf "$ARB"
  si "Ferdig: $arkiv"
}

case "$PLATTFORM" in
  xpi) lag_xpi ;;
  linux) lag_xpi; lag_linux ;;
  mac) lag_xpi; lag_mac ;;
  windows) lag_xpi; lag_windows ;;
  *) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
