# Bevegelse

Animasjoner, overganger og trykk i Skjoldlab og Skjold Kalender. Målet er at alt skal føles raskt, rolig og fysisk: ingen sprett,
ingen hakk og ingen forsinkelse før en trykk gir svar. Verdiene står i `shared/design/tokens.json` (`motion`) og genereres til
CSS (`--ds-motion-*`, `--ds-ease-*`), Swift (`DS.Motion`) og Kotlin (`DsMotion`) med `npm run tokens`. Se også [designsystem.md](designsystem.md).

## Verdiene

| Hva | Token | Verdi | Brukes til |
|---|---|---|---|
| Trykk ned | `duration.press`, `easing.enter` | 90 ms | Knapper og kort krymper med en gang fingeren treffer |
| Trykk opp | `duration.release`, `easing.release` | 300 ms | Fjærer tilbake (web); iOS og Android bruker fjæra under |
| Kort | `duration.fast` | 150 ms | Farge, hover, ut-animasjoner (ca. 70 % av inn) |
| Middels | `duration.normal` | 250 ms | Ark, menyer og toaster inn |
| Side | `duration.page` / `duration.back` | 260 / 220 ms | Sidebytte og fullskjermlag |
| Kurve inn | `easing.emphasized` | `cubic-bezier(.2,.8,.2,1)` | Alt som kommer inn |
| Kurve ut | `easing.exit` | `cubic-bezier(.4,0,1,1)` | Alt som går ut |
| Trykkskala | `scale.press` / `scale.pressCard` | 0,97 / 0,985 | Knapper / store kort |
| Ark | `scale.sheet` | 0,96 → 1 | Ark og menyer vokser fra der du trykket |
| Fjær | `spring.stiffness` / `spring.damping` | 380 / 34 (dempingsforhold ≈ 0,87) | Sveip, dra og slipp. Tar med farten fra fingeren |
| Liste | `stagger`, `staggerMax`, `distance.list` | 25 ms, høyst 8, 6 pt | Nye elementer toner inn og glir litt opp |
| Redusert | `reducedFade` | 150 ms | «Reduser bevegelse»: kort toning i stedet for flytt og skala |

## Hvor de brukes

**Web/PWA (`public/`)**
- `css/components/ui.css`: felles trykk for alle knapper (`button`, `[role=button]`, `summary`, `.ui-btn`, `.subtabs a`) med
  CSS-egenskapen `scale`, så den legges oppå sidens egen `transform`. Null spesifisitet (`:where`), så en side kan overstyre.
  Store kort (`a.ui-card`) krymper mindre. Hjelpeklassene `.ui-stagger` (liste-inngang), `.ui-fade-in` (innhold etter lasting)
  og `.ui-pulse` (skjelett) ligger der også.
- `.skeleton` (shell.css) og briefens skjelett (`.b73-sk`) pulserer mykt i stedet for å stå stille.
- `js/ui/sheet.js`: ark inn fra `scale.sheet`, ut raskere enn inn. «Reduser bevegelse» gir en kort toning.
- `js/ui/toast.js`: toasten toner ut i stedet for å forsvinne brått.
- Økonomi (`finans/css/mobile.css`): arkene glir inn uten å sprette forbi, med tokenkurven.
- Bakgrunnsvelgeren (layout.css) vokser fra 0,9 uten overskyting.

**iOS og Mac (`apps/ios/`)**
- `KortTrykkStil` (kort), `GlassPress` (runde knapper) og `KalTrykkStil` (pillene og chipene i Kalender) krymper til
  `DS.Motion.scalePress` og fjærer tilbake. `GlassPress` vokste før til 1,1× med en løs fjær.
- `DS.Motion.spring(reduce:initialVelocity:)` er fjæra. Kantsveipet som lukker en fullskjermside (`NavEdgeBack.swift`)
  fjærer tilbake med farten fra fingeren.
- `Haptics`: lette impulser strupes (50 ms), og `drag()` gir en middels impuls når et dra eller langt trykk starter.
- Løse fjærer (demping 0,5–0,62) er strammet inn, så ting ikke spretter.

**Android (`apps/android/`)**
- `ui/Trykk.kt` (`Modifier.trykkSkala`): skala og opasitet med tokenene, fjær tilbake. Brukes av Hjem-knappene og Vær-kortet.
- `press24` og Kalenders `Modifier.tap` toner innholdet ned med en gang og tilbake når fingeren slipper
  (`tap` ga ingen respons før). Bare opasitet, fordi bakgrunnen ofte ligger før trykket i modifier-kjeden.
- `DsMotion.spring()` er fjæra: sveip tilbake (`Sveip.kt`) og Glimt-statuspillen bruker den.
- `Haptics`: lette impulser strupes (50 ms), `drag()` ved langt trykk (rekkefølge i Gjøremål).

## Regler for ny kode

- Animer bare `transform`/`scale` og `opacity` på web. Ikke `width`, `height`, `top` eller `left`.
- Bruk tokenene, aldri egne tall eller egne kurver med overskyting for ark og menyer.
- Tenk på «Reduser bevegelse» (web `prefers-reduced-motion`, iOS `accessibilityReduceMotion`, Android `reduceMotion45()`).
- Haptikk: lett ved valg, middels ved start av dra, suksess ved lagret, advarsel ved slett. Aldri per piksel.
