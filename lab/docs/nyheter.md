# «Hva er nytt» i Skjoldlab, Skjold Kalender og Skjold Huske

Et ark som forteller om nyheter én gang etter en oppdatering. Samme oppførsel og utseende som i Skjold Notat og de
andre Skjold-appene.

## Lista

Én fil for alle klientene: `shared/hva-er-nytt.json`. Slik legger du til en nyhet (står også øverst i fila):

1. Legg den øverst, med en ny `id` som aldri har vært brukt. Id-en er det som lagres som «sett».
2. `versjon` er versjonen i `CHANGELOG.md` der nyheten står.
3. `apper`: `skjoldlab`, `kalender` og/eller `huske` (Skjold Huske for iPhone, iPad og Mac; bygget med `HUSKE` i `apps/ios/project.yml`). `plattformer`: tom liste = alle, ellers `web`, `ios`, `mac`, `android`.
4. Tittel maks 40 tegn, tekst maks 220 tegn, korte setninger på norsk.
5. `illustrasjon` må finnes på alle klientene (se under). `test/hva-er-nytt.test.js` sjekker det.

Serveren sender lista på `GET /api/hva-er-nytt` (web). iOS og Android bygger fila inn i appen.

## Når arket vises

- Én gang etter en oppdatering med nyheter brukeren ikke har sett. «Sett» lagres per id på enheten.
- Aldri etter en ny installasjon: ikke innlogget første gang koden kjører (iOS, Android), eller ny nettleser uten
  Skjoldlab-data (web: `hl_uid` eller service worker). Da regnes alt som sett.
- Aldri på innloggingen, under oppsettet av profilen eller oppå en annen dialog.
- Når arket har noe å vise, venter kortet «Nytt i denne versjonen» (`/api/whatsnew`) til neste gang. Kortet merkes
  som sett, og finnes fortsatt der det fantes før.
- Alltid tilgjengelig med hele lista: Innstillinger → «Hva er nytt» (web: Widgets og apper; Skjoldlab på iOS: Avansert;
  Skjoldlab på Android: Appen; Kalender: Innstillinger, på Mac under Sikkerhet; Huske: profilmenyen og Innstillinger → Visning).

## Utseende og bevegelse

| Verdi | Token | Brukes til |
|---|---|---|
| Mørk flate | `--ds-skjold-konto-secondary-surface` / `DS.SkjoldKonto` / `DsSkjoldKonto` | Bakgrunnen og arket |
| Gull | `--ds-skjold-konto-fill-start` / `fill-end` | Bildet øverst og knappen |
| Inn | `--ds-motion-page` med `--ds-ease-emphasized` | Arket glir opp (telefon) eller vokser fra `--ds-motion-scale-sheet` (bredt) |
| Ut | `--ds-motion-normal` med `--ds-ease-exit` | Arket lukkes |
| Bla | `--ds-motion-normal` | Neste og forrige side |
| Slipp | `--ds-motion-release` / `DS.Motion.spring` / `DsMotion.spring()` | Tilbake på plass etter dra |
| Reduser bevegelse | `--ds-motion-reduced-fade` | Bare korte toninger |

Telefon: arket legger seg nederst i nesten full høyde og dras ned for å lukkes. Bredt vindu (minst 700 punkter):
midt på skjermen. Bla sideveis med fingeren (motstand i endene) eller med «Neste». Tegningene er enkle vektorer
i Skjold-stil, én per nyhet.

## Filene

| Klient | Arket | Reglene og lagringen |
|---|---|---|
| Web | `public/js/hva-er-nytt.js`, `public/css/pages/hva-er-nytt.css` | Samme fil, `localStorage` (`hl_hva_er_nytt_sett`) |
| iOS, iPad, Mac | `apps/ios/Kalender/Sources/HvaErNyttArk.swift` | `apps/ios/SharedKal/Core/HvaErNytt.swift`, `UserDefaults` (`hvaErNytt.sett`) |
| Android | `ui/HvaErNyttArk.kt` i `:app` og `:kalender` | `:felles` `HvaErNytt.kt` (testet med JUnit), `HvaErNyttLager.kt` |
| Server | `server/system/hva-er-nytt.js` | |
