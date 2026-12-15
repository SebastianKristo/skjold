# Skjold Torden for iPhone, iPad og Mac – arbeidsregler for Claude

Denne fila er for Claude i Xcode (og andre som endrer Torden-appen). Eieren spør på norsk og vil ha svar på norsk
(bokmål), med korte, klare setninger. Gjør endringen eieren ber om, vis hva du endret, og si fra hvis noe ikke er
testet.

## Hva dette er

- **Skjold Torden** er været for stedene dine. Vår egen kode, med data fra **MET Norway (CC BY 4.0)**.
- Denne mappa (`torden/apps/apple/`) er appen for iPhone, iPad og Mac i SwiftUI. Mac-appen er **Mac Catalyst**: ett mål
  (`Torden`), to skjemaer: `Torden` (iPhone og iPad) og `TordenMac` (Mac).
- Appen snakker med Torden-serveren (`torden/server.js` og `torden/src/`, Node 22). API-et står i
  `torden/docs/KONTRAKT.md`. Web-appen ligger i `torden/public/`.
- Resten av repoet (`skjold`) er mange andre Skjold-produkter. Rør bare `torden/`, med mindre eieren ber om noe annet.
  Reglene for hele repoet står i `CLAUDE.md` på rota.

## Prosjektfila lages av XcodeGen

- `Torden.xcodeproj` lages av `project.yml` med `xcodegen generate` (i denne mappa). Prosjektfila er ikke i git.
- **Endre aldri `.xcodeproj` direkte.** Innstillinger, Info.plist-nøkler, skjemaer og mål endres i `project.yml`.
- Nye Swift-filer legges i `Torden/Sources/` (eller en undermappe), og bilder og farger i
  `Torden/Resources/TordenAssets.xcassets`. De kommer med automatisk. Be eieren kjøre `xcodegen generate` etter at du
  har lagt til, flyttet eller slettet filer, eller endret `project.yml`.
- iOS 18 og macOS 15 er minimum. Swift 5.10. Bruk `if #available(iOS 26, *)` rundt det som bare finnes i iOS 26.
- Alt må bygge for **både** iPhone/iPad og Mac Catalyst. Bruk `#if targetEnvironment(macCatalyst)` der de skiller seg.

## Hvor ting ligger (`Torden/Sources/`)

| Hva | Filer |
|---|---|
| Appen, innlogging og data | `TordenApp.swift`, `HovedView.swift`, `InnloggingView.swift`, `SkjoldInnlogging.swift`, `TordenAPI.swift`, `TordenStore.swift`, `Modeller.swift`, `Format.swift` |
| Farger, skrift og mål | `Tema.swift` (`T` for farger, `S` for skrift og mål) |
| Værsiden (Tordens egen) | `Vaer/Torden/` (`TV…`): `TVRot`, `TVSider`, `TVSide`, `TVTimer` (timekortet), `TVDagVarsel`, `TVDetalj*`, `TVGraf`, `TVKart`, `TVStedsliste`, `TVMaaneSol`, `TVAstro`, `TVModell` |
| Himmelen bak værsiden | `Vaer/Torden/TVSky.swift` og `TVTegning.swift` (`TVHimmel`, `TVKortHimmel`) |
| Adapterlaget mot Skjoldlab-koden | `Vaer/Tilpasning/` (`LabStore`, `LabStil`, `TordenGlass`, `TordenMeny`, `TordenVaerkart`) |
| Kopiert fra Skjoldlab | `Vaer/Lab/` – **ikke rediger**, se under |
| Andre sider | `StederView`, `KartView`, `SammenlignView`, `DetaljerView`, `TiDagerView`, `TjueEnView`, `DagsforlopView`, `ForholdView`, `Ark`, `Maane`, `Symboler`, `Komponenter` |

## Regler

1. **Norsk** i alt brukeren ser og i kommentarer. Klart språk, korte setninger. Datoer og tall på norsk.
2. **Ikke rediger `Vaer/Lab/`.** De filene kopieres fra Skjoldlab-appen (`lab/apps/ios/`) med
   `node torden/apps/apple/kopier-vaer-fra-lab.mjs` (se `torden/docs/vaer-fra-lab.md`). Endringer der blir borte neste
   gang skriptet kjøres. Gjør endringen i `Vaer/Tilpasning/` eller `Vaer/Torden/` i stedet. Må noe endres i selve
   Skjoldlab-koden, si det til eieren, og ikke endre `lab/` herfra.
