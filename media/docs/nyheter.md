# «Hva er nytt» i Skjold Media

Et ark som forteller om nyheter etter en oppdatering. Samme oppførsel og utseende som i Skjold Notat
(`notat/src/Nyheter.jsx`), i alle klientene.

## Oppførsel

- Arket vises én gang etter en oppdatering som har nyheter brukeren ikke har sett.
- Det vises aldri på en ny installasjon, under innlogging, i oppsettet, i oppsettveiviseren, i «Hvem ser på?» eller i demoen.
  Ny installasjon = ingen Skjold-data fra før (web: ingen `skjold.*`-nøkler; Apple og Android: ingen lagret server). Da
  regnes alle nyhetene som sett ved oppstart.
- «Sett» lagres lokalt per id når arket lukkes, uansett hvordan.
- Fast vei tilbake: «Hva er nytt» viser hele listen igjen, også de sette.

## Hvor det ligger

| | Listen | Arket | Vises | «Hva er nytt» |
|---|---|---|---|---|
| Web | `web/src/nyheter/nyheter.ts` | `web/src/nyheter/Nyheter.tsx`, tegninger i `Tegning.tsx`, stil i `styles/nyheter.css` | `NyheterVert` i `AppShell.tsx`, startes i `main.tsx` | Kontomenyen (avataren) |
| Apple | `apps/apple/Shared/App/Nyheter.swift` | `apps/apple/Shared/Screens/NyheterArk.swift` | `NyheterPresenter` i `RootView.swift`, startes i `AppModel.init` | Innstillinger › Appen (iPhone, iPad, Apple TV og Mac-vinduet ⌘,), og Innstillinger › Generelt › Om denne Macen |
| Android | `apps/android/app/src/main/java/no/skjold/app/ui/Nyheter.kt` (liste og ark) | samme fil | `SkjoldApp.kt` (bare på fanesidene), startes i `MainActivity` | Innstillinger › Appen |

Android TV har ikke arket ennå.

## Verdiene

| Hva | Web | Apple | Android |
|---|---|---|---|
| Lagring | `localStorage` `skjold.nyheterSett` | `UserDefaults` `nyheterSett` | `SharedPreferences` `skjold_nyheter` / `sett` |
| Plattform | `web` | `iphone`, `ipad`, `mac`, `appletv` | (alle i listen) |
| Flate | `#141415`, bilde på `#0B0B0C` med gull glød | `Brand.dark`, bilde på `Brand.background` | `Brand.card`, bilde på `Brand.background` |
| Aksent | `--gold` / `--gold-light` | `Brand.gold` / `Brand.goldLight` | `Brand.gold` / `Brand.goldLight` |
| Skrift | Sora i tittel og knapp, IBM Plex Mono i merket | `Font.sora`, `Font.plexMono` | `SoraFamily`, `PlexMonoFamily` |
| Knapp | Gull kapsel, «Neste» / «Fortsett» | `skjoldPrimaryButton()` (Liquid Glass på iOS 26, webknapp på Mac) | Gull kapsel |
| Bevegelse inn/ut | `m-dialog-in` / `m-sheet-up`, `--dur-3`, `--dur-3-out` | systemets ark, `Motion.enter()` mellom nyhetene | `ModalBottomSheet`, `Motion.ENTER` med `Motion.EaseOut` |
| Bla | følger fingeren, motstand i endene, ← → | følger fingeren (iPhone/iPad), ← → (Mac), venstre/høyre på fjernkontrollen (Apple TV) | `HorizontalPager` (følger fingeren, motstand i endene) |
| Reduser bevegelse | bare toning (`--dur-1`) | `Motion.reduced` (toning) | hopper rett til siden |

## Nyhetene nå

| id | Tittel | Hvor |
|---|---|---|
| `fanelinje-krymper` | Fanelinjen gir plass | iPhone |
| `mac-tastatur` | Raskere med tastaturet | Mac |
| `ipad-peker` | Pek med mus eller Apple Pencil | iPad |
| `android-store-skjermer` | Bedre på store skjermer | Android |
| `logg-inn-med-skjold` | Logg inn med Skjold | web, iPhone, iPad, Mac, Android |
| `oppsettveiviser` | Oppsettveiviser for serveren | web, iPhone, iPad, Mac, Android |
| `mykere-bevegelser` | Mykere bevegelser | alle |

## Legge til en nyhet

1. Legg den øverst i listen i hver klient den gjelder for, med samme `id`. En id endres aldri.
2. Velg en tegning som finnes, eller lag en ny (enkel, original vektor, mørk flate og gull).
3. Bare skriv om ting som finnes. Korte setninger på bokmål.
