# Skjold Torden – nytt

## 0.4.0 (14.12.2026) · Ekte Liquid Glass og nytt oppsett

- **Systemets fanelinje:** Varsel, Forhold, Kart og Søk er systemets `TabView` med `Tab`-elementer. Søk er en egen fane med
  rollen `.search` (den runde knappen til høyre på iOS 26). Fanelinja krymper når du blar nedover
  (`tabBarMinimizeBehavior(.onScrollDown)`), og Nå / 10 dager / 21 dager ligger over den som tilbehør
  (`tabViewBottomAccessory`). På de andre fanene viser tilbehøret stedet og temperaturen nå. På iPad og Mac kan fanene
  bli et sidepanel (`.sidebarAdaptable`).
- **Toppknappene er verktøylinja:** stjerne, stedsvelger, Skjold-tjenestene og profilmenyen er `ToolbarItem`-er i en
  `NavigationStack`, så systemet gir dem glass. Dagsforløp, Detaljer og «MET mot modeller» legges på stakken med
  systemets tilbakeknapp.
- **Arkene** (Mine steder, stedsark, profil, Skjold-tjenestene, Forhåndsvis vær) bruker systemets glass, med tittel og
  X som `ToolbarItem(placement: .cancellationAction)`. Inne i arkene er seksjonene rolige flater, ikke glass på glass.
- **Egne glassflater bare der det trengs:** kortene over himmelen er `glassEffect(.regular, in: .rect(cornerRadius:))` i
  en `GlassEffectContainer`, uten farget flate under. Segmentkontrollene er systemets `Picker(.segmented)`, og knappene
  bruker `.buttonStyle(.glass)` og `.glassProminent`. De hjemmelagde glassvelgerne er fjernet.
- **Nå:** «Nå», stor temperatur og «Føles som», vindskive med vindnavn og retning, værteksten i stor skrift med
  ↑ maks og ↓ min, og «Nedbør neste 90 min» som graf rett på himmelen.
- **10 dager:** Tabell / Graf, ett kort per dag med 00–06, 06–12, 12–18 og 18–00, og «Detaljer» som foldes ut med
  time for time (tid, symbol, °C, mm, m/s med kast og pil).
- **Andre forhold:** dagsvelger S M T O T F L med temperaturgraf (Faktisk / Føles som) og «Sjanse for nedbør», og kort i
  rutenett: Føles som, Mot i går (når målestasjonen har tall fra i går), Nedbør, Skydekke, Luftfuktighet, Lufttrykk,
  Vind med kompass, Månefase, Soloppgang med kurve og UV-indeks, pluss luftkvalitet, nordlys og observasjoner.
- **Mine steder** er et ark fra stedsvelgeren, med systemets søkefelt, Min posisjon, stjerne og de tre neste dagene.
- **Kart med fire lag:** Nedbør, Temperatur, Vind (pil og m/s) og Skyer, valgt med en segmentkontroll nederst. Serveren
  gir nå alle fire i `/api/kart` (modelldata fra Open-Meteo). Ingen kart fra andre værtjenester bygges inn.
- **«MET mot modeller»** heter sammenligningen nå, med våre egne merker (MET i Skjold-gull, modellen i blått). Den
  kommersielle kilden er fortsatt av til det finnes en avtale, og ingenting skrapes.
- Appen krever nå iOS/iPadOS 18 og macOS 15 (systemets `Tab`). Liquid Glass på 26, materialer som reserve på 18–25.
- Himmelen og partiklene, «Forhåndsvis vær», «Sett opp med Skjold» og innloggingen er som før.

## 0.3.0 (14.12.2026) · Liquid Glass overalt og levende vær

- **Himmel for hver værtype:** sola har stråler som dreier og dirrende varmeluft, skyene driver i tre lag (parallakse),
  tåkebanker glir forbi, regnet faller skrått med vinden og spruter nederst, sludd blander dråper og fnugg, snøen har
  fnugg i ulik størrelse og dybde, byger kommer og går, og lyn lyser opp skyene. Om natta blinker stjernene, månen har
  riktig fase og lys rundt seg, og det kommer et stjerneskudd innimellom. Nordlys når Kp er 3 eller høyere (fra Forhold).
- **Vinden styrer** vinkelen og farten på regn, snø, skyer og tåke (retning og styrke fra varselet).
- **Lett på batteriet:** høyst ca. 180 partikler, 30 bilder i sekundet, og himmelen står stille når appen ikke vises.
  Med «Reduser bevegelse» blir det et stillbilde av samme vær.
- **Små animerte symboler** der det er få av dem: «Nå» i De neste timene, i dag under Mine steder og dagen i
  Dagsforløp. Tabellene står stille.
- **Liquid Glass overalt** (iOS, iPadOS og macOS 26): markeringen i fanelinja, Nå / 10 dager / 21 dager, Tabell / Graf
  og dagstripa i Dagsforløp er glass som flyter over til det nye valget. Segmentet smelter inn og ut av fanelinja.
  Hovedknappene er glassknapper (gull for de viktigste), tekstfeltene er glass, og arkene bruker systemets glass.
  Innholdet glir mykt inn under glasskapslene. Materialer som før på eldre systemer.
