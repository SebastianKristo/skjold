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
iPad-oppsettet i nettleseren (for skjermbilder): `EXPO_PUBLIC_IPAD_OPPSETT=1 npm run build:web`.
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

- `app/` – sidene (expo-router). `(tabs)/` har fanene, og hver fane er en egen mappe med sin egen Stack:
  `(bilder)/` (tidslinjen `index.tsx` og `minne/`), `(album)/` (`album/`, `velg/`), `(bibliotek)/` (Bibliotek og alt
  under: favoritter, personer, kart, minner, mapper, backup, innstillinger, admin) og `(sok)/` (`utforsk.tsx`, `sted/`,
  `ting/`, `nylig/`). Mappenavnene i parentes er ikke med i adressen, så `/favoritter` og `/utforsk` er som før.
- `src/components/Shell.tsx` – skallet:
  - **iPhone:** systemets egen fanelinje (`NativeTabs` fra `expo-router/native-tabs`, altså UITabBarController).
    iOS 26 tegner den i Liquid Glass, krymper den når du ruller ned (`minimizeBehavior="onScrollDown"`) og viser Søk
    (`role="search"`) som en egen rund knapp. Ikonene er SF Symbols. Fanelinja skjules mens du velger bilder.
    Eldre iOS får den vanlige fanelinja. `useNativeTabs()` er sann bare her.
  - **iPad (fra 700 punkter):** vårt eget oppsett, bygd etter bildeappene på iPadOS og nettbrett,
    men i Skjolds utseende. Sidepanelet (`Sidepanel`) har «Rediger» (velg snarveiene under Festede) og knappen som skjuler
    panelet, søk, Bibliotek og Samlinger, og seksjonene Festede, Albumer, Delte albumer, Medietyper og Mer, som kan legges
    sammen (`src/sidepanel.ts`, ren logikk i `src/sidepanelLogikk.ts`). Fra 1024 punkter står panelet fast; smalere
    (iPad stående) legges det over innholdet. Er panelet skjult, står en flytende kapsel nederst (vis panelet, Bilder,
    Samlinger, Lag) med en rund søkeknapp. Søk (`/utforsk`) er i fullskjerm. Blir iPad-vinduet smalere enn 700 punkter
    (Split View), byttes det til fanelinja.
  - **Innhold under fanelinja:** `TabStack` legger en egen `SafeAreaProvider` inne i hver fane, så `useSafeAreaInsets()`
    gir fanens trygge område (med fanelinja). `BottomInset` blir det, og sidene legger like mye luft nederst. Systemet
    tegner selv kanteffekten (scroll edge) og krympingen. Derfor står `disableAutomaticContentInsets` på fanene.
  - **Android og web:** vår egen glasskapsel (Bilder, Album, Bibliotek) med en rund søkeknapp på telefon, og sidemeny
    (`SidemenyShell`) med toppstripe på brede skjermer. Der finnes ikke Liquid Glass.
  - **Bryteren:** `useIpadOppsett()` og `ipadOppsettMulig` i `src/components/layout.tsx` styrer alt som bare gjelder iPad.
    Web og Android ser ut som før iPad-oppsettet kom.
  - **Avstander:** `space` (8-punkts rutenett), `oppsett` (margen `marg` på iPad, `margSmal` ellers, høyden på knappene i
    toppfeltet) og `sidepanelMal` (innrykk, ikonkolonne og avstand fra ikon til tekst i sidepanelet og sidemenyen) i
    `src/theme.ts`. `useMarg()` i `layout.tsx` gir margen for skjermen du er på. Tittelen, minnene, overskriftene og
    rutenettet bruker samme marg, så alt står på én linje.
- `src/components/Glass.tsx` – glasset for de få egne knappene øverst (+, varsler) og backup-pillen: interaktivt
  Liquid Glass (`GlassView` med `isInteractive`) når `isLiquidGlassAvailable()`, `expo-blur` ellers, og
  `backdrop-filter` på web. Apple ber oss bruke glass sparsomt og bare i navigasjonslaget, aldri på innholdet.
- `app.config.ts` – `CFBundleDevelopmentRegion`/`CFBundleLocalizations` er `nb`, så systemets egne tekster (som Søk-fanen)
  er på norsk. Minste iOS er fortsatt Expo sin standard (16.4); iOS 26-funksjonene slås på av seg selv på iOS 26.