3. **Design:**
   - Skjold-merkevaren: bakgrunn `#0B0B0C`, gull `#D9A441` / `#F0C46A`, skriftene **Sora** og **IBM Plex Mono**.
   - Bruk `T`- og `S`-verdiene i `Tema.swift`, ikke nye fargekoder rundt omkring.
   - Appen er alltid mørk.
4. **Liquid Glass:** knapper, piller og felt over innholdet bruker `tordenGlass(...)`, `tordenGlassGruppe()` og
   `TordenGlassPille` fra `Vaer/Tilpasning/TordenGlass.swift`. På iOS 26 er det ekte Liquid Glass, ellers er det et
   materiale som reserve. Kort med data er innhold, ikke glass.
5. **Originalt design:**
   - Ta gjerne inspirasjon fra andre værapper, men kopier aldri logoer, navn, ikoner, bilder eller grafikk.
   - Ingen merker eller navn fra Yr, Storm, Windy, NRK eller Apple Vær.
   - Bruk aldri filer fra Apples egne apper, for eksempel WeatherUI-ressurser, teksturer eller `Assets.car`. Himmelen
     er tegnet i kode (`TVSky.swift`).
6. **Kildene står tydelig:** «Data fra MET Norway» (og de andre kildene i `KONTRAKT.md`) skal ikke fjernes. Storm er
   av, og skal ikke skrapes.
7. **Ikke fjern funksjoner** eieren ikke har bedt om å fjerne. Er noe i veien, spør først.
8. **Himmelen finnes to steder:** `TVSky.swift` (appen) og `torden/public/himmel.js` (web). De bruker de samme tallene
   og frøene. Endrer du utseendet på himmelen, gjør det samme i begge, eller si at web må følge etter.
9. **Web-appen:** finnes det samme i `torden/public/`, spør om web skal endres også, eller gjør det hvis eieren har sagt
   «overalt».
10. **Ytelse:**
    - Animasjoner går med høyst 30 bilder i sekundet, og 20 i strømsparing.
    - De står stille med «Reduser bevegelse», under ark og når appen er i bakgrunnen.
    - Tunge utregninger gjøres én gang og huskes, ikke i hver tegning.
11. **Hemmeligheter og adresser:**
    - Ingen tokens, passord eller nøkler i koden.
    - Ingen private IP-er eller egne domener. Bruk eksempler som `192.168.1.20` og `torden.eksempel.no`.

## Versjon og «Nytt» (gjør dette ved hver endring eieren skal se)

1. Øk versjonen (0.7.7 → 0.7.8 for småting, 0.8.0 for noe stort) i **alle tre**:
   - `MARKETING_VERSION` i `project.yml`
   - `"version"` i `torden/package.json`
   - en ny `## x.y.z (dd.mm.åååå) · Kort tittel` **øverst** i `torden/docs/nyheter.md`
2. Under overskriften: 1–4 punkter på formen `- **Kort fet start.** Én eller to setninger om hva brukeren merker.` Skriv
   for brukeren, ikke om koden.
3. TestFlight leser versjonen fra den øverste overskriften i `nyheter.md`. Byggnummeret settes automatisk.

## Teste

- Bygg begge skjemaene i Xcode: `Torden` (en iPhone-simulator) og `TordenMac` (My Mac, Mac Catalyst).
- Endrer du noe i serveren eller web-appen: `cd torden && npm test`.
- Si alltid hva du har bygget og sett, og hva som ikke er prøvd, for eksempel på ekte iPad eller Mac.

## Git og TestFlight

- **Commit bare når eieren ber om det.** Lag da en gren (`torden/<kort-navn>`), skriv en kort commit-melding på norsk,
  og push. Eieren (eller Claude i skyen) merger.
- Når endringen kommer på `main`, bygger arbeidsflyten «Torden – TestFlight» appen for iPhone, iPad og Mac automatisk,
  fordi den følger med på `torden/apps/apple/**`.
- Ikke lag tagger og ikke endre arbeidsflytene i `.github/` fra Xcode.
- Commit aldri `Torden.xcodeproj`, `Torden/Info.plist`, `build/` eller `DerivedData/`. De står i `.gitignore`.
