# Endringslogg

Merkbare endringer i Skjold Media: serveren, web, iPhone, iPad, Mac, Apple TV og Android. Nyeste øverst, én linje per
endring, med det brukeren merker. Hver PR som endrer noe, legger inn sin linje her. De store nyhetene vises også i
«Hva er nytt» i appene (`docs/nyheter.md`).

## 31.12.2026
- Egne kanaler på Mac, Windows og nett kan lagres lokalt per profil på eldre servere. Mac spiller nå hele kanalen i sløyfe.
- På Mac står hilsenen og fanene i ro når du bytter mellom Hjem og Aktivitet. Toppbildet begynner på høyde med sidepanelet.
- På Mac flukter toppbildet med første plakat. Sidevelgeren har fått mer plass, og Medieverktøy ligger under Mer.
- HLS på Mac har fått nattmodus, tydeligere tale og lydforsinkelse via Core Audio på macOS 14.2 og nyere med stereoutgang.
- Registrer og bruk lokale passkeys med macOS på tilknyttede HTTPS-domener. Media-serveren leverer domenefilen for den signerte Mac-appen.
- Åpne YouTube-titler i YouTube-appen der den er tilgjengelig, eller kopier videolenken.
- Mac viser seeråret, tilbakeblikk fra replikker, oversatte beskrivelser og serverens logo og kvalitetsmerker.
- Undertekster på Mac kan lagres som SRT. Administratorer kan redigere linjer, justere tider og bestille OCR eller oversettelse.
- På Mac bruker kinomodus, fjernkontroll, flervisning, egne kanaler, gratisfilmer, serverkø og bibliotekverktøy den aktive Media-profilen.
- Velg Lydvalg i Mac-spilleren for nattmodus, tydeligere tale og lydforsinkelse ved direkte avspilling.
- Administrer profiler, lokale passkeys og undertekster direkte i Mac-appen.
- Den eksisterende Mac-appen bruker serverens valgte innloggingsbilde eller en mørk bakgrunn. Skjold og lokal innlogging er samlet på samme side.
- Velg kapitler og rapporter avspillingsfeil i Mac-spilleren. En fersk hastighetsmåling kan tilpasse startkvaliteten når du har valgt Original.
- Mac har fått bokleser, lydbøker, filmtips, delte samlinger, sikkerhetskopi av seerhistorikk, e-postvalg og administrasjon av medietjenester.
- Se serveradressen ved innlogging på Mac, Windows og web. Bytt server fra innloggingen i skrivebordsappene.
- En egen Mac-pakke for Apple Silicon bruker samme klient som Windows. SwiftUI-appen har også fått ny innlogging.
- Rapporter feil, del samlinger og flytt seerhistorikk på web og Windows.
- Les EPUB og CBZ og lytt til lydbøker med egne bokmerker.
- Finn kapitler, fremhev dialog og velg automatisk startkvalitet.
- Kontroller biblioteket, følg nodestatus og inviter voksne med e-post på frittstående server.
- Den innebygde skanneren kjenner igjen flere episodenavn og kan velge hovedfilen i en ukryptert Blu-ray-mappe.

## 30.12.2026
- Åpne ukrypterte DVD-er fra ISO eller VIDEO_TS og bruk platens egne menyer på web og i appene.
- Media kan lese bildetekster med OCR og oversette undertekster i bakgrunnen.
- Strømmingsnoder kan dele på omkoding av SDR-video med lokal reserve.
- På web kan du velge tre reservespråk og forhåndsvise undertekster med justerbar lysstyrke, farge og skrift.
- Nye kontoer og husstandsprofiler får serverens språkvalg. Både Jellyfin og den innebygde spilleren bruker reservespråkene.
- På web får administratorer valg for e-post, KI, strømmenoder, utseende, nedlastinger og TV-guide.
- En skanning som ikke får lest en mappe, stopper før biblioteket ryddes.
- Windows får en egen app med servervalg, manuelt oppsett og samme grensesnitt som på web.
- Mac får en roterende topp på Hjem, enklere menyer og mappevalg med søk og flervalg.
- På web veksler Hjem automatisk mellom utvalgte filmer og serier. Du kan sette karusellen på pause og spille av direkte.
- På web åpner de tre prikkene en rullbar meny som dekker hele plakatkortet, inkludert tittel og årstall.
- Minispilleren på web flyter litt over bunnen av skjermen med avrundede hjørner og skygge.
- På web folder bibliotekmenyen seg ut under biblioteket i sidepanelet, også for administratorvalg.
- Hjem i Skjold OS viser hilsenen og episodetallene uten fanene Hjem og Aktivitet.
- På nett kan administratorer sette opp Media trinn for trinn og fortsette etter en pause. Den nye mappevelgeren har snarveier, søk og en klikkbar mappesti.

