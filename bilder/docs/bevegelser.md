# Bevegelser i Skjold Bilder-appen

Tre bevegelser skal føles som i Apple Bilder (iOS) og Google Foto (Android):
dra ned for å lukke bildet, dra for å velge flere i rutenettet, og filmstripen nederst i visningen.
Her står hva de to appene gjør, hva vi har valgt, og hvorfor.

Alt går nå på UI-tråden med `react-native-gesture-handler` og `react-native-reanimated`.
Før gikk bevegelsene gjennom JS-tråden (`PanResponder`, `Animated`, `setState`), og det var det som hakket.

## Hvorfor det var tregt

- **Dra for å velge:** Hver gang fingeren kom over en ny rute, ble utvalget byttet ut med et nytt `Set`.
  `renderItem` og `extraData` i rutenettet hang på hele utvalget, så alle synlige rader og ruter ble tegnet på nytt
  (hundrevis av ruter) for hver rute du dro over. Auto-rullingen gikk med `requestAnimationFrame` på JS-tråden, og
  stoppet opp når JS-tråden var opptatt med å tegne.
- **Dra ned for å lukke:** Bevegelsen ble målt i en `PanResponder` (JS-tråden) og sendt videre med `setValue` for hver
  bildeframe. Var JS-tråden opptatt (bildet lastes, detaljene hentes), hang bildet etter fingeren.
- **Filmstripen:** Den ruller først etter at bladingen var ferdig (en `useEffect` på indeksen), og den kunne ikke dras
  for å skrubbe.

## 1. Dra ned for å lukke

**Apple Bilder:** Bildet følger fingeren fritt (også til siden og tilbake opp). Det krymper jo lenger ned du drar,
og bakgrunnen tones ut så rutenettet synes under. Slipper du, flyr bildet tilbake til ruta si i rutenettet
(«zoom»-overgang, med plass, størrelse og hjørner som ruta). Drar du tilbake opp før du slipper, fjærer det tilbake.
Apple viste dette i eksempelkoden *PhotoTransitioning* (avbrytbar, interaktiv overgang med `UIViewPropertyAnimator`),
og fra iOS 18 er den samme «zoom»-overgangen et eget system-API.
**Google Foto:** Samme mønster: bildet følger fingeren, krymper litt, bakgrunnen tones ut, og bildet går tilbake til
ruta si.
**Bibliotekene:** `react-native-awesome-gallery` (reanimated + gesture-handler) gir `onSwipeToClose` og en
`onTranslationYChange`-worklet mens du drar. `react-native-image-viewing` har `swipeToCloseEnabled`.

**Valgt** (`app/bilde/[id].tsx`, `src/sveip.ts`):

| Hva | Verdi | Hvorfor |
|---|---|---|
| Retning bestemmes etter | 8 punkter loddrett (`activeOffsetY`) | Bildet følger fingeren med en gang. |
| Bladingen tar over etter | 12 punkter til siden (`failOffsetX`) | Bladingen venter på at dra-ned gir seg (`requireExternalGestureToFail`), så de ikke slåss. |
| Krymping | 1 → 0,70, nådd ved halve høyden | Tydelig, men bildet er fortsatt stort nok til å kjennes igjen. |
| Bakgrunn | Helt borte ved 45 % av høyden | Rutenettet synes under før du slipper. |
| Lukker når | Dratt over 15 % av høyden (minst 100 pt), eller fart over 0,6 pt/ms (600 pt/s) etter mer enn 18 pt | Et lite kast lukker, som i Apple Bilder. Drar du tilbake opp (fart under −0,3 pt/ms), lukkes det ikke. |
| Åpne på iPhone | 230 ms med rask start og myk brems | Bildet vokser fra den synlige ruta. Et sveip kan avbryte åpningen. |
| Hero | 155–205 ms avhengig av farten ved slipp | Bildet flyr fra der det er til ruta, og hjørnene rundes til 8 pt. |
| Uten rute (ruta synes ikke) | Glir ut nedover på 140–220 ms | Følger farten fra fingeren. |
| Fjærer tilbake | Stivhet 420, demping 38 (≈ 0,93), med farten fra fingeren | Raskt og uten å rykke. |
| Dra opp | Litt motstand (25 %), infopanelet åpnes når du slipper | Som før. |

Hero: Rutenettet (`PhotoGrid.tsx`) melder fra hvor ruta til hvert bilde står (`settHeroKilde` i `store.ts`), regnet ut fra
radene og rulleposisjonen. Når du slipper, tegnes et eget bilde oppå, og det flyr fra der bildet var til ruta. Bildet
bruker `cover`, så det beskjæres til ruta underveis. Video: spolelinja og knappene øverst og nederst får være i fred.

## 2. Dra for å velge flere

