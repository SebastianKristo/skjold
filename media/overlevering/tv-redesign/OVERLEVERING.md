# Logg inn på TV med Skjold Media-appen

28.12.2026 · Runde 8 · chatgpt/media-tv-redesign · #1069 · 811d17d4

Apple TV viser en QR-kode for Skjold Media-appen først. Velg Nettleser for å logge inn på nett. Sebastian godkjente begge TV-menyene. apps/apple/Shared/Screens/TVOnboardingViews.swift (DELT mappe, kun tvOS) styrer presentasjonen. Se også CHANGELOG.md og docs/showcase/skjold-apper.html. iPhone, iPad, Mac, Android telefon, nettbrett, Fold og web er uendret.

## Oppførsel og server

TV-en bruker den eksisterende mobiladressen skjold://link?code=… med seks tegn fra enhetskoden. QR-valget Nettleser bruker qrUrl med web=1. Samme økt og utløp ved bytte. Koden må godkjennes av brukeren på samme server. Ingen automatisk innlogging eller serverbytte. Passord, manuelt kodevalg og serverbytte er bevart. Ingen endringer i server, database, OS, autentiseringsprotokoll eller signering. OS-sjekken ble ikke kjørt på nytt for disse TV-filene. Forrige resultat står nedenfor. Angre kode- og dokumentasjonscommit for plattformen uten databasesteg.

## Kontroll

- xcodebuild SkjoldTV med generisk tvOS-simulator uten signering besto. Apple TV 4K 1080p tvOS 27.3, kode 811d17d4. Leste QR fra simulatoren med Core Image og bekreftet at den kun har forventet adresse og seks tegn. Skjermbildet i #1069 viser menyutsnitt uten aktiv kode.
- simctl openurl med fiktiv kode i iPhone 17 Pro-simulator åpnet Media etter systembekreftelse. Simulatoren ba om serveradresse.
- Gradle --offline :tv:compileDebugKotlin :app:compileDebugKotlin besto.
- Ikke prøvd med fysiske kameraer, innlogget mobil, Android-emulator, utløp eller nettleserbytte. Enkelte kameraer kan ignorere egendefinerte lenker. Bruk da Skjold-appens kodeskanner eller velg Nettleser. Kontroller særlig at valgt server stemmer før godkjenning.

---

# Innstillinger og mobilfjernkontroll

28.12.2026 · Runde 7 · chatgpt/media-tv-redesign · #1069 · 16c0e14b

Fjernkontrollen på iPhone og iPad har enhetsvalg, sveipeflate, spill og pause, 15-sekunders hopp og flytting. Slå på styring for samme profil på begge enheter. Åpne Mer › Fjernkontroll i web eller Innstillinger › Fjernkontroll på mobil. Sveip vannrett for å hoppe 15 sekunder. Trykk for spill eller pause. Bruk knappene som alternativ. TV-meny og volum styres fortsatt på TV-en.

## DELT kode og virkning

Apple i #1069, web og Android i #1093. RemoteDevices.swift og Remote.kt deler mottaker med henholdsvis Mac og Apple TV samt Android TV. Disse har samme skjermbilder som før. Alle mottakere rapporterer status raskere etter en kommando. Android telefon, nettbrett og Fold bruker PlaybackRemote. Innstillingsmenyen på web grupperer servervalg, holder søket synlig på stor skjerm og åpner gruppen med valgt side. Bibliotekhelse har filkontroll og snarveier til drift. Nye søketester sjekker administratorgrensen. Se også CHANGELOG.md og docs/showcase/skjold-apper.html.

media/apps/apple/Shared/App/RemoteDevices.swift

## Server og angre

Ingen nye felter, motorendringer eller databasesteg. POST /api/me/remote gir devices og command, POST /api/me/remote/control bruker target, action, position og source. GET /api/admin/automation gir plan, status, inspection, gpu og sessions. PUT lagrer hele planen. Behold mottakeren i #1093 ved testing av Apple. Angre kodecommit og dokumentasjonscommit i hver gren. Lagrede valg beholdes. Ingen nye OS-tilpasninger.

