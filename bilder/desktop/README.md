# Skjold Bilder for Mac

Mac-appen er nesten bare web-versjonen i app-format: serverens egen web-app i et Mac-vindu, bygget med Tauri 2 (samme
mønster og versjoner som Skjold Kontor for Mac, `kontor/desktop`). Bilder-serveren serverer web-klienten selv (`WEB_DIR`, Docker-imaget har den). Bygger på Immich (AGPL-3.0). Lisens MIT.

Bundle-ID-en er `no.kristo.skjold.bilder`, den samme som iPhone/iPad-appen (`bilder/app/app.config.ts`). Da blir Mac-appen
plattformen macOS i den samme appen i App Store Connect (universelt kjøp), og testerne får den i TestFlight på Macen.

## Dette gjør appen

- **Oppsettet første gang** (`src/main.ts`, Skjold-malen: svart med glød, logoen øverst til venstre, stor tittel,
  felt med ikon, rød feillinje med ⓘ og hvit kapselknapp): skriv serveradressen, for eksempel `https://bilder.eksempel.no` eller
  `192.168.1.20:2283`. Uten `https://`/`http://` prøves HTTPS først, så HTTP. Appen sjekker `/api/health` (at det er
  Skjold Bilder og ikke en annen tjeneste) og at serveren viser web-appen, lagrer adressen og går dit.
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
- **Dra og slipp:** filer som dras inn i vinduet, går til web-appen (opplasting), ikke til Tauri (`disable_drag_drop_handler`).
- **Lenker til andre nettsteder** (og `mailto:`) åpnes i nettleseren. Sider på serveren som web-appen åpner i en ny
  fane, kommer i et nytt vindu her (samme innlogging).
- **Sikkerhet:** serverens nettside får ingen tilgang til appens kommandoer (capabilities gjelder bare oppsettsiden).
  `src-tauri/Info.plist` lar vinduet laste servere uten HTTPS på hjemmenettet (`NSAllowsArbitraryLoadsInWebContent`).

## Mappene

| | |
|---|---|
| `src/main.ts`, `src/stil.css` | Oppsettet (samme filer i `bilder/desktop` og `musikk/desktop`) |
| `src-tauri/src/lib.rs` | Vinduet, menyene, nedlastingene, lenkene og kommandoene (samme fil i begge appene) |
| `src-tauri/src/program.rs` | Det som er eget for Skjold Bilder: navn, eksempel, hvordan serveren kjennes igjen |
| `ikon-1024.png`, `scripts/ikoner.sh` | Programikonet (appikonet med runde hjørner) og skriptet som lager `src-tauri/icons/` |

## Bygg og utvikling

```sh
cd bilder/desktop
npm ci
npm run dev:web        # bare oppsettet i nettleseren (http://localhost:5181)
npm run build          # TypeScript og Vite
cd src-tauri && cargo test && cd ..
npm run dev            # hele appen (Tauri)
npx tauri build --target universal-apple-darwin   # .app og .dmg (Apple Silicon og Intel), usignert
```

På Linux trenger Tauri `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev`.

## TestFlight

`.github/workflows/mac-testflight.yml` (Actions › «Mac – TestFlight» › Run workflow › `bilder`, og av seg selv på main
når `bilder/desktop/` endres) bygger appen universal, pakker den i et Xcode-arkiv med App Sandbox
(`scripts/testflight/mac-arkiv.sh`: nett ut, filer brukeren velger, Nedlastinger) og laster den opp. Appen må finnes i
App Store Connect med bundle-ID-en over; `mac-plattform.mjs` legger til plattformen macOS hvis den mangler.