## 28.12.2026
- Android TV viser en QR-kode for Skjold Media-appen først. Velg Nettleser for å logge inn på nett.
- Web har egne sider for automatisk vedlikehold og avspillingsstatus. Web og Android har ny fjernkontroll med sveip og enhetsvalg.
- Web og Android har fått fjernkontroll, flytting, tekststil og språk per serie. Serveren tilbyr lydsynk, tekstkontroll, import- og nattjobber, bildesikkerhetskopi, lagringsanalyse og GPU-status.
- Administratorer kan igjen åpne Innstillinger › Biblioteker via Skjold OS uten feil 403.
- Web har fått bibliotekverktøy med smart søk, filmkveld, historikk, tekstsøk og filkontroll, samt to tekstspor, nattlyd, TV-favoritter, flervisning og felles kø.

## 28.12.2026
- Den innebygde motoren bygger en varig oversikt over nøkkelbilder i bakgrunnen. NVIDIA får tydelige klippepunkter ved omkoding.

## 27.12.2026
- Serveren bruker faktiske nøkkelbilder i HLS-listen når den innebygde motoren kopierer videoen. Det gir riktigere spoling og fjerner segmenter som ikke finnes.

## 27.12.2026
- Serveren bruker Silo FFmpeg 8.1.3-silo8 for omkoding og nedlastinger, med rettelser for HEVC og lydspor med opphold.

## 28.12.2026
- Med Skjolds egen motor kan hver profil nå synkronisere settstatus og stoppunkter begge veier med Plex, en egen Jellyfin-server eller begge samtidig.
- Med Jellyfin som motor og Plex-synk aktivert henter Hjem nylige stoppunkter fra Plex, også når du ser en episode på nytt. Med toveis synk sendes pauser i Skjold tilbake til Plex.

## 28.12.2026
- Web har en valgfri kinovisning med seks temaer, filmforslag, tekstsenter og serveroversikt. Spilleren kan vise to tekstbaserte spor samtidig.

- Android søker direkte i medier og lar deg fjerne enkeltsøk. På mobil får Bla tre plakater i bredden og én filterrad, Kategorier får brede bilderader og Mine lister får favoritter med plakat, år og vurdering.

- iPhone viser sortering, Usett, Favoritter og sjangermeny på én rad i Bla. Valgt sjanger kan fjernes direkte under raden.
- iPhone og iPad søker direkte i filmer, serier og episoder. Gjenta og fjern enkeltsøk i Nylige søk. På iPhone har Bla tre kolonner, Kategorier brede bilderader og Favoritter en liste med år og vurdering.
- Vifte bruker det lilla standardikonet i lys og mørk modus på iPhone og iPad. Fargetoning beholdes. Mac har samme lilla motiv.

## 28.12.2026
- Søk etter undertekster og filtrer filmer og episoder som mangler norsk tekst. Administratorer kan laste opp egne tekstfiler fra nett, Apple-enheter med filvelger og Android. Bibliotekkontrollen finner uleselige filer og manglende metadata.

## 28.12.2026
- På nett kan du lage egne kanaler i Direkte-TV. Hjem viser Mitt år og replikker fra det du allerede har sett.

- Hjem i webklienten har nå en jevn bakgrunn bak hilsenen og «Fortsett å se».

## 25.12.2026
- Android (mobil, nettbrett og Fold): roligere og raskere bevegelser. Sider bytter på 250 ms med en kort glidning, uten rykket i starten, og knapper, faner og kort følger samme rytme.
- Android (mobil, nettbrett og Fold): Filmer og Serier viser radene med en gang når du bytter fane, uten lastesirkelen. Innholdet oppdateres i bakgrunnen.
- Android (mobil, nettbrett og Fold): radene på Hjem, Filmer og Serier bygges over flere bilder mens siden tones inn, så fanebytter hakker mindre.
- Android (mobil, nettbrett og Fold): appen er mye mindre å laste ned, og sider åpner jevnere.