## Kontroll og bilder 28.12.2026

- #1093 b88af46a. npm test 32/32 og npm run build besto. Gradle :app:compileDebugKotlin :tv:compileDebugKotlin besto. Chrome 1320 × 850, 390 × 844 og 420 × 860 med lokal testserver. Sjekket lagring ved omlasting, GPU-søk og filkontroll. To nettlesere med testfilm. Pause ved 27,20 s, sveip til 42,20 s og flytting med opprinnelig spiller på pause.
- #1069 16c0e14b. xcodebuild for SkjoldiOS og SkjoldTV i simulator uten signering besto. iPhone-bildet er en isolert SwiftUI-visning med fiktive enheter i simulatoren før siste justering av statusoppdatering og låsing av enhetsvalg.
- Ikke prøvd på fysisk utstyr, Android-emulator, iPad i delt skjerm eller med ekte GPU-data. Mac ikke bygget i denne runden. Kontroller raske kommandoer og profilbytte. Gjentatte sveip kan bruke samme sist rapporterte posisjon. Silo internal/playback/remote/control.go og move.go brukt som referanse. Egen kode.

## Skjold OS på #1093

OK    merket i server/src/index.ts finnes nøyaktig én gang
OK    token-linjen i web/src/api/client.ts finnes nøyaktig én gang
OK    typekontroll med tilpasningen
OK    /api/health svarer uten portens headere
OK    uten portens headere: 403
OK    feil nøkkel: 403
OK    ugyldig bruker: 403
OK    administrator er logget inn
OK    vanlig bruker er en egen bruker
OK    samme bruker neste gang
OK    rolle som ikke stemmer: 403
OK    Hjem
OK    innstillinger lagres
OK    vanlig bruker får ikke serverinnstillingene
OK    administrator får serverinnstillingene
OK    bibliotek fra SKJOLD_LIBRARIES
OK    Innstillinger › Biblioteker (kjent feil på main før Claudes rettelse er inne)

Koblingen til Skjold OS er hel.

---

# Skjold TV og Apple-klientene, runde 6

28.12.2026 · #1069 · chatgpt/media-tv-redesign · kode 4117a6c3. Tilhørende API i #1093, se docs/API.md der.

## Appene

- Apple TV har fått en Top Shelf-utvidelse med Fortsett å se og Nylig lagt til. Slås på per profil i innstillingene, av som standard. Legg appen i øverste rad på TV-en. Opptil åtte plakater per rad med tilfeldige nøkler og ingen innlogging i delte filer. Kun titler med bilde. Bytte til profilvelger eller utlogging rydder listen. Slå bare på for titler alle med tilgang til TV-en kan se.
- På Hjem spilles et lydløst tolvssekunders utdrag for filmer og episoder etter 2,8 s i fokus. Tilsvarende klipp i nedtellingen ved neste episode. Av ved redusert bevegelse eller når bryteren er av. Krever #1093 og lokalt lesbar fil. Innebygd plakatvisning etter to minutter med samme fokus i appen er valgfri. Ingen endring i systemets skjermsparer.
- Velg Spol med bilder i spillerens informasjonspanel når trickplay finnes. Flytt med venstre og høyre, velg for å hoppe. Vanlig hopp viser målbildet kort. Langt trykk på film eller episode gir tekstsøk og vei til valg på detaljsiden i tillegg til favoritt, sett og avspilling. Valgt søkeresultat starter avspilling med sporet.
- Siri via ShowInAppSearchResultsIntent fra tvOS 17.2 åpner internt filmsøk. Søketastaturet beholder diktering. Ingen opplasting av biblioteket til Apple.
- DELT iPhone, iPad, Mac og Apple TV har stil på vanlige tekstspor, serievalg i spiller, fjernkontroll og flytting. Innstillinger, på Mac under Enheter og Undertekster. Velg samme profil, åpne begge apper og slå på styring begge steder. Nedlastede filer og Se sammen holdes utenfor. Server #1093 bruker autentisert bruker-ID og krever tilgang til tittelen. Web- og Android-endringene ligger i den grenen.

