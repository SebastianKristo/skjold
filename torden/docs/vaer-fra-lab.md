# Værsiden fra Skjoldlab i Torden-appen

Fra 0.6.0 er Torden-appen for iPhone, iPad og Mac værsiden fra Skjoldlab-appen. Det er den samme koden, kopiert fil for
fil, så den ser lik ut og virker likt. Torden har sin egen server, sine egne kilder og sin egen innlogging.

## Hvordan den kopieres

```bash
node torden/apps/apple/kopier-vaer-fra-lab.mjs     # fra rota i repoet
```

Skriptet kopierer filene fra `lab/apps/ios/` til `torden/apps/apple/Torden/Sources/Vaer/Lab/`, bytter ut navn og
lenker til andre værtjenester (se under) og stopper hvis noe av det står igjen. Hver fil får en linje øverst om hvor den
kommer fra. Filene i `Vaer/Lab` redigeres ikke for hånd: endre lab-koden eller skriptet, og kjør det på nytt.
`lab/` endres aldri herfra.

Sist kopiert fra `main` med `f4a9c62e` som siste endring i `lab/apps/ios`, og det er den hashen som står øverst i filene.

### Filene

Værsiden (samme navn som i Skjoldlab, fra `lab/apps/ios/FinansHub/Sources/`):

`PaperWeather.swift`, `WeatherStore.swift`, `WeatherButtons.swift`, `WeatherCards.swift`, `WeatherChart.swift`,
`WeatherCompare.swift`, `WeatherEffects.swift`, `WeatherFormat.swift`, `WeatherGlassBar.swift`, `WeatherLocation.swift`,
`WeatherPlaces.swift`, `WeatherRainWind.swift`, `WeatherSegments.swift`, `WeatherSheets.swift`, `WeatherSimulation.swift`,
`WeatherSki.swift`, `WeatherTiles.swift`, `WeatherVideo.swift`, `WeatherWeek.swift`, `WeatherWide.swift`.

`WeatherBackground.swift` er ikke med (bakgrunnsbildene på Hjem i Skjoldlab).

Hjelperne værsiden trenger (med «Lab» i navnet):

| Fil i Torden | Fra Skjoldlab |
|---|---|
| `GlimtFiguresLab.swift`, `GlimtInkLab.swift` | `FinansHub/Sources/GlimtFigures.swift`, `GlimtInk.swift` (Glimt-figurene i «Glimt · ukas vær») |
| `MotionTimelineLab.swift`, `SmoothAnimationsLab.swift` | `FinansHub/Sources/MotionTimeline.swift`, `SmoothAnimations.swift` |
| `DesignGlyphsLab.swift` | `FinansHub/Sources/DesignGlyphs.swift`, linje 1–330 (ikonene) |
| `CommonControlsLab.swift` | `FinansHub/Sources/CommonControls.swift`, linje 1–60 og 225–286 (haptikk, de to runde knappene nederst) |
| `HapticsLab.swift` | `FinansHub/Sources/Haptics.swift`, linje 1–88 |
| `TrackingLab.swift` | `FinansHub/Sources/Tracking.swift`, linje 1–86 (`JS`, JSON-hjelperne) |
| `PlatformHostLab.swift` | `FinansHub/Sources/PlatformHost.swift`, linje 23–36 (`Font.dyn51`) |
| `GlimtSharedLab.swift`, `GlimtCarryLab.swift` | `Shared/GlimtShared.swift` (linje 1–2 og 11–77), `Shared/GlimtCarry.swift` (linje 1–25) |

Bildet til Glimt-figuren «Blekksprut» (`Glimt52Blekk`, eierens eget) kopieres til `TordenAssets.xcassets`.

### Adapterlaget (`Vaer/Tilpasning/`, skrevet for Torden)

- `LabStore.swift`: `Store`, `API` (`callAt`, `send51`), `APIError`, `WeatherX` og `BgPrefs` med de samme navnene som i
  Skjoldlab. Kallene går til Torden-serveren (`Konto.adresse`) med økta `torden_okt`. 401 sender deg til innloggingen.
  Meldinger vises som Torden-toast.
