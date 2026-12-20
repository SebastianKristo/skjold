# Skjold Bilder i Xcode – arbeidsregler for Claude

Denne fila er for Claude i Xcode (og andre som endrer Bilder-appen). Eieren spør på norsk og vil ha svar på norsk
(bokmål), med korte, klare setninger. Gjør endringen eieren ber om, vis hva du endret, og si fra om noe ikke er testet.
Reglene for hele repoet står i `CLAUDE.md` på rota.

## Hva dette er

- **Skjold Bilder** er bildene og videoene dine, på egen server. Den bygger på **Immich (AGPL-3.0)**; se `NOTICE.md`.
- Denne mappa (`bilder/app/`) er appen for iPhone, iPad og Android, og web-appen som serveren leverer. Den er laget med
  **Expo (React Native), TypeScript og expo-router**. Nesten all kode er TypeScript, ikke Swift.
- Bundle-ID `no.kristo.skjold.bilder`. API-et står i `bilder/docs/KONTRAKT.md`.
- Mac-appen er noe annet: `bilder/desktop/` (Tauri). Den bygges ikke i Xcode.

## Xcode-prosjektet lages av Expo

- `ios/` lages av `npx expo prebuild -p ios --clean` og er **ikke i git**. Alt du endrer der, forsvinner neste gang.
- Kjør `./scripts/xcode.sh` på Macen. Den kjører `npm ci`, `expo prebuild`, `pod install` og åpner
  `ios/SkjoldBilder.xcworkspace`. Åpne alltid `.xcworkspace`, ikke `.xcodeproj`.
- Innstillinger (navn, ikoner, rettigheter, Info.plist) endres i `app.config.ts`. Egen native kode ligger i
  `modules/` (Expo-moduler, f.eks. `modules/skjold-del`).
- Be eieren kjøre `./scripts/xcode.sh` på nytt etter endringer i `app.config.ts`, `package.json` eller `modules/`.

## Hvor ting ligger

| Hva | Hvor |
|---|---|
| Sidene (expo-router) | `app/`, fanene i `app/(tabs)/` |
| Skallet, fanelinja og sidepanelet | `src/components/Shell.tsx`, `src/sidepanel*.ts`, `src/toppfelt*.ts` |
| API og data | `src/api.ts`, `src/store.ts`, `src/types.ts` |
| Farger og stil | `src/theme.ts`, `src/glassForm.ts` |
| Nyheter etter oppdatering | `src/nyheter.ts` |
| Tester | `test/*.test.ts` |

Logikk som skal testes ligger i egne `…Logikk.ts`-filer uten React, med tester i `test/`.

## Regler

1. **Norsk** i alt brukeren ser og i kommentarer. Klart språk, korte setninger.
2. **Design:** Skjold-merkevaren (Sora og IBM Plex Mono, gull `#D9A441`/`#F0C46A`, mørk bakgrunn `#1D1D1E`). Bruk verdiene
   i `src/theme.ts`, ikke nye fargekoder rundt omkring. iOS 26 bruker Liquid Glass (systemets fanelinje og glassknapper).
3. **Originalt design.** Immich er motoren, men navnet brukerne ser er **Skjold Bilder**. Kopier aldri logoer eller
   grafikk fra Immich, Apple Bilder, Google Foto eller andre.
4. **Ikke fjern funksjoner** eieren ikke har bedt om å fjerne. Spør først.
5. Alt må virke på iPhone, iPad, Android og web, siden det er samme kode. Bruk `Platform.OS` der de skiller seg.
6. **Ingen hemmeligheter, private IP-er eller egne domener** i koden. Bruk `192.168.1.20` og `bilder.eksempel.no`.

## Versjon

- Øk `version` i `app.config.ts` og `package.json` (0.2.4 → 0.2.5 for småting), og legg nyheten inn i `src/nyheter.ts`
  når det er noe brukeren merker. Byggnummeret settes automatisk.

## Teste

- `npm test` og `npx tsc --noEmit` i `bilder/app`.
- I Xcode: bygg målet **SkjoldBilder** på en iPhone-simulator, og på iPad om endringen gjelder oppsettet.
- Uten server: `node scripts/falsk-server.mjs` gir en falsk server på http://localhost:2290 (`admin@eksempel.no` / `skjold123`).
- Si alltid hva du har bygget og sett, og hva som ikke er prøvd.

## Git og TestFlight

- **Commit bare når eieren ber om det.** Lag da en gren (`bilder/<kort-navn>`), skriv en kort commit-melding på norsk,
  og push. Eieren (eller Claude i skyen) merger.
- Når endringen kommer på `main`, bygger arbeidsflyten «Bilder – app» Android-appen og iOS-appen (til TestFlight)
  automatisk, fordi den følger med på `bilder/app/**`.
- Ikke lag tagger og ikke endre arbeidsflytene i `.github/` fra Xcode.
- Commit aldri `ios/`, `android/`, `node_modules/`, `build/` eller `DerivedData/`.