## Filer

Shared/App håndterer mottak og styring, Shared/Models dekoding og delte plakatdata, Player spolebilder og serievalg, Screens innstillinger, klipp og søk. project.yml bygger og pakker TopShelf med appgruppetilgang godkjent av Sebastian. Ingen sertifikater, Apple-konto, OS-repo, versjon eller innlogging endret.

- apps/apple/Shared/App/RemoteDevices.swift
- apps/apple/Shared/App/RootView.swift
- apps/apple/Shared/Design/Components.swift
- apps/apple/Shared/Mac/MacSettings.swift
- apps/apple/Shared/Models/Models.swift
- apps/apple/Shared/Models/ShelfSnapshot.swift
- apps/apple/Shared/Player/CaptionAppearance.swift
- apps/apple/Shared/Player/MacPlayerView.swift
- apps/apple/Shared/Player/PlayerController.swift
- apps/apple/Shared/Player/PlayerOverlays.swift
- apps/apple/Shared/Player/PlayerSheets.swift
- apps/apple/Shared/Player/PlayerViewController.swift
- apps/apple/Shared/Player/TVPlayerChrome.swift
- apps/apple/Shared/Player/TrickplayThumbnail.swift
- apps/apple/Shared/Screens/SettingsView.swift
- apps/apple/Shared/Screens/TVDetail.swift
- apps/apple/Shared/Screens/TVHome.swift
- apps/apple/Shared/Screens/TVNavigation.swift
- apps/apple/Shared/Screens/TVPreviews.swift
- apps/apple/Shared/Screens/TVSearchView.swift
- apps/apple/Shared/Screens/TVSystem.swift
- apps/apple/TopShelf/ContentProvider.swift
- apps/apple/project.yml

## Test

xcodegen generate, xcodebuild SkjoldTV, SkjoldiOS og SkjoldMac. Simulatorbygget med appgruppe besto. Gruppe bekreftet i begge mål og simctl. Debug 4117a6c3, Apple TV 4K tvOS 27.3, 28.12.2026. [Innstillinger](bilder/appletv-r6-innstillinger-2026-12-28.png) · [Hjem](bilder/appletv-r6-hjem-2026-12-28.png). Demo mangler server, personlige plakater og fjernstyring. Se separat overlevering i #1093 for komplett OS-sjekk, 17 av 17. Ingen serverendring her.

## Ikke prøvd og tilbakeføring

Ingen fysisk TV, Siri-stemme, signert arkiv, ekte Top Shelf-rader, fjernkontroll, Apple-avspilling mot ny server, videooverganger i avspilleren eller flytting mellom native apper. iPhone, iPad og Mac er bygget uten fysisk test. Test profilbytte og avbrudd under flytting. Kontroller appgruppe ved distribusjon. For å angre slå av personlig Top Shelf og fjernkontroll, reverser 4117a6c3 og dokumentasjon, generer prosjektet på nytt. Ingen databasesteg i Apple-grenen.

---

# Skjold TV, runde 5

28.12.2026 · SebastianKristo/skjold · #1069 · chatgpt/media-tv-redesign · kode f80dc5ce.

Sebastian ønsket navigasjon og bevegelser fra videoen. Egen SwiftUI-kode. I Shared/Screens styrer TVNavigation den smale og utvidede sidemenyen, TVHome bytter innhold og ruller til raden med fokus, TVScreens rammer inn valgt plakat og TVDetail legger sesonger over episodene og samler valg for film og spor. Shared/Player/TVPlayerChrome og PlayerViewController legger kø i systemspilleren. Se også CHANGELOG og visningssiden. Ingen kildekode eller bilder fra referanseappen i leveransen.

## Prøvd

