# Skjold Drive – appen

Appen for iPhone, iPad og Android (Expo og React Native, TypeScript, expo-router). Den samme koden kan også
eksporteres til web, men web-appen til Skjold Drive er `drive/web`.

Appen følger API-kontrakten for Skjold Drive (v1, v1.1 og v1.2, `drive/docs/KONTRAKT.md`). Den er testet mot
den ekte serveren (`drive/server`, port 8484) og mot en falsk server (`scripts/falsk-server.mjs`) for utvikling uten server.

Bundle-ID `no.kristo.skjold.drive`, skjema `skjolddrive`, Apple-team `23A28PYU2U`.

## Kom i gang

```bash
cd drive/app
npm ci
node scripts/falsk-server.mjs        # falsk server med testdata: http://localhost:8485
npx expo start                       # appen (i for iPhone-simulator, a for Android, w for web)
```

Logg inn med serveradressen `localhost:8485` (eller `192.168.1.20:8485` fra telefonen) og `ola` / `skjold123`.
Den falske serveren har en forenklet v1.2 (Hjem, festede, etiketter, prosjekter, mappefarger; Aktivitet er tom). Bruk
den ekte serveren for å se alt slik det blir.
«Logg inn med Skjold» virker også mot den falske serveren: den sender deg rett tilbake med en kode, og økten får
Skjold-ringen rundt profilbildet.

```bash
npm test                              # vitest: kjernen og klienten mot den falske serveren
npm run test:ekte                     # kontrakttesten mot den ekte serveren (bygg drive/server først)
DRIVE_TEST_URL=http://localhost:8484 npx vitest run tests/server.test.ts   # mot en server som kjører
npx tsc --noEmit                      # TypeScript
npx expo export -p web --output-dir dist
WEB_DIR=dist node scripts/falsk-server.mjs   # web-utgaven fra den falske serveren
FALSK_TOM=1 node scripts/falsk-server.mjs    # tom server: viser førstegangsoppsettet
```

## Bygg

- **iPhone og iPad:** `./scripts/xcode.sh` på en Mac (lager `ios/` med `expo prebuild`, installerer CocoaPods og
  åpner Xcode).
- **Android:** `./scripts/android-studio.sh` (åpner Android Studio) eller `./scripts/android-studio.sh --apk`.
- **Arbeidsflyten** `.github/workflows/drive-app.yml` bygger APK, usignert `.ipa` og TestFlight (på main, når
  hemmelighetene `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` og `APPLE_TEAM_ID` finnes).
- `eas.json` finnes hvis du heller vil bygge med EAS.

## Ikonene

`npm run icons` (`scripts/ikoner.mjs`) kjører `drive/merke/lag-merke.mjs`, som lager ikonene i `assets/` fra logoen
(tre stablede kort på skrå trapp i indigo, grønn og gull, tegnet i Chromium med Playwright):

- `icon.png` (uten runde hjørner) → app-ikonet
- `adaptive-icon.png` (bare motivet) og `adaptive-bakgrunn.png` (bare bakgrunnen) → det adaptive Android-ikonet
- `splash-icon.png` (med runde hjørner) → splash
- `favicon.png` → web-eksporten
- `merke.png` → `DriveMark` i `src/components/Brand.tsx`

## Hva appen kan