## 22.12.2026
- Android får søkbare innstillinger i sju kategorier. På åpen Fold og nettbrett står menyen og valgene side om side.
- Android får «Mine lister» i fullskjerm med egne lister, filtre og anbefalinger. Filmer og Serier får fanene Anbefalt, Bla og Kategorier. Åpen Fold får smalere marger, og Skjold-kontoer får profilring.
- Android får et tydeligere lukkekryss i søk og smalere sidemarger på store skjermer. På åpen Fold er logoen venstrejustert med «Fortsett å se».
- Android får søk med historikk per profil, filtre, populære titler og sjangre. På åpen Fold er navigasjonen mer kompakt, og på mobil fyller detaljbildet toppen av skjermen.
- Android får samme korallfargede navigasjon og runde søkeknapp på mobil og Fold. På åpen Fold deler topplinjen bakgrunn med siden. Administratorer kan se serveraktivitet via pulssymbolet.

## 21.12.2026
- På iPhone åpnes detaljene i et avrundet ark. Sveip ned for å se siden under og gå tilbake der du var.
- På iPhone og iPad åpner kalenderen den valgte episoden med sendetid og omtale også før den er tilgjengelig.

## 20.12.2026
- På iPad åpnes Mine lister i fullskjerm med et rutenett som tilpasser seg bredden. Filmer og Serier har en myk overgang under fanelinjen.
- iPad får sveipbar kalender, fast søkefelt, Nedlastinger i fanelinjen og lokale nedlastinger under Innstillinger → På enheten. Dra ned for å lukke detaljsiden. Video starter i landskap i fullskjerm.
- På iPhone ruller kalenderlisten bak den flytende fanelinjen. Siste rad kan rulles helt opp over knappene.
- Android viser Filmer og Serier med servernavn ved siden av toppknappene. Fanene og søk gir lett vibrasjon, og Cast viser enhetslisten og tilkoblingsstatus.
- På Android kan du sveipe mellom uker, dra ned for måneden og trykke på en dato for dagens utgivelser. Serienavnet åpner serien og episoderaden åpner episoden når de finnes i biblioteket.
- Android har egne treff for personer, snarvei til lokale nedlastinger i innstillingene og avspilling som venter på liggende skjerm på mobil.
- Android har en flytende meny med fanenavn og rund søkeknapp nederst på mobil og på ytterskjermen til Fold. På åpen Fold og nettbrett ligger menyen øverst.
- Mine lister samler favoritter, egne lister på enheten og anbefalinger. På iPhone åpnes spilleren i landskap, og fanelinjen vises igjen når du går tilbake.
- Trykk på serienavnet i kalenderen for å åpne serien, eller på episodelinjen for å åpne episoden. Bokmerket er fjernet fra Hjem på iPhone.
- På iPhone følger ukeraden fingeren og glir på plass med et kort sidesveip.
- «For deg» er fjernet på iPad og i Android-appen for mobil og nettbrett. Bokmerket åpner fortsatt Favoritter og Usett.
- På iPhone foldes måneden ut rundt den valgte uken uten at to sett med datoer vises oppå hverandre.
- På iPhone fyller kalenderbildet hele kortet ved åpning. Når du sveiper ned for å lukke en tittel, følger bildet med uten pil og grå kant øverst.
- Kalenderlisten på iPhone er uten grå rammer og beholder innholdet når du åpner og lukker måneden.
- På iPhone følger kalenderen fingeren mellom uke og måned. Listen viser alle utgivelser uten filter og henter flere datoer etter hvert som du blar.
- Kalenderen på iPhone fremhever én utgivelse med stort bilde og samler resten i kompakte rader med dato og klokkeslett.
- På iPhone følger ukene fingeren når du sveiper. Sveip ned for hele måneden og opp for uken. Datoene glir bort når du ruller i utgivelsene. Måned og snarveier blir stående. Trykk på en dato for dagens utgivelser. Oransje prikk viser episoder og blå viser filmer.
- På iPhone står detaljkortet i ro når du drar ned for å lukke. Detaljsider og personsider gjør mindre arbeid under rulling.
- På iPhone blir Media, Personer og søkefeltet stående øverst mens du blar i treffene.
- Nedlastinger på iPhone har samme topp som detaljsiden. Trykk på tittelen eller logoen for å åpne filmen eller serien i biblioteket.
- På iPhone finner du lokale nedlastinger under Profil → Innstillinger → På enheten. Fanen Nedlastinger åpner serverkøen.
- Nedlastinger på iPhone har samme kompakte topp med servernavn og snarveier som Filmer og Serier.
- Nedlastingsarket på iPhone bruker farger fra omslaget og samler sesongvalg, interaktivt søk og utgivelser med oppløsningsfiltre.
- Interaktivt søk kan filtrere utgivelser etter kvalitet og indekser. qBittorrent viser samlet fart og lar deg finne aktive overføringer.
- På iPhone viser Nedlastinger Sonarr og Radarr med plakater, statusfiltre og søk, og qBittorrent med overføringer.
- På iPhone har Filmer og Serier fått menyen Anbefalt, Bla og Kategorier under tittelen, uten tilbakepil.
- iPhone får søk med plakater, filtre og historikk, Nedlastinger i fanelinjen og fullskjermsvideo i liggende format.

