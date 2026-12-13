# «Hva er nytt» i Skjold Backup

Et ark som forteller om nyheter én gang etter en oppdatering. Samme oppførsel og utseende som i Skjold Notat og de
andre Skjold-appene. Alt ligger i `public/hva-er-nytt.js` (lista står øverst, med hvordan du legger til en nyhet).
`public/index.html` laster fila og bruker den via `window.hvaErNytt`.

- Vises én gang etter en oppdatering, når du er logget inn og oppsettet er ferdig. Aldri på innloggingen, i oppsettet
  eller oppå en annen dialog.
- Ny nettleser (ingen `hytte.*`-valg og ingen service worker fra før): alt regnes som sett.
- «Sett» lagres per id i `localStorage` (`hytte.hvaErNyttSett`).
- Hele lista: Innstillinger → «Hva er nytt» → «Vis nyhetene».

| Verdi | Token | Brukes til |
|---|---|---|
| Mørk flate | `#0b0b0c`, tekst `#f2f2ee` (Skjold-merkevaren) | Arket er mørkt også i lyst tema |
| Gull | `#f0c46a`, `--gold` | Bildet øverst og knappen |
| Skrift | Onest (Backup sin) | Alt |
| Inn | `--t-lang` med `--inn` | Arket glir opp (smal skjerm) eller vokser fra `--skala-inn` (bredt) |
| Ut | `--t-middels` med `--ut` | Arket lukkes |
| Bla | `--t-middels` med `--inn` | Neste og forrige side |
| Slipp | `--fjær` / `--t-fjær` | Tilbake på plass etter dra |

Bla sideveis med fingeren (motstand i endene) eller «Neste». Dra ned for å lukke på smal skjerm. Esc lukker, piltastene
blar. Med «Reduser bevegelse» blir det bare korte toninger (150 ms).