- `src/components/Memories.tsx` – de store minnekortene (høydepunkter og «n år siden») i tidslinjen og på Minner-siden.
- `src/albumList.ts`, `src/recentList.ts` – ren logikk for Album-fanen og «Nylige søk» (testes med `npm test`).
- `src/api.ts`, `src/normalize.ts` – klienten mot serveren. Tåler både `taken_at` og `takenAt`. Systemalbum fra
  telefonen («Recents», «Favorites», «Screenshots» …) vises med norske navn («Nylige» …) via `albumNavn`.
- `src/components/PhotoGrid.tsx` – tidslinjen: måneder som lastes når de synes, dager side om side på samme linje,
  kolonner etter bredden med knipe-zoom (Ctrl + hjul på web), flervalg og årsfelt/rask rullefelt (`FastScroller.tsx`: årene spres uten å kollidere, og et lett tikk når året endres).
  På iPad står rutenettet med samme marg som tittelen (`oppsett.marg`), med datopillen øverst («1.–7. des. 2025») og årsskrubberen på høyre kant
  (årspiller, pille for måneden og et håndtak i margen, som vises når du ruller ned i bildene). Begge abonnerer på rulleposisjonen selv, så rutenettet tegnes ikke på nytt
  når du ruller eller drar. «⋯»-menyen (`RutenettMeny.tsx`, valgene i `src/grid.ts`) har Vis datoer i rutenettet, Utvalgte
  bilder (store ruter 2 × 2 for favoritter og et utvalg) og utformingen Dag / Uke / Måned. Ren logikk i `src/utforming.ts`
  (gruppering, etiketter, utvalgte, radplan) og `src/aarsfelt.ts` (skrubberen), testet i `test/utforming.test.ts`.
- `app/(tabs)/(album)/samlinger.tsx` – Samlinger: rader med Festet, Album (høye kort og «+»), Delte album, Personer og Steder.
- `src/components/SkjoldRing.tsx` – Skjold-ringen rundt alle profilbilder (react-native-svg).
- `src/components/SearchPanel.tsx`, `src/search.ts` – søkepanelet (søketype, personer, dato, steder, medier) og søket i adressen.
- `src/components/TopBar.tsx` – linja øverst på web og Android-nettbrett: søk, «Last opp», varsler og avataren.
- `app/bilde/[id].tsx` – visningen: sveip, zoom, video og infopanelet med ansiktsbokser. Dra ned for å lukke, dra opp for info (`src/sveip.ts`).
  På iPad (fra 900 punkter): tilbake og en kapsel med del og favoritt til venstre, datokapselen i midten, rediger, info,
  slett og «⋯» til høyre, filmstripen nederst og infopanelet fast til høyre.
- Skjermbilder av iPad-oppsettet ligger i `skjermbilder/ipad/` (liggende 1180 × 820 og stående 820 × 1180).
- `src/livePlayback.ts`, `src/live.ts`, `src/components/LiveVideo.tsx`, `src/components/LiveIcon.tsx` – levende bilder: når
  bevegelsen spilles, valget «Spill av levende bilder automatisk», videoen over stillbildet og LIVE-merket.
- `src/backup/` – backup fra telefonen (expo-media-library, SHA-1, `/api/assets/check`, expo-background-task).
- `src/skjoldLogin.ts` – «Logg inn med Skjold» (PKCE) via `/api/auth/skjold/config` og `/api/auth/skjold/app`.
- `src/delFiler.ts`, `modules/skjold-del/` – «Del» sender selve bildefilene (originalen, ellers full kvalitet): de lastes
  ned til hurtigbufferen med fremdrift og Avbryt (`src/components/DelFremdrift.tsx`), og delingsarket får alle filene
  (UIActivityViewController på iOS, ACTION_SEND_MULTIPLE på Android, Web Share API med filer på web). «Del lenke» er eget valg.
  Ren logikk i `src/delFilerLogikk.ts` (`test/delFiler.test.ts`).
- `src/nyheter.ts`, `src/components/Nyheter.tsx` – «Hva er nytt»-arket etter en oppdatering. Se `docs/nyheter.md`.

## Kontroll av backup fra 0.2.5

