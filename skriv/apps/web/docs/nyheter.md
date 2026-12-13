# «Hva er nytt» i Skjold Skriv

Et ark som forteller om nyheter etter en oppdatering. Gjelder web, Mac/Windows (Tauri) og mobilappene (Capacitor),
som alle bruker denne web-appen. Samme oppførsel og utseende som Skjold Notat og de andre Skjold-appene.

| | |
|---|---|
| Lista | `src/nyheter/skriv.ts`. Plattformene: `web`, `mac`, `desktop` (Windows), `ios`, `android` |
| Arket | `src/nyheter/ark.ts` + `ark.css` (kopi av `drive/web/src/nyheter/`; endrer du én, endre begge) |
| Tegningene | `src/nyheter/tegninger.ts` |
| Vises | i `main.tsx` når editoren er tegnet og du var logget inn fra før. Aldri under innlogging eller oppsett |
| «Hva er nytt» | profilmenyen (og Konto-arket på mobil) |
| Lagret i | localStorage `skjold-skriv:nyheter-sett` (per id) |

Verdiene (farger, mål og bevegelse) står i `drive/docs/nyheter.md`. Bevegelsen bruker `--bev-*` fra `src/theme.css`;
«Reduser bevegelse» gir bare korte toninger.

Ny nyhet: legg den øverst i lista med en ny id som aldri endres. Kort og klart, på bokmål, bare om ting som finnes.
