# Skjold Kontor – appen

Appen for iPhone, iPad og Android (Expo og React Native, TypeScript, expo-router). Samme Expo-SDK som Skjold Drive-appen
(`drive/app`). Den samme koden kan eksporteres til web, men web-utgaven av Kontor er `/kontor` i Drive-web.

Bundle-ID `no.kristo.skjold.kontor`, skjema `skjoldkontor`, Apple-team `23A28PYU2U`. Lisens MIT.

**Appen trenger nett.** Redigeringen skjer i Skjold Kontor (motoren, Collabora Online/LibreOffice) på serveren. Appen
snakker bare med **Skjold Drive**: filene, malene og engangslenkene. Å redigere uten nett (LibreOffice inne i appen) er
ikke med.

## Kom i gang

```bash
cd kontor/app
npm ci
npx expo start            # i for iPhone-simulator, a for Android, w for web
npm test                  # vitest: filtyper, MIME, «Ny»-malene, filer fra andre apper
npx tsc --noEmit
npx expo export -p web --output-dir dist
npm run icons             # ikonene fra kontor/merke/
```

Logg inn med adressen til Skjold Drive (f.eks. `drive.eksempel.no` eller `192.168.1.20:8484`). Drive må ha Skjold
Kontor satt opp (Administrasjon → Skjold Kontor), ellers sier appen fra.

## Hva appen kan

- **Hjem:** «Ny» (Dokument, Regneark, Presentasjon), malene som sider, **Nylig** (`GET /api/kontor/nylige`: det du sist
  åpnet i Kontor, også delte filer, og så dine sist endrede Kontor-filer) og **Delt med meg**.
- **Ny:** velg program og mal (`GET /api/kontor/maler`, bilder av første side), gi filen et navn og «Opprett»
  (`POST /api/kontor/ny {slag, mal, mappe, navn}`). Filen åpnes med en gang.
- **Drive:** mappene og bare Kontor-filene i dem. **+** lager nytt i mappa du står i.
- **Meg:** kontoen, «Åpne en fil fra telefonen» (filvelgeren, også iCloud og Google Disk) og logg ut.
- **Redigering:** appen ber Drive om en engangslenke (`POST /api/kontor/lenke`, 2 minutter, bare én gang) og åpner
  Drive sin Kontor-side i nettleseren inne i appen (SFSafariViewController på iPhone/iPad, Custom Tabs på Android).
  Motoren har egne visninger for telefon og nettbrett. Appens token sendes aldri i adressen.
- **«Åpne i Skjold Kontor» fra andre apper:**
  - iOS: `CFBundleDocumentTypes` med systemets typer (Word, Excel, PowerPoint, OpenDocument, RTF, CSV), rolle
    *Editor*, rang *Alternate*. Appen står i «Åpne i …» og i delingsarket i Filer og Mail.
    `LSSupportsOpeningDocumentsInPlace` er **av** med vilje: iOS gir appen en kopi, som lastes opp til Drive. Å redigere
    originalen der den ligger, ville krevd at motoren kunne skrive tilbake til telefonen.
  - Android: intent-filter for `VIEW` med MIME-typene (content:// og file://), altså «Åpne med Skjold Kontor» fra
    filbehandlere, Gmail og nettlesere.
  - Filen kommer til `app/+native-intent.tsx`, som sender den til `/mottatt`. Der lastes den opp til mappa
    **«Skjold Kontor»** i Drive (eller en mappe du velger) med `PUT /api/kontor/last-opp`, og åpnes.
  - Er du logget ut, venter filen til du har logget inn.
  - **Ikke med:** «Del» (`ACTION_SEND`) på Android. React Native får ikke filen fra en del-handling uten en egen
    innebygd modul (f.eks. `expo-share-intent`). «Åpne med» virker.
- **Liquid Glass:** fanelinja på iPhone og iPad er systemets egen (`NativeTabs`), som iOS 26 tegner i Liquid Glass og
  krymper når du ruller. Knappene øverst er interaktivt glass (`GlassView`) når `isLiquidGlassAvailable()`. Android og
  web har bunnmeny, og en skinne til venstre på brede skjermer (som startvinduet på Mac og Windows).
- **Innlogging** som i Drive-appen: adressen til Drive, så **«Logg inn med Skjold»** (PKCE, `skjoldkontor://auth`,
  `POST /api/auth/skjold/app`) eller brukernavn og passord. Tokenet i Keychain/Keystore. Drive godtar
  `skjoldkontor://auth` som app-adresse hos Skjold fra denne versjonen (`OIDC_APP_REDIRECT_URIS`).

## Felles kode med Drive-appen

Den rene Drive-klienten (`drive/app/src/core`: klienten, stier, typer, PKCE) importeres **direkte** fra Drive-appen
(`src/drive.ts`), ikke kopiert. Den er ren TypeScript uten npm-pakker, så det er trygt:

- Metro får se mappa (`metro.config.js`, `watchFolders`).
- TypeScript sjekker den med denne appens `tsconfig.json`.
- Vitest oversetter den med TypeScript selv (`vitest.config.mjs`), fordi tsconfig-en i `drive/app` arver fra en pakke
  som bare finnes når Drive-appen er installert.
- Arbeidsflyten bygger også når `drive/app/src/core` endres.

Det som bruker React Native og har Kontor sine egne verdier (lagringen, innloggingen med `skjoldkontor://auth`,
nøklene `kontor.*`), ligger i denne appen. `src/storage.ts` og `src/skjoldLogin.ts` er kopier fra Drive-appen med en
merknad øverst.

## Mappene

| | |
|---|---|
| `app/` | Skjermene: `velkommen`, `login`, `(faner)/index` (Hjem), `(faner)/drive`, `(faner)/meg`, `ny`, `mottatt`, `+native-intent` |
| `src/logikk/` | Ren TypeScript, testet: `filtyper.ts` (endelser, MIME, UTI, dokumenttypene på iOS, intent-filtrene på Android), `maler.ts` («Ny»), `innkommende.ts` (filer fra andre apper) |
| `src/` | `api.ts` (innloggingen), `kontor.ts` (kallene mot Drive), `ui.tsx` (tekst, knapper, ikoner, logoen, glass), `komponenter.tsx` (rader, malsider, skallet), `theme.ts` |
| `tests/` | vitest |
| `store/app-store.md` | Tekstene til App Store (norsk og engelsk) |
| `scripts/ikoner.mjs` | Ikonene fra `kontor/merke/skjold-kontor-ikon.svg` |

## Bygg

- **Arbeidsflyten** `.github/workflows/kontor-app.yml`: APK (artefakt, og utgivelsen `kontor-android-latest` på main),
  usignert `.ipa`, og TestFlight på main når hemmelighetene `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` og
  `APPLE_TEAM_ID` finnes (de samme som Drive og Bilder).
- **Før første TestFlight:** lag appen i App Store Connect (My Apps → + → New App) med bundle-ID
  `no.kristo.skjold.kontor`, navn «Skjold Kontor», primærspråk norsk (bokmål). Tekstene står i `store/app-store.md`.
- Lokalt: `npx expo prebuild` og så Xcode (`ios/SkjoldKontor.xcworkspace`) eller Android Studio. `eas.json` finnes hvis
  du heller vil bruke EAS.
