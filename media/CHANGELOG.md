# Endringslogg

Merkbare endringer i Skjold Media: serveren, web, iPhone, iPad, Mac, Apple TV og Android. Nyeste øverst, én linje per
endring, med det brukeren merker. Hver PR som endrer noe, legger inn sin linje her. De store nyhetene vises også i
«Hva er nytt» i appene (`docs/nyheter.md`).

## 30.12.2026
- Windows-appen kan logge inn på Media i Skjold OS. Den sier fra når Windows ikke stoler på sertifikatet, «Kopier» virker, og Chromecast vises ikke der det ikke støttes.
- På nett fortsetter oppsettet og Hjem av seg selv når serveren starter, også med Jellyfin. I Skjold OS viser steget Enheter innlogging med Skjold OS i stedet for en kode som ikke virker der.
- Serveren: mapper som legges til i Skjold OS etter første oppstart, blir også bibliotek i Media. Et bibliotek du har slettet, kommer ikke tilbake.
- Serveren: Innstillinger › Biblioteker virker for administratorer bak innloggingen i Skjold OS, og mappevelgeren starter i mappen som er montert.
- Windows får en egen app med servervalg, manuelt oppsett og samme grensesnitt som på web.
- Mac får en roterende topp på Hjem, enklere menyer og mappevalg med søk og flervalg.
- På web veksler Hjem automatisk mellom utvalgte filmer og serier. Du kan sette karusellen på pause og spille av direkte.
- På web åpner de tre prikkene en rullbar meny som dekker hele plakatkortet, inkludert tittel og årstall.
- Minispilleren på web flyter litt over bunnen av skjermen med avrundede hjørner og skygge.
- På web folder bibliotekmenyen seg ut under biblioteket i sidepanelet, også for administratorvalg.
- Hjem i Skjold OS viser hilsenen og episodetallene uten fanene Hjem og Aktivitet.
- På nett kan administratorer sette opp Media trinn for trinn og fortsette etter en pause. Den nye mappevelgeren har snarveier, søk og en klikkbar mappesti.

## 26.12.2026
- Web: «tilbake» lander der du var på siden, ikke øverst. Plakater gir respons på trykk med mus, knapper går raskere ned og roligere opp, sidebytte tar 280 ms, og «reduser bevegelse» stopper pulsering uten å stoppe lasteringene. Aktivitet- og cast-panelet og dimmingen bak sidemenyen toner ut når de lukkes, og spill/pause i spilleren bytter ikon mykt. «Mer»-menyen, innstillingspanelet, «hopp over», «neste episode», varslene og sluttskjermen i spilleren går også ut med animasjon, og det samme gjør skuffene og arkene i innstillingene.
- iPad: hover-markeringen følger knappens form. Runde knapper får rund markering og kapsler kapselform, i spilleren og resten av appen.
- Android (mobil, nettbrett og Fold): spill/pause, favoritt, sett og vurdering bytter ikon med en kort overgang, knappene i spilleren og minispilleren gir trykkrespons, og fanemarkeringen flytter seg på fast tid.

## 25.12.2026
- Android (mobil, nettbrett og Fold): roligere og raskere bevegelser. Sider bytter på 250 ms med en kort glidning, uten rykket i starten, og knapper, faner og kort følger samme rytme.
- Android (mobil, nettbrett og Fold): Filmer og Serier viser radene med en gang når du bytter fane, uten lastesirkelen. Innholdet oppdateres i bakgrunnen.
- Android (mobil, nettbrett og Fold): radene på Hjem, Filmer og Serier bygges over flere bilder mens siden tones inn, så fanebytter hakker mindre.
- Android (nettbrett og Fold): siden legges ikke lenger ut på nytt når fanelinjen kommer og går, så det er jevnere å åpne en film eller serie og gå tilbake.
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