- `LabStil.swift`: `DS.fixed`, `Brief34C`, `AcctScope`, `PaperScrollKey`, `Color(hex: String)`, søkefeltet
  (`SearchField27`), `oppfrisk`, `edgeSwipeClose30`, merkene for kildene (`WxLogo30`), `isoDay`/`parseDay`, og tomme
  utgaver av julemodusen (`Glimt40Snow`, `Glimt40DressAuto`).
- `TordenVaerkart.swift`: værkartet (Apple Kart med Tordens lag fra `/api/kart`).
- `TordenMeny.swift`: Torden-delen av ☰-arket.
- `TordenGlass.swift`: ekte Liquid Glass på iOS 26, med materialet fra Skjoldlab som reserve (se «Liquid Glass» under).

## Det som er annerledes enn i Skjoldlab, og hvorfor

| Hva | I Torden | Hvorfor |
|---|---|---|
| Navn og logoer på kildene | «MET Norway» og «ECMWF», sammenligningen heter «MET mot ECMWF». Egne tegnede merker («M» og «E») | Ingen navn, logoer eller grafikk fra andre værtjenester i Torden |
| Lenker | «Åpne api.met.no» og «Om ECMWF» (ecmwf.int) | Ingen lenker til andre værtjenesters nettsider |
| Værkartet | Apple Kart med Tordens egne lag (Nedbør, Temperatur, Vind, Skyer fra `/api/kart`) | Skjoldlab bygger inn en nettside fra en annen tjeneste |
| Værvideoen | Av (gradienten og animasjonene fra Skjoldlab, som Skjoldlab selv viser uten video) | Videoene er lisensiert til Skjoldlab. Torden-serveren sender ingen video |
| Julemodus (snø og julepynt på Glimt) | Av | Torden har ingen julemodus |
| «Glimt · ukas vær» | Teksten regnes ut på serveren uten KI (`engine: 'lokal'`) | Torden har ingen KI. Figurene er de samme |
| Lukk-knappen øverst | Borte | I Skjoldlab lukker den værvinduet over Hjem. I Torden er værsiden hele appen |
| ☰ (Steder) | Har i tillegg en Torden-seksjon (se under) | Torden har mer enn værsiden |
| Kildene bak dataene | Tordens egne: MET Norway (Locationforecast med Tordens User-Agent) og Open-Meteo | Ingen skraping av andre nettsider |
| Mac | Mac Catalyst (samme mål som iPhone og iPad) | Værsiden bruker UIKit. Den gamle Mac-appen (ren macOS) er tatt bort |

### Liquid Glass

Værsiden i Skjoldlab tegner glasset med systemets materialer (`.ultraThinMaterial`), egne fyll, kanter og skygger, så
den virker likt fra iOS 17. I Torden bytter kopi-skriptet disse stedene med hjelperne i
`Vaer/Tilpasning/TordenGlass.swift` (`tordenGlass`, `tordenGlassGruppe`, `TordenGlassPille`, `tordenArkBakgrunn`,
`tordenArkFlate`). På iOS, iPadOS og Mac Catalyst 26 er det Apples Liquid Glass (`glassEffect`,
`GlassEffectContainer`, `glassEffectID`). På eldre systemer (fra iOS 18) står materialet fra Skjoldlab igjen som reserve.

| Hva | iOS 26 | Hvorfor |
|---|---|---|
| Kart og ☰ nederst | Interaktive glassirkler i én glassgruppe, uten egne fyll, kanter eller skygger | Flytende kontroller |
| ✕ i arkene, MET mot ECMWF og kartet | Interaktiv glassirkel | Kontroll |
| Pillen i velgerne (Temperatur / Nedbør / Vind, Faktisk / Føles som, kartlagene) | Interaktiv glasspille med `glassEffectID` i velgerens glassgruppe; den glir mellom valgene | Kontroll |
| Lagvelgeren over kartet | Glasskapsel | Flytende verktøylinje |
| Arkene fra værsiden (☰ Steder, detaljene, Rediger Vær) | Systemets glass (ingen egen bakgrunn) | iOS 26 gir ark glass selv. I sidepanelet på iPad beholdes fargen |
| Kortene (Forhold, 10 dager, flisene) | Som før: egen lys flate | Innhold. Apple anbefaler glass bare på kontroll- og navigasjonslaget |
| Stripen bak statuslinja | Som før | Den er en overgang for innhold som ruller under, ikke en kontroll |