- **Kartet** går helt ut under glasset, med egne glassknapper for å gå tilbake til stedet og slå temperaturlaget av og på.
- **Forhåndsvis vær** (menyen, under «For utviklere»): bla gjennom alle værtypene med dag, natt eller skumring,
  vindstyrke og nordlys. Pilene over fanelinja går til forrige og neste.
- **Web-appen:** samme himmel med partikler (Canvas 2D, `prefers-reduced-motion`, pause når fanen er skjult), glass på
  fanelinja, toppkapslene, kortene og arkene, animerte symboler i Nå og «Forhåndsvis vær» i profilmenyen.
  Adressen `?vaer=heavysnow_night` viser en værtype direkte (for skjermbilder).

## 0.2.1 (14.12.2026) · Sett opp med Skjold

- **«Sett opp med Skjold» uten nøkkel:** første gang du åpner Torden, er det den store knappen øverst. Serveren får en kode
  fra Skjold Cloud, du godkjenner den på hjem.skjold-lab.com/koble (koden er fylt ut), og så logger du inn med Skjold.
  Den første som logger inn blir administrator. Ingen `SKJOLD_CLOUD_KEY` å lime inn i Unraid-malen eller compose.
- **Lag konto med passord** er alternativet under.
- **Appen for iPhone, iPad og Mac** gjør det samme: koden vises, godkjenningssiden åpnes i nettleseren, og appen fortsetter
  med «Logg inn med Skjold» når serveren er koblet.
- **Innstillinger → Skjold Cloud:** «Koble til med kode», koblingsnøkkel som reserve, og «Koble fra».
- Sikkerhet: oppsettsrutene (`/api/oppsett/skjold`) virker uten innlogging bare før første bruker finnes og før serveren er
  koblet, ikke over Skjold-adressen, og med grense på antall nye koder. Svarene har aldri nøkler eller `device_code`.

## 0.2.0 (13.12.2026) · Appen for iPhone, iPad og Mac

- **Ny app:** Skjold Torden for iPhone, iPad og Mac (SwiftUI). Den snakker med din egen Torden-server, ikke direkte med MET.
- **Himmel som følger været:** natteblå eller lys himmel med stjerner, snø, regn og skog nederst. Den endrer seg med vær og tid på døgnet.
- **Nå:** stor temperatur, vindskive, føles som, farevarsel, neste døgn og nedbør de neste 90 minuttene som graf.
- **10 og 21 dager:** tabell eller graf, «Time for time» og dagsforløp med temperaturkurve og sjanse for nedbør.
- **Detaljer og forhold:** lufttrykk, vind, UV, sol, måne, luftkvalitet, nordlys og observasjoner fra nærmeste stasjon.
- **Kart** med temperaturer (Apple Kart), **Sammenlign** MET med en annen modell, **Mine steder** med søk og nylige.
- **Oppsett og innlogging** som i de andre Skjold-appene, med «Logg inn med Skjold» når serveren har det. Appvelger og profil øverst til høyre.
- Liquid Glass på iOS 26 og macOS 26, materialer på eldre systemer.
- **Web-appen** har fått samme himmel i mørkt tema, glasskort og en ny Nå-visning med vindskive og «Neste døgn».
- Rettet: Langtid i web-appen viste «[object HTMLDivElement]» i stedet for dagene.

## 0.1.0 (13.12.2026) · Første utgave

- **Nå:** temperatur, føles som, vind med retning og kast, tekst om været, sola og nedbør de neste 90 minuttene (Nowcast).
- **Farevarsler** fra MetAlerts øverst.
- **Mine steder:** stjerne, egen rekkefølge, søk (Kartverket i Norge, Nominatim i hele verden når du ber om det) og nylige.
- **Varsel:** tabell eller graf, perioder 00–06, 06–12, 12–18 og 18–00 med symbol, temperatur, nedbør som intervall og vind
  med kast og pil. «Time for time» under hver dag.
- **Langtid:** 10 og 21 dager med laveste og høyeste temperatur som stolpe og sannsynlighet for nedbør. Dag 11–21 er
  ensemble fra Open-Meteo, merket som mer usikkert.
- **Andre forhold:** observasjoner (Frost, valgfritt), UV, nordlys (NOAA Kp), luftkvalitet og sola.
- **Kart:** OpenStreetMap med et temperaturlag.
- **Stedsark:** stedsnavn, høyde over havet og koordinater.
- **Sammenligning:** MET mot ECMWF, DWD ICON og NOAA GFS side om side, med avvik og enighet. Storm er av: krever avtale
  med StormGeo.
- Oppsett etter bredde (fanelinje nederst på telefon, sidepanel på PC), lyst og mørkt tema, appvelger og profil øverst
  til høyre.