xcodegen generate og xcodebuild SkjoldTV med CODE_SIGNING_ALLOWED=NO besto. Demo med direkte oppstart på hver side via simctl. Debug f80dc5ce, Apple TV 4K tvOS 27.3 i simulator, 28.12.2026. Bildene er nedskalert til 1920 piksler.

[hjem](bilder/appletv-video-hjem-2026-12-28.png) · [meny](bilder/appletv-video-meny-2026-12-28.png) · [film](bilder/appletv-video-film-2026-12-28.png) · [serie](bilder/appletv-video-serie-2026-12-28.png) · [sok](bilder/appletv-video-sok-2026-12-28.png)

## Gjenstår å prøve

Test venstre/høyre, Tilbake, redusert bevegelse og langt trykk på fysisk fjernkontroll og tvOS 17. Test købytte, undertekstsøk og avspilling med ekte server. Bilder av enkeltsider bekrefter ikke alle overgangene. Demomerket kan overlappe hjelpeteksten ved tastaturet. Innlogging, søketastatur, ekstra handlinger og transportkontroller beholder Skjolds eller Apples løsninger. Ingen ekstern anmeldelsestjeneste. Ingen portering til øvrige klienter. Samordne delt Apple-kode med #1090.

## Server og tilbakeføring

Ingen endring i server, database, innlogging eller OS. OS-sjekken gjelder #1093. Reverser f80dc5ce og tilhørende dokumentasjon for å få runde 4 tilbake. Ikke publiser visningssiden eller gi ut bygget.

---

# Skjold TV, runde 4

28.12.2026 · SebastianKristo/skjold · utkast #1069 · chatgpt/media-tv-redesign · kode b96b3480. Dokumentasjonscommit følger koden.

Sebastian ønsket undertekstsøk i ny Apple TV-app og oppstart mot egen server. TVDetail og TVPlayerChrome gir språkvalg og søk også uten eksisterende spor. Administrator kan hente og velge et treff. TVHome har «Mangler norsk tekst» i Bla gjennom. Delt Apple-kode i Models, APIEndpoints og PlayerController håndterer metadata, filter og bytte av episode. Se også CHANGELOG og visningssiden. Ingen endring av server, OS, innlogging, andre plattformers grensesnitt eller signering.

SkjoldTV, SkjoldiOS og SkjoldMac bygget lokalt. [Tilkobling uten demo](bilder/appletv-tilkobling-2026-12-28.png) · 28.12.2026 · Debug b96b3480 · Apple TV 4K (4th generation) 1080p · tvOS 27.3 simulator. Ingen automatisk oppdaget server ved kontroll. Søk er utilgjengelig i demo og krever innlogging, derfor mangler bilde av treff.

Test med og uten administrator på film og episode uten tekst, prøv språkbytte og tomt treff, hent tekst, kontroller valgt spor og bytt episode. Prøv også fysisk fjernkontroll og tvOS 17. Filteret krever missingText=nor fra #1090. Samordne overlappende Apple-filer med #1090 og behold opplasting der. Ingen systemoppgaver i denne runden. OS-sjekken er ikke kjørt.

---

# Skjold TV, runde 3

28.12.2026 · SebastianKristo/skjold · utkast #1069 · chatgpt/media-tv-redesign · kode 049c0df6. Siste dokumentasjonscommit er grenens HEAD. Fortsettelse av 144fdb01.

## Hva som er endret