Skjoldlab krever iOS 17, så minstekravet trengte ikke å heves.

### Bakgrunnen

Fra 0.7.7 er himmelen Tordens egen, ikke lenger kopiert fra Skjoldlab. Bak alle sidene i værsiden
(`Vaer/Torden/TVSider.swift`) står `TVHimmel` (`TVTegning.swift`), og den tegner `TVSkyVisning` fra
`Vaer/Torden/TVSky.swift`. Den er laget for Torden og tegnet i kode. Android (`ui/Himmel.kt`) og web
(`public/himmel.js`) bruker de samme tallene og frøene.

- **Tilstander:** klart, lettskyet, delvis skyet, skyet (byger), overskyet, tåke og dis, yr, regn, kraftig regn, sludd,
  snø og torden. Hver har sin gradient for dag, natt og skumring (45 minutter rundt soloppgang og solnedgang).
- **Skyene** er sammenhengende teksturer laget av støy (fbm). De samme to lagene (frø 23 og 31) får gradvis mindre
  åpninger fra lettskyet til overskyet. Nære lag driver raskere enn fjerne lag i samme vindretning. I klarvær ligger
  bare litt dis ved horisonten. Om dagen dempes lyset bak teksten før nedbøren tegnes.
- **Mellomlagring.** Lagene beregnes én gang per værtype, tid på døgnet, skydekke og mørkhetsgrad. Apple og Android
  gjør det på en bakgrunnstråd. Øk versjonen i `TVSkyDisk` når teksturene endres.
- **Over skyene:** regn med vinkel fra vinden, snø med dybde, sludd, tåkebanker, lyn som lyser opp skyene, sol som følger
  dagen, månen med riktig fase, stjerner og stjerneskudd.
- **Regn:** En svak hale viser de siste 50 millisekundene av fallet. Stripen følger samme svake helning som dråpen.
  Farten slutter å øke ved 800 punkters høyde. På værkortene tones dråpene og ringene inn over 0,24 sekunder.
- **Ytelse:** 30 bilder i sekundet (20 i Strømsparing), `drawingGroup`, og pause med `tordenAnimasjonPause`, når appen
  ikke er aktiv og med «Reduser bevegelse». De små himlene i stedslista (`TVKortHimmel`) viser færre partikler
  og bruker 15–20 bilder i sekundet.

`WxSky28` og `WxFx28` i `Vaer/Lab/WeatherEffects.swift` kopieres fortsatt (resten av værsiden bruker filen), men står ikke
lenger bak værsiden.

### Torden-seksjonen i ☰

Profil og innstillinger, Skjold-tjenestene, 10 dager, 21 dager, Forhold, Detaljer (med Dagsforløp), MET mot modeller,
Kart (med Mine steder), Steder (søk, Min posisjon, nylige og oversikten), Stedsark, Bytt server og Logg ut. Sidene viser
stedet som er valgt på værsiden. Velger du et sted i Steder eller Kart, vises det på værsiden.

Tatt bort: den gamle Nå-siden (`NaView`), den forrige gjenskapingen av værsiden (`Vaerside*.swift`) og «Forhåndsvis
vær» (den viste Tordens gamle himmel, som ikke lenger står bak værsiden). Fanelinja er borte; værsiden er hele skjermen.

## Serveren

`src/vaerappen.js` har de samme rutene og den samme JSON-formen som Skjoldlab (`lab/server/vaer/full.js`, `here.js`,
`layout.js`, `week-summary.js`, skiføret fra `week-glimt.js` og stedene fra `mobile.js`). Se `docs/KONTRAKT.md`.
Stedene er de samme som «Mine steder» i Torden. Små valg i appen lagres per bruker i tabellen `bruker_kv`.