**Google Foto:** Langt trykk på et bilde starter valg. Uten å slippe drar du over andre bilder, og alt fra startbildet til
bildet under fingeren velges, i leserekkefølge (et område, ikke bare rutene du var innom). Drar du tilbake, velges de
bort igjen. Nær toppen eller bunnen ruller rutenettet av seg selv, så du kan velge langt ned. Biblioteket
`drag-select-recyclerview` (Aidan Follestad) etterligner nettopp dette på Android, og Google har skrevet om det samme
i Jetpack Compose (Android Developers).
**Apple Bilder:** Etter «Velg» (eller et hold) kan du dra vannrett over ruter for å velge dem uten langt trykk. Går du
ned til neste rad, velges hele raden. Ved kanten ruller det av seg selv.
**Bibliotekene:** gesture-handler har `Pan().activateAfterLongPress(ms)` for «hold, så dra» uten å kapre vanlig
rulling, og `activeOffsetX`/`failOffsetY` for et vannrett drag som gir seg ved loddrett bevegelse. Reanimated har
`useFrameCallback` og `scrollTo` for auto-rulling fra UI-tråden.

**Valgt** (`src/components/DraVelg.tsx`, `src/draVelg.ts`, `src/components/PhotoGrid.tsx`):

| Hva | Verdi | Hvorfor |
|---|---|---|
| Langt trykk | 300 ms | Litt raskere enn systemets 500 ms, men lenge nok til at vanlig rulling ikke kapres. |
| Område | Fra startruta til ruta under fingeren, i leserekkefølge | Som Google Foto. Drar du tilbake, går rutene tilbake til slik de var før draget. |
| Start på et valgt bilde | Draget velger bort | Som begge appene. |
| Vannrett i velg-modus | Starter etter 12 pt til siden, gir seg ved 12 pt loddrett | Som Apple Bilder. Loddrett rulling virker som før. |
| Auto-rulling | Sone 80 pt fra kanten, opptil 1800 pt/s, farten øker med kvadratet av hvor nær kanten du er | Rolig ved kanten av sonen, raskt helt inntil. Nederst starter sonen over fanelinjen. |
| Haptikk | Medium dunk når draget starter, lett tikk for hver ny rute (høyst hvert 35. ms) | Som Google Foto. |
| Valgmerket | Skjold-gull `#F0C46A` med kant `#D9A441` | Felles merkevare. |

Det som gjør det raskt: Radene i rutenettet avhenger ikke lenger av utvalget. Hver rute (`ValgRute`) og hver dagshake
(`DagHake`) abonnerer på sitt eget valg (`useErValgt`, `useAlleValgt` i `store.ts`), så bare rutene som faktisk endres,
tegnes på nytt. Treffet regnes ut fra layouten (rader og kolonner), ikke ved å måle rutene. Auto-rullingen går på
UI-tråden. Slutten på et drag regnes ikke som et trykk på ruta.

## 3. Filmstripen

**Apple Bilder:** Nederst i bildet ligger en stripe med små miniatyrer (siden iOS 9). Du kan dra i den for å skrubbe raskt
gjennom bildene. Bildet i midten er bredere (i sitt eget format) med lys kant, naboene er smale. Det store bildet bytter
mens du drar, og stripen fortsetter med treghet når du slipper. Blar du i det store bildet, ruller stripen med.
Den samme stripen finnes i `QLPreviewController`. Levende bilder: trykk på miniatyren i midten gir en tidslinje.
**Google Foto:** Vi fant ingen filmstripe i visningen på telefonen. Der blar du bare i det store bildet.

**Valgt** (`src/components/visning/Filmstripe.tsx`, `src/components/visning/filmstripeLogikk.ts`):

| Hva | Verdi | Hvorfor |
|---|---|---|
| Miniatyrer | 30 × 40 pt, 2 pt mellomrom, fast bredde per rute | Fast bredde gir en virtualisert liste som tåler tusenvis av bilder. |
| Midten | 14 pt bredere, hvit kant; naboene skyves unna | Bredden og skyvingen regnes ut per bildeframe fra rulleposisjonen, så mellomrommet er likt hele veien. |
| Skrubbing | Bladingen flyttes fra UI-tråden (`scrollTo`) i samme bildeframe; bildet viser miniatyren til du stopper | Ingen venting på JS-tråden. Det skarpe bildet og detaljene lastes der du stopper. |
| Treghet og snapping | Native rulling med `snapToInterval` | Stripen glir videre og stopper på nærmeste miniatyr. |
| Begge veier | Bladingen styrer stripen via `scrollTo` i samme bildeframe | Stripen ruller jevnt med under sveipet, ikke etterpå. |
| Trykk | Hopper til bildet | Som før. |
| Haptikk | Lett tikk når midten passerer en ny miniatyr | Som Apple Bilder. |

## Avhengigheter