Apple TV er oppdatert. iPhone, iPad, Mac, Android telefon/nettbrett/Fold, Android TV og nettklienten er uendret. Dette er egen SwiftUI-kode i Skjold under eksisterende MIT-lisens. Visuelle referanser var [Plex på Apple TV](https://9to5mac.com/2025/01/22/plex-new-apple-tv-preview/) og [Silo Apples publiserte TV-visninger](https://github.com/Silo-Server/silo-apple/tree/main/project-images/app-store/apple-tv). Ingen tredjepartskode, bilder, logoer eller nye avhengigheter er innført. Ingen endring av lisens eller signering.

## Endrede filer

Under media/apps/apple/Shared/ gjelder alle endringer bare tvOS.

- Screens/TVNavigation.swift – systemets fanelinje fra tvOS 18, egen navigasjonssti per fane, Mer med profil og verktøy. Beholder egen meny for tvOS 17. Utvidet lokal teststart for demo i debugbygg.
- Screens/TVHome.swift – brede kort i Fortsett, kortinformasjon og visningsvalg.
- Screens/TVScreens.swift – marger, kort, lesekontrast, bildebytte og redusert bevegelse.
- Screens/TVDetail.swift – fremdrift, handlinger, rollebesetning, sesonger og episoder.
- Screens/TVSearchView.swift – dempet bakgrunn fra fokusert tittel.
- Screens/ProfilePickerView.swift (DELT) – TV-bakgrunn, skrift og plassering av profilopplysninger. Endring avgrenset med os(tvOS). iOS og iPadOS kontrollbygd. Mac ikke kontrollbygd i denne runden.
- Player/TVPlayerChrome.swift – neste episode, kontrast og redusert bevegelse.
- media/CHANGELOG.md og media/docs/showcase/skjold-apper.html – endringslogg og forenklet modell. Modellen viser et utvalg under Mer og er ikke publisert.

## Endret oppførsel

Fra tvOS 18 brukes opp til toppmenyen. Der er Søk, Hjem, Filmer, Serier, Direkte-TV når tilgjengelig og Mer. Under Mer finner man profilbytte, tilgjengelige opptak, favoritter, For deg, kalender, Se sammen og innstillinger. Ved serievisning er avspillingen over sesongene og episodene. Hjem har fortsatt Anbefalt, Bla gjennom og Kategorier. Ingen ny avspillingsmotor. Eksisterende innlogging, transportmenyer og tilganger gjelder fortsatt. Dette er en kombinasjon av oppsett, ingen egen bryter mellom to temaer.

## Serveren og koblingen til Skjold OS

Ingen endringer i server, kontrakt, innlogging eller port. Ingen type D. skjold-os-sjekk.py er ikke kjørt for de rene klientendringene.

## Slik angres endringen

Tilbakestill kun kodecommit 049c0df6 og tilhørende dokumentasjon for denne runden. Behold fokusarbeidet fra 144fdb01. Ingen migrering.

## Hvordan det er prøvd

Xcode 27.3, XcodeGen og usignerte simulatorbygg av SkjoldTV og SkjoldiOS. Apple TV 4K (4. generasjon, simulert i 1080p), tvOS 27.3. Skjermbildene i bilder/appletv-*-2026-12-28.png er fra bygg 049c0df6 i demomodus. Kontrollert Hjem, Filmer, film, serie, Søk og Mer ved direkte oppstart. Første runde viste overlappende demomerke og for bred fanerad. Rettet og kontrollert på nytt. For demo, bruk -SkjoldDemo YES og eventuelt -SkjoldOpen item:demo-sintel eller -SkjoldOpen item:demo-open-movies. Mer åpnes med -SkjoldMore YES sammen med demoflagget i debugbygg. Visningsmodellens JavaScript er syntakskontrollert.

## Ikke prøvd

Fysisk TV og fjernkontroll, eldre tvOS, VoiceOver, faktisk avspilling, PIN-kode, ekte server, flere samtidige profiler og HDR. Skjermbilder av direkte oppstart bekrefter ikke navigasjon gjennom alle undersider. GitHub-bygg var ikke ferdige da notatet ble skrevet.

## Kjente feil og åpne spørsmål

Utkast #1090 ligger i separat gren. Ikke bytt ut hele TVHome.swift eller TVPlayerChrome.swift ved innføring. Kontroller at både det nye oppsettet og søk og filter for manglende undertekst blir med. Skjermbildene viser demografikk. Kontrast med ekte bakgrunner bør etterprøves.

## Det Claude bør se særlig på

Test retur til siste kort fra detaljsiden, start av rom fra Mer, visning med og uten Direkte-TV, bytte til barn uten Opptak, samt Gå til i spilleren. Bevar innloggingsvalgene i OS-kopien. Sebastian har valgt MIT og de visuelle referansene. Endelig layout må vurderes før utgivelse.

---

# Overlevering: TV-redesign, runde 2

Gren og siste commit: [chatgpt/media-tv-redesign](https://github.com/SebastianKristo/skjold/commits/chatgpt/media-tv-redesign), «Apple TV: Stabiliser fokus på Hjem og avbryt gamle menyvalg». Utgangspunkt `05ba2662af84`.
Dato: 26.12.2026

## Hva som er endret

Sebastian har prioritert Siri Remote på Apple TV før videre designarbeid. Silo Apple er studert som referanse for naturlig navigasjon mellom rader og skille mellom tittel og bilde. Koden er skrevet for Skjolds egne modeller og fokusområder. Ingen kildekode, grafikk eller avhengigheter er hentet inn fra Silo. Lisensen er uendret.

## Endrede filer

- `media/apps/apple/Shared/Screens/TVHome.swift` – Hjem og Anbefalt i Filmer og Serier. Omtalen ruller sammen med radene. Tidligere endret listen høyde med 470 punkt under et sveip. Lagre rad og kort med ID og posisjon. Vent 120 ms med bildebytte ved blaing og avbryt utdaterte oppgaver.
- `media/apps/apple/Shared/Screens/TVScreens.swift` – TVShelfRow kan foreslå kortet som sist hadde fokus. Andre rader beholder tidligere standardvalg.
- `media/apps/apple/Shared/Screens/TVNavigation.swift` – avbryt ventende fokusflytting i reservemenyen på tvOS 17 når brukeren går videre.
- `media/docs/showcase/skjold-apper.html` – modellen for Apple TV husker rad og tittel ved retur og utsetter bildebytte under raske sveip.
- `media/CHANGELOG.md` og denne overleveringen – oppdatert for runde 2.

Alle tre Swift-filene ligger under Shared, men er i sin helhet avgrenset med `#if os(tvOS)`. Ingen DELT endring for andre klienter.

## Endret oppførsel

tvOS velger fortsatt retning og neste kort. Ved oppdatering av radene foretrekkes samme tittel i samme rad. Hvis tittelen er borte, foreslås kortet på samme plass eller det siste i raden. Dette er et ønske til fokusmotoren, uten tvunget fokusflytting ved lasting. Når fokus går opp igjen til første rad, rulles omtalen frem. På tvOS 18 og nyere er systemets sidemeny uendret. Avspilling og Tilbake i spilleren er urørt.

## Hvordan det er prøvd

- Swift 6.1.2 på Linux. `swiftc -frontend -parse -target arm64-apple-tvos17.0 TVHome.swift TVScreens.swift TVNavigation.swift` godkjente syntaksen.
- `swiftc -module-cache-path /tmp/tv-cache /tmp/focus.swift -o /tmp/focus && /tmp/focus` besto 11 kontroller. Isolerte TVShelfPosition med nøkkelmetoden fra TVRowModel og en minimal ItemSummary. Prøvde omordning, samme tittel i flere rader, sletting, tom liste og ugyldige nøkler.
- `python /tmp/checkshow.py` prøvde modellen i Chromium med Playwright. Hjem → høyre → detalj → Hjem ga samme kort m2 på indeks 4. Testfilene ble laget midlertidig i arbeidsmiljøet.

## Ikke prøvd

Ingen lokal Xcode-bygging, typekontroll mot tvOS SDK, simulator, fysisk Apple TV eller Siri Remote. Repoets øvrige testsuiter er ikke kjørt lokalt. Modellen er oppdatert i grenen. Ingen publisering til Claude, fletting eller utrulling.

## Kjente feil og åpne spørsmål

Fokus på kort langt utenfor det synlige området må verifiseres med tvOS sin lazy-lasting. Hjem deler Anbefalt-visning med Filmer og Serier. Prøv alle tre. Skissene i FORSLAG.md beskriver fortsatt utforming til vurdering.

## Det Claude bør se særlig på

1. Sveip raskt fra rad én til tre og tilbake. Kontroller at hvert sveip gir én naturlig bevegelse og at omtalen kommer tilbake.
2. Åpne et kort langt ute i en rad. Gå tilbake. Gjenta med en episode som forsvinner fra Fortsett å se etter avspilling.
3. På tvOS 17, gå høyre fra menyen og umiddelbart tilbake til en annen menyrad. Vent ett sekund. Den gamle oppgaven skal ikke flytte fokus. Test også ved treg lasting.
4. Prøv venstre, høyre og Tilbake på tvOS 18 og 26, med og uten redusert bevegelse. Kontroller at avspilling og kontekstmeny fortsatt åpnes med vanlige fjernkontrollhandlinger.

---

# Overlevering: TV-redesign, runde 1

Gren og siste commit: `chatgpt/media-tv-redesign`, se [siste commit på grenen](https://github.com/SebastianKristo/skjold/commits/chatgpt/media-tv-redesign). Kartlagt fra `452b226129e6`.
Dato: 26.12.2026

## Hva som er endret

Bare forslag. Skjermkart og beskrivelser per skjerm står i FORSLAG.md. Stopp før bygging til Sebastian har godkjent.

## Endrede filer

Under `media/overlevering/tv-redesign/` ligger følgende filer.

- FORSLAG.md – skjermkart, fokus, bevegelse og to forslag til Media-panelet på nett.
- bilder/valg.svg – hjem, bibliotek, film og serie.
- bilder/finn.svg – søk, favoritter, For deg og person.
- bilder/tid.svg – kalender, direkte-TV, guide og opptak.
- bilder/visning.svg – spillere og Se sammen.
- bilder/konto.svg – tilkobling, innlogging, profil og innstillinger.
- bilder/varianter.svg – første konto, neste episode og nettpaneler.
- OVERLEVERING.md – kontrollgrunnlag for Claude.

I tillegg har `media/CHANGELOG.md` én linje etter regel 11 i `media/CLAUDE.md`. Ingen delt kode er endret.

## Endret oppførsel

Ingen. Ingen versjonsendring eller publisering. Modellen er uendret siden ingen klient er endret.

## Hvordan det er prøvd

- Lest kildekode via GitHub. Sammenholdt TvApp og TvMainScreen med TVNavigation og skjermene de åpner.
- Kjørt `inkscape FIL.svg -w 980 -o UT.png` for seks ark og kontrollert montasjen visuelt. Rettet klipping av plakatene. Inkscape brukte standardinnstillinger fordi profilmappen var skrivebeskyttet.
- Kontrollert SVG-struktur, interne referanser og bildelenker med Python og ElementTree. Seks ark med fire ruter hver.

## Ikke prøvd

Ingen bygg, emulator, fysisk TV eller fjernkontroll. Ingen skjermbilder. Repoets testmapper var ikke sjekket ut lokalt. Testene i rotreglene, serverens tester og nettbygget er ikke kjørt.

## Kjente feil og åpne spørsmål

Skriftmål og kontrast må prøves med Sora og reell bakgrunnskunst. Nettpanel A eller B avventer valg. Skissene viser et utsnitt av handlingene. Sjekk faktisk tilgang per rolle før bygging.

## Det Claude bør se særlig på

Kontroller retur etter at en episode forsvinner fra Fortsett å se, raske retningsbytter med treg bildelasting, lang norsk tekst, redusert bevegelse og trygg sone. Prøv tvOS 17 og nyere sidemenyer hver for seg. Android har navnerom no.skjold.tv og egen applikasjons-ID no.kristo.skjold.media.tv. Behold begge.
