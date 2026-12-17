# Skjold Musikk i Xcode – arbeidsregler for Claude

Denne fila er for Claude i Xcode (og andre som endrer Musikk-appen). Eieren spør på norsk og vil ha svar på norsk
(bokmål), med korte, klare setninger. Gjør endringen eieren ber om, vis hva du endret, og si fra om noe ikke er testet.
Reglene for hele repoet står i `CLAUDE.md` på rota.

## Hva dette er

- **Skjold Musikk** er musikkbiblioteket, podkastene og radioen. Serveren (`musikk/server/`) samler Navidrome, Jellyfin
  og Plex. Internt heter den fortsatt «Klang» mange steder (`SkjoldKlang`, `KLANG_*`). Navnet brukerne ser er
  **Skjold Musikk**.
- Denne mappa (`musikk/app/`) er appen for iPhone, iPad, Android, web og Apple Watch. Den er laget med
  **Expo (React Native) og TypeScript**. Det meste du endrer er TypeScript i `src/` og `app/`.
- Swift finnes i:
  - `ios/SkjoldWatch/` (Apple Watch-appen)
  - `ios/SkjoldWidget/` og `widgets/ios/` (widgetene)
  - `modules/` (egne Expo-moduler: `klang-airplay` for AirPlay og `klang-lan` for søk på hjemmenettet)
- Mac-appen er noe annet: `musikk/desktop/` (Tauri). Den bygges ikke i Xcode.

## Xcode-prosjektet

- `ios/` **er i git** her, med `SkjoldKlang.xcodeproj`, klokka og widgeten. Endringer der blir med.
- Første gang på Macen, i `musikk/app`:

  ```bash
  npm ci
  ```

  ```bash
  cd ios && pod install && cd ..
  ```

  ```bash
  bash scripts/sett-team.sh
  ```

  ```bash
  open ios/SkjoldKlang.xcworkspace
  ```

- Åpne alltid `SkjoldKlang.xcworkspace`, ikke `.xcodeproj`. `sett-team.sh` setter Team på alle målene (appen, widgeten
  og klokka).
- Kjør `pod install` på nytt etter endringer i `package.json` eller `modules/`.
- Ikke kjør `expo prebuild --clean` uten at eieren ber om det. Det lager `ios/` på nytt og fjerner klokka og widgeten.
  Se `musikk/docs/ios-publisering.md`.

## Hvor ting ligger

| Hva | Hvor |
|---|---|
| Sidene | `app/` |
| Spilleren og køen | `src/player.ts`, `src/playerSession*.ts` |
| API mot serveren | `src/api.ts` |
| Casting (Lyrion, Skjold-enheter, AirPlay, DLNA) | `src/cast/` |
| Farger og stil | `src/theme.ts`, `src/brand.ts` |
| Nyheter etter oppdatering | `src/nyheter.ts` (se `docs/nyheter.md`) |
| Klokka | `ios/SkjoldWatch/` |
| Widgetene | `ios/SkjoldWidget/`, `widgets/ios/` |

## Regler

1. **Norsk** i alt brukeren ser og i kommentarer. Klart språk, korte setninger.
2. **Design:** Skjold-merkevaren (Sora og IBM Plex Mono, gull `#D9A441`/`#F0C46A`, mørk bakgrunn `#0B0B0C`). Bruk verdiene
   i `src/theme.ts`, ikke nye fargekoder rundt omkring. iOS 26 bruker Liquid Glass.
3. **Originalt design.** Ta gjerne inspirasjon fra andre musikkapper, men kopier aldri logoer, navn, ikoner eller
   grafikk fra Spotify, Apple Musikk, Plex, Navidrome eller andre.
4. **Ikke fjern funksjoner** eieren ikke har bedt om å fjerne. Spør først.
5. Alt må virke på iPhone, iPad, Android og web, siden det er samme kode. Bruk `Platform.OS` der de skiller seg.
6. **Ingen hemmeligheter, private IP-er eller egne domener** i koden. Bruk `192.168.1.20` og `musikk.eksempel.no`.

## Versjon og «Nytt»

- Øk `MARKETING_VERSION` for alle målene i Xcode-prosjektet (appen, widgeten og klokka), og `version` i `app.config.ts` og
  `package.json`.
- Legg en nyhet i `src/nyheter.ts` når det er noe brukeren merker.
- Byggnummeret settes automatisk.

## Teste

- `npx tsc --noEmit` i `musikk/app`. Endrer du serveren: `cd musikk/server && npm test`.
- I Xcode: bygg skjemaet **SkjoldKlang** på en iPhone-simulator. Endrer du klokka eller widgetene, bygg dem også.
- Si alltid hva du har bygget og sett, og hva som ikke er prøvd, for eksempel på ekte klokke eller med AirPlay.

## Git og TestFlight

- **Commit bare når eieren ber om det.** Lag da en gren (`musikk/<kort-navn>`), skriv en kort commit-melding på norsk,
  og push. Eieren (eller Claude i skyen) merger.
- Når endringen kommer på `main`, bygges Musikk automatisk:
  - «Musikk – TestFlight» for iPhone, iPad og klokka
  - «Musikk – Android»
  - Begge følger med på `musikk/app/**`.
- Ikke lag tagger og ikke endre arbeidsflytene i `.github/` fra Xcode.
- Commit aldri `ios/Pods/`, `node_modules/`, `build/`, `DerivedData/` eller brukerfiler (`xcuserdata/`).