`react-native-gesture-handler` 3.5, `react-native-reanimated` 4.8 og `react-native-worklets` 0.14 står nå i
`package.json`. De lå allerede i `node_modules` (expo-router trenger dem) og ble lenket inn i appen, men brukes nå
direkte. `GestureHandlerRootView` ligger rundt hele appen i `app/_layout.tsx`. Ingen nye pakker er lastet ned.

## Kilder

- Apple: [PhotoTransitioning (eksempelkode)](https://developer.apple.com/library/archive/samplecode/PhotoTransitioning/Introduction/Intro.html),
  [README](https://developer.apple.com/library/archive/samplecode/PhotoTransitioning/Listings/README_md.html)
- Expo: [Zoom-overgang (iOS 18)](https://docs.expo.dev/router/advanced/zoom-transition/)
- Masamichi Ueta: [Create transition and interaction like iOS Photos app](https://medium.com/@masamichiueta/create-transition-and-interaction-like-ios-photos-app-2b9f16313d3)
- Joshua Cook: [PhotoZoomAnimator](https://www.Github.com/jhrcook/PhotoZoomAnimator)
- OSXDaily: [Select multiple photos with a drag gesture](https://osxdaily.com/2018/02/08/select-multiple-images-photos-ios-gesture/)
- iDownloadBlog: [Select multiple or all photos on iPhone](https://www.idownloadblog.com/2015/10/07/select-multiple-images-photos/)
- Gadget Hacks: [Select multiple pictures in Google Photos](https://smartphones.gadgethacks.com/how-to/theres-super-easy-way-select-multiple-pictures-google-photos-0246719)
- Android Authority: [Google Photos drag to select](https://www.androidauthority.com/google-photos-drag-to-select-fix-3697101/)
- Android Developers: [Photo grid with multiselect in Jetpack Compose](https://medium.com/androiddevelopers/create-a-photo-grid-with-multiselect-behavior-using-jetpack-compose-9a8d588a9b63)
- Aidan Follestad: [drag-select-recyclerview](https://github.com/afollestad/drag-select-recyclerview)
- Cult of Mac: [Scrubber bar in Photos (iOS 9)](https://www.cultofmac.com/386393/the-quickest-way-to-find-images-with-ios-9/)
- Apple Developer Forums: [Film strip in Photos](https://developer.apple.com/forums/thread/704061)
- [react-native-awesome-gallery](https://npmjs.com/package/react-native-awesome-gallery),
  [react-native-image-viewing](https://unpkg.com/react-native-image-viewing@0.2.2/README.md)
- Software Mansion: [Gesture Handler](https://docs.swmansion.com/react-native-gesture-handler/),
  [Reanimated](https://docs.swmansion.com/react-native-reanimated/)

## Store biblioteker i 0.2.9

Tidslinjen finner synlige måneder med binærsøk og henter også én skjerm på hver side.
Hver tidslinje sender maksimalt tre månedskall samtidig. Ved raske hopp forsvinner ventende
kall utenfor vinduet, mens oppdateringer av tidligere lastede måneder går i bakgrunnen.
Når du lukker et bilde, søker appen bare gjennom rutene på skjermen. Først når du drar for
å velge, trenger den en indeks over alle innlastede bilder.

Kjør `npm test` fra `bilder/app`. I `test/rulling.test.ts` gir 250 000 syntetiske bilder
i fire kolonner 62 500 rader. Et vindu på 2 400 punkter nær slutten av listen treffer 25
rader med under 50 oppslag. `test/manedsko.test.ts` kontrollerer prioritering, samtidighet,
avbrudd og nytt forsøk etter nettfeil.

### Lokale målinger med testdata

Median i millisekunder fra tre kjøringer per versjon med Chromium, 420 × 880, mot
`scripts/falsk-server.mjs` på samme maskin. Bygg web med `npm run build:web`.
Bruk en ny nettleserkontekst og samme testkonto for hver kjøring.

| Fra handling til observasjon | 0.2.8 | 0.2.9 |
| --- | ---: | ---: |
| Fra innlogging til «Ett år siden» vises på tidslinjen | 823 | 816 |
| Fra start av simulert sveip mot venstre til neste detaljkall | 787 | 765 |
| Fra rullehjul til zoomfaktor 1,15 i nettleseren | 37 | 37 |
| Fra direktelenke til videoens første tilgjengelige bilde (readyState ≥ 2) | 907 | 732 |

Åpne første bilde i rutenettet før sveip og zoom. Åpne deretter første video via
direktelenke i samme fane. Detaljkall for videoen gikk fra to til ett i alle tre kjøringene.
Små tidsforskjeller kan skyldes variasjon mellom kjøringer. Nettlesertesten bruker det
vanlige testbiblioteket. Den store radtesten måler bare oppslag. Minnebruk, bildefrekvens
og avspilling på fysiske mobiler må kontrolleres separat.
