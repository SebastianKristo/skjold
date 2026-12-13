# Bevegelse i Skjold Media

Felles verdier for web, Apple (iOS, iPadOS, macOS, tvOS) og Android (telefon, nettbrett og TV). Samme verdier som de
andre Skjold-appene. Målet er rask, diskré og fysisk bevegelse, aldri pynt.

## Verdiene

| Hva | Verdi | Web (`web/src/styles/tokens.css`) | Apple (`Shared/Design/Motion.swift`) | Android (`ui/Motion.kt`, app og tv) |
|---|---|---|---|---|
| Kort (trykk, hover, farge, fokus) | 120 ms | `--dur-1` | `Motion.short`, `Motion.quick` | `Motion.MICRO` |
| Middels (menyer, popover, faner, kontroller) | 220 ms | `--dur-2` | `Motion.medium` | `Motion.MEDIUM` |
| Lang (ark, dialoger, sider) | 340 ms | `--dur-3` | `Motion.long` | `Motion.ENTER` |
| Ut | ca. 70 % av inn | `--dur-1-out`, `--dur-2-out`, `--dur-3-out` | `Motion.exit(_:)` | `Motion.EXIT`, `Motion.MEDIUM_EXIT` |
| Kurve inn | `cubic-bezier(.2,.8,.2,1)` | `--ease-out` (og `--ease`) | `Motion.enter(_:)` | `Motion.EaseOut` |
| Kurve ut | `cubic-bezier(.4,0,1,1)` | `--ease-in` | `Motion.exit(_:)` | `Motion.EaseIn` |
| Fjær (slipp, dra tilbake) | stivhet ~360–420, demping ~34–38, ingen sprett | CSS-overgang med inn-kurven | `Motion.release`, `Motion.settle` | `Motion.spring()`, `Motion.settle()` |
| Trykk | 0,97, store kort 0,985 | `--press`, `--press-lg` | `Motion.pressScale`, `Motion.pressScaleLarge` | `Motion.PRESS`, `Motion.PRESS_LARGE` |
| Liste-inngang | 8 pt/dp opp, 25 ms mellom, maks 8 | `--stagger` | `Motion.staggerStep`, `Motion.rise` | `Motion.STAGGER_STEP_MS` |

## Hvor de brukes

**Web**
- Alle trykkbare flater (`.btn`, `.icon-btn`, `.dbtn`, `.phead__icon`, `.shelf__arrow`, `.pbtn`, plakatkort, sidepanelet) krymper
  med en gang de trykkes, og blir litt lysere. iOS Safari viser trykket med en gang (tom `touchstart`-lytter i `main.tsx`).
- Alle overganger bruker tokenene (ingen faste `0.15s` eller `ease` lenger).
- Dialoger (`Modal.tsx`) går ut med ut-kurven når brukeren lukker dem. På mobil kan arket dras ned etter toppen: det
  følger fingeren, lukkes over 120 px eller ved et raskt kast, og fjærer tilbake ellers.
- Menyer (`Menu.tsx`) toner ut (150 ms). Rulling lukker med en gang.
- Spillerkontrollene kommer inn på 340 ms og går ut på 240 ms med ut-kurven. Tidslinjen blir tykkere med `transform`.
- Sidepanelet: markøren for siden du er på vokser fram, «Mer» folder ut med forskjøvet inngang.
- «Reduser bevegelse»: ark, menyer, varsler og nye sider får bare en kort toning; ingen skala eller flytt.

**Apple**
- `PressScaleStyle`, `CardPressStyle` og `TrykkPlainStyle`: ned på 80 ms, slipp med fjær (`Motion.pressAnimation`).
- Zoom fra plakat til detaljside (iOS 18+, `skjoldZoomSource` / `skjoldZoomDestination`) og fokusløft på tvOS (`.card`)
  er uendret.
- Spillerkontrollene (iPhone, iPad, Mac og direkte-TV) bruker `Motion.visibility(_:)`: inn med inn-kurven, ut raskere.
- Arket i spilleren følger fingeren, har motstand oppover, lukkes på avstand eller fart, og fjærer tilbake med `Motion.settle`.
- Haptikk: lett ved trykk, valg ved faner og favoritt/sett, advarsel ved sletting av nedlastinger.

**Android**
- `pressScale` og `trykkbar`: 0,97 (store flater 0,985), ned med en gang, opp med fjær.
- Arket i spilleren og «Spilt ferdig»-skjermen: lukkes på avstand eller fart (`VelocityTracker`), fjærer tilbake.
- Spillerkontrollene og spillekøen: inn 220 ms, ut 150 ms.
- Navigasjonslinjen og sideskiftene bruker de samme konstantene.

Den interaktive modellen (`docs/showcase/skjold-apper.html`) bruker de samme trykkverdiene og kurvene.
