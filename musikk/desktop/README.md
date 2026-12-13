# Skjold Musikk for Mac

Mac-appen er nesten bare web-versjonen i app-format: serverens egen web-app i et Mac-vindu, bygget med Tauri 2 (samme
mønster og versjoner som Skjold Kontor for Mac, `kontor/desktop`). Musikk-serveren serverer Expo-web-utgaven av appen når `KLANG_WEB_DIR` er satt (Docker-imaget har den). Biblioteket bruker Navidrome. Lisens MIT.

Bundle-ID-en er `no.kristo.skjold.musikk`, den samme som iPhone/iPad-appen (`musikk/app/app.config.ts`). Da blir Mac-appen
plattformen macOS i den samme appen i App Store Connect (universelt kjøp), og testerne får den i TestFlight på Macen.

## Dette gjør appen

- **Oppsettet første gang** (`src/main.ts`, Skjold-malen: svart med glød, logoen øverst til venstre, stor tittel,
  felt med ikon, rød feillinje med ⓘ og hvit kapselknapp): skriv serveradressen, for eksempel `https://musikk.eksempel.no` eller
  `192.168.1.20:4747`. Uten `https://`/`http://` prøves HTTPS først, så HTTP. Appen sjekker `/api/health` (at det er
  Skjold Musikk og ikke en annen tjeneste) og at serveren viser web-appen, lagrer adressen og går dit.
- **Senere starter** appen med «Kobler til …» og går rett til serveren. Svarer den ikke, kommer oppsettet med feilen.
- **Bytt server … (⌘,)** i programmenyen viser oppsettet igjen, med en rund tilbakeknapp til serveren du hadde.
- **Innloggingen** er web-appens egen. Appen lagrer bare adressen (`innstillinger.json` i appens mappe).
- **Vinduet:** mørk tittellinje med trafikklysene (`TitleBarStyle::Transparent` over `#0b0b0c`). Størrelse,
  plassering, maksimert og fullskjerm huskes (`tauri-plugin-window-state`). Lukker du vinduet, skjules det; klikk på
  ikonet i Dock viser det igjen.
- **Menylinja på norsk:** programmenyen (Om, Bytt server, Skjul, Avslutt), Fil (Nytt vindu ⌘N, Lukk vindu ⌘W, Åpne i
  nettleseren ⌘⇧B, Vis nedlastinger ⌘⌥L), Rediger (Angre, Gjør om, Klipp ut, Kopier, Lim inn, Merk alt), Vis (Tilbake
  ⌘[, Fram ⌘], Last inn på nytt ⌘R, Zoom inn ⌘=, Zoom ut ⌘-, Faktisk størrelse ⌘0, Fullskjerm), Vindu og Hjelp.
- **Ekte nedlasting:** nedlastinger (også `<a download>` og blob-filer) havner i Nedlastinger med ledig navn
  («bilde (1).jpg»), med en melding nederst i vinduet når de er ferdige.
- **Opplasting:** `<input type="file">` åpner Macens vanlige filvelger.
- **Lyd, medietaster og Spilles nå:** web-appen spiller med expo-audio, som gir knappene sine til Media Session API
  (`navigator.mediaSession`). WKWebView på macOS kobler det til medietastene og «Spilles nå» i menylinja og Kontrollsenter.
  Lyden kan starte uten klikk (neste sang i køen), og vinduet strupes ikke i bakgrunnen (`background_throttling`), så
  musikken spiller videre når vinduet er lukket (skjult). ⌘Q avslutter.
- **Avspilling-menyen:** Spill / pause (⌘P), Neste (⌘⌥→) og Forrige (⌘⌥←). Et lite skript husker knappene web-appen ga
  til Media Session, og trykker på de samme (`MEDIA_SKRIPT` i `src-tauri/src/program.rs`).
- **Lenker til andre nettsteder** (og `mailto:`) åpnes i nettleseren. Sider på serveren som web-appen åpner i en ny
  fane, kommer i et nytt vindu her (samme innlogging).
- **Sikkerhet:** serverens nettside får ingen tilgang til appens kommandoer (capabilities gjelder bare oppsettsiden).
  `src-tauri/Info.plist` lar vinduet laste servere uten HTTPS på hjemmenettet (`NSAllowsArbitraryLoadsInWebContent`).

## Mappene

| | |
|---|---|
| `src/main.ts`, `src/stil.css` | Oppsettet (samme filer i `bilder/desktop` og `musikk/desktop`) |
| `src-tauri/src/lib.rs` | Vinduet, menyene, nedlastingene, lenkene og kommandoene (samme fil i begge appene) |
| `src-tauri/src/program.rs` | Det som er eget for Skjold Musikk: navn, eksempel, hvordan serveren kjennes igjen |
| `ikon-1024.png`, `scripts/ikoner.sh` | Programikonet (appikonet med runde hjørner) og skriptet som lager `src-tauri/icons/` |

## Bygg og utvikling

```sh
cd musikk/desktop
npm ci
npm run dev:web        # bare oppsettet i nettleseren (http://localhost:5182)
npm run build          # TypeScript og Vite
cd src-tauri && cargo test && cd ..
npm run dev            # hele appen (Tauri)
npx tauri build --target universal-apple-darwin   # .app og .dmg (Apple Silicon og Intel), usignert
```

På Linux trenger Tauri `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev`.

## TestFlight

`.github/workflows/mac-testflight.yml` (Actions › «Mac – TestFlight» › Run workflow › `musikk`, og av seg selv på main
når `musikk/desktop/` endres) bygger appen universal, pakker den i et Xcode-arkiv med App Sandbox
(`scripts/testflight/mac-arkiv.sh`: nett ut, filer brukeren velger, Nedlastinger) og laster den opp. Appen må finnes i
App Store Connect med bundle-ID-en over; `mac-plattform.mjs` legger til plattformen macOS hvis den mangler.
