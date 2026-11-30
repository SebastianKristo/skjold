# Skjold Bilder – appen

Appen for iPhone, iPad og Android, og web-appen som serveren leverer. Expo (React Native), TypeScript og expo-router.
API-et står i `bilder/docs/KONTRAKT.md`. Bygger på Immich (se `NOTICE.md`).

## Kjøre

```sh
npm install
npm run build:web                    # web-appen til dist/ (serveren leverer den fra WEB_DIR)
node scripts/falsk-server.mjs        # falsk server med testdata og web-appen: http://localhost:2290
npm start                            # Expo (telefon: development build, siden appen har egne native moduler)
```

Falsk server: `admin@eksempel.no` / `skjold123` (administrator) eller `ola@eksempel.no` / `skjold123`.
`FALSK_TOM=1 PORT=2291 node scripts/falsk-server.mjs` gir en tom server som ber om førstegangsoppsett.
Tester: `npm test` (Node sin testløper, `test/*.test.ts`) og `npx tsc --noEmit`.
Skjermbilder: `node scripts/skjermbilder.mjs` (Playwright med Chromium) → `skjermbilder/`.
Ikonene: `npm run icons` (av merket i `bilder/merke`).

## Bygg appene selv

**iPhone og iPad (Xcode, på en Mac):**

```sh
./scripts/xcode.sh
```

Skriptet sjekker at Node, Xcode og CocoaPods finnes, og forteller hvordan du installerer det som mangler. Så kjører det
`npm ci`, `npx expo prebuild -p ios --clean`, `pod install`, og åpner `ios/SkjoldBilder.xcworkspace` i Xcode.

Første gang: velg målet **SkjoldBilder** → **Signing & Capabilities** → **Team** (din Apple-konto). Er bundle-ID-en
(`no.kristo.skjold.bilder`) tatt, endrer du den der, eller i `app.config.ts` (`BUNDLE_ID`). Velg telefonen øverst og
trykk ▶. En gratis Apple-konto holder for din egen telefon (appen må da installeres på nytt hver 7. dag).

**Android (Android Studio):**

```sh
./scripts/android-studio.sh          # lager android/ og åpner det i Android Studio
./scripts/android-studio.sh --apk    # bygger en APK: android/app/build/outputs/apk/debug/app-debug.apk
```

`ios/` og `android/` lages av `expo prebuild` og er ikke i git. Lag dem på nytt når `app.config.ts` eller pakkene endres.

**Ferdige bygg:** arbeidsflyten `.github/workflows/bilder-app.yml` bygger en Android-APK og et usignert iOS-bygg
(artefakter) ved push til main når `bilder/app` endres, og når du starter den selv. Med hemmelighetene `ASC_KEY_ID`,
`ASC_ISSUER_ID`, `ASC_KEY_P8` og `APPLE_TEAM_ID` lastes iOS-bygget også opp til TestFlight. APK-en ligger i utgivelsen
`bilder-android-latest`.

## Oppbygning

- `app/` – sidene (expo-router). `(tabs)/` har skallet: en flytende glasskapsel (Bilder, Album, Bibliotek) med en egen
  rund søkeknapp på telefon, sidemeny på iPad og web. Fanene er `index.tsx` (Bilder), `utforsk.tsx` (Søk),
  `album/` og `bibliotek.tsx`. Nye sider: `nylig/[kind].tsx` (nylig tatt, lagt til, sett, redigert, delt), `minner.tsx`
  og `mapper.tsx`.
- `src/components/Glass.tsx` – glasset: Liquid Glass på iOS 26 (`expo-glass-effect`), `expo-blur` ellers, og
  `backdrop-filter` på web.
- `src/components/Memories.tsx` – de store minnekortene (høydepunkter og «n år siden») i tidslinjen og på Minner-siden.
- `src/albumList.ts`, `src/recentList.ts` – ren logikk for Album-fanen og «Nylige søk» (testes med `npm test`).
- `src/api.ts`, `src/normalize.ts` – klienten mot serveren. Tåler både `taken_at` og `takenAt`.
- `src/components/PhotoGrid.tsx` – tidslinjen: måneder som lastes når de synes, dager side om side på samme linje,
  kolonner etter bredden med knipe-zoom (Ctrl + hjul på web), flervalg og årsfelt/rask rullefelt (`FastScroller.tsx`).
- `src/components/SkjoldRing.tsx` – Skjold-ringen rundt alle profilbilder (react-native-svg).
- `src/components/SearchPanel.tsx`, `src/search.ts` – søkepanelet (søketype, personer, dato, steder, medier) og søket i adressen.
- `src/components/TopBar.tsx` – linja øverst på web og nettbrett: søk, «Last opp», varsler og avataren.
- `app/bilde/[id].tsx` – visningen: sveip, zoom, video og infopanelet med ansiktsbokser.
- `src/backup/` – backup fra telefonen (expo-media-library, SHA-1, `/api/assets/check`, expo-background-task).
- `src/skjoldLogin.ts` – «Logg inn med Skjold» (PKCE) via `/api/auth/skjold/config` og `/api/auth/skjold/app`.

## Backup i bakgrunnen

iOS bestemmer selv når appen får kjøre i bakgrunnen (som regel når telefonen lader og er på Wi-Fi), og bare i omtrent
30 sekunder. Sveipes appen bort, stopper bakgrunnsbackupen til den åpnes igjen. Android kjører omtrent hvert 15. minutt,
men batterisparing kan utsette det. Appen sier dette til brukeren på Backup-siden.
