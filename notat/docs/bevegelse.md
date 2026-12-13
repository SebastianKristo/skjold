# Bevegelse i Skjold Notat

Felles verdier for alle utgavene: web, iPhone og iPad (Capacitor, Liquid Glass på iOS 26), Android og Mac (Electron).
Verdiene står som CSS-variabler i `src/styles.css` og som konstanter i `src/bevegelse.js`.

## Verdiene

| Hva | Verdi | CSS |
|---|---|---|
| Kort (trykk, farge, hover) | 120 ms | `--kort` |
| Middels (menyer, faner, brytere) | 200–240 ms | `--middels` (220 ms) |
| Lang (ark, sider) | 320–380 ms | `--lang` (360 ms) |
| Ut | ca. 70 % av inn | `.lukker` |
| Inn-kurve | `cubic-bezier(.2, .8, .2, 1)` | `--inn` |
| Ut-kurve | `cubic-bezier(.4, 0, 1, 1)` | `--ut` |
| Fjær for små ting (brytere, prikker) | `cubic-bezier(.25, 1.06, .4, 1)`, nesten ingen overskyting | `--fjær` |
| Slipp (det fingeren slipper) | `cubic-bezier(.2, .9, .3, 1)` | `--slipp` |

Vi animerer bare `transform` og `opacity`. Med «Reduser bevegelse» blir flytt og skala til en kort toning (120 ms).

## Hvor de brukes

- **Trykk** (`src/haptikk.js`, appene): alt som kan trykkes krymper med en gang fingeren ligger på, til 0,97
  (store rader og kort 0,985), og blir litt lysere. Starter fingeren en rulling, slippes trykket. Slipp med `--slipp`.
- **Menyer** (`.anim-pop`, `.anim-pop-opp`, `Pop` i `Database.jsx`): 0,96 → 1 og toning fra knappen de kom fra.
  Glassmenyene (`.glass-meny`) vokser ut fra hjørnet med litt mer liv (340 ms), og toner ut på 160 ms.
  ⋯-menyen på telefon (`.telefon-meny`) vokser ut fra selve ⋯-knappen, demper siden bak litt, og kan dras opp eller
  sveipes mot høyre for å lukkes (følger fingeren, lukker over 70 pt eller ved fart). Undermenyene toner over (`.tm-bytt`).
- **Ark** (KI-arket, Innstillinger, «Nytt i Skjold Notat», Handlinger på iPad): glir inn på 340–360 ms og ut på
  ca. 250 ms. `useUtgang` i `src/bevegelse.js` holder arket på skjermen til det har glidd ut.
- **Dra ned for å lukke** (`draNed`): KI-arket og «Nytt i Skjold Notat» på iPhone følger fingeren 1:1, har motstand
  oppover, og lukkes over terskel (120–140 pt eller 30–35 % av høyden) eller ved et raskt kast. Ellers fjærer de tilbake.
- **Sveip tilbake** (`kantSveip`, iPhone): fra venstre kant på en side. Følger fingeren, går tilbake over 35 % av
  bredden eller ved fart, ellers fjær tilbake. Android bruker systemets tilbakesveip.
- **Bla i nyheter**: innholdet følger fingeren sideveis med motstand i endene; neste nyhet glir inn fra riktig side.
- **Dra og slipp av blokker**: blokken som dras blir svak, markeringen glir, og blokken lyser kort der den landet.
- **Skrivesiden på iPhone**: toppfeltet toner inn, formatkapselen glir opp (`.anim-kapsel`).
- **Brytere og piler**: knotten flyttes med `transform` og `--fjær`; pilene i sidetreet snur med `--middels`.
- **Meldinger** (toast): inn 260 ms, ut 180 ms.

## Haptikk (iPhone, iPad, Android)

- Lett: klikk på knapper og rader.
- Valg: brytere, faner, avkrysning, bla i nyheter, nytt mål når en blokk dras.
- Middels: langt trykk og start av dra.
- Advarsel: en side flyttes til papirkurven. Suksess og feil: innlogging.
- Strupes: to dunk tettere enn 40 ms blir ett, og et eget dunk fra koden går foran klikkdunket.
