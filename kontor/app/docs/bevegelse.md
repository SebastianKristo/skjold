# Bevegelse i Skjold Kontor

Felles verdier for alle Skjold-appene. Diskré, rask og fysisk. Ingen funksjoner er tatt bort.

## Verdiene

| | Verdi | Brukes til |
|---|---|---|
| Kort | 120 ms | Trykk, hover og farge |
| Middels | 220 ms | Menyer, faner, undersider i et ark, lister |
| Lang | 340 ms | Ark og dialoger |
| Toning | 150 ms | Innhold som kommer når det er lastet |
| Ut | ca. 70 % av inn | Alt som går bort |
| Kurve inn | `cubic-bezier(.2,.8,.2,1)` | Det som kommer |
| Kurve ut | `cubic-bezier(.4,0,1,1)` | Det som går |
| Fjær | stivhet 380, demping 34 | Det som slippes (trykk, dra), med farten fra fingeren |
| Trykk | 0,97 (store kort og rader 0,985) | Alle trykkflater, med en gang |
| Lister | 7 pt opp, 25 ms mellom, høyst 8 | Nye elementer |

Verdiene står i `src/logikk/bevegelse.ts` (testet i `tests/bevegelse.test.ts`). Animasjonene står i `src/bevegelse.tsx`.
Alt går på native driver: bare transform og opasitet animeres.

## Hvor de brukes

- **Trykk** (`src/components/Trykk.tsx`): krymper med en gang og fjærer tilbake uten å sprette. Lett dunk ved klikk,
  middels ved langt trykk. Flater som før hadde sin egen skala ved trykk, bruker nå denne.
- **Ark** (`src/redigering/Ark.tsx`): glir opp og vokser fra 0,96, går ut raskere. Dra i toppen (håndtaket) for å lukke:
  følger fingeren, motstand oppover, lukkes på avstand eller fart, fjærer tilbake ellers. Undersidene glir inn fra
  høyre og tilbake fra venstre. Fanene i Format (Tekst, Celle, Tall …) har en flate som glir, og innholdet glir etter.
- **Menyer** (`src/redigering/Meny.tsx`): vokser fra 0,96 ut fra hjørnet ved knappen, og krymper tilbake dit.
  Undermenyene glir inn. Brytere gir et lett dunk.
- **Ut-animasjoner** (`app/rediger.tsx`, `useBeholdt`): menyer, ark og dialoger blir stående til de har animert ut.
- **Dialoger** (`Valgdialog` i `src/redigering/Lagring.tsx`): dempingen toner, dialogen vokser fra 0,96.
- **Beskjeder** (`src/redigering/Beskjed.tsx`): toner inn og ut med kurvene (uten sprett).
- **Formatlinja** toner inn og glir 8 pt opp når du skriver. **Ventingen** («Åpner …») toner bort.
- **Kapselen nederst** (Regneark): fanene glir inn fra høyre, verktøyene tilbake fra venstre.
- **Fil-arket** (`src/redigering/FilArk.tsx`): Send en kopi og Eksporter glir inn; bryteren gir et lett dunk.
- **Segmentvelgeren** (Nylige, Favoritter, Delt) og pillene: den valgte flaten glir, lett dunk ved bytte.
- **Lister** (Hjem, Drive, Søk, iPad): filene toner inn og glir opp etter hverandre. Mens lista hentes, står et
  skjelett med samme form som radene og puster svakt (i stedet for en snurr).
- **Startvinduet** (Mac og Windows, `drive/web/src/startvindu/`): samme verdier i CSS. Innhold toner inn bare når noe
  nytt kommer, skjeletter mens listene hentes, mykt hover og trykk.
- **Kontor for Mac og Windows** (`kontor/desktop/src/*.css`): knapper krymper ved trykk, felt og meldinger har myke
  overganger, innloggingen toner inn.

## «Reduser bevegelse»

Med «Reduser bevegelse» på (iOS, Android, `prefers-reduced-motion` på web) flytter og skalerer ingenting: alt toner
kort (120 ms), trykk gir bare fargen, og skjelettene står stille.

## Må prøves på enhet

Fjæren ved slipp, dra-for-å-lukke på arkene, at glasset (Liquid Glass) ser riktig ut mens det toner, og at
haptikken ikke kommer dobbelt.
