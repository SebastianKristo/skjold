# Skjold Notat i Xcode – arbeidsregler for Claude

Denne fila er for Claude i Xcode (og andre som endrer Notat). Eieren spør på norsk og vil ha svar på norsk (bokmål), med
korte, klare setninger. Gjør endringen eieren ber om, vis hva du endret, og si fra om noe ikke er testet.
Reglene for hele repoet står i `CLAUDE.md` på rota.

## Hva dette er

- **Skjold Notat** er notater og databaser (tidligere Marg). Vår egen kode.
- Appen er en **web-app (React, Vite)** i `src/`. Den samme koden kjører:
  - på iPhone og iPad med **Capacitor** (Xcode-prosjektet i `ios/`)
  - på Android med Capacitor
  - på Mac med **Electron** (`electron/`, bygges ikke i Xcode)
  - i nettleseren fra serveren (`server/`, Node + Postgres)
- Nesten alt du endrer er JavaScript/JSX i `src/`, ikke Swift. Swift finnes bare i de små Capacitor-tilleggene i `native/`
  (f.eks. `native/glass` for Liquid Glass-knappene og `native/utskrift`).
- Bundle-ID `no.kristo.skjold.notat`. Navnet på hjemskjermen er «Notater».

## Xcode-prosjektet lages av Capacitor

- `ios/` lages av `npx cap add ios` og er **ikke i git**. Alt du endrer der, forsvinner neste gang.
- Kjør `bash scripts/xcode.sh` på Macen. Den installerer pakkene, bygger web-appen, lager `ios/`, legger inn ikoner,
  navn, norsk språk og `skjoldnotat://`, og åpner prosjektet. Velg målet **App**.
- Innstillinger for iOS (Info.plist, URL-skjema, språk) settes av `scripts/native-app.py`. Ikonene lages av
  `scripts/icons.mjs` og `scripts/native-icons.py`. Endre dem der, ikke i `ios/`.
- Etter endringer i `src/` må web-appen bygges på nytt: kjør `bash scripts/xcode.sh` igjen (eller `npm run build` og
  `npx cap sync ios`).

## Hvor ting ligger

| Hva | Hvor |
|---|---|
| Appen (React) | `src/` (f.eks. `App.jsx`, `Database.jsx`, `SettingsView.jsx`) |
| Velkomst (første skjerm) og paring mot Skjold OS | `src/Velkomst.jsx`, `src/paring.mjs` |
| Innloggingslaget (alle kall mot Skjold og serveren, kontrakten `Skjold-OS/Studio/INNLOGGING.md`) | `src/innlogging.mjs`, `src/innloggingApp.js`, feilmeldingene i `src/innloggingTekst.mjs` |
| PLASSHOLDER: Skjold-adresser, port og Skjold-ruter som venter på serveren. Endres bare her | `src/innloggingPlassholder.mjs` |
| Oppsett og innlogging (bare skjermer, kaller innloggingslaget) | `src/Auth.jsx`, `src/Onboarding.jsx`, `src/onboarding.css` |
| Native ting (statuslinje, tastatur, tilbake-knapp) | `src/native.js`, `src/glass.js`, `src/nativeIcon.js` |
| Merke og appikon | `src/brand.mjs`, `assets/brand/` |
| Nyheter etter oppdatering | `src/nyheter.mjs`, `src/Nyheter.jsx` (se `docs/nyheter.md`) |
| Capacitor-tillegg i Swift | `native/` |
| Tester | `test/*.test.mjs` |

## Regler

1. **Norsk** i alt brukeren ser og i kommentarer. Klart språk, korte setninger.
2. **Design:** Skjold-merkevaren (Sora og IBM Plex Mono, gull `#D9A441`/`#F0C46A`). Velkomst, oppsett og innlogging følger
   Studio i Skjold OS (`Skjold-OS/Studio/`), bygget i appens egen React-kode, og følger lyst eller mørkt tema på enheten. På iOS 26 er de faste knappene ekte Liquid Glass (`native/glass`), med
   CSS-knappene som reserve.
3. **Appikonet** er Skjold-boksen (`src/brand.mjs`). Ikke bytt det uten at eieren ber om det.
4. **Originalt design.** Kopier aldri logoer, ikoner eller grafikk fra Notion, Apple Notater eller andre.
5. **Ikke fjern funksjoner** eieren ikke har bedt om å fjerne. Spør først.
6. Alt må virke på iPhone, iPad, Android, Mac og web, siden det er samme kode.
7. **Ingen hemmeligheter, private IP-er eller egne domener** i koden. Bruk `192.168.1.20` og `notat.eksempel.no`.

## Versjon og «Nytt»

- Øk `version` i `package.json` (1.2.1 → 1.2.2 for småting). Legg en nyhet i `src/nyheter.mjs` når det er noe brukeren
  merker. Byggnummeret settes automatisk.

## Teste

- `npm test` og `npm run build` i `notat/`.
- I Xcode: bygg målet **App** på en iPhone-simulator, og på iPad om endringen gjelder oppsettet.
- Si alltid hva du har bygget og sett, og hva som ikke er prøvd.

## Git og TestFlight

- **Commit bare når eieren ber om det.** Lag da en gren (`notat/<kort-navn>`), skriv en kort commit-melding på norsk,
  og push. Eieren (eller Claude i skyen) merger.
- Når endringen kommer på `main`, bygges Notat automatisk:
  - «Notat – TestFlight» for iPhone og iPad
  - «Notat – Android»
  - «Notat – Mac»
- Ikke lag tagger og ikke endre arbeidsflytene i `.github/` fra Xcode.
- Commit aldri `ios/`, `android/`, `dist/`, `node_modules/` eller `DerivedData/`.
