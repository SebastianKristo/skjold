# Skjold Media på TV · runde 1

**Til godkjenning hos Sebastian.** Jeg foreslår at Hjem viser én tittel i stort format og én hel rad innenfor trygg sone. Når du går fra «Siste vakt» til «Drivis», flyttes fokus og tittelen med én gang. Når du stopper, tones det nye bildet inn. Du kan lese hvor langt du har sett uten å åpne filmen.

## Skjermkart før endring

Kartlagt i kildekoden på `452b226129e6`. Begge klientene har disse visningene. Tilgang avhenger av server, profil og rolle. Tallene viser til skissene nedenfor.

| Område | Android TV og Google TV | Apple TV |
|---|---|---|
| Oppstart og konto 17–19, 21 | TvApp, TvAuthScreens, TvProfilesScreen. Servervalg, første konto, mobilkode eller passord, profil ved start og ved bytte, PIN og administrasjon | TVOnboardingViews, ProfilePickerView og TVProfilePage. Server, administrator, kode/QR, passord og profilvalg |
| Hovedmeny | TvMainScreen og TvSideMenu med aktiv profil, søk, hovedsider og innstillinger | TVNavigation med systemmeny fra tvOS 18 og egen meny på 17 |
| Hjem og bibliotek 01–02, 06–07 | TvHomeScreen og TvLibraryScreen. Hjem, Filmer, Serier, Favoritter, For deg | TVHome, TVFavoritesView og TVDiscoverView. Samme innganger |
| Detaljer 03–04, 08 | TvDetailScreen med film, serie, sesong, episode, medvirkende og personside | TVDetail, TVShowPage og personvisning. Sesonger, episoder og beslektet innhold |
| Søk og kalender 05, 09 | TvSearchScreen med talesøk der det støttes, historikk og treff. TvCalendarScreen | TVSearchView med systemets tekstinntasting, historikk og treff. TVCalendarView |
| Direkte-TV 10–12, 14 | TvLiveTv, TvRecordings og TvLivePlayer. Nå, guide, programvalg, opptak og avspilling | TVLiveTV, LiveRecordings og LivePlayer med tilsvarende visninger |
| Avspilling 13, 22 | TvPlayerScreen med tidslinje, spor, kvalitet, hopp og neste episode | TVPlayerChrome og spillerens overlegg med tilsvarende valg |
| Se sammen 15–16 | TvPartyStart og TvPartyRoom. Opprette, bli med, foreslå, stemme og spille sammen | TVPartyViews. Start, rom, vertsvalg og felles visning |
| Innstillinger 20 | Innstillinger i TvMainScreen for blant annet kvalitet, språk, tekst og automatikk | SettingsView med tvOS-valg for avspilling, tekst og konto |

Grunnlaget er Jellyfin som motor og Medias eksisterende Silo-inspirerte uttrykk. Android-appens `screens/home/HomeScreen.kt` og nettets `src/pages/HomePage.tsx` gir «Fortsett å se» førsteplass når raden finnes. Vi beholder rekkefølgen, inkludert nylig utgitte episoder og filmer, og respekterer skjulte rader. På TV får den valgte tittelen bruke hele bredden over raden. Ingen automatisk karusell.

## Les skissene

Dette er egne vektorskisser fra 26.12.2026 med oppdiktet innhold. De viser ett utsnitt per tilstand. Ingen app er bygget. Samme fyrmotiv i ulike farger står for ulike omslag. Hvit kant eller hvit flate viser fokus, gull viser fremdrift eller valgt fane, hake viser sett. Sora har reserveskrift i SVG. Etiketten over hver rute er utenfor TV-bildet.

### Velg noe å se

![Hjem, bibliotek, film og serie](bilder/valg.svg)

- **01** La bildet fylle omtrent 2,39:1. Legg tittelen i den mørke delen over raden. Ned går til neste rad. Går du opp igjen, finner du samme kort. Et manglende bakgrunnsbilde gir ensfarget lerret og lesbar tittel.
- **02** Hold Anbefalt, Bla gjennom og Kategorier på samme linje. Vis fem plakater i bredden i rutenettet. Behold sortering, usett-filter og sjangervalg. Understreking viser aktiv fane også når fokus er på en film.
- **03** Legg Fortsett eller Spill av nederst. Behold omstart, sett-status, favoritt, spor, versjon, Se sammen og øvrige handlinger i dagens rekkefølge. Skissen viser et utvalg. Ned fører til mer informasjon, ekstramateriale, medvirkende og lignende titler.
- **04** Vis sesong over episoder. Når en episode velges, følger tekst og bilde episoden. Tilbake gjenoppretter sesong og episode. Behold også valgene for hele serien.

### Finn igjen en tittel

![Søk, favoritter, For deg og person](bilder/finn.svg)

- **05** Behold søkeordet synlig over treffene. Før søk vises historikk og populære søk. Ned fra feltet går til første treff. Behold filmer, serier, episoder og personer som egne grupper. Ingen treff gir en kort melding ved feltet.
- **06–08** Favoritter bruker samme plakatmål som biblioteket. For deg beholder radtitlene som forklarer utvalget. På personsiden står navnet fast mens du blar i filmografien. Ved tom liste blir menyen tilgjengelig og fokus blir på nærmeste gyldige kontroll.

### Velg etter tid

![Kalender, nå, guide og opptak](bilder/tid.svg)