Oppsettet er det samme produktet som web-appen (`drive/web`): Hjem som dashbord, mappetegninger i farger, prosjekter
og etiketter. Mørkt er standard, lyst finnes også (Meg → Innstillinger → Utseende: System, Mørk eller Lys). Aksenten er
korall (#e0705a), fontene Sora og IBM Plex Mono.

- **Fanelinja på iPhone** (og på iPad i smalt vindu, Split View) er systemets egen (`NativeTabs` fra
  `expo-router/native-tabs`, altså UITabBarController): Hjem, Filer, Delt og Meg med SF Symbols. iOS 26 tegner den i
  Liquid Glass og krymper den når du ruller ned (`minimizeBehavior="onScrollDown"`). Lys og mørk følger valget i appen.
  **+** er en handling, ikke et sted, og Apple sier at fanelinja bare er for navigasjon. Derfor står **+** som en rund
  glassknapp øverst på Hjem og i Filer (der den legger ting i mappen du står i), ved siden av varsler og profilbildet på Hjem. Knappene er
  interaktivt Liquid Glass (`GlassView` med `isInteractive`) når `isLiquidGlassAvailable()`, ellers som før.
- **iPad i bred visning** har samme oppsett som Skjold Bilder (`NettbrettShell` i `src/components/Shell.tsx`):
  sidepanel til venstre med «Ny», søk, Hjem, Min Drive, Delt med meg, Nylige og Stjernemerket, og seksjonene Festet,
  Prosjekter, Etiketter og Mer (Aktivitet, Offline, Papirkurv, Meg, Innstillinger), som kan legges sammen. Konto og
  lagring står nederst. Innholdet går kant til kant. Panelet kan skjules; da ligger en flytende glasskapsel nederst
  (vis panelet, Hjem, Filer, Delt, Meg og Ny, med en rund søkeknapp ved siden av). På iPad stående legges panelet over
  innholdet. Blir vinduet smalt, tar fanelinja over, og du blir stående på samme side (`src/bevarSide.ts`).
- **Profilmenyen på mobil** åpnes fra profilbildet. Android har fullskjerm med lukkekryss og en egen rad for
  «Administrer konto». På iPhone ligger knappen i kontokortet under «Ferdig». Brede skjermer viser en dialog.
  Menyen viser lagring og opplastingskøen, med snarveier til Meg, papirkurven, offlinefiler, «Delt av meg»,
  innstillinger og godkjenning av innlogging. Den viser ingen påstand om at filene er sikkerhetskopiert.
- **Android-telefon (Material 3 Expressive)** har en flytende linje med Hjem, Filer, Delt og Meg. Bare valgt fane viser ikon. Markøren følger
  valgt fane og respekterer redusert bevegelse. Ved flervalg overtar filhandlingene. På Hjem og i Filer står
  **+** til høyre eller over linjen ved liten plass og stor skrift. Kameraet er tilgjengelig i «Ny», fra Hjem og ved søkeknappen i egne mapper på telefonen.
  **+** dimmer bakgrunnen, blir til **×** og viser «Ny»-menyen som kapselknapper: Mappe, Last opp, Skann, Bilder og video, Prosjekt og, når
  Skjold Kontor er satt opp på serveren, Dokument, Regneark og Presentasjon. Tilbake-knappen eller et trykk utenfor lukker.
- **Bunnmeny (web, telefon):** Hjem, Filer, en stor **+** i midten, Delt og Meg. **+** åpner et ark: last opp
  filer, bilder og video, ta bilde, skann dokument, ny mappe og nytt prosjekt. Det havner i mappen du står i under
  Filer, ellers i Min Drive.
- **Fold på Android (600–1019 punkter bred og minst 480 høy)** får en smal, rullbar sidemeny og en felles topplinje med aktivitet, appvelger og profil. «Ny» ligger på Hjem og i mappen under Filer. Profilbildet åpner Meg med Offline og Etiketter.
- **Brede skjermer på Android (fra 1020 punkter) og web (fra 700 punkter):** sidestolpe med «Ny», søk, Hjem, Min Drive, Delt og Meg, og under dem Prosjekter,
  Aktivitet, Nylige, Stjernemerket, Papirkurv, etikettene og lagringen. Lista og forhåndsvisningen står i to kolonner
  fra 840 punkter på Android og 980 på web.
- **Hjem på Android, iPhone og iPad** har søk, snarveier til festede elementer og favoritter og nylige filer i rutenett eller liste.
  På iPhone og i smale iPad-vinduer ligger søket under tittelen. På bred iPad brukes søk og «Ny» i toppfeltet.
  Hold inne en fil for å feste den på Hjem. Lagring vises i profilmenyen.
- **Hjem på web** (`GET /api/home`): «Hei, Kari» med profilbildet (Skjold-ringen i en Skjold-økt) og lagring brukt i prosent,
  lagringskortet med stablet stolpe per type, hurtigknapper (last opp, ny mappe, skann, ta bilde), kategorikort
  (Dokumenter, Bilder, Video, Lyd med antall og plass; åpner søket med typen), Festet, foreslåtte mapper som
  mappetegninger og nylige filer med ⋮.
- **Filer:** mappetegninger i mappens farge (samme tegning som web-appen), liste eller rutenett, sortering (huskes),
  filter på type og etikett, brødsmuler. **Langt trykk** starter flervalg med en handlingslinje: del, flytt, stjerne,
  etikett, legg i prosjekt og slett.
- **⋮ (arket for en fil eller mappe):** del lenke, send til/åpne, stjerne, fest på Hjem, farge (mapper), etiketter,
  legg i prosjekt, offline, gi nytt navn, flytt, lag kopi og papirkurven.
- **Delt på iPhone og iPad** har søk i navn på filer og personer, sortering etter delingsdato og liste eller rutenett.
  Trykk på de tre prikkene for å administrere en deling.
- **Delt på Android og web:** «Delt med meg» gruppert etter tid (i dag, i går, denne uken …) med hvem som delte, og «Delt av meg» med
  lenkene (kopier, del, slett) og det som er delt med andre.
- **Meg:** profilbildet, planen, lagring per filtype og lenker til Offline, Prosjekter, Aktivitet, Stjernemerket,
  Etiketter, Papirkurv og Innstillinger (tema, server, WebDAV-adressen, Mac og Windows, logg ut).
- **Prosjekter** (`/api/projects`): samlinger av filer og mapper fra hvor som helst. **Etiketter** (`/api/labels`):
  de fem fargene med antall, og alt med en etikett. **Aktivitet** (`/api/activity`).
- **Skann dokument:** kameraet (expo-image-picker) tar én side om gangen («Skann en side til» / «Ferdig»). Sidene
  lagres som **én PDF** eller som JPEG-bilder. PDF-en lages i appen uten innebygd kode: JPEG kan legges rett inn i
  PDF (DCTDecode), så `src/core/pdf.ts` skriver en enkel PDF med én A4-side per bilde (testet i `tests/v12.test.ts`).
  På Android kan siden beskjæres etter bildet. Det er ingen automatisk kantgjenkjenning; det krever en innebygd modul.
- **Søk** på navn i hele Drive, med filter for type. **Nylige**, **Stjernemerket**, **Papirkurv** (gjenopprett, slett for
  alltid, tøm).
- **Forhåndsvisning:** bilde (knip for å zoome på iOS), video (expo-video), lyd (expo-audio), PDF (WebView på iOS,
  førsteside og «Åpne PDF» i systemets visning på Android, iframe på web), tekst og kode. Andre filer åpnes med
  systemets visning (Quick Look) eller sendes til en annen app.
- **Last opp** fra bilder, kamera eller filer, med fremdrift. Filer over 50 MB lastes opp i biter
  (`/api/uploads`), og fortsetter der serveren slapp hvis nettet faller ut (`GET /api/uploads/:id`).
- **Tilgjengelig offline** for filer og mapper: lastes ned til appens dokumentmappe og holdes oppdatert med
  `/api/changes` (når appen åpnes, kommer i forgrunnen og hvert femte minutt). Endrede filer lastes ned på nytt,
  slettede fjernes, og flyttede merker følger med.
- **Office-filer i Skjold-appene:** Word (.docx, .doc, .odt, .rtf), Excel (.xlsx, .xls, .ods, .csv) og PowerPoint
  (.pptx, .ppt, .odp) åpnes i **Skjold Dokument**, **Skjold Regneark** eller **Skjold Presentasjon** når appen er
  installert, og i den samlede Skjold Kontor som andrevalg. Lenken er `skjolddokument://fil?id=…&server=…&navn=…`
  (`skjoldregneark://`, `skjoldpresentasjon://`, `skjoldkontor://`), se `src/core/kontorApper.ts`. Drive spør først med
  `Linking.canOpenURL`; skjemaene står i `LSApplicationQueriesSchemes` (iOS) og i `<queries>` i manifestet (Android, en
  liten config-plugin i `app.config.ts`). Ingen app installert: redigeringen åpnes i nettleseren i appen som før. Gjelder
  også nye dokumenter fra **+**. Av/på i Meg → Innstillinger → «Åpne Office-filer i Skjold-appene» (på som standard), og
  ⋮ → «Åpne i nettleseren» åpner alltid i nettleseren.
- **Profilbilde med Skjold-ringen** når `/api/me` gir `ring: true` (fem buer, 72° med 7° mellomrom, første sentrert
  øverst; tykkelse `max(2, round(px/18))`, mellomrom `max(1.5, round(px/28))`). Målene ligger i `src/core/ring.ts`.

### Del til Drive fra andre apper

Ikke med ennå. Expo har ingen innebygd del-utvidelse (share extension på iOS, `ACTION_SEND` på Android). Det krever en
egen innebygd modul og et utviklingsbygg, for eksempel pakken `expo-share-intent` (config-plugin som lager
share extension og intent-filter). Plan: legg den til, ta imot filene i en egen skjerm («Lagre i Drive», velg mappe)
og bruk den samme opplastingskøen. Til da kan du på iPhone/iPad koble Filer-appen til Drive over WebDAV, eller trykke
+ → Filer i appen.

## Innlogging

Før innlogging kommer velkomstskjermen («Filene dine, på din egen server.») med «Logg inn med Skjold» og «Bruk
serveradresse». Skjold-innloggingen går via serveren, så appen spør etter adressen først hvis den ikke kjenner den, og
går rett videre til Skjold når serveren har det slått på.

Serveradresse, så brukernavn/e-post og passord (`POST /api/auth/login`), eller **«Logg inn med Skjold»**: appen henter
`GET /api/auth/skjold/config` (`client_id`, `authorization_endpoint`, `scope`, samme som i Skjold Bilder), lager PKCE
(S256), åpner Skjold i systemets nettleserark (expo-web-browser) med redirect `skjolddrive://auth`, og bytter koden med
`POST /api/auth/skjold/app {code, code_verifier, redirect_uri}`. Er serveren ny (`needsAdmin`), lages administratoren.
Tokenet lagres i Keychain/Keystore (expo-secure-store).

## Mappene

- `app/` – skjermene (expo-router). `velkommen.tsx` og `login.tsx` før innlogging. `(drive)/` har fanene, og hver fane
  er en mappe med sin egen Stack: `(hjem)/index.tsx`, `(filer)/` (`filer`, `sok`), `(delt)/delt.tsx` og `(meg)/` (`meg`,
  `prosjekter`, `prosjekt`, `etiketter`, `aktivitet`, `nylige`, `stjernemerket`, `papirkurv`, `offline`,
  `innstillinger`). Mappenavnene i parentes er ikke med i adressen. `fil.tsx` er forhåndsvisningen.
- `src/components/Shell.tsx` – `NativeShell` (iOS) og `Shell` (Android og web). `TabStack` legger en egen
  `SafeAreaProvider` inne i hver fane på iOS, så `useSafeAreaInsets()` gir fanens trygge område (med fanelinja), og
  sidene legger like mye luft nederst. Systemet tegner selv kanteffekten (scroll edge) under glasset.
- `src/components/Glass.tsx` – `GlassIconButton`, de runde glassknappene øverst.
- `src/core/` – ren TypeScript uten React Native: klienten (`client.ts`), stier, sortering, filtyper, biter,
  offline-planen og Skjold-ringen. Testes i `tests/`.
- `src/api.ts` – innloggingen og klienten for hele appen. `src/uploads.ts` – opplastingskøen. `src/offline.ts` –
  nedlasting og synk. `src/actions.ts` – det du kan gjøre med en fil.
- `src/components/` – lista/rutenettet, arkene (`Sheet`, `EntrySheet`, `AddSheet`), tegningene (`Art`: mappene og
  velkomstbildet), lagringskortet, forhåndsvisningen, mappevelgeren, skallet, dialogene og ringen.
- `src/theme.ts` – mørk og lys palett. Stiler som bruker fargene lages med `themed(() => StyleSheet.create(...))`, og
  skallet tegnes på nytt når temaet byttes.
- `scripts/` – falsk server, ikoner, Xcode og Android Studio.

Lisens: MIT (se `LISENS.md` i roten).

## Oppsett og innlogging

Samme «radar-stil» som de andre Skjold-appene: Skjold-merket i pulserende sirkler, «Finn serveren din» med
lokal adresse (hjemme), ekstern adresse (ute) og søk på hjemmenettet, og «Logg inn» med serverbrikken og
«Logg inn med Skjold» først. Byggeklossene ligger i `src/oppsett/` (lik kopi i `bilder/app/src/oppsett/`).
Hjemme bruker appen den lokale adressen når den svarer, ellers den eksterne (`api.pickAddress`).
Uten `expo-network` vet ikke Drive hvilket nett telefonen er på, så søket prøver de vanligste hjemmenettene.
