# Bevegelse i Skjold Skriv

Samme verdier som de andre Skjold-appene (se `kontor/app/docs/bevegelse.md`). Gjelder web, Mac/Windows (Tauri) og
mobilappene (Capacitor), som alle bruker denne web-appen.

| | Verdi |
|---|---|
| Kort | 120 ms (trykk, hover, farge) |
| Middels | 220 ms (menyer, verktøypaletten) |
| Lang | 340 ms (dialoger, arket nederst på mobil) |
| Kurve inn / ut | `cubic-bezier(.2,.8,.2,1)` / `cubic-bezier(.4,0,1,1)` |
| Trykk | 0,97 (prosjektkortene 0,985) |

CSS-variablene står i `src/theme.css` (`--bev-*`).

## Hvordan

Malen (`src/template.html`, `src/mobile/template.html`) har bare inline-stiler. Derfor merker `src/dc-runtime.tsx`
elementene ut fra stilen deres, og `src/theme.css` har animasjonene:

- `data-bev-trykk`: alt som er klikkbart (`cursor:pointer`) eller har hover-stil. Mykt fargeskifte og krymping ved trykk.
  Elementer med egen transform eller transition beholder sin.
- `data-bev="meny"`: flytende menyer (absolutt plassert, stor skygge). Vokser fra 0,96 ut fra hjørnet ved knappen.
- `data-bev="demping"` og `"dialog"`: dempingen bak dialogene toner, dialogen vokser fra 0,96.
- `data-bev="ark"`: arket nederst på mobil glir opp. Dra i toppen for å lukke (`src/bevegelse.ts`): følger fingeren,
  motstand oppover, lukkes på avstand eller fart, glir tilbake ellers.
- `data-bev="toning"`: små beskjeder toner inn.
- Verktøypaletten (`src/verktoy/verktoy.css`) bruker de samme verdiene.

«Reduser bevegelse»: ingen flytting eller skalering, bare kort toning.

Ikke gjort ennå: animasjon ut (malen fjerner elementene med en gang) og haptikk på mobil (krever `@capacitor/haptics`).