Oppdater helst serveren først. Eldre servere mottar manglende filer, men filene venter på kontroll. Ved første gjennomgang leser appen originalene igjen. Dette kan hente filer fra iCloud.
Tidligere fremdrift basert på navn og tidspunkt gir ingen bekreftelse. Serveren kontrollerer innholdet med SHA-1.
Telefonen husker siste kontroll per serveradresse, bruker, lokal id og endringstid. «Sjekk alt på nytt» beregner også
sjekksummene på nytt. Andre kontoer må velge backup selv. En lagret økt kan overta telefonens gamle backupvalg én gang.
Filer i papirkurven gjenopprettes ikke automatisk. Se detaljer i Backup for filer som fortsatt venter.

## Backup i bakgrunnen

iOS bestemmer selv når appen får kjøre i bakgrunnen (som regel når telefonen lader og er på Wi-Fi), og bare i omtrent
30 sekunder. Sveipes appen bort, stopper bakgrunnsbackupen til den åpnes igjen. Android kjører omtrent hvert 15. minutt,
men batterisparing kan utsette det. Appen sier dette til brukeren på Backup-siden.

Backupen starter av seg selv når appen åpnes, når den kommer i forgrunnen, når nettet endres og når bildebiblioteket
endres mens appen er åpen (`MediaLibrary.addListener`, med 4 sekunders venting). Første gang etter innlogging spør appen
én gang «Ta vare på bildene automatisk?». Opplastingen bruker systemets bakgrunnsøkt (`sessionType: BACKGROUND`), så en
fil som er startet, blir ferdig selv om appen legges bort.

## Lokalt nett

Du skriver ikke inn noen adresse. Serveren melder adressene sine på hjemmenettet (`GET /api/server` → `local_urls`:
`SKJOLD_LOCAL_URL`, ellers adressene den faktisk er åpnet på hjemme). Appen (`src/lokal.ts`) prøver dem mot
`/api/health` med 1,5 sekunders frist når nettet endres og når appen kommer i forgrunnen, og bruker bare en adresse der
`server_id` er den samme. Da går opplasting, bilder og API-kall rett til serveren; ellers via Skjold Cloud. Filer over
95 MB venter på lokalt nett, fordi Cloudflare tar høyst 100 MB per forespørsel. Valgene «Bruk lokalt nett når mulig»,
«Bare last opp på lokalt nett» og «Bare på Wi-Fi» står på Backup-siden. Ren logikk ligger i `src/backup/nett.ts`
(testet i `test/nett.test.ts`).

## Levende bilder

Apple Live Photos og Motion Photos fra Google og Samsung vises som ett bilde med et LIVE-merke. I visningen slår
LIVE-knappen (øverst til venstre) automatisk avspilling av og på; valget huskes på enheten. Trykk og hold spiller
bevegelsen så lenge du holder (også med musa på web). Videoen er lydløs, uten kontroller, og tones inn over stillbildet.

Backup (Expo SDK 58, `expo-media-library/legacy`): på iPhone gir `getAssetsAsync` `mediaSubtypes` med `livePhoto`, og
`getAssetInfoAsync` skriver ut den sammenkoblede videoen (`pairedVideoAsset.uri`, en midlertidig MOV). Appen laster opp
både bildet og videoen, og serveren kobler dem på ContentIdentifier. Bilder som er tatt backup av før, får videoen i neste
runde. På Android ligger videoen inne i bildefilen (Motion Photo), så filen lastes opp som den er og serveren henter den ut.
Det som ikke går med Expo: å lese Live Photo-videoen uten å skrive den til en midlertidig fil, og å vise et Live Photo med
systemets egen `PHLivePhotoView` (det krever en egen native modul).

## Oppsett og innlogging

Samme «radar-stil» som de andre Skjold-appene: Skjold-merket i pulserende sirkler, «Finn serveren din» med
lokal adresse (hjemme), ekstern adresse (ute) og søk på hjemmenettet, og «Logg inn» med serverbrikken og
«Logg inn med Skjold» først. Byggeklossene ligger i `src/oppsett/` (lik kopi i `drive/app/src/oppsett/`).
Den eksterne adressen er serveradressen. Den lokale lagres og prøves sammen med adressene serveren melder (`src/lokal.ts`).
