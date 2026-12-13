# «Hva er nytt» i Skjold Glimt

Et ark som forteller om nyheter én gang etter en oppdatering. Samme oppførsel og utseende som i Skjold Notat og de
andre Skjold-appene. Alt ligger i `public/hva-er-nytt.js` (lista står øverst, med hvordan du legger til en nyhet).

- Vises én gang etter en oppdatering, bare inne i appen: aldri på innloggingen, i oppsettet eller oppå en meny eller dialog.
- Ny nettleser (ingen `glimt-panel` og ingen service worker fra før): alt regnes som sett.
- «Sett» lagres per id i `localStorage` (`glimt-hva-er-nytt-sett`).
- Hele lista: menyen under navnet ditt → «Hva er nytt».

| Verdi | Token | Brukes til |
|---|---|---|
| Mørk flate | `--bg`, `--tekst` | Bakgrunnen og arket |
| Gull | `--gull-lys`, `--gull` | Bildet øverst og knappen |
| Skrift | Sora | Alt |
| Inn | `--t-lang` med `--inn` | Arket glir opp (smal skjerm) eller vokser fra `--skala-inn` (bredt) |
| Ut | `--t-middels` med `--ut` | Arket lukkes |
| Bla | `--t-middels` med `--inn` | Neste og forrige side |
| Slipp | `--fjær` / `--t-fjær` | Tilbake på plass etter dra |
| Trykk | `--trykk` | Knappen |

Bla sideveis med fingeren (motstand i endene) eller «Neste». Dra ned for å lukke på smal skjerm. Esc lukker, piltastene
blar. Med «Reduser bevegelse» blir det bare korte toninger (150 ms).
