# «Hva er nytt» i Skjold Musikk-appen

Et ark som forteller om nyheter etter en oppdatering. Samme oppførsel som i Skjold Notat (`notat/src/Nyheter.jsx`).
Gjelder iPhone, iPad, Android og web (også web-klienten som serveren deler ut, den er den samme Expo-appen).
Apple Watch har ikke arket.

## Filer

| Fil | Hva |
|---|---|
| `src/nyheter.ts` | Listen (id, tittel, tekst, illustrasjon, plattformer) og ren logikk. Slik legger du til en nyhet står øverst. |
| `src/components/Nyheter.tsx` | Arket, tegningene, `startNyheter()`, `visNyheter()` og `NyheterHost` |
| `app/_layout.tsx` | `startNyheter()` ved oppstart, `NyheterHost` i roten |
| `Innstillinger → Appen` | Raden «Hva er nytt» viser hele listen igjen, også de som er sett |
| `test/nyheter.test.ts` | Ny installasjon, oppdatering, plattform og lagring |

## Oppførsel

- **Sett** lagres per id under `klang.nyheterSett` (Keychain/Keystore på telefon, `localStorage` på web).
- **Ny installasjon:** finnes ingen lagret liste og ingen innlogging (`klang.token`) ved oppstart, regnes alt som sett.
  Arket vises ikke.
- **Oppdatering:** finnes innloggingen, men ingen lagret liste, er ingenting sett. Arket vises én gang.
- **Aldri under innlogging:** arket venter til brukeren er logget inn og ikke står på innlogging,
  «Logg inn med Skjold» (også `finn`, tilbake fra Skjold Cloud) eller QR-innlogging. Så venter det 1,2 s, så appen rekker å tegne seg.
- Når arket lukkes (knappen, dra ned, trykk utenfor, tilbake på Android), merkes nyhetene som sett.

## Utseende og bevegelse

| Del | Verdi |
|---|---|
| Arket | `colors.surface`, hjørner 40, telefon: 8 pt fra kantene og 14 pt under statuslinja; bredt: midt på, maks 440 × 720 |
| Tegneflaten | Gull-gradient `#F6D78F → #E9B85A → #C98A2C`, hjørner 32. Enkle SVG-tegninger (egne motiver) |
| Merket | «Nytt i Skjold Musikk» med Skjold-merket i et glasskort (`Glass`, Liquid Glass på iOS 26) |
| Tekst | Sora: tittel 24 fet, tekst 17 i `textDim` |
| Knappen | Gull `#F0C46A → #D9A441`, høyde 56, tekst `#0B0B0C`: «Neste», og «Fortsett» på den siste |
| Inn | `FJAER.ark` (telefon: glir opp; bredt: vokser fra 0,96 og toner) |
| Ut | `utAnim` med `DUR.lang` (70 %) |
| Bla | Følger fingeren sideveis, `gummi(…, 50)` i endene, bytter ved 60 pt eller et kast. Ny nyhet glir 56 pt inn med `FJAER.ark` og toner inn med `DUR.middels`. Valg-dunk |
| Dra ned (telefon) | Lukker ved 140 pt eller et kast, ellers `fjaer` tilbake med farten |
| «Reduser bevegelse» | Ingen flytting: arket og nyhetene toner (`DUR.kort`) |
