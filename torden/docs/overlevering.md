# Skjold Torden – overlevering (16.12.2026)

Les denne fila først hvis du er en KI-assistent (for eksempel Claude på nettet) som skal jobbe videre med Torden.
Den sier hvor ting står, hva som er gjort i 0.10.0, hva som gjenstår, og reglene du må følge.

## Hvor ting ligger

| Del | Mappe | Merknad |
|---|---|---|
| Serveren | `torden/server.js`, `torden/src/` | Node 22 uten avhengigheter, `node:sqlite`, port 8282. Tester: `cd torden && npm test` |
| Web-appen | `torden/public/` | PWA uten byggesteg. Himmelen: `public/himmel.js` |
| Apple-appen | `torden/apps/apple/` | SwiftUI, XcodeGen (`project.yml`). Mål: iOS 18 og Mac Catalyst (macOS 15), Swift 5.10 |
| Værsiden i appen | `apps/apple/Torden/Sources/Vaer/Torden/TV*.swift` | Tordens egen værside |
| Lokal motor | `apps/apple/Torden/Lokal/lokal.js` + `TordenLokal.swift` | Kjører `torden/src` i JavaScriptCore, så appen virker uten server |
| Widgets | `apps/apple/TordenWidget/` | |
| Nyheter og versjon | `torden/docs/nyheter.md` | Øverste `## x.y.z` er versjonen TestFlight bruker |
| API | `torden/docs/KONTRAKT.md` | |

## Bygge og TestFlight

- TestFlight bygges av GitHub Actions: `.github/workflows/torden-testflight.yml` («Torden – TestFlight»).
  - Starter av seg selv ved push til `main` når `torden/apps/apple/**` endres.
  - For hånd: Actions → «Torden – TestFlight» → Run workflow → velg grenen og `alle`, `ios` eller `mac`.
  - Pull requests bygges uten signering, bare for å se at koden kompilerer.
- Arbeidsflyten kjører `xcodegen` selv. `Torden.xcodeproj` skal aldri committes.
- Lokalt (på Mac): `cd torden/apps/apple && xcodegen generate`, så skjemaet `Torden` (iPhone/iPad) eller `TordenMac`.
- En ny Swift- eller JS-fil krever `xcodegen generate`. En ny modul i `torden/src` som appen trenger, må også stå i
  `project.yml` (ressurs) og i `moduler` i `TordenLokal.swift`, og lastes i `Lokal/lokal.js`.

## Hva som er gjort i 0.10.0 (grenen `torden/widgets-og-luft`)

- **Uten innlogging:** appen kan kjøre den lokale motoren (`TordenLokal`) i stedet for en Torden-server.
- **Steder i hele verden:** utenfor Norden kommer været fra Open-Meteo. Søket forstår landet som siste ord
  («Strømstad sverige», «Paris Frankrike»), i `src/vaerappen.js` (`søk`).
- **Himmelen følger sola:** natt regnes ut fra solhøyden (`solHøyde` i `vaerappen.js`). Appen bruker soloppgang og
  solnedgang (`Himmel.swift`, `TVSky.swift`).
- **Badetemperatur:** `src/bad.js` og ruten `/api/bad` (MET Oceanforecast, MET Havvarsel som er valgfri,
  Open-Meteo Marine utenfor Norden). Feltet og arket står i `TVBad.swift`. Du kan søke opp og lagre egne badesteder.
- **Dagslista:** et trykk på en dag ruller den til toppen og folder den ut. «Lukk» ruller tilbake dit du var.
- **Timekortet** (Forhold, Nedbør, Vind) åpner detaljarket ved trykk.
- **Grafene:** klokkeslettet når du drar fingeren ligger over grafen og flytter ikke på noe.
- **Widgets:** den store viser 6 dager.
- **Sveip mellom steder** (`TVSider.swift`, `TVSky.swift`, `TVModell.swift`):
  - Himlene lages i bakgrunnen, og nabostedene varmes opp på forhånd.
  - Været gjenbrukes når det er under 15 minutter gammelt.
  - Himmelen byttes først når sveipet har stoppet.
  - Symbolene står stille mens du sveiper og på sider som ikke synes.
  - Widget-dataene lagres 2 s etter sveipet, i bakgrunnen.
- **Bred visning (Mac og iPad):** når vinduet er minst 740 pt bredt og størrelsesklassen er `regular`:
  - Stedslista står i et sidepanel (280–340 pt) med søk øverst. Knappen øverst skjuler eller viser panelet, og valget lagres lokalt.
  - Timekortet bruker bredden. Dagslista og feltene deler et rutenett med to eller fire kolonner etter tilgjengelig plass. På smale vinduer og iPhone er det tidligere oppsettet beholdt.
  - Kartknappen står øverst til høyre.
  - Koden står i `TVRot.swift` (`bredVisning`), `TVSider.swift` (`bred`, `bredSide`), `TVSide.swift` (`bred`, `innhold`)
    og `TVStedsliste.swift` (`valgt`, `smal`).

## Apple 0.10.15

