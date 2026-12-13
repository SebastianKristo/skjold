# «Hva er nytt» i Skjold Bilder

Arket som forteller om nyhetene etter en oppdatering. Samme oppførsel og utseende som i Skjold Notat
(`notat/src/nyheter.mjs` og `notat/src/Nyheter.jsx`).

## Filene

| Fil | Hva |
|---|---|
| `src/nyheter.ts` | Listen (`NYHETER`) og den rene logikken: ny installasjon, usette, sett. Samme fil for iPhone, iPad, Android og web |
| `src/components/Nyheter.tsx` | Arket (`NyheterArk`), verten i rotoppsettet (`NyheterVert`) og `visAlleNyheter()` |
| `src/components/NyheterTegning.tsx` | Tegningene, én per nyhet (react-native-svg, egne motiver) |
| `app/_layout.tsx` | `<NyheterVert>` med `klar`, `innlogget` og `tillatt` (ikke på innloggings- og oppsettsidene) |
| `app/(tabs)/(bibliotek)/innstillinger.tsx` | Innstillinger → Om → «Hva er nytt» viser hele listen igjen |
| `test/nyheter.test.ts` | Testene (`npm test`) |

## Oppførsel

- Arket vises én gang etter en oppdatering som har nyheter brukeren ikke har sett, 0,9 sekunder etter at appen er klar.
- Ny installasjon: første gang appen starter uten innlogging, lagres alle id-ene som sett. Arket vises da ikke.
- Aldri under innlogging eller oppsett. Logger du ut mens arket står, lukkes det uten å merke noe som sett.
- «Sett» lagres lokalt per id under nøkkelen `nyheter-sett` (JSON-fil i dokumentmappen på telefon, `localStorage` på web).
- `plattformer` styrer hvor en nyhet vises: `ios` (iPhone og iPad), `ipad`, `android`, `web`. `tekstFor` gir egen tekst per plattform.

## Utseende og bevegelse

- Mørk flate (`colors.card`), gyllen tegneflate (`#F0C46A` → `#D9A441`), Sora i tekst. Knappen «Neste» / «Skjønner» i gull.
- Telefon: nederst i nesten full høyde, 8 pt fra kantene og runde hjørner (40). Brede skjermer (fra 700 pt): midt på, høyst 440 × 720.
- Arket kommer inn på 340 ms og går ut på 240 ms med de felles kurvene (`VARIGHET.lang`, `VARIGHET.langUt`, `KURVE_INN`, `KURVE_UT`).
- Bla sideveis med fingeren (gummi i endene, 50 pt) eller med knappen. Ny side glir 48 pt inn fra riktig side.
  Slipp under 60 pt og sakte: fjærer tilbake med `FJAER`. Dra ned for å lukke på telefon (`skalLukke` i `src/sveip.ts`).
- «Reduser bevegelse»: bare toning, ingen flytting eller skalering.

## Legg til en nyhet

Øverst i `NYHETER` i `src/nyheter.ts`. Les kommentaren øverst i filen. Kort: unik id som aldri endres, tittel og tekst på
norsk bokmål, en tegning, og plattformene der funksjonen finnes. Testen sjekker at id-ene er unike og at hver plattform
har minst to nyheter.
