# «Hva er nytt» i Skjold Drive

Et ark som forteller om nyheter etter en oppdatering. Samme oppførsel og utseende som Skjold Notat
(`notat/src/Nyheter.jsx`) og de andre Skjold-appene.

## Oppførsel

- Arket vises **én gang** etter en oppdatering som har nyheter du ikke har sett.
- **Aldri** på en ny installasjon eller under innlogging. Regelen: var du logget inn da appen startet, er det en
  oppdatering. Måtte du logge inn, regnes alle nyhetene som sett.
- «Sett» lagres lokalt per id. En id endres aldri.
- Fast vei tilbake: «Hva er nytt» viser hele lista igjen, også det som er sett.

## Hvor

| Klient | Lista | Arket | «Hva er nytt» | Lagret i |
|---|---|---|---|---|
| Web (`drive/web`) | `src/nyheter/drive.ts` (`web`) | `src/nyheter/ark.ts` + `ark.css` | Innstillinger › Om | localStorage `skjold-drive:nyheter-sett` |
| Mac og Windows (`drive/desktop`) | samme fil (`desktop`) | samme ark | Innstillingsvinduet › Valg | localStorage i vinduet |
| App (`drive/app`) | `src/nyheter.ts` | `src/components/NyheterArk.tsx` | Innstillinger › Om | JSON-fila `nyheter-sett` |
| Finder (`drive/mac`) | `App/Nyheter.swift` | samme fil | Vinduet og menylinjen | UserDefaults `nyheter-sett` |

Logikken: `drive/web/src/nyheter/nyheter.ts` (web) og `drive/app/src/core/nyheter.ts` (Expo, med tester i
`tests/nyheter.test.ts`). Expo-logikken og -tegningene (`src/core/nyhetstegninger.ts`) deles med Kontor-appen.
Web-arket og -tegningene (`src/nyheter/tegninger.ts`) brukes også av Kontor for Mac og Windows, og Skjold Skriv har en kopi.

## Utseende

| | Verdi |
|---|---|
| Flate | `#141415`, alltid mørk. Tekst `#f2f2ee`, dempet `#a3a39e` |
| Bildet | gradient `#f6d78f → #e9b85a → #c98a2c`, egne SVG-tegninger (mørkt `#141416`, papir `#f2f2ee`, gull) |
| Knappen | `#F0C46A → #D9A441`, tekst `#0B0B0C`, «Neste» / «Fortsett» |
| Skrift | Sora (tittel 24, tekst 16,5; 22/15 i bredt oppsett) |
| Telefon | nederst i nesten full høyde, 8 px fra kantene, hjørner 36. Dra ned for å lukke |
| Bredt (fra 700 px / `WIDE`) | midt på skjermen, 440 × høyst 680, hjørner 28 |
| Bevegelse | inn 340 ms (ark) / 220 ms (bredt og bytte av nyhet), ut 240 / 160 ms, kurvene `.2,.8,.2,1` og `.4,0,1,1` |
| Bla | sideveis med motstand i endene (`d·50/(d+50)`), 60 px eller et kast bytter nyhet |
| Reduser bevegelse | bare korte toninger (120 ms inn, 100 ms ut) |

## Legge til en nyhet

Legg den øverst i lista til klienten, med en ny id. Bruk samme id i de andre klientene når nyheten gjelder flere.
Skriv kort, på bokmål, og bare om ting som finnes.

## Nyheter som er lagt inn

- `drive-medievisning` (18.12.2026) gir web og mobil samme oppsett for bilder og videoer som i Skjold Bilder. Roter og speilvend påvirker bare visningen. «Last ned original» henter den uendrede filen.

- `drive-laaste-mapper` (13.12.2026): låste mapper med eget passord.
  - Tegningen `laast-mappe` er en mappe med et gyllent skjold og en hengelås. Den ligger i `web/src/nyheter/tegninger.ts` og `app/src/core/nyhetstegninger.ts`.
  - Web (`web/src/nyheter/drive.ts`, `web`) og appen (`app/src/nyheter.ts`, som nevner Face ID, Touch ID og fingeravtrykk).