- Et bredt MET/ECMWF-felt kan fylle en sammenhengende ledig stripe på minst tre kolonner i dashbordet. Layouten måler den faktiske høyden på kortet før plassering og bruker vanlig plassering med flere rader hvis innholdet ikke får plass. Lagrede feltvalg, det lille kortet og iPhone-layouten er uendret.
- Den horisontale sammenligningen viser de samme fire dagene, begge varslene, nedbør og temperaturavvik. Smalere vinduer og tilgjengelighetsstørrelser beholder tabellen. Begge visninger åpner den eksisterende detaljsiden.
- Visuell kontroll på iPad og Mac gjenstår: åpne og lukk sidepanelet, roter, endre feltstørrelse og rekkefølge, skjul nabofelt, prøv stor tekst og sammenligning uten data. Kontroller at ingen kort overlapper og at hele teksten er synlig.

## Apple 0.10.13

- Opptak fra iPad 19.12.2026 viser to sidepanelknapper som toner uavhengig og en svart systemflate ved redigering av stedslista. TVRot har nå én fast sidepanelknapp med animert forskyvning; TVStedsliste reserverer plassen og lukker søkefokus når panelet skjules. Kartknappen ligger utenfor det stedsavhengige innholdet i TVSider.
- Sidepaneltransaksjonen bruker 0,28 sekunder easeInOut på iPad, uten en ekstra animasjonsmodifikator. Mac beholder fjæren på 0,35 sekunder. Avbryt i søk står fast ved kanten med 0,16 sekunder toning; Reduser bevegelse respekteres.
- Redigering i bred visning bruker en innebygd liste med de samme flytte- og slettehandlingene. Liste og enheter bruker eksisterende blågrå panelpalett fra Tema.swift, ikke et ekstra svart navigasjonslag.
- Torden-innstillinger åpner nå `TordenInnstillingerArk` i `Vaer/Tilpasning/TordenMeny.swift` fra den egne stedslista. Det er ikke en ekstra stedsvelger: profil, enheter, varsler, alle seks værverktøy, nylige steder/oversikt, stedsark og konto er gruppert. Skjold-tjenestene bruker eksisterende appvelger fra høyre kant av overskriften. Den gamle værsidens kopierte `WxPlacesSheet22` og `TordenMenySeksjon` er uendret.
- Visuell kontroll på ekte iPad gjenstår: raske gjentatte trykk, søk/tastatur, sidepanel åpent/lukket, kartknapp ved stedsbytte, redigering med flytting/sletting, enheter og Reduser bevegelse. På iPhone/iPad/Mac må også innstillingene prøves med både lokal bruk og Skjold-konto, alle undermenyer og appvelgeren.

## Apple 0.10.12

- Etter tilbakemelding fra iPad er sidepanelets fjær på iPad endret fra 0,72 til 0,36 sekunder. Mac beholder 0,35 sekunder.
- Dashbordet har seks kolonner fra 960 pt innholdsbredde og fire fra 720 pt. Ved tilgjengelighetsstørrelser brukes to kolonner. Mellomrommet er 10 pt, og grunnmodulen er mer kompakt. Høye kort kan fortsatt spenne over flere rader.
- Timekortet inngår i samme rutenett: fire kolonner av seks på bred skjerm, ellers hele bredden. Dagsvarsel og kart begynner under timekortet. Mindre felt kan fylle plass ved siden av. Vind og måne er små i det brede standardoppsettet; lagrede brukeroppsett endres ikke.
- Kontroll på faktisk iPad gjenstår: sidepanel begge veier, rotasjon, alle tre timekortmoduser, utvidet dagsvarsel, redigering, store tekster og kart. På iPhone beholdes den tidligere rekkefølgen.

## Apple 0.10.11

- Opptak fra en ekte iPad viser at sidepanelet hopper mellom åpent og lukket nærmest uten overgang. Den animerte `TVSidepanelLayout` er erstattet av stabile visninger i en `ZStack`: en fast bredde på listen med animert forskyvning, og værvisning med eksplisitt ramme.
- Lokal `@State` driver overgangen; den eksisterende UserDefaults-nøkkelen brukes fortsatt til å huske valget. Værtegningen hviler under overgangen, og «Reduser bevegelse» slår av overgangen.
- Rutenettet gjenbruker mål fra måling til plassering ved samme bredde, uten å gjenbruke mål på tvers av plasseringspass.
- Visuell kontroll på iPad gjenstår: åpne og lukke fra toppen og lenger nede, snu retningen underveis, folde ut en dag, rotere, bruke store tekster og slå på «Reduser bevegelse». Kontroller også at det valgte stedet og rullingen består.

## Android og Apple 0.10.10

