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

## Android-appen: verdier fra transitions.dev

Android-appen (`apps/android/app`, ikke TV) bruker fra 25.12.2026 tider, kurve og avstander fra oppskriftene til
[transitions.dev](https://transitions.dev). Den avviker derfor fra tabellen over til de andre klientene eventuelt følger etter.

| Hva | Verdi | Oppskrift | `ui/Motion.kt` |
|---|---|---|---|
| Kurve, alt som beveger seg | `cubic-bezier(.22,1,.36,1)` | alle | `Motion.EaseOut` |
| Trykk | 80 ms ned, 150 ms opp, 0,97 | button-press-and-hover | `Motion.PRESS_DOWN`, `Motion.PRESS_UP`, `Motion.PRESS` |
| Faner, menyer, rader, dialoger | 250 ms inn, 150 ms ut | tabs-sliding, list-row-enter-and-exit, modal | `Motion.MEDIUM`, `Motion.MEDIUM_EXIT` |
| Sidebytte | 250 ms, 8 dp forflytning, toning på samme klokke | page-side-by-side | `Motion.PAGE`, `Motion.PAGE_DISTANCE_DP` |
| Ark og paneler fra en kant | 400 ms inn, 250 ms ut | drawer-sheet | `Motion.ENTER`, `Motion.EXIT` |
| Kort første gang | 4 dp opp, 250 ms, 25 ms mellom, maks 8 | list-row-enter-and-exit | `Motion.ROW_DISTANCE_DP`, `Motion.STAGGER_STEP_MS` |

Uskarpheten i oppskriften for sidebytte (3 px) er utelatt: den krever et eget lag per side, og å opprette slike lag
kostet 16–25 ms i starten av hvert sidebytte på en Galaxy Z Fold7. Toningen legges av samme grunn på hver
tegneoperasjon (`ModulateAlpha`) i `nav/SkjoldApp.kt`.

## Tillegg 26.12.2026

| Hva | Verdi | Web | Apple | Android (app) |
|---|---|---|---|---|
| Trykk ned / slipp | 100 ms / 160 ms på web, 80 / 150 ms på Android | `--dur-press`, `--dur-release` | `Motion.pressDown`, `Motion.release` | `Motion.PRESS_DOWN`, `Motion.PRESS_UP` |
| Ikon som bytter tilstand | 180 ms inn fra 0,86, 90 ms ut | `--dur-icon` (`m-pop`) | `contentTransition(.symbolEffect(.replace))` | `IkonBytte`, `Motion.ICON` |
| Valgt fane | 220 ms | `--dur-2` | systemets `TabView` | `Motion.tab()` |
| Sidebytte på web | 280 ms | `--dur-page` | | |

- **Web:** rulleposisjonen huskes per historikkoppføring (`utils/scrollMemory.ts`). Ny side starter øverst, «tilbake» og
  «fram» lander der brukeren var. Forsøket avbrytes når brukeren selv ruller. Biblioteket henter fortsatt 60 kort om
  gangen, så dypere posisjoner der nås ikke.
- **Web, redusert bevegelse:** uendelige animasjoner går én gang. Lasteringene (`.spinner`, `.onb-spinner`,
  `.skjold-knapp__spinner`) går rolig rundt på 1,6 s.
- **iPad:** knappestilene tar `hover:` (`SkjoldHoverShape`: `.circle`, `.capsule`, `.rounded`). Formen legges på
  systemets hover-effekt med `contentShape(.hoverEffect, …)`. Trykkflaten endres ikke. Nye runde knapper og kapsler
  skal oppgi formen.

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
- `pressScale` og `trykkbar`: 0,97 (store flater 0,985), ned på 80 ms, opp på 150 ms uten sprett.
- Arket i spilleren og «Spilt ferdig»-skjermen: lukkes på avstand eller fart (`VelocityTracker`), fjærer tilbake.
- Spillerkontrollene og spillekøen: inn 250 ms, ut 150 ms.
- Navigasjonslinjen og sideskiftene bruker de samme konstantene.

Den interaktive modellen (`docs/showcase/skjold-apper.html`) bruker de samme trykkverdiene og kurvene.