## 19.12.2026
- Søk finner også titler utenfor biblioteket. Velg film, sesong eller episode, søk automatisk eller velg utgivelse selv og følg nedlastingen med peers og filer på mobil, nettbrett, Mac og web.
- Velg passkey, QR-kode eller passord når du logger inn med Skjold. Har du glemt passordet, kan du få en kode på e-post.
- På mobil og nettbrett åpner teksten ved siden av episodebildet en egen side med episodeinfo. Trykk på bildet for å spille av.
- iPad viser fanene igjen når du går tilbake fra en detaljside, person eller sjanger, også med minispilleren åpen.
- Oppdater Media-serveren fra Skjold-menyen eller serverinnstillingene og bekreft i Skjoldlab.

## 18.12.2026
- Mac har tynnere ikoner for minimering og fullskjerm. Første klikk på videoen eller spill/pause virker også når vinduet er inaktivt.
- iPhone, iPad, Apple TV og Mac viser ikke lenger feil fra avbrutte avspillingsforsøk ved raske bytter av episode, lydspor eller kvalitet.
- Nye versjoner av Media går automatisk til TestFlight for iPhone, iPad, Apple TV og Mac etter vellykket bygg.

## 14.12.2026
- **Bordstilling på brettbare telefoner:** brett telefonen halvveis og sett den på bordet, så står bildet alene over hengselen, som i YouTube. Tidslinjen, knappene og spillekøen står under og skjules ikke (Android).

## 13.12.2026
- **HDR → SDR:** Docker-imaget omkoder med Silo FFmpeg, som tonemapper og skalerer i ett steg på grafikkortet (NVIDIA, Intel, AMD) eller prosessoren. Nye brytere «Maskinvare-tonemapping» og «Programvare-tonemapping» under Transkoding (server, web og Mac).
- **TestFlight:** en ny endring på main avbryter ikke lenger en opplasting til TestFlight som allerede er i gang. En ny opplasting venter på den forrige.
- **Hjem:** fanene Hjem og Aktivitet står i samme høyde. Linjen under hilsenen tar alltid plass (web og Mac).
- **Detaljsiden:** plakaten til en film og bildet av en episode øverst til venstre er omtrent en tredjedel større (web og Mac).
- **Skuespillere og team:** rollenavnet under skuespillerne blir ikke lenger kuttet nederst (Mac).
- **Plakatstørrelse:** glidebryteren for plakatstørrelse, rutenettknappen og knappen for bakgrunnsbilde er fjernet fra alle sidene. Plakatene er like store overalt, og detaljsiden har alltid fargetonen fra bildet i bakgrunnen (web og Mac).
- **Innstillinger på Mac:** alle sidene under Server og Status er laget i Mac-appen, så du slipper nettleseren. Det gjelder Generelt, Biblioteker, Visning, Metadata og plugins, Transkoding, Intro og forhåndsbilder, Fjerntilgang, Brukere og deling, Direkte-TV, Gratis filmer, Plex-synk, Sonarr og Radarr, Planlagte oppgaver, Avansert, Dashbord, Aktivitet, Forespørsler, Historikk, Statistikk og Logger.
- **Finn intro og rulletekst:** prøver på nytt der episoder mangler intro eller rulletekst, og sier hva den gjør. «Prøv alle på nytt» analyserer alt igjen (web).
- **Direkte-TV på Mac:** en kanal og «Se fra start» åpnes stort i hovedvinduet, med fullskjerm (F) og ✕ (Esc). ✕ dekker ikke lenger volumet.
- **Toppfeltet:** brikke med nedlastingene som pågår, verktøyene samlet i én kapsel og en farget ring rundt profilbildet. MEDIA-merket ved logoen og fargelinjen under toppfeltet er borte (web og Mac).
- **Sidepanelet:** «REC» mens noe tas opp, og «3 I DAG» ved Kalender (web og Mac).
- **Hjem:** tellerne over radene og glidebryteren for plakatstørrelse er borte (web og Mac).