- Material 3-kortene bruker Tordens egne tonale ikonbrikker, asymmetriske former og målegrafikk. Værhimmelen står urørt. Målefeltene får én kolonne under 306 dp eller fra 1,4 i systemets tekstskalering. Stedsvalg, søk, innstillingsark og detaljark deler uttrykket.
- `TVSidepanelLayout` flytter den monterte stedslista og endrer bredden på værvisningen i samme native SwiftUI-fjær. Reduser bevegelse slår av overgangen. Tegning av værhimmel og symboler settes på pause mens panelet flyttes.
- `TVDashbordRutenett` har 2, 4 og 6 kolonner fra henholdsvis smal bredde, 820 og 1180 pt. Kort spenner over hele moduler som måles mot naturlig innhold; kartet har minst to rader. Vanlige felt deler radmål, og varsel, utfoldet dagsliste og større innhold kan få flere rader. Kortflatene fyller hele cellen. Lagrede størrelser, rekkefølge og skjulte felt beholdes.
- Visuell kontroll gjenstår på en ekte iPad (åpent og lukket sidepanel, rotasjon, utfoldet dag og store tekster), Mac og Android Fold i begge stillinger. Sjekk at ingen kort overlapper eller får avkuttet tekst.

## Android 0.10.9

- Android bruker Skjolds farger og Sora, med Material 3 Expressive og en ekte `HorizontalFloatingToolbar` i `Rot.kt`. Bakgrunnen `Himmel.kt` er uendret. Material 3 er eksplisitt festet til 1.5.0-alpha06, fordi 1.4 ikke eksponerer verktøylinja og nyere Compose krever et annet Android-byggmiljø.
- `Side.kt` velger to spalter fra 600 dp tilgjengelig bredde: nåvær, timer og dager til venstre, målefelter til høyre. Fast stedsliste krever minst 1200 dp i hele vinduet og kan skjules.
- `Felter.kt` har tonale kort og gir stor systemtekst en hel rad. Lagrede oppsett overskrives ikke. Standardrekkefølgen endres bare når ingen egendefinert rekkefølge er lagret.
- `Stedsliste.kt` har kompakte rader med en liten værhimmel og en Material-søkeknapp. Søk, flytting, varsler, lokale steder og kontooppførsel er beholdt.
- Android-kompilering og APK verifiseres i «Torden – Android». Oppsettet må også ses på en vanlig telefon og en åpen og lukket foldbar enhet før det regnes som visuelt verifisert.

## Testet og ikke testet

- `npm test`: 68 av 68 tester består.
- Begge skjemaene (Torden og TordenMac) bygger.
- Den brede visningen er sett i simulatoren for iPad Pro 13". Mac-vinduet er ikke sett med øynene.
- Sveipehakkene er ikke testet på en ekte telefon. Eieren har meldt om stopp på 1–2 s av og til.
  - En sporing i simulatoren viste at hovedtråden mest ventet, sannsynligvis på tegning.
  - Det gikk også rundt 200 ms til å bygge en side.
- MET Havvarsel svarte ikke i testene (tidsavbrudd), så badeplassene er ikke sett med ekte data.

## Hva som gjenstår

- Sveipehakk: trenger en Instruments-sporing (Time Profiler og Hangs) fra en ekte iPhone. Mulige årsaker:
  - masken over siden (`TVRulleMaske`), som tegnes utenfor skjermen;
  - at sidene i `LazyHStack` bygges på nytt.
- Den brede visningen på Mac: se over vinduet, menylinja og tastatursnarveier.
- Ubesvarte spørsmål til eieren:
  - Skal Torden-sidene i ☰-menyen bruke Open-Meteo i utlandet?
  - Skal web-appen få de nye funksjonene (bad, bred visning)?

## Regler (må følges)

- **Norsk** i alt brukerne ser, i kommentarer og i dokumentasjon. Klart språk, korte setninger.
- **Ikke rediger** `Vaer/Lab/`. `lab/` endres ikke herfra.
- **Ikke commit** `Torden.xcodeproj`, `Torden/Info.plist`, `TordenWidget/Info.plist`, `build/` eller `DerivedData/`.
- **Hemmeligheter og adresser:** ingen tokens, passord eller nøkler i koden. Ingen private IP-er eller egne domener.
  Bruk eksempler som `192.168.1.20` og `torden.eksempel.no`.
- **Design** må være originalt: ingen logoer eller grafikk fra Yr, Storm, Windy, NRK eller Apple Vær.
- **Data:** behold «Data fra MET Norway». Storm er av, og skal ikke skrapes.
- **Funksjoner:** ikke fjern noen funksjon uten å spørre eieren.
- **Himmelen** finnes både i `TVSky.swift` og `public/himmel.js`. Spør før du endrer web-appen.
- **Ytelse:** animasjonene går med maks 30 fps (20 ved strømsparing). De står stille mens du ruller og når
  «Reduser bevegelse» er på.
- **Versjon:** ny versjon endres i `project.yml` (`MARKETING_VERSION`), `torden/package.json` og `docs/nyheter.md`
  (1–4 punkter).
- **Git:**
  - Commit bare når eieren ber om det.
  - Grenen heter `torden/<kort-navn>`, og commit-meldingen er på norsk.
  - Ingen tagger. Ingen endringer i `.github/`.
- **Før commit:** kjør `cd torden && npm test` og bygg begge skjemaene (eller la pull requesten bygge dem).
  Si alltid hva som er testet og hva som ikke er det.