- **09** Dag først, så episoder med klokkeslett justert mot høyre. Tilbake fra en episode bevarer dagen.
- **10–11** Nå fremhever programnavnet. I guiden følger venstre/høyre tid og opp/ned bytter kanal ved samme tidspunkt. Behold tidligere og senere, programdetaljer, Se nå og opptaksvalg. Ved manglende programdata vises kanalnavn og «Ingen programinformasjon».
- **12** Behold Planlagt, Tar opp nå og Ferdige, med serieopptak, stopp og sletting der brukeren har rettigheter. Ingen nye innganger for barneprofiler. Kanalavhengige menyvalg forblir skjult uten kanaler.

### Se alene eller sammen

![Avspilling, direkte, opprettelse og rom](bilder/visning.svg)

- **13–14** Demp bildet bare bak kontrollene. Hold tid og spor tydelige, og gi undertekstene plass over kontrollene. Behold fjernkontrollens snarveier, kapittelvalg der det finnes, tekstforskyvning, intro, reklame og automatisk neste episode. Ved direkte-TV viser tidsmarkøren hvor langt programmet har kommet. Den lover ingen ny spolefunksjon.
- **15–16** Skill valget av vert eller avstemning fra handlingene Lag rom og Bli med. I rommet er forslagene hovedsaken. Kode, deltakere og vertsvalg beholdes. Nye stemmer endrer aldri fokus. Behold synkronisering og bekreftelse før avslutning for alle.

### Koble til og tilpass

![Server, innlogging, profil og innstillinger](bilder/konto.svg)

- **17–18, 21** Følg felles mal i `media/CLAUDE.md` punkt 3. Skissene viser plasseringen. Behold eksisterende merke, lys øverst, feltikoner, serverbrikke, tilbakeknapp og hvit hovedhandling. Ingen ekstra glød. Avanserte valg beholder protokoll og port. Ved mobilkode ligger trinn til venstre og QR til høyre. Ved feil markeres feltet med rød kant og forklaring. Første konto får tydelig beskjed om administratorrollen.
- **19** Fokus starter på aktiv profil i eksisterende rekkefølge. Ved avbrutt PIN kommer fokus tilbake til samme profil. Behold redigering, serverbytte og utlogging etter tilgang.
- **20** Én innstilling per linje. Verdien står på samme sted når man blar. Lukk valget tilbake til raden som åpnet det. Behold plattformenes egne valg.

![Første konto, neste episode og to forslag til nettpanel](bilder/varianter.svg)

**22** Neste episode får navn og én tydelig hovedhandling. Behold nedtelling, avbryt og manuell start etter eksisterende innstillinger. Vis kortet uten å dekke undertekster.

## Felles mål og plattformforskjeller

- Skissene bruker 960 × 540 som målestokk. Sett av minst 5 % på hver kant, også rundt forstørret fokus. Ved 1920 × 1080 gir det minst 96 × 54 fra kantene. Bruk den største av systemets trygge avstand og dette målet. Kunst kan gå helt ut. Mål på TV fra tre meter før endelig valg.
- Sora halvfet i titler, 42–58 i skissen. Start med 21–25 for handlinger og tekst. La lange titler bryte over to linjer før beskrivelsen forkortes. Bruk mørkt lerret #0B0B0C og Skjold-gull #D9A441 eller #F0C46A fra merkevaren. Behold brukerens valgte aksent der den gjelder. Kontroller kontrast mot lyse bilder, minst 4,5:1 for vanlig tekst.
- Hvit fokusmarkering med mørk innerkant virker også på snø og lyse plakater. Maksimalt løft til 1,08 med plass rundt. Bruk ett fokusansvar per område. Husk side, rad, element-ID og rulleposisjon. Hvis et kort forsvinner fra Fortsett å se, velg nærmeste nabo, så nærmeste rad hvis raden ble tom.
- Følg TV-verdiene i `bevegelse.md`. Fokus 120 ms, meny 220 ms, side og bildetoning 340 ms, ut omtrent 70 % av inn. Innkurve (0,2 / 0,8 / 0,2 / 1), utkurve (0,4 / 0 / 1 / 1). Ingen sprett. Ved rask blaing skal bare siste forespurte bilde få overta. Ved redusert bevegelse fjernes løft, glidning og parallakse. Bytt bilde direkte og behold fokusmarkeringen.
- **Android TV og Google TV** bruker Compose, TvFocusMemory og eksisterende sidemeny. Venstre fra radstart åpner menyen, høyre går tilbake til innholdet. OK aktiverer. Behold Tilbake og langt trykk der de allerede brukes.
- **Apple TV** lar Siri Remote og systemets fokusmotor styre sidepanelet fra tvOS 18. Behold reservemenyen på 17. Bruk Liquid Glass på 26 og materialer på eldre versjoner. Unngå dobbelt løft på systemkort. Bruk eksisterende bildebuffer og forhåndslasting av åtte kort. Ingen endring i avspilling, skjermmodus eller Top Shelf.

## Bare forslag til høyre panel på nett

**23 · A, anbefalt.** «Din egen kino» og «Filmene og seriene dine, samlet på ett sted.» Bruk det tegnede fyret, med lys i #F0C46A og tekst på mørk forgrunn. Motivet knytter innloggingen til TV-bildet uten å vise private bibliotekdata.

**24 · B.** «Din egen kino» og «Fortsett der du slapp.» Mørk flate med én kort strek i #D9A441, som fremdriften på et kort. Dette passer hvis panelet ofte er smalt.

Begge gjelder bare Media-profilen. Skjold OS og innloggingsflyten står urørt.

## Beslutning før bygging

Godkjenn retningen i 01–04 og velg gjerne A eller B for nettprofilen. Etter godkjenning foreslår jeg å begynne med Hjem på Android TV, kontrollere fjernkontroll og lesbarhet der og deretter ta samme skjerm på Apple TV.
