# «Hva er nytt» i Skjold Bifrost

Et ark som forteller om nyheter én gang etter en oppdatering. Samme oppførsel og utseende som i Skjold Notat og de
andre Skjold-appene. Android-appen og startsiden i utvidelsen har hver sin liste, fordi nyhetene er forskjellige.

## Android

- Lista: `android/app/src/main/java/no/kristo/skjold/nettleser/nyheter/HvaErNytt.kt` (øverst står hvordan du legger til en nyhet).
- Arket: `ui/HvaErNyttArk.kt`. Det vises fra `MainActivity`, over nettleseren.
- Ny installasjon (`firstInstallTime` = `lastUpdateTime`): alt regnes som sett. «Sett» lagres i `SharedPreferences` (`hva_er_nytt`).
- Hele lista: Innstillinger → Om Skjold Bifrost → «Hva er nytt».
- Farger: `Farger.bakgrunn`, `Farger.flate`, `Farger.tekst`, `Farger.gull` og `Farger.gullDyp` (Skjold-gull, lagt til i `Tema.kt`).
  Bevegelse: `Bevegelse.LANG`/`MIDDELS`, `Inn`/`Ut`, `fjaer()`, `SKALA_INN`. Skrift: Sora.

## Startsiden (utvidelsen)

- Lista: `utvidelse/felles/nyheter.js`. Arket: `utvidelse/start/hva-er-nytt.js`.
- Bakgrunnen (`bakgrunn.js`) lagrer `hvaErNyttSett` i `storage.local` når utvidelsen installeres (alt sett) eller
  oppdateres (tom liste). Uten lagret liste vises ingenting.
- Hele lista: «Tilpass Bifrost» → «Hva er nytt».
- Farger og bevegelse fra `felles/skjold.css`: `--bakgrunn`, `--tekst`, `--gull-lys`, `--gull`, `--skrift`,
  `--t-lang`/`--t-middels`, `--inn`/`--ut`, `--fjær`, `--skala-inn`.

## Felles

Telefon og smalt vindu: arket legger seg nederst i nesten full høyde og dras ned for å lukkes. Bredt (minst 700): midt
på skjermen. Bla sideveis med fingeren (motstand i endene) eller «Neste». Med «Reduser bevegelse» eller «Fjern
animasjoner» blir det bare korte toninger.
