# Bevegelse i Skjold Drive

Felles verdier for Skjold-appene. Diskré, raskt og fysisk. Verdiene står i `src/bevegelse.ts`
(samme fil i Skjold Bilder), på web i `drive/web/src/bevegelse.css`, og på Mac i `drive/mac/App/Tema.swift` (`Bevegelse`).

## Verdiene

| Hva | Verdi | Brukes til |
|---|---|---|
| Kort | 120 ms | Trykk, hover, farge |
| Middels | 220 ms inn, 160 ms ut | Menyer, dialoger, meldinger, fanekapselen, seksjoner |
| Lang | 340 ms inn, 240 ms ut | Ark, sidepanelet |
| Inn | `cubic-bezier(.2,.8,.2,1)` | Det som kommer inn (bremser ned) |
| Ut | `cubic-bezier(.4,0,1,1)` | Det som går ut (skyter fart) |
| Fjær | stivhet 420, demping 38 (≈ 0,93) | Trykk som slippes, ark og panel som fjærer tilbake (med farten fra fingeren) |
| Myk fjær | stivhet 300, demping 30 (≈ 0,87) | Ting som flyr et stykke (heltebildet i Bilder) |
| Trykk | 0,97 (brede flater 0,985) | Alle trykkflater (`Trykk.tsx`), med en gang fingeren ligger på |
| Lister | 7 pt opp og toning, 25 ms mellom, høyst 8 | De første radene når en mappe er lastet (`InnToning`) |
| Ark og menyer | 0,96 → 1 og toning | Dialoger, ark på iPad og web, menyer på web |

## Hvor

- **Trykk** (`components/Trykk.tsx`): krymper med en gang (120 ms), fjærer tilbake uten å sprette.
- **iPad som Filer-appen** (`components/FilerOppsett.tsx`, samme fil i Bilder):
  - Det faste sidepanelet glir inn og ut (`PanelSpor`), og innholdet ved siden av glir med (LayoutAnimation, samme tempo).
  - Panelet over innholdet (iPad stående, `PanelOver`): bakgrunnen dempes, panelet glir inn. Dra det mot venstre for å
    lukke: det følger fingeren, lukker over 35 % av bredden eller ved et kast, og fjærer tilbake ellers.
  - Fanekapselen toner inn (og vokser fra 0,96) når panelet skjules, og ut når det vises.
  - Seksjonene folder seg: pilen dreier, radene toner, og radene under glir på plass.
  - Liquid Glass: en forelder med opasitet under 1 gjør glasset flatt. Derfor toner glasset selv
    (`Glass synlig`, `glassEffectStyle` med `animate`), og bare innholdet inni får opasitet.
- **Ark** (`components/Sheet.tsx`): glir opp på telefonen (340 ms), vokser fra 0,96 på iPad og web. Dra ned for å lukke
  (over 25 % av høyden, høyst 140 pt, eller et kast), fjærer tilbake ellers. Bakgrunnen lysner mens du drar.
  Bakgrunnen, dra og tilbake lukker med glid. Handlinger i arket lukker med en gang, så velgere og dialoger som åpnes
  etterpå, ikke venter på arket.
- **Dialoger og meldinger** (`components/Dialog.tsx`): boksen vokser fra 0,96; meldingen nederst glir opp og toner ut.
- **«Ny»-menyen på Android** (`components/Fab.tsx`): 220 ms inn, 160 ms ut, knappene kommer 7 pt nedenfra etter hverandre.
- **Lasting** (`components/ui.tsx`): `Skjelett` (rader eller kort med rolig puls) i lista under verktøylinja, så ingenting
  hopper når filene kommer. De første radene toner inn (`InnToning` i `FileList.tsx`).
- **Haptikk** (`src/haptikk.ts`): lett ved trykk (Trykk), middels ved langt trykk, suksess når opplastingen er ferdig,
  advarsel når en dialog spør om å slette.

## «Reduser bevegelse»

`reduserBevegelse()` og `useReduserBevegelse()` i `bevegelse.ts` følger innstillingen. Da krymper ikke trykkflatene,
ark, paneler og menyer bare toner (150 ms), skjelettet står stille, og listene kommer uten å flytte seg.
På web gjør `@media (prefers-reduced-motion: reduce)` det samme, og på Mac `accessibilityReduceMotion`.

## Ytelse

Bare transform og opasitet animeres, med native driver (`Animated`). Drive har ikke Reanimated i `package.json`, så det
brukes ikke her. Endringer i oppsettet (sidepanelet, seksjoner) går med LayoutAnimation, som også kjører på den native siden.

## Må prøves på enhet

- iPad liggende: skjul og vis sidepanelet (glasset skal ikke blinke flatt), fold seksjonene.
- iPad stående: åpne panelet over innholdet, dra det ut mot venstre, og slipp halvveis (skal fjære tilbake).
- Telefon: dra et ark ned (kort drag fjærer tilbake, kast lukker), og rull i et langt ark uten at det lukkes.
