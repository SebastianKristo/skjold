# Bevegelse i Skjold Bilder

Felles verdier for Skjold-appene: `src/bevegelse.ts` (samme fil i Skjold Drive, se `drive/app/docs/bevegelse.md`).
De tre store bevegelsene (dra ned for å lukke, dra for å velge og filmstripen) går på UI-tråden med Reanimated og
gesture-handler og er beskrevet i [`bilder/docs/bevegelser.md`](../../docs/bevegelser.md). De er ikke endret her, og
fjærene der (`FJAER_TILBAKE` 420/38 og `FJAER_HERO` 300/30 i `src/sveip.ts`) er de samme som `FJAER` og `FJAER_MYK`.

## Verdiene

| Hva | Verdi |
|---|---|
| Kort | 120 ms (trykk, farge) |
| Middels | 220 ms inn, 160 ms ut (menyer, dialoger, meldinger, fanekapselen, seksjoner) |
| Lang | 340 ms inn, 240 ms ut (ark, sidepanelet) |
| Kurver | inn `cubic-bezier(.2,.8,.2,1)`, ut `cubic-bezier(.4,0,1,1)` |
| Fjær | stivhet 420, demping 38, med farten fra fingeren |
| Trykk | 0,97 (brede flater 0,985), med en gang |
| Ark og menyer | 0,96 → 1 og toning, fra ankerpunktet |

## Hvor

- **Trykk** (`components/Trykk.tsx`): krymper med en gang, fjærer tilbake uten å sprette (før: 0,9 og sprett).
- **iPad** (`components/FilerOppsett.tsx`, samme fil i Drive): sidepanelet glir inn og ut og innholdet glir med,
  panelet over innholdet kan dras ut mot venstre, fanekapselen toner, og seksjonene folder seg.
  På iOS 26 toner glasset selv (`Glass synlig`), så Liquid Glass ikke blir flatt underveis.
- **Ark** (`components/Ark.tsx`): 340 ms inn og 240 ms ut med de felles kurvene; fjærer tilbake med farten fra fingeren.
- **«…»-menyen i visningen** (`components/visning/MerMeny.tsx`): vokser fra knappen (0,96 → 1) uten å sprette.
- **Dialoger og meldinger** (`components/Dialog.tsx`): boksen vokser fra 0,96, meldingen glir opp og toner ut.
  Advarsel (haptikk) når en dialog spør om å slette.

## «Reduser bevegelse»

`reduserBevegelse()` i `bevegelse.ts`: ingen krymping, ingen flytt eller skala, bare korte toninger.
