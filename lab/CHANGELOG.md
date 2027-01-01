# Endringslogg

Alle merkbare endringer i Homelab OS, FinansHub og mobilappene. Nyeste øverst. Versjonene med APK og IPA ligger under [Releases](https://github.com/SebastianKristo/torskenes-verden/releases).

## [5.10.81] – 01.01.2027 · Skjold Kalender
- Hjelpeteksten for QR-innlogging, varselet om ny enhet og skjermen for godkjenning viser nå riktig sted: Innstillinger → Konto og sikkerhet.

## [5.10.80] – 01.01.2027 · Skjold Kalender for Android
- Ny velkomst og innlogging med «Logg inn med Skjold». Innlogging rett mot Kalender-serveren ligger under «Bruk lokal server».
- Google Kalender fra Skjold OS. Avtaler kan lages, endres og slettes i kalendere du har skriverett til.
- Skjold-domenet skrives én gang på telefonen og deles mellom Skjold-appene. Gjelder også Skjoldlab.
- Lokale adresser låses til serverens egen sertifikatutsteder når du kobler til med Skjold.
- Demoen og innlogging gjennom Skjoldlab-appen er fjernet fra Kalender. Du som er logget inn fra før, forblir innlogget.

## [5.10.79] – 23.12.2026 · Skjold Kalender på web
- Kalenderen har fått en egen inngang fra Skjoldlab på `/kalender/lab/`. Krysset ved siden av verktøyene tar deg tilbake til oversikten. På `/kalender/` vises profilen som før.
- Fjernet snarveiene Familie, Bursdager, Familieplan og Booking fra verktøylinjen. Direkte lenker fungerer fortsatt.

## [5.10.78] – 23.12.2026 · Fotografspørsmål i Glimt
- «Vis meg noen bilder … har tatt» starter et nytt fotografsøk og viser inntil tre krediterte treff. «Kan du vise meg» støttes også.

## [5.10.77] – 23.12.2026 · Flere originaler før miniatyrbilder
- Glimt prøver de tre første bildesøktreffene i full størrelse før miniatyrer og ber om JPEG, PNG eller WebP.

## [5.10.76] – 22.12.2026 · Større bilder i Glimt
- Bildesøk prioriterer originalfilen eller største publiserte variant og prøver en mindre versjon dersom originalen er utilgjengelig eller overstiger 10 MiB.

## [5.10.75] – 22.12.2026 · Norske fotokrediteringer
- Glimt søker først etter norsk fotokreditering på nett og prøver engelsk når det norske søket ikke gir et bekreftet bilde.

## [5.10.74] – 22.12.2026 · Bilder fra Openverse
- Glimt kan hente forhåndsvisninger når Openverse avviser standardforespørselen med HTTP 406.

## [5.10.73] – 22.12.2026 · Bildesøk på nett
- Glimt søker etter fotografier på åpne nettsider, i Openverse og i bildearkiver. Bildet må kunne åpnes og være kreditert fotografen du spurte etter.

## [5.10.72] – 22.12.2026 · Fotograf i Glimt
- Glimt sjekker hvem som tok bildet når du spør etter en fotograf. Et nytt søk henter ikke bilder fra forrige svar.

## [5.10.70] – 22.12.2026 · Chat i Skjold Lab
- Chat er tilbake i menyen og på den opprinnelige adressen i Lab med separat Kalender og Finans.

## [5.10.69] – 22.12.2026 · Kalender
- Nye widgeter for iPhone og iPad med dato, vær, avtaler og direktevalg av dag.
- Velg Pixel eller Galaxy på Android. På en bred Fold vises måneden og dagsplanen ved siden av hverandre.
- Privat visning under Innstillinger → Widgeter skjuler titler og steder.

## [5.10.68] – 22.12.2026 · Kalender
- Kalenderarket folder seg ut ved kaldstart på iPhone, iPad og Android.
- På iPad ligger innstillinger ved profilen og Glimt får hele bredden nederst.
- Kalender henter profilbildet fra den tilknyttede Skjold Cloud-kontoen.

## [5.10.67] – 22.12.2026 · Innloggingsmenyen i Kalender
- Den runde menyknappen med to streker samler domene, server, kontosøknad og demo på iPhone og iPad.

## [5.10.66] – 22.12.2026 · Større topplinje i Skjold Kalender
- Meny, visningsvalg, dato, søk og profil har fått større knapper på iPhone, Android og Fold.
- Skjold-apper er flyttet fra de ni prikkene i topplinjen til sidemenyen. På iPad finner du tjenestene ved siden av profilen.

## [5.10.65] – 22.12.2026 · Skjold Kalender på iPhone og iPad
- Kalender bruker det delte Skjold-domenet og åpner Skjold Cloud med passkey, QR-kode eller passord. Innlogging via eldre Lab-servere ligger under Server.
- Kalender og Finans kan nå opplyse om tilgjengelig innlogging ved oppstart.

## [5.10.64] – 22.12.2026 · Skjold Finans på nett og mobil
- Ny nettoversikt med utgifter, abonnementer, kalender og søk i kvitteringsbeskrivelser.
- Boligeiere kan slette en bolig og inviterte kan forlate den. Logg inn på nytt i mobilappen for å aktivere dette.

## [5.10.63] – 22.12.2026 · Status for lokal KI
- Finans viser riktig lokal motor, modell og tilkoblingsstatus når serveren er låst til privat KI.

## [5.10.62] – 22.12.2026 · Kalenderdatoer
- Forstå nummererte ukedager i en måned og eksplisitte ISO-datoer med klokkeslett og varighet.

## [5.10.61] – 22.12.2026 · Lokal KI for enkeltappene
- Servere kan låse Finans og Kalender til konfigurert privat Strata/Splash-adresse med lokal OCR og uten skyreserve.

## [5.10.60] – 22.12.2026 · Oversikt
- Den opprinnelige startsiden med personlige kort er tilbake. Verksted ligger i menyen sammen med de andre valgte tjenestene.

## [5.10.59] – 22.12.2026 · Ryddigere Lab
- Når både Kalender og Finans er flyttet, starter Lab i Verksted med åtte menyvalg. Bibel bruker fortsatt dataene i Lab.

## [5.10.58] – 22.12.2026 · Selvstendige tjenester
- Kalender og Finans kan kjøre med egne databaser. Lab kan sende brukerne videre etter flytting.
- Selvstendig Finans kan hente lokale bilag etter samtykke i Cloud.

## [5.10.57] – 22.12.2026 · E-post til Finans
- Hent bilag fra Skjold Cloud og administrer tilgangen i E-post og backup.
- Eldre koblinger kan bruke den lagrede HTTPS-adressen fra innloggingen.

## [5.10.56] – 22.12.2026 · Bildesøk i Glimt
- Vis ett stort bilde med kildelenke ved direkte bilde- og logoforespørsler.

## [5.10.55] – 22.12.2026 · Glimt-bilder og artikkellenker
- Prioriter artikkelbilder etter motiv, støtt Nationen, vis klikkbare lenker i svar og gi direkte svar på bildeforespørsler.

## [5.10.54] – 22.12.2026 · Butikklogoer i Finans
- 172 nye logoer for Norge og Sverige. Administrator kan lagre en egen Gemini Flash-nøkkel under Innstillinger → AI og tolkning → Butikklogoer. Brukeren velger om manglende logoer kan slås opp med butikknavn og land.

## [5.10.53] – 21.12.2026 · Profilbilde i Skjold Finans
- Finans på iPhone kan vise profilbildet til den innloggede brukeren.

## [5.10.52] – 21.12.2026 · Logg inn med Skjold i Finans
- Skjold Finans på iPhone kan nå logge inn med en tilkoblet Skjold-konto, lese kjøp og kalender og stille spørsmål til Glimt.

## [5.10.51] – 21.12.2026 · Bilder og lenker i Glimt
- Nettchat og mobilchat viser klikkbare kilder og forstørrbare artikkelbilder fra utvalgte nettsteder. Kildene kan vises igjen ved oppfølgingsspørsmål uten et nytt nettsøk.

## [5.10.50] – 21.12.2026 · Automatisk nettsøk i Glimt
- Glimt velger nettsøk ved aktuelle spørsmål. Knappen i nettchatten starter i Auto og husker hvis du slår av. Nettsøk bruker bare den nye meldingen, med sperre for private spørsmål og vedlegg.

## [5.10.49] – 21.12.2026 · Innlogging

- «Logg inn med Skjold» har gul bakgrunn. De andre hovedknappene er hvite med mørk tekst.

## [5.10.48] – 21.12.2026 · Kildelenker i Glimt
- Nettsøk viser klikkbare HTTPS-kilder under svaret. Spørsmål om norske statsråder beholder egne avsnitt og går til samme oppslag etter verktøysvar. Glimt sender også nettsøkvalget til verktøyene.

## [5.10.47] – 21.12.2026 · Oppdaterte statsråder i Glimt
- Med nettsøk på henter Glimt navn og tiltredelsesdatoer fra regjeringens egen liste, også for flere norske statsråder i ett spørsmål. Når nettsøk er av kan du søke bare denne gangen.

## [5.10.46] – 21.12.2026 · Eget domene
- Skjoldlab, Huske og Kalender på iOS og Android henter felles domene fra andre Skjold-apper. Velg hoveddomenet fra innloggingsmenyen eller angi en egen server. Eksisterende kontoer beholder adressen sin.

## [5.10.45] – 21.12.2026 · Raskere lesing av delte varelinjer
- Apple Vision tolker flere prislinjer, vektvarer og delt betaling direkte for gjenkjente kasseformater når varer, total, betaling og moms stemmer. Usikker tekst merkes for kontroll.

## [5.10.44] – 21.12.2026 · Splash og tryggere kvitteringslesing
- På Mac med Splash aktivert bruker Glimt Qwen 4 til tekst og Strata i reserve. Tjenester viser aktiv motor.
- Økonomi prøver Apple Vision før lokal tolkning. Datoer, varelinjer og totaler kontrolleres mot teksten. Varetyper gir bedre kategoriforslag.

## [5.10.43] – 21.12.2026 · Sidemeny på iPhone og hendelser på Fold
- På iPhone kan du dra sidemenyen inn fra venstre kant. Menyen følger fingeren, og du kan trekke den tilbake.
- På utbrettet Fold åpnes hendelser til høyre med start og slutt ved siden av hverandre. Handlingene ligger nederst i panelet.

## [5.10.42] – 21.12.2026 · Raskere svar i Kalender
- Glimt henter vanlige spørsmål om dagen og uka direkte fra kalenderen. «Igjen i dag» teller pågående og kommende tidsavtaler.
- Samme prøveperiode fra Privat og Abonnementer vises bare én gang i den samlede kalenderen.

## [5.10.41] – 21.12.2026 · Kalender på mobil og nettbrett
- Trykk på datoknappen i årsvisningen for å åpne inneværende uke. I andre visninger går du til i dag og beholder visningen.

## [5.10.40] – 21.12.2026 · Kalender på Android og Fold
- De ni prikkene åpner Skjold-tjenestene. Trykk på blyanten for å velge favoritter på enheten.
- Datoknappen viser dagens dato i rødt når den er valgt. Trykk på tallet for å gå tilbake til i dag.

## [5.10.39] – 20.12.2026 · Kalender på iPad og iPhone
- De ni prikkene åpner Skjold-tjenestene med redigerbare favoritter. Dagens dato vises på knappen som tar deg tilbake til i dag. Sidemenyen på iPhone har fått tettere rader.
- På brede iPad-skjermer åpnes hendelser til høyre for kalenderen. Sidemenyen beholder plassen sin når den er åpen.
- Skjold-appene og Cloud-profilen ligger i sidemenyen. Søk og Glimt har like store knapper i toppfeltet.

## [5.10.38] – 20.12.2026 · Kjøpssøk og lokal kvitteringslesing
- Spør Glimt om siste kjøp hos en butikk eller søk i bokførte varelinjer. Bruk «Mine data» i lokal chat.
- På en Mac med Vision-støtte i Strata-broen kan enkle kvitteringer leses uten modellkø. Uklare bilder går fortsatt til Strata.
- Glimt bruker også bekreftede butikknavn og tidligere kategorier fra eget regnskap når du skanner.

## [5.10.37] – 20.12.2026 · Kalender på iPhone, iPad og Android
- Sidemenyen er smalere og går helt opp bak statuslinjen. I Android kan du velge visning direkte fra toppmenyen. «I dag» og dagens dato har fått rød bakgrunn.
- Dagsplanen i månedsvisningen er valgfri og av som standard. Innstillinger ligger nederst i sidemenyen. Trykk på profilbildet ved siden av søk for å se Skjold Cloud-kontoen. Innstillinger fyller hele skjermen, med søk på begge plattformer.
- Skjold Cloud-profilen har fått en femfarget ring og en egen meny. Skjold-appene åpnes fra de ni prikkene.
- På åpen Fold vises innstillingene i to kolonner. I dagvisningen ligger tidslinjen til venstre og hendelsene til høyre. Trykk på en hendelse for å vise detaljene i høyrefeltet. Ny hendelse og redigering har fått vannrette kalendervalg. På Android kan «Fyll ut» tolke en kort beskrivelse lokalt før du lagrer.

## [5.10.36] – 20.12.2026 · Raskere svar fra Strata
- I rask modus velger Glimt verktøy med lokale regler. Strata kan begynne å svare med én gang. Du kan fortsatt velge nettsøk eller slå på tenkemodus.

## [5.10.35] – 20.12.2026 · Raskere kvitteringer
- «Legg i Økonomi» gjenbruker kvitteringen fra Glimt. Flere trykk på samme vedlegg gir én post til gjennomgang. Strata bruker en kortere feltbeskrivelse og kontrollerer fortsatt hele svaret.

## [5.10.34] – 20.12.2026 · Passkey på Android
- Skjoldlab, Kalender og Huske kan nå bekrefte innloggingen med Androids passkey-vindu direkte i appen.

## [5.10.33] – 20.12.2026 · Bilder og kvitteringer med Strata
- Glimt kan lese bilder med lokal Strata. Økonomi leser butikk, dato, varelinjer og beløp fra kvitteringer og foreslår en kategori. Sjekk resultatet før bokføring.

## [5.10.32] – 20.12.2026 · Strata i AI-innstillingene
- Velg Strata under AI → Tjenester. Administrator ser modell, status, minnebruk på Mac-en og hastighet for siste svar.

## [5.10.31] – 20.12.2026 · Raskere innlogging på iPhone og iPad
- «Logg inn med Skjold» går rett til passkey i Skjoldlab, Kalender og Huske. Du kan fortsatt velge QR-kode eller passord.

## [5.10.30] – 19.12.2026 · Felles innlogging
- Velg passkey, QR-kode eller passord når du logger inn med Skjold. Har du glemt passordet, kan du få en kode på e-post.

## [5.10.29] – 19.12.2026 · Huske på Android
- Velg «Oppdater serveren» under Innstillinger i Huske og bekreft i Skjoldlab. Oppdatering av selve appen har fortsatt sin egen knapp.

## [5.10.28] – 19.12.2026 · Oppdater serveren fra den enkelte Skjold-appen
- Administratorer kan bekrefte serveroppdateringen fra appen og følge omstarten i Skjoldlab. Krever tilkoblet Skjold Oppdaterer.

## [5.10.27] – 19.12.2026 · Kalender med dagsplan og nytt oppsett på iPad
- **iPhone og iPad** har en ny meny og søk i Innstillinger. Kalendere er gruppert etter kilde. Du finner standardkalender, varighet og varsel under Nye hendelser.
- **Måned på iPhone** viser planen for valgt dato. Trykk på datoen over listen for å åpne dagen. Du kan slå av dagslisten i visningsmenyen.
- **På iPad** tilpasser sidepanelet seg vinduet. Bytt mellom tidslinje og liste i dagsplanen, eller velg oppsett fra verktøylinjen.

## [5.10.26] – 19.12.2026 · Oppdatering fra appen
- Skjoldlab viser ikke lenger «Oppdateringen feilet» når Unraid henter samme versjon som allerede kjører. Du kan fortsatt se om en nyere utgave er på vei.

## [5.10.25] – 19.12.2026 · Hendelser og innstillinger i Kalender
- «Ny hendelse» og «Rediger hendelse» bruker samme store ark. Kryss og hake er alltid tilgjengelige mens du blar.
- **Kalender (iPhone og iPad)** viser hendelser i et større ark med tydeligere klokkeslett, varighet og deltakere. Du kan bla i innholdet mens knappene for å lukke og redigere blir stående øverst.
- **Kalender (iPhone og iPad)** samler standardkalender, varighet og varsel på forsiden av Innstillinger. Trykk på profilen for server, enheter og utlogging. Du får spørsmål før du logges ut.
- «Om Kalender» viser installert versjon og nyheter. Sist oppdatert viser dato og tid når de er kjent.

## [5.10.24] – 19.12.2026 · Innlogging med Skjold
- Rettet en feil som kunne stoppe «Logg inn med Skjold» på Android og i nettleseren selv om du brukte riktig adresse. Du kan også koble kontoen via Skjold-adressen når serveren har et eget domene.

## [5.10.23] – 18.12.2026 · Lokal Strata for Glimt
- Du kan bruke Strata til tekst i Glimt og Kalender. Velg Strata i chatten eller bruk Auto for ren tekst. Uten Strata fortsetter dagens oppsett.

## [5.10.22] – 14.12.2026 · Favoritter i appvelgeren
- **Appvelgeren (web, også i Kalender og Huske på web):** «Favoritter» står øverst i et eget, varmt panel med svak gullkant.
  - **Blyanten** til høyre slår på redigering: trykk på en favoritt for å fjerne den, på en tjeneste under for å legge den til, og flytt med pilene eller dra. «Standard» tar tilbake standardvalget.
  - **Standard** er de seks første tjenestene som kan åpnes herfra. Valget lagres i nettleseren.
  - Resten av tjenestene står under «Flere tjenester». Konto har fått et eget ikon.
  - Tastatur og skjermleser: alle valgene er knapper med tydelige navn, og endringene leses opp. Esc avslutter redigeringen.

## [5.10.21] – 14.12.2026 · Glimt forstår innlimte meldinger om timer
- **Kalender (iPhone, iPad, Mac, Android og web):** limer du inn en SMS om en time, lager Glimt nå en ryddig hendelse i stedet for å bruke hele meldingen som tittel.
  - **Tittelen** er typen og stedet, for eksempel «Frisørtime – Påhåret Studio Hoff». Glimt kjenner frisør, tannlege, lege, fysioterapeut, verksted, EU-kontroll, veterinær, fotterapeut, hudpleie og massasje.
  - **Stedet** er adressen i meldingen («Ny adresse er Hoffsveien 4 Skøyen» blir «Hoffsveien 4, Skøyen»).
  - **Tiden** settes bare når meldingen sier den. Mangler klokkeslettet, står det «tid ikke oppgitt» i kortet, og du velger «Hele dagen» eller «Velg tid» før hendelsen legges til. Glimt gjetter ikke lenger en tid.
  - **Notatet** får telefonnummeret, avbestillingsregelen og hele meldingen.
  - En melding om å avbestille timen blir ikke lenger tolket som en prøveperiode som skal sies opp.
  - Virker også uten språkmodell: serveren og appene har den samme reservetolkeren, med felles fasit i `shared/testvektorer/innlimte-meldinger.json`.
  - Korte beskjeder som «frisør 14.30 fredag» virker som før.

## [5.10.20] – 14.12.2026 · Huske synker med Påminnelser og Google Tasks
- **Påminnelser (iPhone, iPad og Mac):** Innstillinger → «Synk med Påminnelser». Velg hvilken Huske-liste hver liste i Påminnelser skal følge (standard: lister med samme navn). Tittel, notat, forfall med klokkeslett, ferdig, prioritet og lenke synkes begge veier, også slettinger.
  - Synken skjer på enheten: når appen åpnes, når Påminnelser endres, når noe endres i Huske, og i bakgrunnen (iPhone og iPad). Den nyeste endringen vinner.
  - Flere enheter med samme iCloud-konto lager ikke duplikater: serveren husker koblingene.
  - Flagg, etiketter og deloppgaver blir bare i Huske (Apple gir ikke tilgang til flagget i Påminnelser).
- **Google Tasks (iPhone, iPad, Mac og Android):** ny seksjon i Innstillinger. «Koble til Google Tasks» åpner Google, og serveren synker begge veier hvert femte minutt og med en gang du endrer noe. «Synk nå» og «Koble fra». Krever Skjold Huske 1.1.0 og at administratoren har lagt inn Google-nøklene (se `huske/docs/google-tasks.md`).

## [5.10.19] – 14.12.2026 · Huske-appen mot Skjold Huske
- **Skjold Huske (iPhone, iPad og Mac):** appen kobler seg nå til Skjold Huske som egen tjeneste.
  - **Standardadressen** er `https://huske.skjold-lab.com`. Lokalt holder det å skrive adressen til serveren: uten port bruker appen 8383. En Skjoldlab-adresse virker fortsatt.
  - **«Sett opp med Skjold»** vises når serveren er ny og ikke satt opp ennå. Knappen åpner oppsettet i nettleseren.
  - **«Logg inn med Skjold»** og passord virker som før, mot både Skjold Huske og Skjoldlab.
  - Innloggingen nevner ikke lenger Skjoldlab. Appvelgeren åpner bare Skjoldlab og Kalender på nettet når serveren er Skjoldlab.

## [5.10.18] – 14.12.2026 · Skjold Huske som egen tjeneste
- **Skjold Huske:** finnes nå også som egen tjeneste med egen container (`ghcr.io/sebastiankristo/skjold/huske`, port 8383). Den bruker den samme koden og det samme API-et som Huske i Skjoldlab.
  - **Appvelgeren og tjenestelista:** når Skjold Cloud kjenner en Skjold Huske-server, går Huske-flisen dit. Ellers åpner den `/huske/` i Skjoldlab som før (web).
  - **Valgfritt:** med `HUSKE_URL` satt sender Skjoldlab `/huske/` videre til den nye tjenesten. Uten den er Huske her som før. Gjøremål er uendret.
  - **Flytting:** i den nye tjenesten henter «Hent fra Skjoldlab» listene, oppgavene, gruppene og stedene herfra med adresse og app-token.

## [5.10.17] – 14.12.2026 · Huske som en innebygd iPhone-app
- **Skjold Huske:** bygget om med systemets egne komponenter, så den føles som en innebygd påminnelsesapp på iOS 26, med Liquid Glass og Skjold-fargene (iPhone, iPad og Mac).
  - **Forsiden:** de faste listene som fargede kort i to kolonner: I dag, Planlagt, Alle, Flagget (gullbåndet), Haster, Fullført og Tildelt meg. Under står «Mine lister» med runde ikoner i listefargen, antall og gruppene, som kan foldes. Øverst: profilen, Skjold-tjenestene, ny liste, «…» og søk. Den runde +-knappen nede til høyre lager en ny påminnelse.
  - **Lista:** stor tittel i listefargen, seksjoner som kan foldes, rund ring, dato i rødt når den er forfalt, og flagg og Haster til høyre. Skriv en ny påminnelse rett inn i den tomme raden nederst. Sveip for Fullført og Utsett, eller Slett, Flagg og Detaljer. Del lista som tekst eller med andre.
  - **Ny påminnelse:** ark med X og ✓, «Tittel eller beskriv påminnelsen» (Skriv som du snakker), «Notater og lenke», brytere for Dato, Tid og Haster, og «Flere valg»: liste, gjenta, sted, tildel, deloppgaver og flagg. Det Huske forstår i teksten, fyller inn valgene. Over tastaturet står snarveier til dato, sted, flagg og liste.
  - **Detaljer:** samme oppsett med brytere, og nå også «Endre med tekst» («fredag kl 9», «hver mandag», «#handle») som på Android.
  - **Haster:** ny fast liste og bryter. Bruker Haster-feltet som Gjøremål har fra før.
  - **Søk** i tittel, notat og deloppgaver.
  - **iPad og Mac:** sidepanel med de samme kortene og listene, lista i midten og detaljene i inspektøren til høyre. ⌘N lager en ny påminnelse.
  - **Faner (valgfritt, iPhone):** listene som faner øverst. Slå på i «…» eller Innstillinger → Visning.
  - **Hva er nytt:** Huske viser nå arket med nyheter én gang etter en oppdatering, og hele lista fra profilmenyen.
  - Alt fra før er med: innlogging, synk i sanntid, kø uten nett, varsler med Utsett og Ferdig, stedsvarsler, widget, Siri og Snarveier, grupper, deling og egen rekkefølge.

## [5.10.16] – 13.12.2026 · Skjold Huske på iPhone, iPad og Mac
- **Skjold Huske:** egen app for iPhone, iPad og Mac, med Liquid Glass (materialer på eldre systemer) (iPhone, iPad og Mac).
  - Logg inn med app-token eller «Logg inn med Skjold». Én, to eller tre kolonner etter skjermen.
  - Faste lister, gullbåndet og stolpemåleren. Grupper og delte lister. Dra oppgavene i egen rekkefølge, eller over i en annen liste.
  - «Skriv som du snakker» viser hva Huske forsto mens du skriver. Uten nett tolker appen teksten selv, og sender den når nettet er tilbake.
  - Detaljer: dato, tid, gjentakelse, varsel, sted, hvem, deloppgaver og notat.
  - Påminnelser med «Utsett» og «Ferdig» rett i varselet. Uten nett kommer de likevel, fra planen appen har lagret.
  - Stedsvarsler når du kommer til eller drar fra et lagret sted.
  - Widget (Nå) på iPhone og iPad, og Siri og Snarveier: «Legg til i Huske» og «Hva har jeg i Huske».
- **Innlogging:** «Logg inn med Skjold» virker også for Huske (`huske://auth`), med eget app-token.
- **TestFlight:** Huske lastes opp av «Lab – TestFlight» (`huske`, `huske-mac`). Første gang må appen lages i App Store Connect (`docs/testflight.md`).

## [5.10.15] – 13.12.2026 · Skjold Huske for Android
- **Skjold Huske for Android:** egen app (`no.kristo.skjold.huske`) for telefon, Fold og nettbrett, med de samme listene som nettsiden. Den ligger i Skjold Torget og oppdaterer seg selv (Android).
  - Én, to eller tre ruter etter skjermen: telefon og lukket Fold viser én om gangen, åpen Fold lister og oppgaver, nettbrett også detaljene.
  - **Skriv som du snakker:** Huske tolker teksten på telefonen med en gang, også uten nett, og bruker serverens tolkning når den kommer. Uten nett legges oppgaven i en kø og sendes når nettet er tilbake.
  - Faste lister, grupper, delte lister, gullstolpen og stolpemåleren. Hold inne en oppgave og dra den for å endre rekkefølgen.
  - Detaljene: dato, tid, gjentakelse, varsel, sted, hvem, liste, underoppgaver, notat og «Endre med tekst» («fredag kl 9», «hver mandag»).
  - **Påminnelser** med Utsett og Ferdig i varselet. Planen for de neste dagene ligger på telefonen, så varslene kommer også uten nett.
  - **Stedsvarsler:** «når jeg kommer hjem» og «ved butikken» varsler når du kommer til eller drar fra stedet, også når appen er lukket. Legg til steder der du står i Innstillinger.
  - Widgeten «Nå» viser det som skal gjøres i dag på hjemskjermen.

## [5.10.14] – 13.12.2026 · Invitasjoner på e-post som sier hva som er galt
- **Kalender – invitasjon på e-post:** når e-posten ikke kan sendes, står det nå nøyaktig hva som er galt og hva du kan gjøre, i stedet for bare «1 feilet». For eksempel at e-post ikke er satt opp på serveren, at SMTP-serveren ikke godtok app-passordet, eller at Skjold Post ikke er satt opp i Skjold Cloud.
  - Invitasjonen lagres likevel. Under «Del invitasjonen selv» får hver gjest «Kopier lenken», «Del …» og .ics-fila. Gjesten svarer Ja, Kanskje eller Nei på lenken uten å logge inn (web).
  - **SMTP for hele serveren:** Skjoldlab leser nå `SKJOLD_EPOST_SMTP_URL`, `SKJOLD_EPOST_FRA` og `SKJOLD_EPOST_SVAR_TIL`, de samme som Skjold Bilder og Drive. Feltene står i Unraid-malen og `.env.example`. E-posten kommer fra «Kari via Skjold», og svar går til arrangøren. Se `docs/kalender-epost.md`.
  - SMTP-servere som bare tilbyr AUTH PLAIN, virker nå.
  - Rettet: med Skjold Kalender koblet til Skjold Cloud pekte svarlenkene på Skjoldlab-adressen. Skjold Post avviste da invitasjonen. Nå brukes adressen til koblingen som sender.

## [5.10.13] – 13.12.2026 · Skjold Huske
- **Skjold Huske:** ny påminnelsesapp på egen side (`/huske/`), med de samme listene og oppgavene som Gjøremål. Den kan installeres som app fra nettleseren (web).
  - **Skriv som du snakker:** ett felt for alt. «tannlege fredag kl 10» blir fredag kl 10 med varsel 1 time før. Mens du skriver, ser du hva Huske forsto: dato, tid, gjentakelse, liste, person og sted. Det virker uten Glimt.
  - «melk, egg og brød» i handlelista blir tre oppgaver. «flytt den til 11» endrer den forrige.
  - Faste lister: Nå, Fremover, Merket, Til meg, Alt og Gjort. Egne lister kan samles i grupper.
  - Dra oppgavene i egen rekkefølge, også over i en annen liste. Dra listene mellom gruppene.
  - Gullbåndet (hengemerket) merker det viktige. Stolpemåleren ved listenavnet viser hvor mye som er gjort.
  - Delte lister viser hvem lista er delt med og hvem som gjør hva. Synk med Home Assistant står nederst.
  - Én, to eller tre kolonner etter skjermen, lyst og mørkt. Skjold-tjenestene og profilen står øverst til høyre.
- **Påminnelser:** kommer i nettleseren, i appene og i Home Assistant, med «Utsett» (10 min, 1 time, i kveld, i morgen) og «Ferdig» rett i varselet. Du velger kanalene i Innstillinger for Huske.
  - Varselet går til den som har fått oppgaven, ellers den som lagde den.
  - Lagre steder (hjemme, jobb, hytta) med radius. Stedsvarslene kommer i appene.
- **Skjold-tjenestene:** Huske står i appvelgeren i alle tjenestene.
- **API:** `/api/huske` for appene: oversikten, tolkeren, rekkefølge, grupper, Utsett, steder, geofencer, planen for lokale varsler og innstillinger. Se `docs/huske-kontrakt.md`.

## [5.10.12] – 13.12.2026 · Kalender på egen side
- **Kalender:** alle innganger i Skjoldlab åpner nå Skjold Kalender på egen side (`/kalender/`) i stedet for et lag med × over Skjoldlab (web).
  - Gjelder menyen, Oversikt-kortene, Brief, Glimt, varsler, rask time, bursdagskortet og lenker med dato. Dagen, filteret eller fanen følger med i adressen (`/kalender/#/kalender/dag/24.12` osv.), så tilbake, fremover og bokmerker virker.
  - `/kalender` uten skråstrek går også dit.
  - Har du valgt «Med toppmeny» i Innstillinger → Kalendere, åpnes Kalender inne i Skjoldlab som før. Det andre valget heter nå «Egen side».
- **Skjold Kalender:** øverst til høyre står Skjold-tjenestene (rutenettet) og profilbildet med Skjold-ringen, som i de andre tjenestene. Profilmenyen har Konto og sikkerhet, Innstillinger, Skjoldlab og Logg ut. «Skriv time» og «+ Ny hendelse» står til venstre for dem (web).
  - Familie, Bursdager, Familieplan og Booking åpnes også på Kalender-siden, med tilbake til kalenderen.
  - Tannhjulet er flyttet inn i profilmenyen (Innstillinger).

## [5.10.11] – 13.12.2026 · Hva er nytt
- **Hva er nytt:** etter en oppdatering viser Skjoldlab og Skjold Kalender et ark med det som er nytt, én gang. Bla med fingeren eller «Neste», og dra arket ned for å lukke det (web, iPhone, iPad, Mac og Android).
  - Vises ikke etter en ny installasjon, på innloggingen eller under oppsettet.
  - Innstillinger → «Hva er nytt» viser hele lista igjen, også det du har sett.
  - Når arket vises, kommer ikke kortet «Nytt i denne versjonen» i tillegg. Kortet finnes fortsatt der det var.
  - Med «Reduser bevegelse» blir det bare korte toninger.

## [5.10.10] – 13.12.2026 · Logg inn med Skjold
- **Logg inn med Skjold:** Skjold-kontoen kan brukes i stedet for passordet i Skjoldlab og Skjold Kalender, på web, iPhone, iPad, Mac og Android. Knappen står øverst på innloggingen og i oppsettet av appene, og vises når serveren er koblet til Skjold Cloud.
  - Bare en Skjold-konto som er koblet til brukeren din (Innstillinger → Konto og sikkerhet → Skjold-konto) kommer inn. En annen konto får beskjed om å logge inn med passord og koble den først.
  - **Fra internett** må du alltid skrive koden fra autentiseringsappen i tillegg. Uten totrinnsbekreftelse på kontoen kan du ikke logge inn med Skjold fra internett; slå den på, eller logg inn hjemme.
  - **Hjemme** slipper en pålitelig enhet koden, som med passord.
  - Appene åpner innloggingen i systemets nettleservindu og kommer tilbake av seg selv, som «Logg inn med Skjoldlab-appen».
  - Revisjonsloggen viser «Logg inn med Skjold» og «Logg inn med Skjold + kode».
- **Skjold Cloud:** servere som allerede er koblet, melder den nye tilbake-adressen selv innen et par minutter. Var serveren koblet før Skjold-kontoen fantes (raden sier «Ikke klar»), kobler admin fra og til igjen.
## [5.10.9] – 13.12.2026 · Roligere trykk, ark og sveip
- **Trykk (web):** alle knapper krymper litt med en gang du trykker, og fjærer tilbake når du slipper. Store kort krymper mindre. Med «Reduser bevegelse» blir knappen bare litt svakere.
- **Trykk (iPhone, iPad og Mac):** de runde knappene (tilbake og små handlinger) krymper når du trykker i stedet for å vokse og sprette. Pillene og valgene i Kalender gir samme trykkrespons.
- **Trykk (Android):** valgknapper og rader toner raskt ned og tilbake i stedet for å hoppe. I Kalender gir knapper uten rippel nå synlig respons. Hjem-knappen og Vær-kortet fjærer tilbake når du slipper.
- **Ark og menyer:** arkene i Økonomi og bakgrunnsvelgeren glir inn uten å sprette forbi (web). Med «Reduser bevegelse» tones dialogene kort inn og ut i stedet for å dukke opp brått (web).
- **Meldinger (web):** meldingen nederst toner ut i stedet for å forsvinne brått.
- **Lasting:** skjelettene på Oversikt og i briefen pulserer mykt mens innholdet lastes (web).
- **Sveip:** en side du sveiper halvveis og slipper, fjærer tilbake med farten fra fingeren (iPhone og Android). Glimt-pillen øverst glir inn uten sprett (Android).
- **Haptikk (iPhone og Android):** mange raske impulser etter hverandre slås sammen til én. Å holde inne for å endre rekkefølge gir en tydeligere impuls (Android).
- **Animasjoner (iPhone):** kort, merker og haker som spratt for mye, er roligere.

## [5.10.8] – 11.12.2026 · Værvideo på Vær-siden og jevnere animasjoner
- **Vær:** Vær-siden viser værvideoen for stedet du ser på, valgt etter været og tiden på døgnet der (de samme videoene som «Vær nå» på Oversikt). Regn, snø og lyn tegnes over videoen. Med «Reduser bevegelse», Strømsparing eller animasjon slått av står den tegnede himmelen som før.
- **Sidebytte (web):** den gamle siden toner over til den nye, og topplinja, menyen og bakgrunnen står helt stille. Glasskortene mister ikke lenger uskarpheten midt i overgangen, og siden byttes først når den er lastet.
- **Sidebytte (iPhone):** ingen blink når en side åpnes. Fanebytter skjer uten glid, som i andre iPhone-apper.
- **Bakgrunn:** værvideoen og bildet tegnes uten filter når du ikke har valgt uskarphet, så sider med video ruller jevnere. Regn og snø går i skjermens takt og er skarpe på Retina.
- **Trykk:** kort og fliser går raskt ned når du trykker, og fjærer litt tilbake når du slipper.
- **Animasjoner (iPhone):** ringer, lydstolper, regn, snø og festanimasjoner er ikke lenger låst til 20–30 bilder i sekundet.
- **Ark (web):** dialogene glir inn uten at glasset blinker, og siden bak ruller ikke når arket åpnes.
- **Rettet (web):** regnanimasjonen på Vær-siden kunne gi en feil i første bilde etter et stedsbytte.
- **Bilder og video (iPhone og iPad):** bilder lastes, pakkes ut og skaleres ned i bakgrunnen og huskes, så lister ruller jevnt og logoer og bilder ikke blinker når du ruller tilbake. Et bilde som ikke lastet, prøves igjen. Værvideoen tones inn først når den er klar (ingen svart ramme), stopper musikken din ikke lenger, og står stille i Strømsparing og når den ikke vises. Væranimasjonen og andre evige animasjoner står stille når de ikke vises, og vuggende kort hopper ikke lenger. Vær viser «Prøv igjen» i stedet for evig spinner når været ikke kan hentes.

## [5.10.7] – 10.12.2026 · Skjold Cloud: status, oppdatering og varsler
- **Skjold Cloud:** Skjoldlab og Skjold Kalender melder seg hvert 2. minutt, så statussiden i Skjold Cloud ser at serveren er nede etter 10 minutter. Statussiden viser også diskplassen og når siste backup ble tatt.
  - **Oppdater** og **Rull tilbake** i Skjold Cloud virker for Skjoldlab når Skjold Oppdaterer er satt opp. Hver kommando kjøres bare én gang, og Skjold Cloud får beskjed når den er ferdig eller feilet. Er «Krev passord for å oppdatere» på, må du oppdatere i Skjoldlab.
  - **Varsler** i Skjold Cloud når en kalenderinvitasjon eller påminnelse ikke kunne sendes, når en planlagt backup feiler, når disken er nesten full, og når AI-maskinen (Ollama) ikke svarer. Varslene samles, så du får høyst ett per time eller per 12. time for samme sak.
  - Uten kobling til Skjold Cloud skjer ingenting nytt.

## [5.10.6] – 10.12.2026 · Familieplan og booking-lenker
- **Familieplan** (ny side under Kalender): hele uka for husstanden på én side, med middag, kjøring, aktiviteter og gjøremål. Hver person har sin farge (web).
  - **Hvem tar det?** samler henting, levering og gjøremål som ingen har tatt. Trykk **Jeg tar det**, eller **Gi fra meg**.
  - **Faste aktiviteter:** lag en mal som «Tirsdag: Ola har fotball 17–18, noen må kjøre». Hendelsene og kjøreoppgavene lages av seg selv åtte uker frem.
  - **Varsler** kvelden før og/eller morgenen samme dag, med push og (valgfritt) e-post.
  - Middagene kommer fra Matplan, gjøremålene fra Gjøremål og aktivitetene fra familiekalenderen.
- **Booking-lenker** (ny side under Kalender): lag en side som «Book hytta» (hele uker, for eksempel fredag–fredag) eller «Book en samtale» (tider), og del lenken (web).
  - Gjestene ser bare ledig og opptatt, og sender en forespørsel med navn og e-post. Siden følger lyst og mørkt tema.
  - Regler: varighet, minst og høyst antall netter, bare hele uker, buffer, hvor tidlig og hvor langt frem. Valgfritt passord.
  - Du godkjenner selv eller automatisk. Gjesten får da en ekte kalenderinvitasjon på e-post. **Avslå** og **Avlys** gir gjesten beskjed.
  - Godkjente bookinger vises i kalenderen som «Bookinger», også i Skjold Kalender på iPhone og Android.
  - Lenken er signert og kan byttes med **Ny lenke**. Roboter og for mange forespørsler stoppes.
  - Se [Familieplan og booking](docs/familieplan-og-booking.md).

## [5.10.5] – 10.12.2026 · Kalenderinvitasjoner på e-post
- **Kalender:** «Send invitasjon» sender nå en ekte kalenderinvitasjon på e-post. Mail, Outlook og Google Kalender viser den som en invitasjon, med **Ja**, **Kanskje** og **Nei** (web, Skjold Kalender).
  - E-posten sendes med Skjold Post via Skjold Cloud, eller med din egen SMTP hvis den er satt opp. Uten noen av dem står det «Koble til Skjold Cloud for å sende invitasjoner».
  - Endrer du tid, sted eller tittel, får gjestene en oppdatert invitasjon. Avlyser du, eller fjerner en gjest, får de en avlysning.
  - Gjestene svarer på en egen side uten å logge inn. Svaret vises i Kalender: **Venter**, **Ja**, **Kanskje** eller **Nei** (web, iPhone, Android).
  - Nytt per hendelse: **Send invitasjon på e-post** sender av seg selv når du legger til gjester, og **Påminnelse på e-post** (10 min, 1 time eller 1 dag før) går til deg og gjestene som har svart ja.
  - Gjestefeltet foreslår brukerne på serveren. Hver gjest viser om e-posten er sendt, og har **Send på nytt**.
  - Se [Skjold Cloud](docs/skjold-cloud.md#kalenderinvitasjoner-på-e-post).

## [5.10.4] – 09.12.2026 · App-lenkene settes i Skjold Cloud
- **QR-innlogging og invitasjoner:** at lenkene på Skjold Cloud-adressene (`*.skjold-lab.com`) åpner Skjoldlab-appen direkte, settes nå ett sted, i Skjold Cloud (Valhalla › Tjenesten › App-lenker). Serveren trenger ikke lenger `APPLE_TEAM_ID` og `ANDROID_CERT_SHA256` i env.
  - Er serveren koblet til Skjold Cloud, henter den Team ID-en og fingeravtrykket derfra (høyst én gang i timen). Står de i env, vinner de som før.
  - Skjold Cloud svarer også for rotdomenet `skjold-lab.com`, der iPhone og Android henter filene når appene bruker jokertegn.
  - Invitasjonslenker (`/join/`) åpner nå også appen på iPhone, ikke bare QR-koden (`/l/`).
  - På iPhone må eieren fortsatt slå på Associated Domains i Apple Developer. Se [Skjold Cloud](docs/skjold-cloud.md#app-lenker-universal-links-og-app-links).

## [5.10.3] – 09.12.2026 · Riktig versjonsnummer i appene
- **Appene:** Skjoldlab og Skjold Kalender bygget i Xcode eller Android Studio viser nå samme versjon som serveren (for eksempel 5.10.3), ikke 4.0. Versjonen hentes fra endringsloggen hver gang prosjektet lages med `xcodegen` eller Gradle. Build-nummeret i Xcode er tidspunktet, så hver opplasting til TestFlight får et nytt nummer (iOS, Mac, Android).

## [5.10.2] – 09.12.2026 · QR-innlogging åpner Skjoldlab-appen
- **QR-innlogging:** skanner du QR-koden på innloggingssiden med kameraet på mobilen, åpnes nå Skjoldlab-appen, der du godkjenner innloggingen. Før havnet du i nettleseren på mobilen, der du ikke var logget inn.
  - Android: appen åpnes med en gang. Uten appen går du videre i nettleseren.
  - iPhone og iPad: trykk **«Åpne i Skjoldlab-appen»**. **«Fortsett i nettleseren»** finnes fortsatt.
  - Siden godkjenner ingenting selv. Du godkjenner i appen med Face ID, fingeravtrykk eller passordet, som før.
- **Skjold Cloud-adressene** (`*.skjold-lab.com`) kan åpne appen direkte fra QR-koder og invitasjoner (Android). På iPhone krever det at eieren setter `APPLE_TEAM_ID` på serveren og associated domains i appen. Se [Sikkerhet](docs/sikkerhet.md#qr-innlogging-fra-systemkameraet) og [TestFlight](docs/testflight.md#associated-domains-valgfritt).

## [5.10.1] – 09.12.2026 · Google Kalender fra Skjold-kontoen kobles av seg selv, og snø over værvideoen
- **Bakgrunn – Vær nå:** regn og snø faller nå også over værvideoen. Videoene for regn og snø viser nesten ingen nedbør selv, så bakgrunnen så ut som et stillbilde (alle).
- **Google Kalender:** har du koblet brukeren din til Skjold-kontoen, og Google Kalender er koblet på Skjold-kontoen, bruker Skjoldlab og Skjold Kalender den av seg selv. Du trenger ikke trykke «Bruk Google Kalender fra Skjold-kontoen» eller bekrefte i Skjold Cloud.
  - Skjold Cloud gir tjenester du eier eller har logget inn på med Skjold tilgang av seg selv. Fjerner du tilgangen der, får tjenesten den ikke igjen før du gir den selv.
  - Er Google koblet på en annen måte, eller har du trykket «Logg ut», endres ingenting. Knappen står der fortsatt hvis du vil koble selv.

## [5.10.0] – 09.12.2026 · Google Kalender fra Skjold-kontoen
- **Google Kalender:** kobler du Google Kalender én gang til Skjold-kontoen i Skjold Cloud, kan Skjoldlab bruke den uten å koble Google på nytt (web).
  - Har du koblet brukeren din til Skjold-kontoen, står **«Bruk Google Kalender fra Skjold-kontoen»** under Innstillinger → Kalendere og i Bursdager. Ett klikk, og hovedkalenderen din er klar.
  - Første gang bekrefter du i Skjold Cloud at Skjoldlab får bruke kalenderen. Har du ikke koblet Google til Skjold-kontoen ennå, gjør du det samme sted.
  - Skjoldlab lagrer ingen Google-innlogging. Den henter korte tilgangstokens fra Skjold Cloud når det trengs.
  - Er Google allerede koblet på en annen måte, kan du bytte til Skjold-kontoen. Den brukes da foran de andre.
  - «Logg ut» stopper bare bruken i Skjoldlab. Koblingen og hvilke tjenester som får bruke den, styrer du under Skjold-konto › Google Kalender.
  - Fjerner du tilgangen i Skjold Cloud eller i Google, blir du bedt om å koble til på nytt. «Koble til Google Kalender» og egen Google-klient virker som før.
  - Knappen finnes også i Skjold Kalender (Kalendere-panelet på web, og Google Kalender under Konto i appene for iPhone, Mac og Android) og i Bursdager i Skjoldlab-appene for iPhone og Android. Første gang åpnes samtykkesiden i nettleseren.
- **Oppdatering på Unraid:** «Oppdater nå» kan slås på når Skjoldlab kjører det ferdige imaget (Unraid og Docker). Se [Flytt til Unraid](docs/flytt-til-unraid.md#5-slå-på-oppdater-nå).
  - Ny Skjold Oppdaterer (`ghcr.io/sebastiankristo/torskenes-verden-oppdaterer`, malen `skjoldlab-oppdaterer`): henter nytt image og lager containeren på nytt med samme oppsett. Svarer ikke den nye versjonen, går den tilbake av seg selv.
  - «Gå tilbake» og «Tidligere versjoner» virker også her. Imaget får nå versjonen som tagg (f.eks. `:5.10.0`) i tillegg til `latest`.
  - Uten oppdaterer sier appen hvordan du oppdaterer i ditt oppsett, i stedet for å be deg kjøre update.sh fra Proxmox. På Unraid: Docker-fanen → Check for updates (web, iOS).

## [5.9.0] – 09.12.2026 · Skjold-adresse, Google Kalender med ett klikk, Notat-synk og flytting til Unraid
- **Skjold Cloud:** Skjoldlab og Skjold Kalender kan få Skjold-adressen (`lab.skjold-lab.com` og `kalender.skjold-lab.com`). Slås på under Innstillinger → Konto og sikkerhet → Skjold Cloud, eller med `SKJOLD_ADRESSE=1`. Tunnelen kjører i containeren, og fra internett kreves fortsatt passord.
- **Unraid:** malen har backupmappe, koblingsnøkkel og Skjold-adresse. Ny veiledning for å flytte fra Proxmox med backupen ([Flytt til Unraid](docs/flytt-til-unraid.md)).
- **Google Kalender:** er Skjoldlab koblet til Skjold Cloud, kobler du til Google Kalender med ett klikk, uten å lage noe i Google Cloud (alle).
  - Knappen heter «Koble til Google Kalender» under Innstillinger → Kalendere og i Bursdager. Du logger inn hos Google, og hovedkalenderen din er valgt og klar med en gang.
  - Skjold Cloud står for innloggingen hos Google. Skjoldlab lagrer bare et kryptert håndtak per bruker og henter korte tilgangstokens når det trengs.
  - Har administratoren lagt inn en egen Google-klient, brukes den som før.
  - Trekker du tilbake tilgangen i Google-kontoen, blir du bedt om å koble til på nytt.
- **Kalender – Skjold Notat:** Kalender og Notat viser hverandres datoer, og endringer går begge veier (web; kalenderen vises i alle appene).
  - Kalendere → **+ Skjold Notat**: lim inn adressen til Notat og en nøkkel laget i Notat. Datoene i Notat-databasene blir kalenderen «Notat».
  - Endrer du tittel, dato eller klokkeslett på en Notat-hendelse i Kalender, endres raden i Notat. Sletter du den, tas bare datoen bort i Notat.
  - «Lag nøkkel for Skjold Notat» gir Notat tilgang til hendelsene dine, så du ser dem og kan lage, endre og slette dem fra Notat. Nøkkelen gir ikke tilgang til noe annet.
  - Nøkkelen fra Notat lagres kryptert på serveren. Adresser på lokalnettet må en administrator legge inn første gang.

## [5.8.0] – 08.12.2026 · Levende værbakgrunn og mykere overganger
- **Overganger:** sidene beveger seg likt overalt, med overgangen fra Oversikt til Ruter som mal (alle).
  - Nye sider glir inn fra høyre, og tilbake glir inn fra venstre. Fanebytter på iPhone gjør dette igjen (ble borte i en tidligere versjon).
  - Fullskjermsider som Vær, Ruter, Kalender og Chat glir ut igjen når de lukkes, i stedet for å forsvinne (Android). Innstillinger og nyhetsleseren gjør det samme (web).
  - Avgangsflisen på Oversikt åpner Reise i appen i stedet for ruter.no (web).
  - Toppbildet på Ruter, meldinger og ventesymbolet tones inn. Flisene på Oversikt krymper litt når du trykker (iOS, web). En åpen avgang foldes sammen igjen (web).
  - «Reduser bevegelse» slår fortsatt av bevegelsen.
- **Bakgrunn – Vær nå:** bakgrunnen er nå en rolig video som følger været og tiden på døgnet (alle).
  - 14 videoer: klart, skyet, regn, snø, tåke og torden, morgen, dag, kveld og natt. Byttes når været eller tiden på døgnet endrer seg.
  - Serveren laster ned videoene én gang (ca. 13 MB) og sender dem til web og appene. Til de er klare, vises bildet som før.
  - Videoen spiller uten lyd. Den stopper når appen eller fanen ikke vises, og står av når «Animasjon» er slått av, ved redusert bevegelse eller sparing av data. Med «Kun på Wi-Fi» lastes nye videoer bare ned på Wi-Fi (iOS, Android).

## [5.7.0] – 08.12.2026 · Flere deler på søkeskjermen, og datoer i Kalender
- **Verksted – søkeskjerm:** søk etter flere deler på én gang med `+`, f.eks. «esp32 + rød led + motor» (web).
  - Hver del får sin egen linje og sitt eget nummer. Enter lyser opp alle skuffene, hver i sin farge, og tegningen viser samme nummer og farge.
  - Antall skrives som «2x esp32» eller «motor x3». Page Up/Down bytter treff når et ord passer flere deler.
  - Nye moduser: **Ta ut** og **Legg tilbake** (Tab eller F1–F3). Enter lyser opp, og Enter én gang til trekker fra eller legger til i lageret. Ctrl+Z angrer.
  - På bred skjerm (24") er bildet av delen og tegningen av hylla mye større.
- **Verksted – søk:** «led» finner også lysdioder, og omvendt (også motstand/resistor og kondensator/capacitor). «rød led» finner da «Lysdiode rød 5 mm».
- **Kalender:** «julekonsert 16.12» blir nå 16. desember, ikke klokka 16:12 dagen etter (iOS, Android). «12.00» er fortsatt et klokkeslett.
  - «Jeg skal på …» og «vi skal til …» blir ikke lenger med i tittelen (alle).

## [5.6.0] – 07.12.2026 · Søkeskjerm for Verksted og oppsett for Rutenett-hylla
- **Verksted – oppsett:** nytt forhåndsoppsett for den 3D-printede Rutenett-hylla (web, iOS, Android).
  - Velg «Rutenett» under Forhåndsoppsett, så blir skapet 16 × 9 med de 10 store skuffene (2 × 1) nederst og LED-stripa i slange, som i 3D-modellen.
  - Elskuffen får navnet «Elskuff (LED-styring)» hvis den ikke har et navn fra før.
  - LED-veggen med 4 eller 5 etasjer finnes fortsatt som før.
- **Verksted – søkeskjerm:** ny fullskjermside på `/verksted/sok` for en skjerm med tastatur ved hylla (web).
  - Skriv for å søke i delene. Piltastene velger, Enter lyser opp skuffen og Esc tømmer søket og slukker lyset.
  - Viser hvor delen ligger, antall, verdier og bilde, og tegner skapet med skuffen markert.
  - Søket tømmes selv etter 5 minutter uten bruk.
  - `deploy/raspberry-pi/` har et installasjonsskript som gjør en Raspberry Pi 3 til en søkeskjerm som starter av seg selv. Se README-en der.
- **Økonomi:** oversikten sender alltid «siste inntekt», også i måneder uten inntekt.

## [5.5.1] – 04.12.2026 · Glimt sier fra når modellen lastes inn
- **Ollama-inngangen:** sier fra når modellen må lastes inn, også når kallet ikke står i kø.
  - Skjold Glimt viser da «Laster inn modellen …» i stedet for å se ut som den henger. Se `docs/ollama-inngang.md`.

## [5.5.0] – 04.12.2026 · Samme Glimt i Skjold Glimt og Skjoldlab
- **Skjold-konto:** hver bruker kan koble brukeren sin til Skjold-kontoen sin under Konto og sikkerhet → Skjold-konto (web).
  - Koblingen sier bare hvem du er. Den logger deg aldri inn: fra internett kreves fortsatt passord, og kode hvis totrinnsbekreftelse er på.
  - Var Skjoldlab koblet til Skjold Cloud før denne versjonen, må admin koble fra og til igjen før brukerne kan koble Skjold-kontoen.
- **Skjold Glimt:** Skjold Glimt kan bruke Glimt i Skjoldlab, med samme minne, samme samtaler og samme personlighet (web).
  - Slå på «La Skjold Glimt bruke Glimt-minnet og samtalene mine» under Konto og sikkerhet → Skjold Glimt. Det er av som standard.
  - Skjold Glimt kjenner deg igjen på Skjold-kontoen, eller med en kode du lager samme sted.
  - Samtaler fra Skjold Glimt havner i mappen «Skjold Glimt» i Chat, og «husk at …» havner i minnet.
  - Økonomi, helse og hemmeligheter forlater aldri Skjoldlab: de holdes tilbake fra minnet og samtalene, og svarene lages uten verktøy med en lokal modell.
- **AI – Tjenester:** admin gir en tjenestenøkkel rettigheten «Glimt for brukere». Uten den gir nøkkelen bare Ollama-inngangen.

## [5.4.2] – 04.12.2026 · Skjold Cloud i appene
- **Skjold Cloud:** admin ser koblingen til Skjold Cloud i appen under Innstillinger → Konto og sikkerhet (iPhone, iPad og Android).
  - Status for Skjoldlab og Skjold Kalender med ikon, kontoen i Skjold Cloud, adressene som sendes (ute, hjemme og Tailscale), når de sist ble sendt og siste feil.
  - «Send adressene nå» sender adressene med en gang. «Åpne i nettleseren» åpner siden på web, der du kobler til, kobler fra og legger inn koblingsnøkkel.
  - Bare for administrator. Endringene krever fortsatt innlogging i nettleseren. Se `docs/skjold-cloud.md`.

## [5.4.1] – 04.12.2026 · Én kode for Skjoldlab og Kalender i Skjold Cloud
- **Skjold Cloud:** «Koble til» gir nå én kode med QR for både Skjoldlab og Skjold Kalender, og du godkjenner begge med ett trykk i Skjold Cloud (web).
  - Med koblingsnøkkel kobles begge i ett kall. Mot en eldre Skjold Cloud er det som før, med en kode per tjeneste.
  - Skjold Cloud tilbyr ikke lenger Skjold-adresse når du kobler Skjoldlab, siden Skjoldlab ikke bruker den.
- **Skjold Kalender:** kan få sitt eget vertsnavn. Sett `KALENDER_HOST` (f.eks. `kalender.eksempel.no`), så åpner adressen Kalender i stedet for Skjoldlab. Se `docs/skjold-cloud.md`.

## [5.4.0] – 04.12.2026 · Skjoldlab og Kalender i Skjold Cloud
- **Skjold Cloud:** Skjoldlab og Skjold Kalender kan kobles til Skjold Cloud og vises der som to tjenester, med adressene hjemme, på Tailscale og ute (web).
  - Innstillinger → Konto og sikkerhet → Skjold Cloud: «Koble til» gir en kode med QR per tjeneste, eller lim inn en koblingsnøkkel fra Skjold Cloud og koble begge med ett klikk. Bare for administrator.
  - Adressene sendes av seg selv når de endrer seg. «Skjold Kalender som egen tjeneste» kan slås av, og «Koble fra» fjerner begge fra Skjold Cloud.
  - Innloggingen er som før: «Logg inn med Skjold» og Skjold-adressen brukes ikke av Skjoldlab. Se `docs/skjold-cloud.md`.

## [5.3.0] – 04.12.2026 · Skjold Glimt bruker Skjoldlabs Ollama
- **AI – Ollama-inngangen:** andre Skjold-tjenester, som Skjold Glimt, kan bruke husets Ollama gjennom Skjoldlab. Kallene står i samme kø som resten, og Skjoldlabs egne kall går alltid foran. Før snakket Glimt rett med Ollama og kunne laste inn en annen modell midt i en brief eller en kvittering.
  - Admin lager en nøkkel per tjeneste under Innstillinger → Glimt og AI → AI → Tjenester → Skjold-tjenester. Nøkkelen vises bare én gang, og du kan velge hvilke modeller tjenesten får bruke og en grense per minutt.
  - Bare ren chat med lokale modeller: ingen verktøy, ingen sky-modeller og ingen data fra Skjoldlab. Ollama selv er fortsatt ikke synlig på nettet.
  - Mens et kall venter i køen, får tjenesten beskjed om det, så Glimt kan vise «Venter på tur hos Skjoldlab …». Se `docs/ollama-inngang.md`.

## [5.2.5] – 04.12.2026 · Skjold Kalender som egen nettside
- **Skjold Kalender:** kalenderen finnes nå også som egen nettside på `/kalender/`. Den viser bare kalenderen i hele vinduet, med eget navn og ikon, og kan legges på hjemskjermen som en app (web).
  - Verktøylinja har filtrene Familie og Bursdager og et tannhjul for Innstillinger.
  - Kalender inne i Skjoldlab er som før.
- **Verksted – 3D-print:** nytt skap for kjøpte Raaco-skuffer (124 plasser og 10 store printede skuffer), med flatt gulv og spor til LED-stripa over hver rad. Filene passer både Creality K2 og Bambu Lab (256 mm), og LED-skapet printer flatere og raskere på K2 i PETG. Se `tools/skjoldlab3d/README.md`.

## [5.2.4] – 02.12.2026 · Apple Helse og raskere AI-svar
- **Helse:** data fra Apple Helse kommer fram på Helse-siden på iPhone og web. Før ble ingenting sendt når «Bruk Apple Helse» var av, selv om du hadde gitt tilgang (iPhone).
  - «Be om tilgang» og delingsbryterne slår nå også på Apple Helse og sender dataene med en gang.
  - Helse-siden viser når den sist ble synkronisert eller hva som gikk galt, med knappene «Synkroniser nå» og «Slå på Apple Helse».
  - Hele historikken for de siste 30 dagene sendes, ikke bare de siste 3 dagene.
- **AI og chat:** svarene kommer etter noen sekunder i stedet for over ett minutt. Modellen ble lastet inn på nytt for nesten hvert kall fordi kallene ba om ulik kontekstlengde. Nå brukes samme lengde, så modellen holder seg lastet.

## [5.2.3] – 29.11.2026 · Dato-widget for Kalender
- **Kalender – Dato-widget:** ny liten widget som ser ut som Kalender-ikonet, med ukedag og dagens dato. Den skifter dag ved midnatt av seg selv, også uten nett, og trykk åpner Kalender på dagen (iPhone, iPad og Mac).
- **Kalender på låseskjermen:** rund widget med ukedag og dato, rektangulær med dato og neste avtale, og en linje over klokka («Søn 29. nov») (iPhone).

## [5.2.2] – 29.11.2026 · Alle appene i TestFlight
- **TestFlight:** Skjoldlab (med Apple Watch), Kalender for iPhone og Kalender for Mac lastes opp til TestFlight av seg selv etter hver release. Installer dem med TestFlight-appen i stedet for å sideloade.
- **Apple Watch:** klokka har fått appikon og følger med Skjoldlab fra TestFlight.
- **Opplastingen:** appene bygges én om gangen, og kan bruke ett fast signeringssertifikat, så Apple-kontoen ikke fylles opp med nye sertifikater (se `docs/testflight.md`).

## [5.2.1] – 29.11.2026 · Lås opp og tydeligere kvitteringskontroll
- **Låseskjermen:** hele «Lås opp»-knappen kan trykkes, ikke bare teksten. Den er rød med hvit tekst som låseikonet, og ser ikke lenger deaktivert ut (iPhone og Android).
- **Kvitteringer:** når Glimts kontroll feiler, står det hva som er galt under steget i «Vei gjennom Glimt» og øverst i skjemaet, for eksempel «Totalen 899,00 kr stemmer ikke med varelinjene 827,51 kr», «Mangler dato» eller «Datoen er i fremtiden» (iPhone, Android og web).
- **TestFlight:** appene lastes opp til TestFlight av seg selv etter hver release, når nøklene er lagt inn i GitHub. Nøkkelen kan legges inn som hel `.p8`-fil (`ASC_KEY_P8`). Se `docs/testflight.md`.

## [5.2.0] – 28.11.2026 · Skjoldlab, Tailnet, Helse og TestFlight
- **Nytt navn:** Homelab heter nå **Skjoldlab** overalt: appene, web, varsler, widgeter og klokka. Kalender-appen heter fortsatt Kalender. Du blir ikke logget ut, og gamle lenker og snarveier virker som før. Siri forstår også det gamle navnet.
- **Verksted:** modulen som het Skjold Lab, heter nå Verksted. Gamle lenker og søk på «Skjold Lab» virker fortsatt.
- **Tailnet (admin):** oversikt over Tailscale-nettet ditt øverst på Nettverk, med enheter, latens, oppetid, trafikk og vedlikehold. Du kan pinge en enhet eller kopiere IP og SSH-kommando. Varsel når en server er nede, en nøkkel snart går ut, en ny enhet dukker opp eller en enhet går via DERP. Glimt kan svare på «hvilke maskiner er nede?». Også under Mer i appene.
- **Helse:** egen Helse-side med søvn, skritt, trening, distanse og vekt, med trender for uke og måned (iPhone og web). Data kommer fra Apple Helse. Glimt kan svare på «hvor mye sov jeg?», og Brief nevner søvn og skritt. Du ser bare dine egne tall. I Familie deler du søvn, trening og vekt bare hvis du slår det på. Helsetall sendes aldri til ekstern AI.
- **iPhone:**
  - Papir-fanelinjen har hvit tekst og står riktig over home-indikatoren. Valgt fane viser ikon og navn, den røde prikken på Økonomi er borte, og Skann-knappen står over linjene.
  - Økonomi-fanelinjen er en glasspille som innholdet ruller under. Hold inne for å redigere fanene.
  - Bakgrunnsvelgeren vokser ut fra «Vær nå ▾» med fire bilderuter: Vær nå, Planeter, Oslo og Gradient («Nåværende» heter nå Gradient).
  - Dra for å oppdatere henger ikke lenger, og viser aldri to spinnere.
  - Glimt-pillen for kvitteringer står øverst med Glimt-logoen.
  - Live Activities for NRK-nedlasting viser fasen (i kø, laster, komprimerer, ferdig, feilet), uten «0 %» mens den komprimerer, og knappene får plass.
- **Kalender:** «‹ Homelab» øverst er borte. «Skjoldlab» ligger øverst i ☰-menyen når Kalender er åpnet fra appen (iPhone og Android).
- **Android:** Glimt-pillen øverst, dra for å oppdatere stopper alltid, og Live Updates viser fasen for nedlasting.
- **Web:** hold inne en fane i toppmenyen for å flytte, skjule og legge til faner, som på iPhone («Rediger faner» i profilmenyen). Servervelgeren i Media går ikke lenger ut av skjermen. Kvitteringsstatusen i Økonomi på mobil står øverst.
- **TestFlight:** appene (Skjoldlab med klokka, Kalender for iPhone og Mac) kan lastes opp til TestFlight fra GitHub. Se `docs/testflight.md`.
- **Oppdatering:** en kort DNS-feil stopper ikke lenger oppdateringen; nedlastingen prøves tre ganger.

## [5.1.1] – 21.11.2026 · Glimt forstår innlimte meldinger, og ryddigere apper
- **Glimt:** en innlimt melding om en time («teoriprøve», «førerprøve», «blodprøve») blir ikke lenger lagret som en prøveperiode. Modellen avgjør hva meldingen gjelder, og timen legges i kalenderen. Har du fått en feil prøveperiode (for eksempel «Hei»), sletter du den under Økonomi → Faste betalinger → Abonnementer.
- **Når serveren mangler noe:** web og appene viser nå hva som er galt, i stedet for «Oppdater serveren» eller å regne ut svaret selv.
- **Økonomi:** bedre kontrast i Abonnementer, Faste betalinger, Kvitteringer og Import, og i «Trenger gjennomgang» i mørk modus.
- **Android:**
  - Knappene og valgene er tydeligere for TalkBack.
  - Været og Aksjer tømmes når du logger ut eller bytter bruker.
- **Ikoner:** hentes alltid via Homelab-serveren.
- **Rettet:** datoen «lagt til» for autentiseringsappen og datoene i Glimt-briefen i Økonomi på mobil følger norsk tid.

## [5.1.0] – 17.11.2026 · Velg fanelinje på iPhone og skjulte beløp i varsler og widgeter
- **Fanelinje (iPhone):** under Innstillinger → Utseende → Fanelinje velger du mellom «Systemets (Liquid Glass)» og «Papir (klassisk)». Papir er den fanelinjen appen har brukt hele tiden, med Hjem-knappen og merkene på fanene. Liquid Glass er fortsatt standard.
- **Skjul beløp:** med «Skjul beløp i varsler og widgeter» (Innstillinger → Varsler) står det «••• kr» i stedet for beløpet i push-varsler, ntfy og widgetene. Har du «Skjul beløp» på i appen, gjelder det nå også widgetene på Hjem-skjermen og låseskjermen (iPhone og Android).
- **Kalender:** nedtellingen på prøver og frister kommer fra serveren, så web, iPhone, Mac og Android viser det samme antallet dager.
- **Kalender for Mac:** lærer, fag og «Kopier til Personlig» i hendelsesarket.
- **Tilkoblinger (iPhone):** integrasjonene er gruppert på samme måte som på web.
- **Vær:** været lastes samtidig med stedslista, så «Henter været …» står kortere. Skiføret i Nordmarka kommer fra Homelab-serveren (Android).
- **Økonomi på mobil:** Innstillinger-sidene åpnes riktig også når du starter rett på dem. Avkortede tekster i Kvitteringer viser hele teksten når du holder over dem. Kategorifargene og butikkfargene følger temaet.
- **Lesbarhet:** forbokstavene i Nyheter-innstillingene får lesbar tekst uansett hvilken farge du har valgt.
- **Android:** knappene i Nyheter, Mat, Domener, Vær, Avganger og modulsidene er tydeligere for TalkBack.
- **Rettet:**
  - «I morgen» i widgetene og datoen i Glimt-spørsmålene følger norsk tid også rundt midnatt.
  - Appene viser en feil i stedet for å late som alt er i orden når serveren ikke svarer på en funksjon.
  - Kalender-innloggingen på Android lager ikke lenger et ekstra app-token med tilgang til Økonomi.

## [5.0.1] – 16.11.2026 · Kalenderforslag, gamle kvitteringer og ryddigere apper
- **Kalender:** kalenderne slås ikke lenger sammen av seg selv. Har du gamle kalendere, får du spørsmålet «Slå sammen kalenderne: N → 4?», og ingenting endres før du svarer ja. «Angre» virker fortsatt i 30 dager (web, iPhone, iPad, Mac og Android).
- **Kalender i Homelab-appen (iPhone):** den gamle kalenderen inne i appen er erstattet av den innebygde Kalenderen. Alt den kunne er med, og Kalender-appen har fått det samme:
  - lærer, fag og merknad på skoletimer
  - «Kopier til Personlig»
  - «Beskriv med Glimt» i Ny hendelse
  - Oversikt med kortet «Prøver og frister» med nedtelling, og kort du kan flytte og skjule
- **Gamle kvitteringer (admin):** den gamle kvitteringslista kan flyttes til Økonomi under Økonomi → Innstillinger → Backup og data. Du ser først hvor mange som flyttes. Serveren tar kopi av databasen før flyttingen, og du kan angre. Ingenting flyttes uten at admin ber om det.
- **Bakgrunner:** Oslo-bildene i toppen hentes fra Homelab-serveren i stedet for direkte fra Wikimedia, så de virker uten nett og laster raskere.
- **Serveradresse:** appene og web har ikke lenger en fast lokal standardadresse. Den lokale adressen kommer fra `LOCAL_URL` i oppsettet, fra det du har lagret, eller fra det serveren finner selv. Fra internett oppgir serveren ikke lenger den lokale adressen. Det du har lagret, beholdes.
- **Kvitteringer:** en opplasting som prøves på nytt (dårlig nett, køen uten nett), blir ikke lagret to ganger.
- **Innstillinger (web):** fanetittelen viser siden du er på. Varsler har Haptikk som egen bryter under «Levering». Søket i Innstillinger viser riktige stier.
- **Media (web):** én lukkeknapp (✕ eller Esc) i stedet for både «‹ Tilbake» og ✕. Avkortede titler i Media og Sporing viser hele teksten når du holder over dem.
- **Skjold Lab (web):** siden hopper ikke lenger mens den lastes.
- **Kontrast:** bedre lesbarhet i Integrasjoner, Mat, Husstand, Varsler, Mer og på Aksjer («Salg»).
- **Økonomi på mobil:** startsiden heter Oversikt og listen Gjøremål, som i resten av Homelab.
- **Android:**
  - Valgt side, søk og tekst du har skrevet i skjemaer, er der fortsatt når systemet har lukket appen i bakgrunnen. Passord og koder lagres med vilje ikke.
  - Widgetene oppdateres mer pålitelig i bakgrunnen.
  - Familie-områdene til forrige bruker fjernes når en annen bruker logger inn.
  - Stedssøket går via Homelab-serveren i stedet for direkte til Open-Meteo.
  - Knappene i navigasjonen er tydeligere for TalkBack.
- **Rettet:**
  - Media på iPhone viste tomme lister for kvalitetsprofiler og rotmapper.
  - Bibelvers er på som standard for eieren av serveren.
  - Logoer som mangler, gir ikke lenger feil, og appen spør ikke etter dem igjen og igjen.
  - Kalender på iPhone og Mac sletter ikke lenger den lagrede lokale adressen når serveren ikke oppgir noen.

## [5.0.0] – 16.11.2026 · Opprydding og kvalitetsløft
- **Viktig før du oppdaterer (Android):** Homelab, Kalender og Wear-appen på klokka har fått en ny signatur. **Avinstaller alle tre appene én gang** før du installerer den nye versjonen, ellers nekter Android å installere den. Bytt alle tre samtidig, så virker «Logg inn med Homelab-appen» i Kalender. Dataene dine ligger på serveren og er der fortsatt; du må logge inn igjen og sette opp widgets og lokale valg på nytt. Se [docs/android-signering.md](docs/android-signering.md).
- **Nye navn, samme på alle plattformer:** startsiden heter **Oversikt**, og smarthjemsiden **Smarthjem**. Appen heter **Homelab** overalt, og økonomidelen **Økonomi** (ikke lenger FinansHub). Ellers: **Faste betalinger** (Subscription OS er nå filteret Abonnementer), **Reise** (med Avganger og Kart), **Nyheter** (Nyhetsleser er en del av Nyheter), **Brief** (ikke Now Brief), **Gjøremål** (ikke Huskeliste) og **Konto og sikkerhet**. Navn du har gitt lister og faner selv, endres ikke.
- **Ny navigasjon:**
  - Toppmenyen (web) har de faste fanene Oversikt, Kalender, Økonomi, Media, Familie, Mat, Gjøremål og Skjold Lab, og «Alle sider ▾» med alle modulene gruppert. Faner som ikke får plass, ligger under «Mer ▾», så alle modulene kan nås på alle skjermbredder. Menyen brekker ikke lenger over to linjer i Glass.
  - Menyene, fanelinja, Mer og modulvelgeren har samme navn, ikoner og rekkefølge på web, iPhone, Mac og Android, og viser bare modulene du har tilgang til.
  - Familie og Bursdager er filtre i Kalender, Kart er en fane i Familie, og kalendervisningene (År, Måned, Uke, 3 dager, Dag, Liste) står i samme rekkefølge overalt.
  - Media-fanene er Nå, Kommer, Bibliotek, Nedlastinger og Kilder.
  - Innstillinger har de samme sidene i samme rekkefølge overalt: Konto og sikkerhet, Utseende, Varsler, Husstand, Glimt og AI, Tilkoblinger, Moduler, Enheter og widgets og Server.
  - Den lagrede rekkefølgen, navnene og de skjulte fanene dine flyttes over én gang.
- **Gamle lenker virker:** bokmerker, snarveier og lenker med de gamle adressene (`#/dash`, `#/huskeliste`, `#/familiekalender`, `#/bursdager`, `#/kart`, `#/sub`, `#/planlegging` …) sendes til den nye siden. `homelab://`-lenker åpner nå appen på riktig side (iPhone og Android), og en lenke åpnes rett på siden i stedet for bak velkomststegene.
- **Økonomi er en modul i Homelab:**
  - Økonomi bruker samme skall og meny som resten. På mobil er fanelinja Økonomis egen meny (Oversikt, Transaksjoner, Budsjett, Faste betalinger og Mer), og «‹ Homelab» øverst går tilbake. `/finans/` og snarveien på hjemskjermen virker som før.
  - **Faste betalinger** er én side med filtrene Abonnementer, Faste utgifter og Planlagte trekk (web, iPhone og Android). Alt fra Subscription OS og Planlegging er med. Et abonnement som også står som fast utgift, telles bare én gang.
  - Neste trekk, beløp per måned og dager igjen kommer fra serveren, så alle enhetene viser det samme. Ukentlige abonnementer beholder syklusen sin i stedet for å gjøres om til månedlige.
  - Økonomi følger Homelab-temaet (stil og lys/mørk), så du velger bare ett sted.
  - Nye regnskap får kategoriene «Bolig» (faste boutgifter) og «Hjem og interiør» (innkjøp), og ingen egen kategori «Abonnementer».
- **Flytt til nye kategorier (admin):** Økonomi → Innstillinger → Kategorier har en ny handling som flytter eksisterende data til de nye kategoriene. Du ser først hvor mange rader som endres, bekrefter, og kan angre etterpå. Ingenting flyttes uten at admin ber om det.
- **Design bygget på felles tokens:** farger, skriftstørrelser, radier og avstander kommer fra én kilde på web, iPhone, Mac og Android, så Papir og Glass ser like ut overalt.
  - Mørk modus er rettet mange steder: dashbordkortene i Glass, Bursdager, Mat (dagens kort er mørkt), Media, Skjold Lab og Økonomi.
  - Kalender på web følger lys/mørk-valget i Homelab; knappen i Kalender er en snarvei til samme valg.
  - Riktig stil og modus fra første bilde, også på en ny enhet eller i en privat fane. Før startet siden i Glass og hoppet over til Papir.
  - Tekst og ikoner følger Dynamic Type og «Øk kontrast» (iPhone og Mac).
  - Knapper i Wear-appen har Homelab-fargen, og krona ruller i listene (Wear OS).
- **Tilgjengelighet:**
  - Kontrastfeil er rettet i skallet, Innstillinger, Domener, Økonomi og modulene. Antall kontrastbrudd gikk fra 515 til 176 (web).
  - Pilene, kryssene og hakene er ekte ikoner som skjermleseren ikke leser som tegn, og trykkflatene er minst 44 pt (iPhone og Mac) og 48 dp (Android).
  - Flere kort og fliser leses som knapper med VoiceOver og TalkBack, og brytere og valg sier «På»/«Av» og «Valgt».
- **Ytelse:**
  - Web laster bare modulene for siden du åpner, i stedet for rundt 3 MB ved hver oppstart. Nabofanene hentes i forkant.
  - Svarene fra serveren komprimeres (kalenderen for en måned gikk fra 57 til 4 KB).
  - Lange lister (transaksjoner, kvitteringer) tegnes i porsjoner mens du blar, og mobilstilene i Økonomi lastes bare på mobil.
  - Homelab virker uten nett fra første besøk (web).
  - Periodisk henting stopper når appen eller fanen ikke vises, så batteriet varer lenger (web, Android og Wear).
  - Raskere databaseoppslag med nye indekser.
- **Sikkerhet:**
  - Utlogging i Kalender-appene logger nå ut på serveren også. Før virket app-tokenet videre (iPhone, Mac og Android).
  - Innloggingen lagres i Nøkkelringen og blir på enheten, ikke i appinnstillingene eller i ukrypterte sikkerhetskopier (iPhone).
  - Ny signeringsnøkkel som bare finnes i GitHub (Android). Se punktet øverst.
  - Sertifikater du har installert selv, godtas bare for lokale adresser (`.local`, `.lan`, `.home.arpa`, `.internal`), ikke for servere på internett (Android).
  - Innloggingen tåler en ødelagt krypteringsnøkkel uten å krasje, og tokenet lagres aldri ukryptert (Android).
  - App Links for innlogging og QR virker med standardadressen `os.smarthjemeksperten.no` (Android).
  - Innlogginger fra appene, Kalender, QR og invitasjoner utløper etter 180 dager uten bruk. Bruker du appen, flyttes fristen fram, så du merker ingenting.
  - Sporing av PostNord-pakker uten egen nøkkel later ikke lenger som den er en nettleser på postnord.no. Avviser PostNord oppslaget, står det «PostNord svarer ikke akkurat nå» en stund. Med egen PostNord-nøkkel (Tilkoblinger) brukes det offisielle API-et.
  - Sanntid fra Android-appen sender innloggingen i en header, ikke i adressen, så den havner ikke i logger.
- **Mac:** Kalender for Mac krever nå macOS 14. Sidemenyen er systemets, kan gjøres bredere og skjules, og tannhjulet «Server» finnes også på Mac.
- **Feilrettinger:**
  - Datoer du skriver («i morgen kl. 10», «neste fredag») tolkes likt på web og i appene, fordi serveren tolker dem. Helligdagene kommer også fra serveren.
  - «I dag» er alltid Oslo-datoen, også når telefonen står i en annen tidssone (Android).
  - Skann-knappen dekker ikke lenger beløpene, og «Oversikt» kuttes ikke i fanelinja (Økonomi på mobil).
  - «Hva skal vi se i kveld?» er synlig på Media igjen (web).
  - Skjold Lab: knappeteksten er lesbar og menyene er ugjennomsiktige i Glass. Standardkategoriene er de samme overalt.
  - Brukere uten Media-tilgang får en forklaring i stedet for tomme bilder.
  - Eksport av transaksjoner til CSV går raskere og fryser ikke appen (Android).
  - Feilmeldinger i AI-kontroll er på norsk i stedet for teknisk tekst (Android).

## [4.73.1] – 14.11.2026 · Gjenopprett fra fil og tofaktor etter gjenoppretting
- **Gjenopprett fra fil:** Innstillinger → Backup → «Gjenopprett fra fil …» laster opp en systembackup fra PC-en (`.tar.gz`, `.tar.zst` eller `.enc`) og gjenoppretter hele systemet eller valgte moduler. Virker også på en ny installasjon (lenke i førstegangsoppsettet).
- **Tofaktor etter gjenoppretting:** en 2FA-nøkkel som ikke kan leses gir en forklaring på norsk i stedet for en teknisk feil. Backupen husker hvilken serverhemmelighet den ble laget med, og nøkler krypteres om ved gjenoppretting når det er mulig; ellers varsles det før du gjenoppretter, med valg om å slå av 2FA for de berørte.
- **Nye kommandoer på serveren:** `npm run reset-2fa -- <bruker>` og `npm run rekey-secrets`.
- **Kontrast:** 2FA-boksen under Innstillinger → Innlogging er leselig i alle tema.
- **Passkeys:** hjelpeteksten viser at ekstern adresse kan settes under Innstillinger → Server.

## [4.73.0] – 14.11.2026 · Live Activities, animert innlogging og riktig domene
- **Live Activities (iPhone) og Live Updates (Android):** nedlastinger, backup, spilles nå (Plex/Jellyfin), neste avtale og pakkesporing på låseskjermen, i Dynamic Island og StandBy, og som varsel med fremdrift på Android. Knappene (pause, fortsett, stopp, utsett) virker uten å åpne appen. Slå av og på hver type under Innstillinger → Varsler.
  - Push fra serveren krever en APNs-nøkkel under Integrasjoner → Apple Push; uten den oppdateres aktivitetene når appen henter data.
- **Innlogging på web:** bakgrunnen er animert (himmel, nordlys, sol, vinduslys og vann), og står stille ved redusert bevegelse.
- **Innlogging i appene:** tannhjul øverst til høyre for å endre serveradressen før innlogging.
- **Riktig domene:** standardadressen er nå `os.smarthjemeksperten.no`. Lagrede adresser med den gamle stavemåten rettes automatisk.
- **Media på web:** varsler-pillen er fjernet, så Glimt-feltet får mer plass.

## [4.72.0] – 13.11.2026 · NRK og Musikk i Media, og fanebytte uten at siden bygges opp på nytt
- **Media → NRK** (web, iPhone og Android):
  - Søk i NRK. Serier åpner en serieside med sesonger og episoder du krysser av og laster ned.
  - Film, enkeltepisoder og radio legges rett i køen. Du kan også lime inn en lenke.
  - Køen viser fremdrift, og fanen viser om VPN-en er norsk.
  - Du kan velge kvalitet og komprimering til H.265.
  - «Serier du følger» viser plakaten til serien.
  - Biblioteket viser serier, sesonger og episoder, med «Last ned de som mangler».
  - På Android kan du dele en lenke fra NRK-appen til Homelab.
  - Søk, serieside og bibliotek krever nrk-dl fra grenen `nrk-nedlaster`.
- **Media → Musikk** (web, iPhone og Android): last ned album, spillelister og sanger fra YouTube Music til musikkbiblioteket via yubal. Forhåndsvisning, kø, og spillelister du følger som synkes automatisk.
- **Mørk modus på Dashboard:** Vær-knappen, ✦ AI-knappen og Kveldsbrief-arket er leselige.
- **Media-headeren på web:** lukkeknappen står alltid på samme linje.
- **Fanebytte på web:** skallet står i ro når du bytter fane. Fotovinduet, toppmenyen og bakgrunnen bygges ikke opp på nytt, og bare innholdet tones inn.
- **Økonomi på web:** sidemenyen og toppen står stille når du bytter side, og du havner ved starten av innholdet i stedet for øverst. Tilbake-knappen gir samme posisjon som før.

## [4.71.0] – 11.11.2026 · Full gjennomgang: feilretting fra Docker til mobil
- **Serveren:**
  - Stenger ryddig ved stopp og oppdatering. Før ble den drept etter 10 sekunder.
  - Tar ikke lenger imot store forespørsler fra klienter som ikke er logget inn.
  - Ugyldige data gir en ryddig feilmelding i stedet for serverfeil.
  - JS og CSS komprimeres, så første lasting går raskere på lokalt nett.
- **Web:**
  - Chat og Mat er leselige i mørk modus.
  - Appen starter uten nett fra lagret kopi.
  - Søkefeltene, Familie-siden, Sporing og Varsler-innstillingene er rettet.
- **Økonomi på web:**
  - Avanserte Glimt-oppgaver virker.
  - Kompakt sidemeny skjuler ikke ikonene.
  - Negative beløp beholder minustegnet.
  - Bare visningen du bruker lastes, og kontrasten er bedre.
- **Skjold Lab:**
  - CSV-import nullstiller ikke lenger felt som mangler i fila.
  - Deler som gjenopprettes etter at skapet er krympet, havner i «Uten plass».
- **Android:**
  - Delte filer og varsel-lenker kjøres ikke to ganger.
  - Alarmer overlever omstart av telefonen.
  - Forrige brukers alarmer fjernes ved utlogging.
  - Taleopptak stopper når appen legges bort.
- **iPhone og Apple Watch:**
  - En serveradresse med skrivefeil krasjer ikke lenger appen.
  - «Arkiver bilde» fra delingsarket virker.
  - Den innebygde Kalenderen og offline-køen følger kontoen ved kontobytte.
  - Klokka finner serveren også utenfor hjemmenettet.
- **Glimt:** «hva er strømprisen i dag» svarer med strømprisen også når planleggeren velger nettsøk.
- **Sporing:** returnerte pakker vises ikke lenger som «Forsinket».
- **Installasjon:** nye Proxmox-installasjoner får 16 GB disk og 2 GB minne som standard.
- **Sikkerhet:**
  - **Hemmelig nøkkel:** nye installasjoner uten `SESSION_SECRET` får en tilfeldig nøkkel som lagres i `data/session-secret`. Eksisterende installasjoner uten nøkkel virker som før, og admin får et varsel under Innstillinger → Sikkerhet.
  - **RSS og iCal fra hjemmenettet:** lokale adresser hentes bare når en admin har godkjent verten, under Innstillinger → Sikkerhet → «Lokale adresser». Det en admin selv har lagt inn, er godkjent automatisk.
  - **Ollama** har ikke lenger en privat adresse som standard. Uten adresse er den «ikke satt opp».
  - **Android:** `http://` tillates bare på lokalt nett. Lenker utenfra som starter Hjemlys, svarer på Sjekk inn eller legger til varer, spør først. Signeringsnøkkelen kan nå ligge som hemmelighet i GitHub, se `docs/android-signering.md`.
  - **Kalender (iPhone og Mac):** lenker utenfra som sender til Glimt eller oppretter en hendelse, spør først.

## [4.70.0] – 10.11.2026 · Kalender inni Homelab-appen
- **Kalender i appen (iPhone):** Homelab-appen har nå hele Kalender-appen inni seg. Det er nyttig når du sideloader og bare har plass til én app. Slå det av og på under Innstillinger → «Kalender i appen», som er på fra start.
  - Lenkene til Kalender åpner Kalender i full skjerm. Det gjelder Hjem-kortet, kalenderfanen, Mer → Kalender, Glimt og widgetene. «‹ Homelab» øverst tar deg tilbake.
  - Kalender bruker samme innlogging som Homelab.
  - Siri-snarveier og oppdatering i bakgrunnen finnes bare i den vanlige Kalender-appen. Den kan fortsatt installeres ved siden av.
- **Skjold Lab 3D:** veggmodulene er stivere. Siderammene har fått stag, skinnene er bundet sammen med tverrstag, og skinnene og skråstagene er tykkere. Ingenting starter lenger i lufta. Modulene passer sammen med dem du allerede har printet.

## [4.69.0] – 10.11.2026 · Skjold Lab: plukkliste, store skuffer og LED som lyser
- **Plukkliste:** trykk **+** på en del (f.eks. gul diode, ESP32, transistor) og så **💡 Vis alle med LED**. Hver del lyser i sin egen farge, og opptil 20 skuffer kan lyse samtidig. I plukklista justerer du antall, og **Ta ut av lager** trekker fra alt på en gang, med angre. Lista følger deg på alle enhetene.
- **WLED lyste ikke:** tenningen låste opp segmentet igjen, så effekten tegnet over LED-ene. Nå tennes segmentet med full lysstyrke og uten effekt, og alt settes tilbake etterpå. Du får beskjed hvis en skuff ligger utenfor stripa.
- **Feilsøk LED:** en veiviser i LED-oppsettet som tenner hele stripa rødt og så én LED blått. Ut fra svarene dine sier den om feilen ligger i oppsettet, hos oss eller i kalibreringen.
- **Hylla med store skuffer:** store (2 × 2) og brede (2 × 1) skuffer tegnes som én skuff i Skjold Lab. **Bruk Skjold Lab-hylla (3D-print)** i skapoppsettet setter opp rutenett, skuffer og LED med 4 eller 5 etasjer. Du kan også slå sammen og dele en skuff selv.
- **3D-print:**
  - En egen kolonne til venstre med 10 store skuffer.
  - Akrylspor foran i alle skuffene, med kutteliste for 2 mm akryl.
  - Egen pakke for 4 etasjer: `skjoldlab3d-4-etasjer.zip`.
  - Bakstoppen og takene printes uten support.
  - Ny oppskrift på LED-kablingen.
- **Sjekk ut komponenter til et produkt:** «Sjekk ut» på en del trekker fra lageret og husker hvilket produkt delen gikk til. Du kan angre. Delsiden viser «Brukt i», og under **Produkter** ligger stykklista for hvert produkt med «Sjekk inn», «Marker som ferdig» og CSV på web. Plukklista kan sjekke ut alt til et produkt på en gang. Glimt svarer på «hvor er ESP32-ene brukt?».
- **Media:** interaktivt søk blir ikke lenger stående på «Søker i 3 indeksere …». Treffene vises så snart indekserne er ferdige. Svarer ikke Sonarr eller Radarr, lastes det ned via Prowlarr.
- **Økonomi på web** blinker ikke lenger og lastes ikke inn på nytt et par sekunder etter at du har åpnet den fra Homelab.
- **Skjold Lab på web:** når du trykker på en skuff i skapet, blir du stående der du er i stedet for å havne øverst på siden.
- **Android Hjem:** ingen firkantet skygge bak søkefeltet. Kortene har fast høyde: små 101 dp og Avgang 212 dp.
- **iPhone Vær:** bryteren for Temperatur, Nedbør og Vind virker ved trykk og dra, og valget huskes.

## [4.68.0] – 09.11.2026 · Skjold Lab: hele hylla som sorteringsskap (3D-print)
- **Hele hylla blir ett sorteringsskap:** 143 skuffer (11 × 13) med LED over hver rad, 429 LED-er og 20 veggmoduler. Det fyller hylla på 56 × 76 × 32 cm uten Raaco-skapet. Varianten rundt Raaco finnes fortsatt.
- **Mye mindre plast:**
  - Hyllene er byttet ut med skinner.
  - Ryggen er åpen med avstivning, og sidene er rammer med utsparinger.
  - Skuffene er 16 cm lange.
  - En veggmodul veier nå ca. 140 g mot ca. 1 kg før, og hele hylla bruker ca. 6 kg PETG.
  - Alle deler printes uten support.
- **Ferdige filer, sortert i den rekkefølgen du printer dem:** `skjoldlab3d-hele-hylla.zip` på releasen «Skjold Lab 3D-print». Den har egne mapper for STL og 3MF:
  - 1 prøvedeler
  - 2 veggmoduler M01–M20
  - 3 skuffer
  - 4 LED
  - 5 beslag
  - 6 elektronikk

  I tillegg et diagram (`oversikt.svg`) som viser hvor hver modul står, og en LES-MEG med antall, vekt og montering.
- Filene lages automatisk på GitHub når modellen endres. Hver del kontrolleres for mål, byggeplate og vekt.

## [4.67.0] – 09.11.2026 · Skjold Lab: LED over hver skuff
- **💡 Vis i skapet:** med en LED-stripe over hver skuffrad tennes LED-en over skuffen der delen ligger. Den lyser i 30 sekunder, så går stripa tilbake til det den viste før. «Vis alle i skapet» tenner opptil 10 treff samtidig.
- **Lys av seg selv** når du åpner et treff, eller når Glimt svarer på «hvor er …». Begge er av som standard og slås på i oppsettet.
- **LED-oppsett per skap:** adressen til WLED-kontrolleren, farge, lysstyrke, varighet og blink, og hvordan stripa går gjennom radene. Med kalibreringsveiviseren tennes én LED, og du trykker på skuffen den lyser over.
- Fungerer med ESP32 og WLED (adresserbar WS2812B-stripe). Serveren snakker bare med enheter i hjemmenettet.
- **3D-print i sort PETG:**
  - En LED-vegg med skuffer i samme stil som bildet ditt, med skuffavstanden tilpasset LED-stripa, så hver skuff har en LED rett over seg.
  - En LED-skinne som festes over radene på Raaco-skapet.
  - En boks til elektronikken.
  - Målene er oppdatert til hylla på 56 × 76 × 32 cm.
- Innkjøpsliste, koblingsskjema, strømberegning og oppsett av WLED står i `tools/skjoldlab-led/README.md`.

## [4.66.0] – 09.11.2026 · Skjold Lab: smarte forslag
- **✦ Foreslå:** Glimt kjenner igjen delen fra bildet eller teksten og foreslår navn, kategori, verdi og tags. Fargekodene på motstander leses fra bildet, og SMD- og kondensatorkoder dekodes. Navnene gjøres ryddige, slik at «10k motstand» blir «Motstand 10 kΩ». Glimt velger blant kategoriene du allerede har, og foreslår bare en ny når ingen passer. Du godtar hvert forslag selv.
- **Finn bilde:** søker etter bilde av komponenten via SearXNG, med Wikimedia Commons som reserve, og lagrer bildet du velger.
- **Rydd opp med Glimt:** forslag til navn og kategori for alle delene samtidig, eller for treffene i et søk. Du ser før og etter, godtar dem du vil ha, og kan angre.
- Når du tar et bilde av en del, kan forslaget komme av seg selv. Det slår du av og på under Innstillinger → Moduler → Skjold Lab, sammen med bildesøket på nett.
- Gjenkjenningen kjører lokalt på Mac minien. Bildesøket sender bare navnet på delen.
- **3D-modellen** fyller nå hele hylla rundt Raaco-skapet: et sidetårn med små og store skuffer, en topphylle, kasser bak skapet og løse kasser i S, M og L.

## [4.65.0] – 09.11.2026 · Skjold Lab
- **Skjold Lab** er et nytt, personlig sorteringssystem for deler på web, iPhone og Android. Du finner det under Mer og på Hjem.
  - **Søk** etter navn, kategori, verdi eller tag. Svaret viser hvor delen ligger, for eksempel «Hovedskap · Rad 4 · Skuff 2». «10k» finner «10 kΩ», og «M3x10» finner «M3 × 10».
  - **Tegningen av skapet** markerer skuffen. Trykk på en skuff for å se hva som ligger i den.
  - **Bilde av skapet:** last opp et bilde og dra fire hjørner på plass, så markeres skuffen også på bildet.
  - **Deler** kan ha bilder (kamera på mobil), antall, varsel om lavt lager, specs, tags, pris og lenke. Du kan legge til, endre, flytte og slette, og angre.
  - **«Foreslå ledig»** finner en tom skuff. Etiketter med QR-kode kan skrives ut for hver skuff, og CSV-import og -eksport er med.
  - **Glimt** svarer på «hvor er M3-skruene?», og delene finnes i søket (⌘K).
  - **Hovedskapet** er satt opp med 12 rader × 5 skuffer. **Tilleggsskap (3D-print)** foreslår 12 × 4 for de 27 cm ved siden av.
- **3D-print:** `tools/skjoldlab3d` har en parametrisk OpenSCAD-modell av tilleggsskapet, med skuffer, skillevegger og rammemoduler som passer en byggeplate på 256 mm. Mål ditt eget skap først (se README).

## [4.64.1] – 06.11.2026 · Interaktivt søk i Media
- **Media på web:** interaktivt søk i Sonarr og Radarr viser nå alltid treffene. Før kunne siden bli stående på «søker» når forbindelsen til serveren ble brutt underveis, selv om søket i Prowlarr var ferdig. Nå henter siden resultatet direkte fra serveren.

## [4.64.0] – 06.11.2026 · Glimt på Hjem: markér tekst og scroll fritt
- **Markér tekst:** hold inne i Glimt-søkefeltet, i svaret fra Glimt eller på mikrofonkortet for å markere tekst. Det starter ikke lenger redigering av Hjem. Redigering starter bare når du holder inne på en flis.
- **Scroll lukker ikke Glimt:** svaret lukkes bare av et rent trykk utenfor, og bare når svaret er ferdig. Et trykk som stopper en scroll, en liten scroll eller et trykk som bare legger bort tastaturet, lukker ikke svaret. Sveip opp for å lukke virker bare fra grepet nederst, og bare når du sveiper tydelig.
- Gjelder Android, iPhone og web.

## [4.63.0] – 05.11.2026 · Velg kort i briefen, lagre artikler og endre logo
- **Now Brief:**
  - Velg selv hvilke kort som er med og i hvilken rekkefølge, under Innstillinger → Glimt → «Innhold i briefen».
  - Alle kortene vises med en gang. Har kortet ikke hentet nytt ennå, vises innholdet fra forrige gang eller en grå plassholder. Et kort som ikke svarer, viser «Klarte ikke hente» med «Prøv igjen».
- **Lagre nyhetsartikler:** hele artikkelen og bildene lagres, ikke bare sammendraget. Du finner dem i fanen «Lagret», der de kan leses uten nett på mobil. Glimt og søket finner dem også.
- **Endre butikklogo i Finans:** trykk på logoen for å søke i hele logobiblioteket, laste opp et eget bilde eller bruke initialer. Valget gjelder alle kjøp fra samme butikk, på web, iPhone og Android.
- **Media på web:** flere serier og filmer har fått cover, og like kort er slått sammen. ✕ øverst til høyre lukker Media.
- **Vær:**
  - Boksen rundt stedet øverst er fjernet.
  - Alle ark har samme ✕.
  - Trykk på en dag i lista åpner dagen, også på Android.
  - Streken over den valgte pillen på Android er borte.
- **Android:**
  - Meldingen «StandaloneCoroutine was cancelled» vises ikke lenger når appen åpnes.
  - Kortene på Hjem er like store som på iPhone.

## [4.62.0] – 28.10.2026 · Test av nye modeller for kvitteringer
- **LFM-modeller for kvitteringer (test, av som standard):** admin kan prøve LFM3-VL-2B og LFM2.5-VL-3B fra Liquid AI under AI → Kvitteringer → «LFM-motorer (test)».
  - De kan brukes når ingen OCR er tilgjengelig, som ekstra kontroll av totalen, eller til å ordne linjene fra Mac-OCR i kolonner før varelinjene leses.
  - Modellene kjører bare på Mac minien (Ollama eller oMLX), og kvitteringene forlater aldri huset.
  - Standard er uendret: Apple Vision OCR og qwen3:8b.
- **Test av kvitteringslesing på Mac-en:** `npm run eval:receipts72` sammenligner dagens lesing med LFM-modellene på dine egne kvitteringer. Den måler total, dato, butikk, varelinjer og tid. Rapporten inneholder bare tall, aldri innholdet i kvitteringene. Se `tools/lfm72/README.md` for hvordan modellene hentes.
- **Tester:** testene feiler ikke lenger om kvelden, om natten eller på onsdager.

## [4.61.0] – 27.10.2026 · Jevnere animasjoner
- **Jevnere på web, iPhone og Android:** Glimt-orben, skimmer på lasteskjermer, ark som glir opp, brytere, vugging og flytting av widgets, og mikrofonbølgen beveger nå bare det som flytter seg, uten å tegne hele siden på nytt. De ser ut som før.
  - På iPhone går orben og Kalender-stjernen i skjermens takt (opptil 120 Hz), ikke 30 bilder i sekundet. Kalender-appen bruker også 120 Hz.
  - På Android hakker Hjem, Chat og ark mindre første gang de åpnes.
  - På web regnes siden ut omtrent fem ganger sjeldnere under mikrofonopptak, og når man drar i kartarket i Familie. Det lengste bildet når man bytter fane i Media er under halvparten så langt som før.
  - Med «Reduser bevegelse» på brukes korte fades i stedet for bevegelse.
- **Glimt:** kalendersøket bruker samme klokke som resten av Glimt (intern retting, ingen endring i svarene).
- **Logoer:** butikker uten nettside beholder bokstav-logoen.

## [4.60.0] – 27.10.2026 · Widgets i to størrelser, ny mikrofon og nytt Media
- **Hjem:**
  - Endre størrelse på widgets på mobil: hold inne for å redigere, og dra eller trykk på håndtaket ↔ for å bytte mellom halv og full bredde.
  - På Android er flisene nå like høye som innholdet, som på iPhone, og widgetene kan flyttes i redigering. Hold, dra og slipp.
  - Du kan scrolle mens Glimt svarer. Et trykk utenfor lukker svaret når det er ferdig, og blir svaret ferdig mens du har scrollet bort, får du «Glimt svarte ↑».
- **Ny mikrofon i søkefeltet:** opptaket vises som et kort med bølgeform. Med × avbryter du, med ■ legges teksten i feltet, og med ↑ sendes den med en gang.
- **Glimt og kalender:** «legg til i kalender at jeg og pappa skal se Dune på Colosseum 17. desember kl 17:30» legges rett i standardkalenderen. Du får et kort der du kan bytte kalender, åpne avtalen i Kalender eller angre. Glimt spør ikke lenger «Hvilken kalender?».
- **Media på web** har nytt design med Oversikt, Kalender, Bibliotek og Nedlastinger. Under Nedlastinger finner du fartsgraf, filter, ferdige nedlastinger per dag, lagring og kilder.
- **Chat på web** viser en lasteside med samtalelista fra forrige gang, og sier fra hvis Homelab svarer sakte eller ikke svarer.
- **Sporing:** kilder og transportører ligger nå under Innstillinger → Moduler → Sporing.
- **Kalender-appene:**
  - Nye widgets for iPhone og låseskjermen, Android (Material You) og Samsung (One UI, med en måned du kan bla i).
  - NÅ-kortet øverst er fjernet.
  - Under Innstillinger → Widgets velger du hvilke kalendere som vises.
- **Logoer:** ICA, ICA Kvantum, Maxi og de andre ICA-butikkene har fått logo.

## [4.59.0] – 26.10.2026 · Flere og bedre butikklogoer
- **Offisielle logoer fra Wikidata og Wikimedia Commons:** 228 av logoene i biblioteket er nå offisielle logoer, ikke små favicon. Coop Extra, Mega, Prix, Obs og Obs Bygg har fått hver sin logo, og 7-Eleven, Narvesen, Biltema, Lindex og Subway har fått logo.
- **Flere kjeder:** biblioteket henter norske kjeder fra OpenStreetMap og har nå 443 butikker og tjenester. Logoene i biblioteket virker også når «Finansdata forlater aldri huset» er på. Den månedlige jobben holder biblioteket oppdatert.
- **Butikker som ikke er i biblioteket:** serveren slår først opp i Wikidata (kan slås av under Logoer), og deretter i Gemini, som nå foreslår opptil tre nettsteder som sjekkes etter tur. Bare butikknavnet sendes, og alt logges i AI-loggen. Når «Finansdata forlater aldri huset» er på, sendes ingenting ut.
- **Skarpere ikoner:** når det finnes et større ikon, brukes aldri et lite på 16 px. Nettsteder som stenger ute ukjente klienter, blir ikke spurt på nytt.
- **Færre feil treff:** korte og vanlige navn som «Max», «Normal» og «Extra» gjenkjennes bare når de står først i bankteksten.

## [4.58.0] – 26.10.2026 · Brukere og familie i appene
- **Brukere og familie** er nå en egen side i iOS- og Android-appen, som på web. Der finner du Logg inn som og eier (bare for admin), Glimt-figur per bruker, Familie, og helse og posisjon. Konto og Glimt har en lenke dit.
- **Innstillinger for nattlig eval** ligger under Kvalitet i appene (bare for admin). Her slår du av og på nattlig eval og ukerapport for alle, og velger antall kjøringer per case, tidsgrense, hvor lenge evalen venter før den viker for deg, og hvor mange dager rapportene beholdes.

## [4.57.0] – 26.10.2026 · Appene tar igjen web
- **Raskere svar i iOS- og Android-appen:** svaret fra Glimt kommer fortløpende i Glimt-søket og i Chat, med en statuslinje som viser hva Glimt gjør, og en Stopp-knapp. Fungerer det ikke, svarer appen som før.
- **Glimt forstår samtaler i appene:** oppfølgere som «og i Bergen?» og «flytt den til 11» virker i appen også. Oppfølgingsspørsmål har valgknapper, og handlinger kan bekreftes eller avbrytes rett i Chat.
- **Tommel opp/ned** på Glimt-svar hjelper Glimt å lære.
- **Innstillingene i appene er gruppert som på web**, med en egen Glimt-side. Der ligger:
  - Glimt husker, med Forslag, Motstrid og «Ikke brukt på lenge»
  - Entitetsregister
  - Glimt lærer
  - Faste oppgaver, med «Lag fra tekst»
  - Kvalitet, der den nattlige testingen bare vises for admin
- Varsler og lenker til Faste oppgaver, Glimt husker og Kvalitet åpner riktig side i appen.

## [4.56.0] – 26.10.2026 · Ferdig utseende i innstillingene
- **System og Backup** har fått samme rader som resten av innstillingene, med nøkkeltall og statusfelt øverst. Det gjelder Oversikt, Oppdateringer, Ytelse, Selvreparasjon, Mer og Backup.
- **Alle temaer og mørk modus:** innstillingene og AI-siden følger nå temaet du har valgt.
- **Moduler** står på samme type rad som resten, med ikon.
- **Ikoner** på radene som manglet dem.
- **Søket i innstillingene** viser sidetitler og svar fra de nye sidene.

## [4.55.0] – 26.10.2026 · Innstillinger samlet, ny AI-side
- **Hver innstilling finnes ett sted.** Ny sidemeny: Konto, Utseende, Varsler, App · Brukere og familie · Glimt, AI · Integrasjoner, Kalender og gjøremål · Moduler · System, Backup, Logger.
  - Sikkerhet og innlogging ligger under Konto, Startside er delt mellom Utseende og App, Familie ligger under Brukere og familie, og Gjøremål under Kalender og gjøremål.
  - Glimt-siden har alt om Glimt: personlighet, nettsøk, «Glimt husker», register over personer og steder, «Glimt lærer», Faste oppgaver og Kvalitet.
- **Ny AI-side** med faner øverst: Oversikt, Modeller, Oppgaver, Kvitteringer, Tjenester, Jobber og Forbruk. **Tjenester** samler oppsettet for Ollama, oMLX, Mac-OCR, NB-Whisper, VoxCPM, Phonon, Neutrino, Voz, SearXNG, Gemini, Groq og flere, med adresse, nøkkel og test i én rad.
- **System** har faner, og **Backup** er en egen side.
- Gamle lenker, lenker fra varsler og søk sender deg til det nye stedet.
- Ikoner på alle sider og rader.

## [4.54.0] – 26.10.2026 · Kvalitet over tid
- **Nattlig eval:** hver natt kl. 02 tester serveren Glimt mot Ollama med det samme testsettet som før, i en egen prosess som aldri rører dataene dine. Den viker for deg hvis du bruker Glimt, og hopper over natta hvis Ollama ikke svarer. Admin får varsel bare når noe som virket, har blitt dårligere.
- **Ukerapport søndag kl. 20:** antall forespørsler, hvor mange som ble løst på første forsøk, rettelser, nye oppskrifter, hurtigvei og median svartid – én kort melding.
- **Innstillinger → Glimt → Kvalitet:** ukerapportene, og for admin de nattlige kjøringene med rapport og «Kjør nå».
- Begge står i Faste oppgaver og kan settes på pause.

## [4.53.0] – 26.10.2026 · Ryddig minne, bedre mikrofonknapp og Vær på mobil
- **Glimt holder minnet ryddig:**
  - Hver natt kl. 03 foreslår Glimt nye fakta fra dine egne samtaler, rettelser og avtaler. Ingenting lagres i minnet før du sier ja. Om morgenen får du et varsel når det finnes forslag.
  - Når to fakta motsier hverandre, spør Glimt hvilket som gjelder (behold det ene, det andre eller begge).
  - Fakta som ikke er brukt på 90 dager merkes, men slettes aldri av seg selv.
  - Forslag, motstrid og gamle fakta finner du i «Glimt husker» under Innstillinger → AI. Nattjobben står i Faste oppgaver og kan settes på pause.
- **Mikrofonknappen i søkefeltet på web** er en ren, rund knapp med ikonet midt i, rød under opptak.
- **Vær på mobil:** dra-pillene (Temp/Regn/Vind, Faktisk/Føles som og kartlag) følger nå fingeren.
- **Tregere AI-jobber rettet:** regelen «Tenking» fikk JSON-jobber og bakgrunnsjobber (modellanbefaling, domener, ukas vær) til å tenke til svaret ble tomt. De tenker ikke lenger, og fritekst som tenker får plass til tankene.

## [4.52.0] – 26.10.2026 · Faste oppgaver i vanlig språk
- **Faste oppgaver:** «Send meg strømprisene hver morgen kl. 7», «Minn meg på å betale husleia den 1. hver måned», «Hver fredag kl. 16: oppsummer hva jeg har brukt penger på denne uka», «Si fra hvis strømprisen går over 2 kr i morgen».
  - Glimt bekrefter alltid hvordan oppgaven er forstått før den lagres.
  - «Hvilke faste oppgaver har jeg?», «Stopp strømprisvarselet» og «Flytt morgenbriefen til 06:30» virker også. Briefen flyttes, det lages ingen kopi.
  - Betingelser (for eksempel strømpris over 2 kr) sjekkes i koden, ikke av modellen.
  - Oppgavene overlever omstart, tapte kjøringer tas igjen innen to timer, og stille timer 23–07 gjelder med mindre du har bedt om et klokkeslett. Resultatet kommer som varsel i appen.
- **Faste oppgaver** under Innstillinger → Glimt: neste kjøring, siste resultater, kjør nå, pause, endre tidspunkt og slett. Prisområde (NO1–NO5) under AI-kontroll → Valg.
- Søket på Hjem sendte «… hver morgen kl. 7» til avtale-/huskelisteforslaget i stedet for til Glimt. Rettet.

## [4.51.0] – 26.10.2026 · Glimt lærer
- **Glimt husker hvordan den løste en oppgave:** når et svar var riktig (ingen retting de neste meldingene, eller tommel opp), lagres oppskriften. Lignende spørsmål får den som eksempel, og etter 5 vellykkede bruk uten feil går Glimt rett på svaret uten planleggeren. Endringer i data krever fortsatt bekreftelse.
- **Glimt lærer av rettelser:** «nei, jeg mente …» lagrer riktig og feil plan, og rettelsen blir en egen test i eval.
- **«Glimt lærer»** under Innstillinger → AI: alle oppskriftene med bruk og treffsikkerhet, test, rediger, slå av og slett.
- **Tommel opp og ned** på Glimt-svar i Chat og i søket på Hjem.
- Alt kan slås av for seg under AI-kontroll → Valg.

## [4.50.0] – 26.10.2026 · Glimt forstår samtaler, beste modeller og stemmer i bakgrunnen
- **Glimt husker samtalen:**
  - «Hvordan er været i Oslo i morgen?» og så «og i Bergen?» virker. Det samme gjør «Legg inn tannlege fredag kl 10» og så «flytt den til 11».
  - «Hva er det dyreste abonnementet mitt?» og så «si opp det» spør alltid om bekreftelse før noe skjer. Abonnementet markeres som sagt opp. Selve oppsigelsen hos leverandøren gjør du selv.
  - Når Glimt er usikker, får du knapper å velge mellom («Mener du frisøren hos Nina eller middagen med Nina?»), og «den andre» forstås.
- **Register over personer og steder** under Innstillinger → AI: personer, steder, butikker og abonnementer med andre navn. «Hjemme», «hytta», «jobben» og «skolen» kobles til de faktiske stedene.
- **De beste modellene settes av seg selv** etter oppdateringen, ut fra eval på Mac minien: qwen3:8b til all tekst og qwen2.5vl:7b til bilder. Kunnskapsbasen og egne valg røres ikke. «Glimt anbefaler» bruker de samme målingene.
- **VoxCPM-stemmer lages i bakgrunnen:** opplesning starter med en gang med en rask stemme, og VoxCPM-lyden lages til neste gang. Briefen lages på forhånd.
- **oMLX kan slås av** i AI-kontroll uten å miste oppsettet.
- **AI-kontroll:** nye brytere for «Forstår samtaler».

## [4.49.0] – 25.10.2026 · Raskere svar som strømmer
- **Glimt svarer raskere:**
  - Når en oppgave ba modellen om ikke å tenke, gjaldt ikke det når «La modellen tenke» var på. qwen3 tenkte da på hvert Glimt-kall. Det er rettet, så valget bare gjelder der det hører hjemme (for eksempel Chat).
  - Finans skriver beskrivelser av nye transaksjoner i bakgrunnen, så det ikke holder igjen Glimt-svarene.
  - Hovedmodellen holdes varm, også rett etter at bildemodellen er brukt.
  - Faste deler av promptene kommer først, så Ollama og oMLX kan gjenbruke arbeidet fra forrige kall.
  - Vær, strømpris og nettsøk huskes en stund (vær 15 min, strømpris til neste hele time, nettsøk 30 min). Kalender og finans huskes aldri.
  - Verktøy som ikke avhenger av hverandre kjøres samtidig, for eksempel vær for to steder.
- **Svaret strømmer på web:** i Glimt-søket og Glimt i Chat kommer ordene mens de skrives, med en statuslinje som «Sjekker kalenderen …» og en Stopp-knapp. Appene får det i neste versjon.
- **Raskere svar** i AI-kontroll → Valg: hver del kan slås av for seg.
- **Eval** viser svartid, median og p90 per intent, og kan sammenligne med en tidligere kjøring (`--compare`).
- **oMLX installeres med Mac-appen** når Homebrew-pakken feiler.

## [4.48.0] – 25.10.2026 · Tale til tekst på norsk, egne stemmer, oMLX og Glimt som består alle testene
- **Glimt består hele testsettet:** 19 av 19 caser 3 av 3 ganger mot ekte modell på Mac minien.
  - Når planleggeren ikke får til en plan, prøver den én gang til med tenking og spør deretter kort med konkrete valg. Den lagrer aldri noe ut fra en gjetning.
  - llama3.2:3b er tatt ut av alle standardveier, så modellbyttene som ga 30–90 s svartid er borte.
  - Vitnemål: karakterer valideres (1–6, bestått o.l.), fagkoder leses aldri som karakterer, og fagnavn med skrivefeil kobles til riktig fag.
  - Uten OCR leses kvitteringer med bildemodellen, merket med middels sikkerhet.
- **Tale til tekst på norsk og engelsk:**
  - Norsk går til NB-Whisper fra Nasjonalbiblioteket på Mac minien, engelsk til Voz eller Phonon. Språket oppdages av seg selv.
  - Mikrofon i Glimt-chatten og Glimt-søket på web, iPhone, iPad og Android. Trykk eller hold for å snakke. Telefonens egen talegjenkjenning er reserve.
- **Egne stemmer med VoxCPM2** (lokalt på Mac minien):
  - Ferdige norske stemmer, stemmer laget fra en beskrivelse, og kloning av din egen stemme (krever samtykke, er privat og kan slettes).
  - Glimt og nyhetsleseren kan ha hver sin stemme. «Les opp» i Nyheter og «Les høyt» i chat bruker den valgte stemmen.
  - Opplesning med sky-stemmene ble stoppet av nettleserens sikkerhetsregler på web. Det er rettet.
- **oMLX (valgfritt):** MLX-modeller på Mac minien som alternativ motor til Ollama, valgt per oppgave i AI-kontroll med Ollama som reserve. Eval kan sammenligne begge motorene (median og p90 per case). Ollama er fortsatt standard.
- **AI-feil rettet:**
  - Glimt går direkte til Ollama når Open WebUI er nede, i stedet for å feile.
  - Selvtesten viste «tomt svar» når «La modellen tenke» var på, og feil for bildemodellen. Begge var feil i testen, ikke i modellene.
  - Groq har fjernet llama-3.1-8b-instant. Lagrede valg går til llama-3.3-70b-versatile.
- **Admin:**
  - «Brukere: brief og figur» under Innstillinger → System: hvem som er barn, hvem som får Homelab, Domener og Aksjer i briefen, og hvilken Glimt-figur hver bruker starter med.
  - Skjema for Fermion (Neutrino og Phonon) i AI-kontroll.
- **Backup:**
  - Systembackupen til nettverksdisken teller nå som NAS-kopi i 3-2-1.
  - Gjenopprettingstesten sier tydelig fra når ingen backup er tatt ennå.
- **Oppdatering fra appen** virker også når GitHub-API-et har nådd grensen på 60 kall i timen.
- **Manuelt:**
  - Mac minien: `tools/nb-whisper/install.sh`, `tools/voxcpm/install.sh` og eventuelt `tools/omlx/install.sh` (se `docs/nb-whisper-54.md`, `docs/voxcpm-57.md` og `docs/omlx-58.md`). Legg inn adressene og nøklene i AI-kontroll → Modeller.
  - Neste oppdatering fra appen installerer den nye updateren av seg selv.

## [4.47.0] – 25.10.2026 · Familie uten krasj, Blekkspruten, lokale modeller og kvitteringer bare i huset
Inneholder også alt fra 4.46.0 nedenfor (appene: Planlegging, familiekalender, mediekveld, søk, widgets, Watch, Wear OS og Android Auto).
- **Familie krasjer ikke lenger:**
  - iPhone: profilbildet i kartnålene krasjet appen når noen hadde posisjon.
  - Android: profilbilder i full oppløsning gjorde at appen gikk tom for minne.
  - Hvert kort har nå en egen krasjgrense.
- **Kvitteringer leses bare lokalt:** Gemini er helt fjernet fra kvitteringslesingen, også som reserve. Boliger bruker samme kvitteringsleser og -visning som resten av Finans.
- **Glimt:**
  - «Sist jeg var på Jem & Fix» svarer med dato og beløp.
  - «jeg skal ha møte med lalila på olvia» blir «Møte med Laila» på Olivia.
  - Brief med nye kort per innlogget bruker: Dagens fokus, Min reise, Huskeliste, Regninger, Klær, Nytt i kveld, Homelab, Domener og Aksjer.
  - Ny figur: **Blekkspruten**. Hver bruker har sin egen figur.
  - Chat viser tankegangen (trykk for å se stegene) og større miniatyrer av bilder.
- **Hjem som fliser** i et rutenett med to kolonner. Avgang, Finans, Middag, Familie og Domener kan flyttes og skjules hver for seg.
- **Finans:**
  - Saldokortet har fire utseender (hold inne for å velge).
  - Mer har fått farger, og titler og søkefelt kan skjules.
  - Månedslinja er avrundet når den står fast øverst.
  - Kvitteringspanelet på web scroller for seg selv.
  - Butikklogoer i Filter og Boliger.
- **Ruter** viser avgangene med en gang, før nye data er hentet.
- **Vær:**
  - Bakgrunnen følger værtype og tid på døgnet.
  - Bryterne er glass-piller du kan dra.
  - Søk går rett til stedssøket.
- **Overganger:** sider glir inn på mobil. Web laster uten rar header og med en rolig overgang.
- **«Nytt i versjon»** er lesbar, med overskrift per punkt.
- **Appen heter Homelab.**
- **Lokale modeller (nytt):**
  - Desert Ant Labs: Eye sorterer bilder (kvittering, dokument eller foto) og retter rotasjon. Redact fjerner personopplysninger før tekst sendes til skymodeller. Gist lager emner til Nyheter. Tongue lar Glimt svare på ditt språk. Emo foreslår emoji. Moderator skjuler upassende bilder for barn.
  - Valgfritt på Mac minien: Neutrino-1 8B i Chat og Phonon for tale til tekst. Phonon og Voz støtter ikke norsk ennå.
  - Underdog Saluki 27B kan installeres på Mac minien (se `docs/modell-saluki.md`).
  - Lisenser og kreditering står under «Om / Lisenser».
- **Manuelt:**
  - Bygg Docker-imaget på nytt, og forhåndslast modellene under Innstillinger → System → Lokale modeller.
  - Fermion og Saluki installeres på Mac minien (se `docs/fermion-53.md` og `docs/modell-saluki.md`).

## [4.46.0] – 25.10.2026 · (ble ikke sluppet alene – kom med i 4.47.0) · appene: Planlegging, familiekalender, mediekveld, søk, widgets, Watch, Wear OS og Android Auto
- **Appene (iPhone/iPad og Android):**
  - Planlegging: sparemål, kalender for faste utgifter med saldoprognose, skattehjelp, prishistorikk og abonnementsjeger.
  - Familiekalender med «hvem kjører?».
  - Media: «Hva skal vi se i kveld?», lydbøker og podkaster, undertekster og lagring (bare admin).
- **Felles søk overalt:** ⌘K, Ctrl+K eller «/» på web. Dra Hjem ned på iPhone. Søkefeltet på Hjem i Android. Treffene har handlinger som «ny oppgave», «Sjekk inn» og «Hent meg».
- **Invitasjon av nye familiemedlemmer:** admin lager en QR-kode med engangskode, uten token. Den nye brukeren er i gang etter tre steg.
- **Tema per bruker:** synkes mellom enhetene og kan bytte automatisk etter solen eller klokka.
- **Offline-modus:** endringer i gjøremål, handleliste, notater, kvitteringer, Sjekk inn og familiekalenderen legges i kø uten nett. Siste endring vinner, og du får varsel ved konflikt.
- **Widgets, snarveier og klokke:**
  - Nye widgets for saldo, Sjekk inn, pakker og avganger.
  - Live Activities på iPhone.
  - Siri-snarveier og app-snarveier på Android.
  - **Apple Watch-app** (kjøres fra Xcode) og **Wear OS-app** (egen APK i releasen), med Sjekk inn, Hent meg, avganger, handleliste, Glimt med tale og mediekontroll.
  - **Android Auto:** avganger, «På vei hjem» og mediekontroll.
- **Mediekontroll:**
  - Spill av/pause, stopp, neste og forrige, spoling og volum for Plex og Jellyfin, fra web, apper, klokke og bil.
  - Du kan bare styre dine egne avspillinger. Admin kobler brukerne under Media › Avspilling › «Hvem kan styre avspillinger».
- **Tilgjengelighet:**
  - Web: 1155 brudd er rettet til 0. Det gjelder kontrast i lys og mørk modus, berøringsflater og fokusmarkering.
  - Appene: dynamisk tekst på iPhone og TalkBack-etiketter på Android.
- **Utvikling:** `npm run a11y` og `npm run test:visual` sjekker tilgjengelighet og utseende.

## [4.45.0] – 25.10.2026 · kvitteringsrettingen og prompt 51 – backup, sikkerhet, drift, Planlegging og mediekveld
- **Bedre lesing av kvitteringer:**
  - OCR leser originalbildet, minst ca. 2000 px på lengste side, og retter rotasjon og perspektiv.
  - Butikknavnet hentes fra org.nr. i en lokal kopi av Enhetsregisteret, som oppdateres ukentlig. Ingenting sendes ut per kvittering. Skjemaet viser hvor navnet kom fra, og retter du det, husker systemet det.
  - Ny sammenleggbar «Rådata»-seksjon viser OCR-radene, så du ser om feilen ligger i OCR-en eller i modellen.
  - Når Mac-OCR ikke svarer, venter ikke hver kvittering 30 s lenger.
- **Bilder i chat uten feil 400:** bilder sendes aldri til modeller som ikke kan se bilder, heller ikke via Open WebUI. Kvitteringer og dokumenter leses med OCR og tolkes av qwen3:8b, og vanlige foto beskrives av qwen2.5vl. Glimt viser hvilken vei den tok.
- **Backup og oppdateringer:**
  - Backup med restic til lokal disk, NAS og eventuelt et sted utenfor huset.
  - Gjenopprettingen testes automatisk hver søndag, og kortene i System viser grønt eller rødt.
  - Nye versjoner prøves i en kopi før de tas i bruk, og kan rulles tilbake med ett trykk.
  - Databasene vedlikeholdes ukentlig.
- **Sikkerhet:**
  - Revisjonslogg over innlogginger.
  - Nye enheter fra internett må godkjennes fra en enhet som allerede er logget inn. Appene viser «Venter på godkjenning». Hjemmenett, første enhet og QR slipper rett inn.
  - Varsel ved innlogging fra et nytt land.
  - Passkeys på web.
  - Sperren mot gjentatte innloggingsforsøk overlever omstart.
  - Påminnelse om å rotere nøkler, og en vakt som sjekker at nøkler ikke havner i loggene.
  - Et hull er tettet: en falsk `CF-Connecting-IP`-header kunne få serveren til å tro at en tilkobling kom fra lokalt nett.
- **Drift:**
  - Helsedashbord for containere, disk, Ollama og Mac minien, med trendvarsel («disken er full om 9 dager»).
  - Selvreparasjon: containere som henger startes på nytt automatisk. Ingenting annet gjøres av seg selv.
  - Spor for trege forespørsler.
  - Valgfrie varsler via ntfy, også i Android-appen.
- **Kvalitet:** feature flags, krasjrapporter (lokalt eller til GlitchTip), «Nytt i denne versjonen» og ende-til-ende-tester.
- **Planlegging i FinansHub (web):**
  - Sparemål med «rund opp».
  - Kalender for faste utgifter med saldoprognose.
  - Skattehjelp med fradragsposter, eksport og påminnelser. Satsene er anslag.
  - Prishistorikk fra kvitteringene.
  - Abonnementsjeger.
- **Familie og Media (web):**
  - Familiekalender med «hvem kjører?» og Ruter-forslag.
  - «Hva skal vi se i kveld?».
  - Norske undertekster via Bazarr.
  - Lagring med anbefaling og 24 t angre.
  - Lydbøker og podkaster via Audiobookshelf.
- **Manuelt:**
  - Sett `PUBLIC_URL` i `.env`, ellers virker ikke passkeys.
  - Kjør `ollama pull qwen2.5vl:7b`.
  - Sett opp backup under Innstillinger → System.
  - ntfy, GlitchTip, Bazarr og Audiobookshelf er valgfrie. Se `docs/*-51.md`.

## [4.44.0] – 24.10.2026 · prompt 50 – Familie i nytt design, Media som laster ned og viser bilder med en gang, filer i chat
- **Familie (nytt design):** iPhone, Android, web og PWA har fått fanene Folk, Steder, Helse og Sjekk inn.
  - Kart med ark som dras opp og ned. Personer utenfor utsnittet får en merkelapp i kanten.
  - Personside med Ring, Melding og Veibeskrivelse.
  - Helse per person med siste 7 dager.
  - To kolonner på iPad og Fold.
- **Sjekk inn (erstatter Vel fremme):** send «Er på bursdag, alt bra» med sted til valgte familiemedlemmer, eller be noen sjekke inn. Mottakeren svarer 👍 / Ring / Hent rett fra varselet. «Hent meg» sendes som hastevarsel. Posisjonen deles bare i selve innsjekken.
- **Steder med flere områder:** f.eks. Skolen, Idrettshallen og Biblioteket i samme sted. Du «forlater» stedet først etter 2 minutter utenfor alle områdene. Ruter › Min reise henter skolen fra Steder. Eksisterende soner og skolesoner er flyttet over automatisk.
- **Media laster ned igjen:** etter et søk viser Media hva som faktisk skjer («Fant ingen utgivelser» med grunn, «Laster ned 12 %», «qBittorrent svarer ikke»), og du kan velge utgivelse manuelt. Torrenter som qBittorrent la til stoppet, startes automatisk. Innstillinger → Media → Diagnostikk viser hvilket ledd som feiler. Se `docs/media-nedlasting-50.md`.
- **Plakater med en gang:** serveren skalerer ned og cacher bildene. Appene og web viser en plassholder i plakatens farger med en gang og husker bildene til neste gang.
- **Filer i chat:** dra og slipp eller lim inn bilder og PDF-er.
  - Miniatyrer i feltet og i meldingen, og bildet kan åpnes i full skjerm.
  - Bruker du en modell som ikke kan se bilder (f.eks. gpt-oss), leses bildet av en lokal bildemodell eller med OCR, og svaret sier hvilken som ble brukt.
  - Kvitteringer i chat blir en tabell med «Legg i Finans».
- **Kvittering «Les på nytt» uten feil 502:** lesingen går nå som en jobb med fremdrift, på et nedskalert bilde, og eventuelle feil forklares tydelig. Du kan også velge «Les mindre versjon». Fargene i «Lav sikkerhet»-boksen er rettet.
- **iPhone:** kant-sveip tilbake virker på alle sider med tilbakeknapp, også fullskjerm, Kart og værkart.
- **Android:** tilbake lukker undersider og paneler først.
- **iPad og Fold:** Innstillinger og Systemoppdatering vises i to kolonner over hele bredden.
- **Hjem som fliser:** Avgang, Finans, Middag, Familie og Domener. Kan slås av under Utseende.
- **Nytt tema «Liquid Glass»:** mørkt glass med fargeskyer. Ekte glass på iOS 26.
- **Også:** lik høyde på bakgrunnsbildet på alle faner, topplinje som i Nyheter i Media og Studie, og nye faner på web starter øverst (Mat startet på bunnen).

## [4.43.0] – 24.10.2026 · prompt 47 og 48 – ny Glimt-motor og kvitteringer med reserveløsning
- **Glimt bygget om:** modellen forstår hva du mener og lager en plan. Tekstmønstre brukes bare som hint og som hurtigvei for helt entydige kommandoer. Felles datoparser for «neste time», «om 2 timer», «etter jul» og ukedager. Minnet bruker aliaser begge veier, og kalendersøk matcher hele ord («Oslo» treffer ikke «OsloMet»). Avtaler uten sluttid får standardvarighet (kino 3 t, frisør 1 t, ellers 1 t), merket som antatt. Abonnementer rangeres på månedspris og vises med både kr/mnd og kr/år. «Siste episode av X» hentes fra Sonarr. Svarene bygger på faktiske data, og hver forespørsel får et spor som kan vises.
- **Kvitteringer med reserveløsning:** skann i FinansHub på iPhone, Android og web. Glimt prøver i rekkefølge: tolkning fra telefonen, teksten fra telefonen, Apple Vision på Mac minien, Tesseract og til slutt Gemini. Alt kontrolleres på serveren: sum, total, dato, org.nr. og mva. Før lagring får du et skjema du kan redigere. Usikre felt er markert, og en merkelapp viser hvem som leste kvitteringen («iPhone», «Mac», «Glimt», «Gemini»). Rettelsene dine lagres som testdata.
- **Mac-OCR (nytt):** egen tjeneste på Mac minien (`tools/vision-ocr/install.sh`). Den godtar bare Glimt-serveren og en hemmelig nøkkel, og eksponeres aldri via Cloudflare. Adresse, nøkkel og Test ligger i Innstillinger → AI → Kvitteringer, sammen med av/på for hvert steg.
- **Android:** ML Kit Document Scanner retter opp og beskjærer kvitteringen. Uten Play-tjenester brukes systemkameraet.
- **Personvern:** når «Finansdata forlater aldri huset» er på, går ingenting ut av huset. Det gjelder Gemini, Groq, Roboflow, Brønnøysund, logo- og favicon-oppslag, finanssøk og bankimport. En test passer på at det forblir slik. Groq er tatt ut av kvitteringskjeden.
- **Av som standard:** bryterne for lesing og tolkning på telefonen.
- **Test selv på Mac minien:** `npm run eval` (Glimt) og `make eval-receipts` (kvitteringer). Se `tests/receipts/README.md`.

## [4.42.0] – 24.10.2026 · prompt 47 – standardadresser, kvitteringer på enheten og Kalender-rettelser
- **Kalender: blank skjerm ved «+» (rettet på ordentlig):** arkfargen ble satt på alle vinduene i skjermbildet, også tastaturets egne. Fra andre gang tastaturet var oppe la de seg som en ugjennomsiktig flate over skjemaet. Telefonnummer foreslås ikke lenger i tittelfeltet.
- **Standard serveradresser overalt:** ekstern `https://os.smarthjemexperten.no` og lokal `http://192.168.1.39:3000`, med status («Svarer · 34 ms»), Test og «Tilbakestill til standard» i Innstillinger → Server på iPhone, Android, Kalender, Mac og web. Ukryptert HTTP er bare tillatt til akkurat den lokale adressen. Serveren kan overstyre med `PUBLIC_URL`/`LOCAL_URL` (`GET /api/config/servers`).
- **Kvitteringer på iPhone med Apple Intelligence (valgfritt):** Glimt → Kvitteringer → «Tolk kvitteringer på iPhone». Teksten leses med Vision og tolkes på telefonen; serveren validerer før lagring. Av som standard.
- **Kvitteringer på Android med ML Kit (valgfritt):** «Les teksten på telefonen» leser kvitteringen lokalt og sender teksten (og bildet) til Glimt. Av som standard.
- **Boliger på mobil:** uten «Fra e-post» og «Tilgang»-fanen; Tilgang åpnes fra «Rediger bolig».
- **Glimt:** kartlegging av hvorfor Glimt misforstår (`docs/glimt-kartlegging-47.md`) og testsuiten `npm run eval` for baseline mot egen modell. Selve ombyggingen kommer i en egen versjon.

## [4.41.1] – 23.10.2026 · QR-skanning på Android
- **Android:** «Skann QR-kode» med Googles skanner i Finans og Kalender (ingen kameratillatelse). Koden sjekkes mot din egen server og godkjennes med fingeravtrykk/ansikt som før. Innliming av kode er beholdt som reserve. Innlimte lenker sjekkes nå også mot serveren.

## [4.41.0] – 23.10.2026 · prompt 46 – Kart, QR-innlogging overalt og oppdateringer som ikke henger
- **Oppdateringen henger ikke lenger på 55 %:** byggesteget hadde ingen tidsgrense, og en lås fra en avbrutt oppdatering overlevde omstart. Nå har hvert steg tidsgrense, «Står fast» etter 3 min uten fremgang med Prøv igjen / Avbryt og gå tilbake / Vis logg, låsen rydder seg selv, og plass og minne sjekkes før start. Første oppdatering kjører fortsatt på den gamle updateren.
- **Media «Utlogget» på mobil (rettet på ordentlig):** ukjente adresser ga «ikke innlogget» til appene og «finnes ikke» til web, så appen trodde du var logget ut. Serveren svarer nå riktig, og appen sjekker kontoen før den sier at du er utlogget.
- **Kart (nytt, web og mobil, i Mer):** holdeplasser for buss, T-bane, trikk, tog og båt, dine soner, familien, og busser og trikker i sanntid for valgte soner.
- **QR-innlogging overalt:** Finans og Kalender på iOS, Android og Mac. Logg inn på en annen enhet ved å skanne med Finans. QR-koden har bare en engangskode, aldri et innloggingstoken, og godkjenning krever Face ID.
- **Glimt:** svarer på «dyreste abonnement» og faste utgifter fra dine faktiske data, «Minn meg på å avslutte Spotify 15.10» lager påminnelse og kobler den til abonnementet, sammensatte værspørsmål («Oslo i dag og New York i morgen»), bruker standardkalenderen, forstår «Dune – Kino på Colosseum», skriver gjøremål med dine egne ord, og bruker aldri nettet når nettsøk er av.
- **Vær «Min posisjon» (rettet på ordentlig):** eget standardsted øverst i Steder som følger telefonen, og velger med liquid glass-effekt.
- **Sporing:** Posten/Bring virker (svaret ble lest feil), PostNord uten nøkkel, og innlogging med Posten-, Bring- og PostNord-konto finner pakkene selv.
- **Kalender:** standardkalender, rask time via Glimt (tittel og sted), vakt mot grå skjerm ved +, Mac-oppdatering mot din egen serveradresse (ikke 172.18.0.3).
- **Studie:** vitnemål leses som tabeller (FS/UiO, NTNU, vgs), skannede sider i høyere oppløsning, og koden regner snittet.
- **Claude-import:** minner i markdown (`claude-memory-*/areas/*.md`) importeres.
- **Nyheter:** innstillingene ligger i Innstillinger, egne kategorier og «For deg», sammendrag per kategori, favicon på kildene, haptikk på tilbake.
- **Også:** Google Photos-album som bakgrunn, Subscription-logg med prøveperioder og alle tidligere fakturaer, prøveperioder skjules når ingen er aktive, kvitteringen vises over panelet i Finans på web, Gjøremål lukker når du fullfører, Glimt-ring rundt profilbildet (uten firkant på iPad/Fold), jevnere overgang til Hjem på iPad/Fold, Bibel og «Glimt · Ukas vær» på iPad/Fold, Søk og Snarveier som egne kort på Hjem, Ruter-innstillinger i kortet i redigering, nye ikoner for Soner og Helse.
- **Manuelt:** sett `PUBLIC_URL` i `.env` (f.eks. `https://home.kristo.no`).

## [4.40.0] – 23.10.2026 · prompt 45 – Glimt forstår hva du mener, iPad/Fold-oppsett og Logger uten oppsett
- **Glimt (ny motor for hele appen):** Hjem, Kalender, Gjøremål, Finans og Chat bruker samme motor. Modellen forstår hva du mener og velger verktøy, mens dato, klokkeslett og beløp kontrolleres av appen (12.10, «fredag klokka sju», «neste uke», månedsskifte og årsskifte). Glimt bekrefter først når avtalen eller oppgaven faktisk er lagret, spør når noe er uklart, ber om bekreftelse før sletting og lager ikke duplikater. «Flytt den til fredag» forstår hvilken avtale du mener. Finans-søk på butikk, beløp, periode, kategori og kvitteringslinjer. Personlighet i AI-kontroll: Av · Litt · Full rakker. Rotårsakene står i `docs/glimt-dataflyt.md`.
- **iPad:** Hjem i nytt brettoppsett (Glimt-kort til venstre, faner til høyre), sidelinje med Hjem-knapp, skann og wiggle-knapper, Gjøremål og Familie i brettoppsett.
- **Android Fold:** sidelinje med jevnere Hjem-animasjon, skann i navbaren, wiggle-knappene i navbaren, søk over tastaturet, Familie og Gjøremål i brettoppsett. **Rettet:** dra kort i wiggle-modus virket ikke på Android.
- **Logger virker nå uten ekstra oppsett.** Homelab tar med Docker-tilgangen selv (låst proxy: bare lesing og start/stopp/omstart).
- **Kalender for Mac fryser ikke** ved trykk på widgeten.
- **Mer:** skjul eller gi nytt navn til tittelen, velg de fire store boksene. Finans → Mer i samme design.
- **Media:** flere farger, rund tilbakeknapp, slett uovervåkede episoder (med Angre), avspilling-statistikk på mobil, innstillingene ligger i Innstillinger.
- **Sonevarsler:** soneikon i varselet, slå av per person og per sone, vis eksempel.
- **Studie:** vitnemål og karakterutskrift leses riktig (PDF-tekst, skannede sider, norske karakterskalaer), og originalen kan vises.
- **AI-import:** Claude (rettet), ChatGPT og Gemini.
- **Search Console:** viser den egentlige årsaken når statistikken mangler, og støtter servicekonto.
- **Også:** Ruter viser 1, 2 eller 3 anbefalte reiser, Vær «Min posisjon», Helse fra Home Assistant viser bare telefonene, Gjøremål på web i fullskjerm uten ramme, nytt kalenderikon på Hjem, Innstillinger → Moduler, og «Glimt svarte mens du var borte» kommer bare som varsel når appen er lukket.
- **Sveip bort** briefen, bibelverset og Min reise igjen (fra 4.39.4).

## [4.39.4] – 21.10.2026 · sveip bort kort igjen
- **Tilbake:** sveip Glimt-briefen, bibelverset og Min reise bort mot høyre igjen, med samme gest som i 4.37 (der scrollen virket). Den var slått av i 4.39.2 mens scroll-feilen ble feilsøkt.

## [4.39.3] – 21.10.2026 · scroll på iPhone (den ekte årsaken)
- **Rettet:** Hjem, Finans og Mer kunne ikke scrolles på iPhone siden 4.38. Hold-gesten som starter redigering hadde fått et ekstra «holdet har startet»-signal, og på iOS 18+ gjorde det at gesten tok berøringen før scrollen fikk den. Gesten er nå nøyaktig som i 4.37, der scrollen virket.

## [4.39.2] – 21.10.2026 · scroll på iPhone
- **Rettet:** 4.39.1 gjorde at ingen sider kunne scrolles på iPhone. Sveip-bort-gesten på briefen, bibelverset og Min reise er fjernet helt på iOS 18 og nyere, så ingen egen gest konkurrerer med scrollen. Kortene skjules i stedet med hold → «–».

## [4.39.1] – 21.10.2026 · scroll på Hjem (iPhone)
- **Rettet:** Hjem i iPhone-appen kunne ikke scrolles i det hele tatt, mens trykk virket. Sveip-bort-gesten på Glimt-briefen, bibelverset og Min reise lå som en SwiftUI-gest som på iOS 18+ gjaldt hele siden og stoppet scrollen. Den er nå en vanlig UIKit-pan som bare tar vannrette sveip mot høyre som starter på kortet; loddrett drag går alltid til scrollen.

## [4.39.0] – 21.10.2026 · prompt 44 – Logger, Studie-dokumenter, Avspilling og Logg inn som
- **Rettet:**
  - Media sa «ikke innlogget» på mobil selv om Integrasjoner sa «Koblet til». Media bruker nå serverens oppsett, og alle appene leser én felles status.
  - Interaktivt søk i Media ga 504. Søket har nå 180 s, kjører som jobb med status per indekser og delvise treff, og kan avbrytes.
  - Oppdateringen hoppet mellom skjermer på web («4.37 · KLAR» mens kortet viste 55 %). Siden står stille under installeringen, oppstartsskjermen vises bare ved selve omstarten, og hver fane laster på nytt én gang.
  - Kalender logget seg selv ut: alle enheter het «iPhone», så innlogging på én logget ut en annen. Hver installasjon har nå eget navn, og appen prøver å reparere innloggingen før den logger ut.
  - Innlogging via Homelab virker ved kald start, og Kalender viser hendelsene med en gang i stedet for å vente på været.
- **Server → Logger (bare admin):** containere med start/stopp, Docker-logger med filter, Live og nedlasting, feil gruppert og forklart av Glimt. Krever `docker compose --profile logs up -d`.
- **Tidligere versjoner:** gå tilbake til en eldre versjon fra System, med eller uten backup og pause i 7 dager. Updateren godtar bare versjoner fra sin egen liste, og går tilbake automatisk om den nye ikke svarer.
- **Logg inn som:** admin kan se appen som et familiemedlem i 30 min (logget), kopiere sitt oppsett, tilbakestille og låse. **Overfør eierskap** i to steg.
- **Studie → Dokumenter:** last opp vitnemål eller karakterutskrift, Glimt leser emner, studiepoeng og snitt, og kan legge emnene inn i Studie.
- **Avspilling:** Plex og Jellyfin – spilles nå, historikk, statistikk og «Logg inn med Plex».
- **Media:** flere servere (Hjemme/Hytta), søk i biblioteket, banner med fanart, last ned på nytt og slett fil med Angre.
- **Gjøremål:** deloppgaver rett i lista, infoside med frist, når og sted med kart.
- **Kalender:** deltakere og invitasjoner, adresseforslag fra Kartverket, redigering med Angre og konfliktsjekk, nytt I dag-ikon, og bedre tidstolking («frisør 16»).
- **Mer** i nytt design med levende kort, og **lys/mørk/følg systemet** på web.

## [4.38.1] – 21.10.2026 · scroll på Hjem
- **Rettet:** Hjem i iPhone-appen kunne ikke scrolles etter 4.38.0. Kortene er nå helt vanlige utenfor redigering, som i Subscription OS. Dra-og-slipp og vugging er bare på i redigeringsmodus. Det samme gjelder Finans, Mat og Sporing.
- **Rettet:** Kalender for Mac bygger igjen på Xcode 16.

## [4.38.0] – 21.10.2026 · prompt 43 + AI-køen – Media, Open WebUI og nettsøk
- **Media (nytt):** Sonarr, Radarr, qBittorrent og Prowlarr i én side på web og i appene, med Kommer snart, bibliotek og legg til serie/film (kvalitet, overvåking, type). I tillegg:
  - interaktivt søk med grønt/rødt for seedere
  - nedlastinger med pause, kø, filer, slett og alt-hastighet
  - egne magnet-lenker, og legg til og test indeksere
  - Glimt («legg til Severance i 4K», «finn en episode av The Rookie under 500 MB»)
  - varsler når noe er ferdig eller står fast, og en Media-kalender
  Nøklene ligger på serveren, og bare admin setter dem opp under Integrasjoner → MEDIA (med oppsett steg for steg).
- **Widgets:** Media-widgets på Hjem, iPhone, Android og Samsung, og et widgetgalleri i Innstillinger. På Android legger du dem til rett fra appen.
- **AI går gjennom én kø:** én forespørsel om gangen gruppert per modell, så jobber ikke lenger blir «Avbrutt» når Ollama bytter modell. I tillegg:
  - egen keep_alive per modell
  - strømming med egne tidsgrenser
  - ingen dobbeltstart (morgenbriefen startes én gang)
  - maks 2 nye forsøk
  - lastetid, genereringstid og årsak i Jobber
- **Open WebUI som backend** for alle AI-kall, med Ollama direkte som alternativ (AI → API og nøkler). Tenkemodeller som qwen3 går direkte til Ollama med tenking av, fordi Open WebUI ikke sender det videre.
- **Nettsøk i Glimt:** eget søk (Open WebUI-søk, SearXNG, Brave eller DuckDuckGo) med dato og klokkeslett, og svar fra treffene med kilde. Glimt velger selv verktøy før den svarer, og tar bare med relevante «Mine data». Strømpris for NO1–NO5.
- **Claude-import:** importer samtaler og minne fra en Claude-eksport (AI-kontroll → Importer). Samtalene havner i mappen «Claude».
- **Rettet:**
  - Vær på web kan klikkes igjen.
  - Kalender på Mac fryser ikke lenger (Nøkkelringen ble lest på hovedtråden), og menylinje-menyen virker.
  - Wiggle-redigering virker på iPhone.
  - Hjem deles riktig på utbrettet Fold.
  - Search Console sier hvorfor statistikken mangler og kan hente på nytt.
- **Kalender:**
  - Oppdater appen fra selve appen på Mac og Android.
  - Velg oppsett på iPad og Fold i onboarding.
  - På web: × til høyre, «Tema: følger» virker, Liste i full bredde, rød «+ Ny hendelse» og Glimt-orben.
- **Finans:** nytt saldokort, Liste gruppert per måned, og rød Glimt-knapp i Søk og Liste.
- **Gjøremål:** «+ Ny liste» står alltid sist, og du kan endre rekkefølgen på listene.
- **Domener:** Glimt-raden ligger i domenekortet.
- **Chat:**
  - Dra svaret i søket ned til Chat med samme svar.
  - Bedre send-knapp.
  - Auto velger ikke lenger «Kode» for spørsmål om England.
- **Stor skjerm:** egne oppsett for Gjøremål, Media og Mer på iPad og Fold.

## [4.37.0] – 20.10.2026 · prompt 42 – Boliger på web, raskt Glimt-søk og Vel fremme
- **Boliger på web (nytt design):**
  - Forsiden viser alle boligene på ett ark (2a). Inne i en bolig er det en kontobok (1b) med årsbokser øverst på alle fanene.
  - Utgifter vises med tabell og CSV. Kategorier, som blomster, møbler og mat, er kort du kan åpne. Glimt lager en ny kategori når ingen passer.
  - Prosjekter er samlemapper for kjøp, og Glimt kan finne relaterte kjøp («alt til bassenget»).
  - Kvitteringspanelet har «Analyser på nytt med Glimt» og «Se originalen».
  - Søket i toppen leter bare i Boliger, eller i boligen du står i. Budsjett og regninger er fjernet fra visningen, men dataene er beholdt. Laget for å være lett å bruke.
- **Glimt-søk i Finans går fort:** en ny søkedatabase finner for eksempel «kvittering til tomater på ica» eller «har jeg noen abonnementer» på under 0,3 s uten AI. Mens søket går står det «Glimt tenker … 1,4 s» med tankestegene.
- **FinansHub:**
  - Ny Filter-side der du velger butikk, kategori, bolig, beløp og periode (måneder, uker eller datoer), eller skriver hva du vil se til Glimt.
  - Avanserte Glimt-oppgaver kjører i bakgrunnen, blant annet en forbruksrapport som PDF.
  - Import fra bank kan gå rett til en bolig.
  - Ny logo, fargede menyikoner og Glimt-orben på alle Glimt-knappene.
  - Logoer på aksjer og abonnementer, og Finn-bildene vises riktig.
- **Gamle design er slettet:** FinansHub v2 (mørk og oransje) på web og «Klassisk» (Liquid Glass og Material You) i appene. Alle står nå på Papir lys eller mørk.
- **Fanelinja:** velg en fast Hjem-knapp (Standard, 1a, 1b, 1c eller 1d) med forhåndsvisning. Tilbake-knappen øverst følger valget.
- **Vel fremme** er det nye navnet på Hjemlys.
  - Den har egen fane med «Aktive i familien» og Glimt-forslag.
  - Soner vises uten kart, og du kan søke i over 7 500 ikoner (Lucide og Tabler).
  - Helsekildene er flyttet til Innstillinger, og helsedata kan hentes fra Home Assistant-mobilappen.
- **Kalender:**
  - Støtter iPad med egen layout, sidepanel, alle retninger, Split View og tastatursnarveier.
  - Trekkdatoene for abonnementer er en egen kalender i alle appene.
- **Sporing:**
  - AliExpress-pakker hentes fra e-postmappen «AliExpress» og følges videre hos norsk transportør.
  - PostNord prøver flere nummervarianter og bruker ParcelsApp eller 17TRACK som reserve. Feilmeldingen sier hva som er galt, og «Test nå» viser hva PostNord svarer (bare for admin).
  - PostNord-logoen vises riktig.
- **Rettet:**
  - Glimt i Huskeliste deler nå opp beskjeden i flere oppgaver, med Angre.
  - Du kan scrolle selv om fingeren starter på bibelverset.
  - «Åpne Bibel-siden» er alltid synlig i bibelvers-arket.
  - Snu-knappen i Min reise har samme størrelse som i designet.

## [4.36.0] – 20.10.2026 · prompt 41 – Hjemlys «Si fra», Min reise og Fold 1c
- **Hjemlys «Si fra»:** gi beskjed fra hvor som helst, uten at det må være en tur hjem.
  - Velg Sjekket inn, Drar snart eller Drar nå.
  - Velg selv hvem som får beskjed. Kontakter uten app får en SMS-lenke, og du er aldri med i lista selv.
  - Hjemlys har egen fane i Familie.
  - Live Activity på iPhone er rettet: ingen firkant rundt gløden, riktige etiketter, og du står ikke som «følger med».
- **Min reise (Sebastian):** faste ruter mellom skolen og Amagerveien via Holbergs plass eller Frydenlund, trikk til Majorstuen og buss 45 (helst) eller 46, med bytter og gangtid.
  - Er trikken fra Frydenlund forsinket, viser den hvor lang tid det tar å gå til Majorstuen, og om du da rekker 45.
  - Du kan legge inn flere skolesoner. Kortet dukker opp på Hjem når du forlater skolen, og kan sveipes bort.
- **PostNord uten nøkkel:** sporing med bare sporingsnummeret, slik ha-postnord gjør. Alle transportører sjekkes oftere når pakken er ute for levering, ikke om natta, og ikke etter at den er levert.
- **Glimt i Huskeliste:** lange beskjeder deles opp av Glimt i bakgrunnen. Den opprinnelige beskjeden ligger under «Laget med Glimt». Du kan legge inn slike beskjeder fra søket på Hjem.
- **Chat:** «Mine data» er på som standard, og «✦ Auto» velger den beste modellen for hvert spørsmål.
- **Vær:**
  - Spørsmål om ukas vær går til Glimt med værdata for hele uka, i stedet for et ferdig kort som ikke svarte på spørsmålet.
  - Du kan flytte og skjule kortene, og det er nytt skiføre-kort med smøringsforslag.
- **Fold (1c):** stort Glimt-kort og fanene Nå, I dag, Hjemme og Økonomi. Rød Hjem-knapp i samme form som fanene.
- **Oslo fra lufta:** frie Oslo-bilder fra Wikimedia Commons som skifter gjennom døgnet. Krediteringen er flyttet fra Hjem til Innstillinger → Bakgrunn.
- **Bursdager:** jenka-tog med trompet og konfetti når noen har bursdag, egne bilder per person, og ingen fanelinje eller skanneknapp.
- **17. mai:** figurene får flagg, og Hjem får eget design med program og «Hipp hipp hurra». Det kan slås av og på.
- **Kalender-appen:**
  - Du logger inn uten å oppgi serveradresse: «Fortsett som Sebastian», «Logg inn med Homelab-appen» (godkjenn med Face ID eller fingeravtrykk) eller brukernavn og passord. Utlogging i Homelab logger også ut Kalender.
  - Bursdager har eget design.
  - Widgets på Mac, Glimt-søk og «Send testvarsel».
- **Innlogging uten serveradresse** også i Homelab. Lokal og ekstern adresse settes i Konto → Server.
- **Rettet:**
  - Scroll i redigering av Hjem på iPhone.
  - Glimt-oppsummeringen av nyheter er ikke lenger bredere enn skjermen.
  - Innstillinger på web hopper ikke til toppen.
  - Fargefeil i «Hent domener».
  - «Les på nytt» virker for alle kvitteringer, også bokførte, og bokførte kan åpnes.
  - Klokkeslett i AI-jobber.
  - Skanneknappen kan slås av på Hjem.
  - Søkepillen kan dras ned for å åpne svaret i Chat.

## [4.35.0] – 20.10.2026 · Glimt henter fakta i chatten
- **Sammensatte spørsmål i Glimt-chatten:** «hva er været i Oslo i morgen og hvordan er vindhastigheten i New York neste time» deles i deler. Glimt henter ekte data for hver del og svarer på alle i rekkefølge.
- **Vær for hele verden:** temperatur, nedbør, vind med kast og retning, skydekke og UV. Data kommer fra MET for Norge og Open-Meteo for resten, og tidspunktet regnes i stedets egen tid.
- **Lokal tid og sol:** «hva er klokka i Tokyo», og soloppgang, solnedgang og dagslys for sted og dato.
- **Faktakort under svaret** viser hva Glimt hentet og hvor dataene kommer fra (web, mobil, iPhone og Android). Et ukjent sted stopper ikke resten av svaret.

## [4.34.0] – 20.10.2026 · prompt 40 – Hjemlys, julemodus og Hjem 2c
- **Hjemlys (nytt):** «Et lite lys som står på til du er hjemme.» Start på vei hjem, så får husstanden beskjed hvis du ikke er hjemme i tide. Ingenting deles før du er sen, og ruten slettes etter 24 t.
  - Dagtid: kart med ruten hjem og reisemåter med ankomsttid.
  - Glimt foreslår å starte etter for eksempel kino, sjekker inn underveis og fører logg.
  - Nattmodus etter kl. 21 med nedtellingsring og rød skjerm hos familien (Ring / Åpne kart / Ring 112).
  - Live Activity i Dynamic Island og på låseskjermen på iPhone, og Live Update i statuslinja og Now Bar på Android og Samsung.
  - Hjem-widget «Start for meg», og kort i Familie på web.
- **Glimt i julemodus** 1. desember–13. januar: advent, jul, nyttår og vinter, med lue, skjerf og festhatt overalt der Glimt vises (også widgets). Nedtelling og «Dagens luke» i briefen. Velg Auto, Av eller På (med fase) i Innstillinger → Glimt, og slå snø og julelyd av og på.
- **Hjem på web (2c):** widgetene har ikon og egen farge, og de viktigste er helfargede, så de er lettere å skille. Alt over widgetene er som før.
- **AI-selvtestene virker igjen:** de feilet med «svarte ikke innen 15 s» fordi alle modellene ble testet samtidig, og innlasting fra disk telte med. Nå får innlasting 180 s og svaret 60 s, og testene kjøres én modell om gangen. Hvis Ollama ikke svarer, får du én melding. Feil grupperes i Jobber, og tallet viser bare nye feil.
- **Backup til nettverksdisk:** mapper som `[05] Backup` godtas. Veiviseren har mappevelger, egen feilmelding for hver type feil og «Opprett mappen».
- **Totrinnsbekreftelse settes opp i appen** (iPhone og Android), uten nettleseren.
- **Finans:**
  - Viser når og hvordan en transaksjon eller kvittering ble lagt til.
  - Du kan redigere alt i en transaksjon, også dato og varelinjer.
  - Glimt kan lese kvitteringen på nytt.
  - Søket gir korte svar med kort i stedet for en tekstblokk med markdown.
- **Gjøremål:** Glimt deler en setning opp i flere punkter med rekkefølge, sted og person. Baren ligger over tastaturet, tilbake går til Hjem, og på web åpnes Gjøremål i fullskjerm.
- **Nyheter:** egen Glimt-side med langt sammendrag, kildehenvisninger og bilder, og du velger selv kildene. Den åpnes fra briefen.
- **Mobil:**
  - Et avbrutt sveip åpner ikke briefen.
  - Hjem i redigering kan scrolles, med et ≡-håndtak for å flytte.
  - Trykk på bibelverset i briefen åpner Bibel, og Bibel-kortet ligger oppe i bildet.
  - Vær og Yr mot Storm har samme ✕ overalt og ingen kuttet tekst i toppen.
  - Alle sider fra Mer kan legges i fanelinja.
- **Android:** forhåndsvisning i widgetvelgeren og 12 nye låseskjerm-widgets.
- **Web:**
  - Kalender i lys, mørk eller automatisk modus.
  - «✦ AI» i søket åpner samtalen med spørsmålet.
  - «Starter opp»-siden vises ikke lenger ved vanlig sideoppdatering.
  - Ikonene og fargene i Innstillinger → Domener og Kalendere er rettet.
- **Nytt Økonomi-ikon:** hvit lommebok med budsjettringen som lås, på mørk blå.

## [4.33.0] – 20.10.2026 · prompt 39 – fire kalendere, web lik Mac og myk lyd
- **Kalender på web ser nå ut som Mac-appen:** samme toppfelt, Neste-kort, sidemeny med minikalender, KALENDERE og «Glimt · dagen din», uke-rutenett, Måned, År og Liste, og mørkt tema. Mac-appen viser igjen sin egen kalender (web-kalenderen kan slås på som eksperiment).
- **Fire kalendere:** Personlig (Google), Bursdager (Google), Skole (iCal-adresse) og Helligdager (innebygd, Norge). De gamle kalenderne ryddes inn i disse én gang – ingen hendelser slettes, og du kan angre i 30 dager. Ny Kalendere-liste, Rediger og Legg til på iPhone og Android, og «Hvilken kalender er hva?» for Google på web og Mac.
- **Glimt følger opp:** etter «hva slags timer har jeg i dag» kan du spørre «hva slags fag er det», og Glimt husker samtalen i 10 minutter. Lengre tenketid før tidsavbrudd, og vennlig svar når det tar for lang tid.
- **Kvitteringer:** bedre lesing av varelinjer, rabatter og pant, kontroll av summen, ny kategori når ingen passer, og «AI på nytt» med fremdrift og Avbryt.
- **Glimt anbefaler modeller** for Mac mini-maskinen, med «La Glimt velge» (kan angres) og «Spør Glimt». AI-innstillingene på web har fylte kort og logoer for tjenestene.
- **Gjøremål på web:** sidemeny, liste og detaljer, og en tavlevisning. Glimt foreslår ikke pakkeliste for bursdager – bare for reiser og hytte.
- **Vær:** Yr mot Storm i nytt oppsett med wiggle-redigering, og Glimt oppsummerer ukas vær sammenlignet med forrige uke.
- **Glimt-varsler** har Glimt-ikonet og tittelen «Glimt», og en ny bryter «Vis svaret i appen også». Glimt kan slås av i Now Brief.
- **Android:** myk standard varsellyd («Dråpe», 50 %) og ingen lyd på lydløs, profilbildet vises, valgt modell vises i Chat, og sveip bort er mykt.
- **Mobil:** sveip bort uten hint-animasjon, Hjem i redigering scroller og arket ligger fast, Bibel-siden uten fanelinje og Skann, Profil som egen side, ny «Tilpass»-side, og «Varsle om nye versjoner» under Varsler.
- **Domener:** koble til Google Search Console i Innstillinger → Domener (med ?-guide) og hent domener derfra.
- **Nytt app-ikon:** H-monogram på rødt. Det gamle husikonet kan velges i Innstillinger.

## [4.32.0] – 20.10.2026 · prompt 38 – QR-innlogging, Kalender for Mac lik web og Mac mini
- **Logg inn med QR-kode:** innloggingssiden (web, Kalender på Mac og iPad) viser en QR-kode. Skann med en mobil som er logget inn, sjekk den 2-sifrede matchkoden og godkjenn med Face ID / fingeravtrykk. Med 2FA på skriver du koden på den nye enheten. Koden inneholder aldri passord eller token og gjelder i 60 s.
- **Kalender for Mac = web-kalenderen:** Mac-appen viser nå samme kalender som web (i appen), med native menylinje-kalender, dato på Dock-ikonet, varsler og ⌘-snarveier. Uten nett vises den gamle Mac-kalenderen som reserve.
- **Kalender på web** åpner i fullskjerm og har fått iPhone-appens funksjoner: Glimt-feltet og -assistenten («i morgen», skoleprøver, ledig tid), År-visning, zoom med Ctrl/⌘ + hjul eller klyp, adresse og kart på hendelser.
- **Hjem på web (oppsett 1c):** Glimt-briefen som glasspanel under hilsenen, søket over hele bredden og rullende nyheter med fartsknapp.
- **AI-svaret på Hjem** lukkes med ✕, sveip opp eller trykk utenfor – uten at kortet under åpnes.
- **Now Brief:** nye kort for Pakker, Familie, Skole og jobb, Bursdager (+ gave i Gjøremål) og Nordlys i natt (varsel kl. 20 ved Kp ≥ 4 og lite skyer). Velg og sorter kortene i Innstillinger → Glimt. 🔇 og ⚙ er fjernet, og tittelen står på linje med Ferdig. Glimt i prestedrakt ved bibelverset.
- **AI-maskinen er Mac mini M4:** 16 GB samlet minne (≈ 10,7 GB til modeller) og 2 TB ekstern disk, modellene merkes PASSER / TRANGT / FOR STOR, anbefalte Ollama-innstillinger, varsel når disken mangler og «Laster modellen fra disk …» første gang. Modellvalget i Finans viser alltid fire rader.
- **Konto → Økt:** Lås skjermen, Logg ut og Logg ut av alle enheter (flyttet fra sidemenyen).
- **Ellers:** Domener lastes ferdig ved åpning og har Glimt-knapp på mobil, tilbake fra Abonnementer går til riktig Mer, og oppstartssiden flimrer ikke lenger.

## [4.31.0] – 20.10.2026 · prompt 37 – Gjøremål, bibelvers og husstanden
- **iOS-krasj i wiggle-modus rettet:** dra-forhåndsvisningen ble tegnet uten appens data, og appen stoppet når man begynte å flytte et kort. Ny dra-funksjon som bytter bare i midtre del av målkortet (maks hver 140 ms) og lagrer ved slipp. Samme opprydding på Android og web-appen.
- **Gjøremål** (nytt navn på Huskeliste): uten navbar og alltid i Mer, detaljark (dato, tid, viktig, gjenta, tidlig påminnelse, liste, ansvarlig, prioritet, flagg, tagger, deloppgaver), **private lister per bruker og delte lister**, og Glimt bak ✦-knappen (tekst → oppgave, lim inn/bilde, matplan → handel, del opp, slå sammen, rydd forfalte, pakkeliste, spørsmål). Viktige oppgaver ringer som alarm på Android.
- **Dagens bibelvers** (Bibelen 1930, bare for Sebastian): morgen- og kveldsvers i briefen og på Hjem, Bibel-side med rekke og leseplan, og widgets for iPhone, Android og Samsung.
- **Abonnementer:** gratis prøveperioder øverst, wiggle-redigering av kortene og **delte abonnementer** (f.eks. Starlink) der totalen bruker din del.
- **Husstanden:** onboarding kobler brukeren til en profil, sporings-API-nøkler deles (pakkene er private), og «Hvor er Ingrid?» svarer med posisjon.
- **Hjem og brief:** Sporing-widgeten vises bare når det er pakker, Vær-kortet i briefen åpner Vær, etiketten «GLIMT · KVELDSBRIEF» er borte, nytt Gjøremål-kort, og profilbildet åpner Innstillinger.
- **Kalender:** «neste prøve på skolen» gir skoleprøven (ikke prøveperioder), farge per fag, adresse og kart når Glimt legger til en hendelse, mer plass nederst i Glimt-arket, riktig farge bak tastaturet i Ny hendelse, og ingen tastatur når en hendelse åpnes fra søk.

## [4.30.0] – 20.10.2026 · prompt 36 – Nordlys-oppstart, wiggle på PC og ekte backup
- **Backup til nettverksdisk virker:** «tatt, men tom mappe» skyldtes at jobben ble merket ferdig før kopien til disken, og at filen havnet i roten av delingen. Nå lages mappen først, filen skrives i riktig mappe og verifiseres (størrelse og SHA-256) før det står OK. Synlig filnavn `homelab-…tar.zst` + `.json`. Du kan åpne mapper, gå inn i undermapper og lage ny mappe.
- **Oppdatering:** endringsnotatene vises igjen, og det finnes en liste over **tidligere versjoner**. Sherlock-Glimt leter når du trykker «Se etter oppdatering», snekker-Glimt jobber på fremdriftslinja, og en **«Starter opp»-side** med Glimt vises mens serveren starter på nytt.
- **Dashboard på PC:** full wiggle-redigering med rutenett (4/6/8/12 kolonner), snapp, flytt og endre størrelse. Profilmenyen → «Rediger widgets», eller hold inne på en widget.
- **Vær på PC:** ny layout med været for alle stedene dine i sidepanelet og uskarpe kort i himmelfargen.
- **Temperaturen på Hjem:** trykk åpner Vær, hold inne åpner Yr.
- **Glimt:** bare én «tenker»-visning om gangen. Spørsmål med dato («hvor mange timer dagslys er det 29.06.2027») besvares i stedet for å bli kalenderavtale, og dagslys/soloppgang/solnedgang regnes ut lokalt.
- **Brief:** fast bredde mens Glimt viser fram, nøyaktig rød ring, og du kan **sveipe bort brief-kortet** på Hjem (mot høyre) – Now Brief ligger alltid under Mer.
- **Matplanen er felles** for alle brukere og oppdateres live («Endret av …»).
- **Google Kalender:** velg **hovedkalender** (Personlig, der nye hendelser lagres) og vis flere Google-kalendere som egne kalendere – i Homelab og i Kalender-appen.
- **Kalender for Mac:** krasjet ved oppstart på macOS 27 er rettet (uendelig oppdateringsløkke i menyene), pluss flere andre krasjrettelser.
- **Domener:** statistikken vises med en gang, og Glimt-oppsummeringen ligger bak en Glimt-knapp ved domene-baren.
- **Konto** viser profilbildet, Innstillinger har ikoner på radene, ingen scroll-strek og ingen tekst over bakgrunnen på web.

## [4.29.0] – 19.10.2026 · prompt 35 – Glimt-familien og Kalender
- **13 Glimt-figurer:** Glimt, Halo, Boble, Antenne, Bane, Pastell, Natt, Sky, Dråpe, Ugle, Stjerne, Spire og Gris, med humørene rolig, glad, snakker og sover. Velg din egen Glimt i det nye **Innstillinger → Glimt**. Glimt blir Natt mellom 21 og 06.
- **Glimt og vennene i briefen:** Sky eller Dråpe forteller om været, Ugle om kalenderen og Gris om prøveperioder, før Glimt tar over igjen.
- **Glimt snakker:** briefen kan leses opp med nesten menneskelige stemmer (OpenAI, ElevenLabs eller Azure, nøkkel under AI-kontroll), på norsk eller engelsk, med stemmene Nora, Henrik og Lys. Velg hvilke briefer du vil ha gjennom dagen (morgen, dag, kveld, natt).
- **Briefen:** nyheter med bilder (toppsak + 6), rosa kort for prøveperioder som snart slutter, og nattbrief. Briefen vises også på Dashboard på web.
- **Flere widget-størrelser:** Android og Samsung 2×2, 4×1, 4×2 og 4×4. Widgetene viser Dråpe på regndager.
- **Vær for hvilket som helst sted:** «været i New York» eller «weather in Paris» i AI-søket, med knapp som åpner Vær for stedet.
- **Kalender-appen (iPhone, Android og Mac):**
  - «I dag» er en egen knapp til venstre for pilene.
  - Velg farge på kalenderne, skjul dem, og legg til iCal-lenker og Home Assistant-kalendere.
  - Innstillinger nederst i sidemenyen (uken starter, åpne i, standard varighet, tidslinje, tema, varsler).
  - Zoom: År → Måned → Uke → 3 dager → Dag, med trykk eller klyp.
  - Tydeligere ukenummer, og «UKE 43» i widgetene.
  - «Hva skjer i morgen?» svarer nå for i morgen.
  - Skrivefeltet ligger over tastaturet og toppen under statuslinjen.
- **Homelab:** velg flere kalendere for Bursdager.
- **iPhone:** kart- og steder-knappene i Vær står nede i hjørnene. Chat-feltet i nettappen ligger over tastaturet.
- **Mat:** kokkvelgeren kutter ikke lenger navnet.

## [4.28.0] – 19.10.2026 · prompt 34 – AI-kontroll og Glimt-brief
- **Glimt virker igjen:** standardmodellen fantes ikke på Ollama-serveren, og feilen ble skjult. Nå sjekkes modellen mot det som er installert. Mangler den, brukes reserven eller en installert tekstmodell (aldri en bildemodell), og du får en advarsel. Feil vises som «Glimt fikk ikke svar fra {modell}: …» med «Prøv igjen». «Tilkoblet» betyr nå at modellen faktisk svarer.
- **Full AI-kontroll** på web, i appene og i FinansHub: status, selvtest, modeller (last ned, last inn/ut, slett, standard), modell per oppgave med reserve, jobblogg, tokenforbruk og budsjett, API-nøkler og Glimt-API-nøkler. Bare admin endrer serveroppsettet. FinansHubs AI-innstillinger er ryddet inn i samme panel.
- **Glimt-brief:** kort øverst på Hjem med animert Glimt-figur, egen brief-side med vær, kalender og nyheter, og widgets for iPhone (inkl. låseskjerm), Android og Samsung. «Morgenbrief er klar» kl. 06:30.
- **Glimt i widgetene lever:** trykk på figuren, så vinker Glimt og sier det viktigste akkurat nå (neste avtale, været, paraply, nyheter). Hvert trykk gir noe nytt. På iPhone skifter figuren også positur gjennom dagen.
- **Kalender for Mac:** ny app som DMG i releasen (åpnes første gang med høyreklikk → Åpne).
- **Kvitteringer:** egen seksjon «Analyseres av AI» med steg og fremdrift, «Følg i Chat» og «Avbryt». Alle skanninger havner i Chat-mappen «Kvitteringer og skanninger».
- **Innstillingssøk** tar deg til riktig side og markerer knappen, f.eks. «oppdater» → Oppdater nå.
- **Kalender på web:** AI-søket virker («frisørtime» finner «Nina frisør») og søkemenyen flimrer ikke lenger.
- **Backup til nettverksdisk:** mapper som «backup» vises igjen (Samba 4-attributter og æøå), mapper uten tilgang vises med lås, skjulte delinger og manuell sti, ekte skrivetest, og skanningen finner disker også når serveren kjører i Docker.
- **Mobil:** innholdet går under navbaren, og tilbake-knapper gir haptikk.
- **Mat** i Papir-tema med ny bryter. **Rom:** NASA-bilder vises igjen, blå side, og kartet kan zoomes med egen Norge-visning.

## [4.27.0] – 19.10.2026 · prompt 33 – Kalender-appen
- **Kalender er en egen app** for iPhone og Android, med eget ikon. Den bruker samme konto og data som Homelab, og du kan logge inn med Homelab-appen.
  - Visninger: År, Måned, Uke, 3 dager, Dag, Liste og Søk, med ukenummer og vær. Sveip bytter periode.
  - Sidemeny fra venstre med kalendere i farger, som kan slås av og på. Kalenderne er Personlig, Jobb, Studie, Familie, Helse, Bursdager og egne.
  - **Glimt i ett felt nederst:** skriv «frisør 14.30 25.10», eller spør «finn ledig tid fredag» eller «oppsummer uka». Glimt-panelet viser tenkesteg, svar, hendelseskort og ledige tider, og du kan angre.
  - Rød + for ny hendelse.
  - Varsler med «Utsett 10 min» og «Vis vei». Bursdager varsles kl. 09:00, og frister 3 dager og 1 dag før.
  - Mørkt tema: System, Lys eller Mørk.
  - Widgets på iPhone: liten, medium, stor og låseskjerm. På Android og Samsung: 2×2, 2×2 mørk og 4×3.
  - Alt som har med kalender å gjøre i Homelab-appen, åpner Kalender-appen på riktig dag eller hendelse.
- **Prøveperiode-widgetene på Android** har fått forhåndsvisning i widget-galleriet. Samsung-variantene er på fra installasjonen.
- **Raskere AI:** Glimt og andre korte AI-oppgaver svarer uten at modellen tenker først. Kontekst er 4096 tokens, så modellene får plass på et 8 GB skjermkort.
  - I Chat er «Tenk før svar» en innstilling per samtale, av som standard.
  - Innstillingen «La modellen tenke før den svarer» slår tenking på igjen for alt.
- **Chat på web** åpnes alltid i fullskjerm.
- **Innstillinger:** nye sider «Slik legger du til widget» og «Kalender-appen».

## [4.26.0] – 19.10.2026 · prompt 32
- **Ny versjon uten Cmd+Shift+R:** nettleseren henter nye filer selv. Står en fane åpen når en ny versjon kommer, vises «Ny versjon av Nordlys er klar · Last inn på nytt». Fanen lastes automatisk på nytt når den har vært skjult og ingenting er ulagret.
- **Domener:** Glimt oppsummerer domenene hvert døgn, og du kan be om en oppsummering når som helst. Nytt: statistikk fra **Google Search Console** (klikk, visninger, CTR, posisjon, søkeord og sider). Krever bare lesetilgang.
- **Web:**
  - Vær har eget oppsett for PC, med visninger for nedbør og vind.
  - Nytt design på Familie.
  - Mat er likt Matplan.
  - Chat vises i fullskjerm.
  - Bursdager har ikke lenger widgets.
- **Rom (1A):**
  - Fullskjerm med alle satellitter på kartet, ISS med bakkebane og «Over Oslo nå».
  - Dagens bilde fra NASA.
  - Siste bilder fra Mars-roverne.
- **Kalender:**
  - Fagfarger med kontrast mot dagens kolonne.
  - Alle hendelser får brikke med bakgrunn i Måned.
  - Ny søkemeny med Glimt, for eksempel «når hadde jeg tannlege sist».
  - «Beskriv med Glimt» i Ny hendelse.
- **Søk:**
  - Snarveier som «vis meg oppdatering» åpner siden direkte.
  - Glimt svarer i boblen og går bare over til Chat hvis svaret tar for lang tid. Grensen er 5, 8, 15 eller 30 s; du velger selv.
  - Søk fra mobilen vises under «Nylige søk» på web.
- **FinansHub AI-søk:**
  - Abonnementene dine er med, og søket vet hva tjenestene inneholder. «Har jeg musikk-abonnement?» kan for eksempel gi Ja med YouTube Premium.
  - Svaret begynner med Ja eller Nei, og kildemarkører som «[1]» er fjernet.
- **Prøveperioder:**
  - Widgets for iPhone (også låseskjerm, med ✓ Avsluttet), Android (Material You) og Samsung.
  - Nytt kort på Hjem.
- **Mobil:**
  - Rediger fanelinjen på alle sider med egen fanelinje, med Papir-knapper.
  - Knappene i redigeringsmodus har fått egen rad.
  - Innstillinger vises uten navbar og skann-knapp.
  - Ekte logoer på Integrasjoner.
  - Oppdatering-raden er fjernet, fordi Nordlys tar seg av det.
- **iPhone:**
  - Skrivefeltet i Chat løftes over tastaturet.
  - Fargestripen under fanelinjen i Kalender er borte.
- **Huskeliste:** Arkivert, på web og mobil.
- **Boliger:** den tomme svarte toasten er rettet.

## [4.25.0] – 19.10.2026 · Glimt husker
- **Glimt husker:** du kan lære Glimt hva avsendere og steder er, og det huskes bare for deg.
  - Skriv for eksempel «husk at Påhåret er frisøren min» eller «det var frisør» rett etter en time.
  - Eller trykk «Lær Glimt hva dette er…» i en hendelse og velg type.
  - Glimt tilbyr å rette tittelen på avtalene du allerede har.
  - Neste melding fra samme avsender får riktig tittel.
  - «Når er neste frisørtime?» finner også disse avtalene.
  - Se og slett det Glimt husker under Innstillinger → AI → GLIMT HUSKER. Det brukes bare av den lokale modellen og sendes aldri til sky.
- **Rask time leser SMS bedre:**
  - Avsenderen i hilsenen («Mvh PÅHÅRET Studio Hoff») blir navnet.
  - «NB!», gebyr, avbestilling og telefonnumre blir aldri tittel.
  - Typen gjenkjennes fra navnet, så tittelen blir for eksempel «Frisør · Påhåret Studio Hoff».

## [4.24.0] – 19.10.2026 · prompt 31 (Nordlys OS og Glimt) og selvoppdatering på Android
- **Android-appen oppdaterer seg selv.** Når det finnes en ny versjon, vises et banner på Hjem og en rad under Innstillinger → PROGRAMVARE. Trykk «Last ned og installer».
  - APK-en lastes ned via hjemmeserveren og sjekkes mot SHA-256 før den installeres.
  - Android spør om du vil oppdatere, og data og innlogging beholdes.
  - På iPhone vises den nye versjonen med en lenke til IPA-en.
- **Nordlys OS:** systemet har fått navn.
  - Ny System-side med nordlys-hero, versjon, «Dette er Nordlys …» og en stor «Oppdater nå»-knapp. På mobil har siden ingen bakgrunn, bunnmeny eller skann-knapp.
  - Trykk på oppdateringskortet åpner System-siden.
  - Admin oppdaterer uten passord som standard. Bryteren «Krev passord for å oppdatere» slår på passord, eller Face ID og fingeravtrykk i appene.
- **Innstillinger på web** åpnes som et vindu igjen, og scrollingen virker.
- **Glimt:** AI-agenten har fått navn og et animert merke.
  - Trykk på «Legger til …»-toasten åpner en glassboble med stegene, og jobben kan avbrytes.
- **Spør Glimt i søkefeltet:** for eksempel «trenger jeg paraply?» eller «når er neste frisørtime?». Svaret kommer i en boble under feltet, med det viktigste i fet skrift.
- **Kort i Chat:** svar om vær, kalender, avganger, pakker, finans og huskeliste kommer med et kort. Værkortet er nå én flate.
- **Gratis prøveperioder:** skriv «Viaplay gratis i 14 dager, påminn meg om å avslutte», eller bruk skjemaet.
  - Du får varsel før prøven blir betalt, med Avslutt nå, Behold og Minn meg i morgen.
  - Prøven vises i Subscription OS og som heldagshendelse i kalenderen.
- **Svar når appen er lukket:**
  - Web og PWA får Web Push.
  - iPhone og Android henter varslene i bakgrunnen og planlegger prøvevarsler på telefonen.
  - Kommer du tilbake uten å ha sett varselet: «Glimt svarte mens du var borte».
- **Søkemotor-menyen** viser riktige logoer for Google og DuckDuckGo.
- **Kalender:** lange stedslenker (MazeMap) gjør ikke lenger visningen for bred. Lenken vises som «Åpne kart ↗».

## [4.23.0] – 19.10.2026 · prompt 30 og SMB-veiviser
- **Sett opp nettverksdisk (SMB) med veiviser:** du skriver ikke lenger stier for hånd. Veiviseren finner NAS-en på nettet, eller du skriver inn IP-adressen. Så logger du inn, velger delt mappe og mappe, appen tester at den kan skrive der, og du lagrer.
  - Feil vises på norsk, med forslag til hva du kan gjøre.
  - Disken kan brukes til FinansHub-backupen og til backup av hele systemet.
  - Finnes på web, FinansHub, PWA, iPhone og Android.
- **Oppdater fra mobilappen:**
  - Banner på Hjem og øverst i Innstillinger, med steg og fremdrift.
  - Admin starter oppdateringen med passord, rett fra appen.
  - «Gjenopprett» går tilbake til forrige versjon. Dataene beholdes.
  - Automatiske oppdateringer kl. 03:30 og varsel om ny versjon kan slås av og på.
- **Felles Ferdig-, Lukk- og Tilbake-pille** i ark og fullskjermvisninger. Arkene går helt ned til bunnen.
- **Wiggle-redigering:**
  - + og ✓ ligger ikke lenger oppå kortene.
  - Mer redigeres som Hjem, med separate kort og en egen seksjon for skjulte.
  - I Finans → Mer kan du skjule sider.
- **Vær:**
  - To flytende knapper nederst igjen.
  - Lett haptikk når popuper og menyer lukkes.
  - Yr mot Storm vises i fullskjerm, med Yr-logoen uten hvit kant. «Pent» heter nå Storm.
- **Boliger:**
  - Du kan åpne en kvittering som venter på godkjenning.
  - Du kan dele en bolig med andre brukere uten å vite brukernavnet deres.
  - Du kan redigere butikk, beløp og dato på utgifter. Endringene logges i en historikk.
- **Finans-søk** markerer hvor i kvitteringen treffet står, for eksempel «tomat». Bildet zoomes inn på linjen.
- **Chat:** skriveboksen ligger over tastaturet.
- **Tilbake-sveip** fra venstre kant virker på flere sider.
- **Web-innstillinger:**
  - Fargede ikoner og AI-søk (⌘K).
  - Profilkortet åpner Konto.
  - Cloudflare-guiden ligger bak et ?, og en knapp tester tokenet.
  - Profilmenyen har ikoner og kan tilpasses.
  - «Innstillinger» i profilmenyen åpner nå innstillingene, med Ferdig-pillen øverst til høyre.
- **Kalender:** trykk på en dag åpner den dagen.
- **@brukernavn** vises ikke lenger ved profilbildet i toppen.

## [4.22.0] – 19.10.2026 · prompt 29
- **Backup av hele systemet:** Innstillinger → Backup. Bare admin har tilgang.
  - Ta backup nå, med fremdrift.
  - Automatisk backup hver natt, hver 6. time, hver uke eller hver måned. Du velger hvor mange som beholdes.
  - Velg hva som tas med: hele systemet, bare Finans eller egne moduler.
  - Lagres lokalt (`/srv/backup` kan monteres inn). Kan krypteres med AES-256, og nøkkelen vises én gang.
  - Kryptert kopi til Backblaze B2. Google Drive kommer.
  - Gjenoppretting av alt eller enkeltmoduler. Krever passord, og det tas en sikkerhetskopi først.
- **Rask time med AI:** skriv «time hos Nina frisør 14.30 25.09» eller lim inn en melding fra legekontoret.
  - Du ser timen mens du skriver.
  - Den legges i kalenderen i bakgrunnen, med Angre og Vis.
  - Virker uten Ollama og uten Google-kobling (lagres da i Privat på serveren).
  - Web: «✦ Skriv time». Snarveier/Siri på iPhone og Del til appen på Android.
- **Søkefeltet på Hjem og Dashboard:** velg System-AI, Google eller DuckDuckGo. Timer gjenkjennes og legges i kalenderen uansett hvilken du velger. Menyen ligger over kortene.
- **Kalender på web:** fyller hele vinduet. Kan også vises i fullskjerm uten toppmeny, med ✕ og Esc. Valget huskes.
- **Kalender:**
  - Nytt Nå/Neste-kort i Papir-stil, med fremdriftslinje.
  - Ukenummer i Måned og i minikalenderen.
- **Bakgrunnsvelgeren** («Planeter ▾») vises også øverst i Innstillinger.

## [4.21.0] – 19.10.2026 · prompt 28 og oppdatering fra appen
- **Oppdater fra appen eller nettsiden.** Finnes under Innstillinger → System → Oppdatering, bare for admin.
  - Siden viser installert og nyeste versjon og hva som er nytt. Du oppdaterer med passord, og det tas backup av databasen først.
  - En egen updater-container laster ned, bygger og starter på nytt. Den gamle versjonen fortsetter å kjøre hvis bygget feiler.
  - Kjør `update.sh` fra Proxmox én gang til for å installere updateren.
  - iPhone og Android viser status og åpner oppdateringen i nettleseren.
- **Dokumentasjonsside** (MkDocs Material) med Oppsett, Bruk, Utvikling og Feilsøking. Den publiseres på GitHub Pages når Pages er slått på i repoet.
- **Nye væranimasjoner i Apple-stil:**
  - sola følger soloppgang og solnedgang
  - skyer i dybdelag, og regn med dråper på glasset
  - lyn med forgreininger, og snø med nærflak
  - grå tåke som ikke gjør bakgrunnen hvit, og stjerneskudd om natten
- **Vær:**
  - stedssøket finner også mindre og utenlandske steder via OpenStreetMap, for eksempel Strømstad
  - kart og steder ligger i en bunnlinje
- **Abonnement fra skjermbilde virker:**
  - HEIC og store skjermbilder gjøres om til JPEG, og en bildemodell velges automatisk
  - lengre tidsgrense
  - tydelige feilkort: Prøv igjen, Installer qwen2.5vl og Skriv inn selv. «Les med Gemini» vises bare når en Gemini-nøkkel er lagt inn, og bildet sendes først når du trykker.
- **Nytt «Legg til abonnement»-ark** med én grep-strek, Papir-farger og forklaring på hvert valg.
- **Mer:**
  - hold inne for å flytte og skjule moduler. Rekkefølgen lagres per konto.
  - ny lenke til Subscription OS, og ingen skann-knapp
- **Redigering som på iOS-hjemskjermen:**
  - kortene vugger
  - ＋/✓-piller som ikke kuttes, minus øverst til venstre, og dra for å flytte
  - «✎ Rediger widget» midt på Ruter-kortet
  - gjelder Hjem, Finans → Mer, Mat og Sporing
- **Ruter-kortet på Hjem:**
  - ingen «Velg stopp» på kortet; stoppene velges via Rediger widget
  - én flat liste, og «nå» når bussen går nå
  - avganger åpnes og lukkes jevnt
- **Chat:**
  - teksten om lokal kjøring er fjernet
  - trykk i chatten skjuler tastaturet
  - nytt «Legg ved»-ark med Kamera, Bilder, Filer og Kunnskapsbase
- **Fargefeil på Kontoer og brukere** er rettet. Mørk-tema-fargen brukes ikke lenger i lyst tema.
- **Søk:** litt luft mellom tastaturet og fanelinjen.

## [4.20.0] – 19.10.2026 · prompt 27
- **Kalenderen viser timene igjen.** Skolekalendere bruker samme ID på mange hendelser. Det gamle iCal-biblioteket beholdt bare den siste, ofte eksamen om to måneder. Serveren har nå sin egen iCal-leser:
  - alle hendelser beholdes
  - gjentakelser utvides i norsk tid, med unntaksdatoer, ekstra datoer, flyttede og avlyste timer, og Windows- og Outlook-tidssoner
- **Kalender v2:**
  - I appene åpnes den i fullskjerm med egen fanelinje: Dag · 3 dager · Uke · Måned · Liste.
  - NESTE/NÅ-stripe øverst.
  - Rutenett for 00–24 med nålinje, og trykk på tom plass for å lage ny hendelse.
  - Søk, kalenderfilter og sveip. På web finnes hurtigtaster.
  - Lag, rediger og slett hendelser i Google Kalender (Privat og Familie), og kopier en skolehendelse til Privat.
  - Widgetene nederst på siden er fjernet.
- **Chat (ny):** egen side i appene og på web, med Ollama lokalt og Gemini/Groq i sky. Kan bruke Open WebUI som motor.
  - Historikk, mapper og festing per bruker.
  - Modellvelger LOKAL/SKY, persona og samtaleinnstillinger.
  - Strømming med Stopp, Rediger, Nytt svar og Les høyt.
  - Vedlegg, nettsøk, «Mine data», tale, og temaene Papir og Nøytral.
  - Spør før data sendes til en sky-modell.
  - ✦ AI i Google-søket på Hjem og på Dashboard.
- **Finans-søkeforslag:** treff mens du skriver, som hos Google, for eksempel «bloms» → Blomsterlandet. Tåler skrivefeil.
- **✕ til venstre i alle søkefelt.** Tømmer feltet uten at tastaturet lukkes.
- **Logo-oppslag uten AI-gjetting:**
  - Rekkefølge: eget bibliotek, så Brønnøysundregistrene, så Gemini (bare butikknavnet), så nettstedets egne ikoner, så utklipp fra kvitteringen.
  - Ny gruppe «Personvern og logoer» med AI-logg over hva som er sendt.
  - «Velg logo» når ingen logo finnes.
- **Nyhetsleser:** bilde ved hver sak. Saken åpnes i appen med ✦ AI-sammendrag og hovedpunkter.
- **Ruter på Hjem:** velg opptil 3 stopp og 1–4 avganger per stopp. Nye Ruter-widgets for iPhone (også låseskjerm), Android og Samsung.
- **Nytt abonnement fra skjermbilde:** Ollama leser tjeneste, plan, pris og trekkdato lokalt.
- **Web-dashboardet på norsk eller engelsk:** velges i oppstarten eller i profilmenyen.
- **Planet-bakgrunnen** vises mindre, slik at hele kloden synes.

## [4.19.0] – 18.10.2026 · prompt 26
- **Kalender (ny):** skoletimeplanen på web og i appene, under Mer → Kalender.
  - Nå-kort med time, rom og lærer, minutter igjen og fremdriftslinje.
  - «Prøver og frister» med nedtelling.
  - Visningene Uke, Måned og Agenda, med filter, detaljkort, påminnelse og MazeMap-lenke.
  - Data fra skolens iCal og Canvas, i tillegg til Bursdager og Google Kalender. Gjentakende timer, flyttede timer og planleggingsdager håndteres. En prøve erstatter timen den overlapper.
  - Hold inne et kort for å flytte (▲ ▼) eller skjule (−) det.
  - Widgets i tre størrelser på iPhone, Android (Material You) og Samsung (One UI). De oppdateres når hver time starter og slutter. Det finnes også en Kalender-widget på Hjem.
- **Innstillinger → Kalendere:** Google Kalender, Home Assistant, skole-iCal og Canvas er samlet her. Bursdager-siden har en lenke hit.
- **Integrasjoner i appene som på web:**
  - Listen er gruppert, og hver integrasjon har farget merke, navn, beskrivelse og status.
  - Hver integrasjon har en egen side med oppsett, «Slik gjør du», Test og Fjern.
- **Sporing:** velg tjenesten selv: Auto, Posten, Bring, PostNord, DHL, Helthjem, UPS, Budbee, Instabox eller ParcelsApp. Valget gjøres for nye pakker, eller med hold inne → «Spor via». E-post endrer ikke valget.
- **Finans-fanelinjen:** hold inne for å endre navn, ikon og rekkefølge, eller legge til og fjerne faner. Det fungerer som på Hjem.
- **Trykk på aktiv fane** går til fanens rot, for eksempel fra Bursdager tilbake til Mer. Et nytt trykk scroller til toppen.

## [4.18.0] – 18.10.2026 · alt individuelt per bruker
- **Hver bruker har sine egne data, også andre admins.** Bare Boliger deles, og bare med dem du inviterer.
  - **FinansHub:** eget regnskap for hver bruker. Gjelder kontoer, transaksjoner, kvitteringer, budsjett, faste utgifter, abonnementer, Finn, AI-søk og -logg, e-postimport, Trading 212, innstillinger og backup av egne data.
  - **Egne integrasjoner:** Plex/Jellyfin, Sonarr/Radarr, kalender, Trading 212, e-post (IMAP), Mybring/PostNord/ParcelsApp og Finn. Integrasjoner viser «Dine integrasjoner» og «Server (administrator)».
  - **Sporing, Mat og Hjem** er per bruker. Varsler og sanntid går bare til den som eier dataene.
  - **Serveroppsett** kan bare admin endre: AI-motorer, nøkler, Home Assistant, Cloudflare/Domener, Entur, kart og SMB-backup. Andre ser «Settes opp av administrator». Alle kan likevel bruke AI-motorene.
  - **Eksisterende data** tilhører eieren av serveren. Ingenting er slettet. Andre brukere starter med tomt regnskap.
- **PostNord uten nøkkel:** sporingslenke til postnord.no/pakkesporing, og status hentes fra PostNords offentlige sporing. Det er ikke et offisielt API. Reserven er ParcelsApp.
- **AI-tidsgrense på serveren:** serverdelen av 30 s-rettelsen er nå med. Ollama-svaret strømmer inn mens det skrives, og AI-søk kjøres som jobb.
- **Ta backup før du oppdaterer serveren.** Databasen bygges om for per-bruker-data.

## [4.17.0] – 18.10.2026 · prompt 25
- **AI-søket stopper ikke lenger etter 30 s.** Søket venter så lenge tidsgrensen du har satt for motoren, også i Android-appen, iOS-appen og på serveren. Har du satt Ollama til 60 s, venter søket opptil 60 s.
  - Ollama strømmer svaret og holder modellen lastet i 10 minutter, så den ikke må lastes på nytt mellom hvert søk.
  - Lange søk kjøres som jobb, med «✦ Ollama tenker … 34 s av 60 s», fremdriftslinje og Avbryt.
  - Svarer ikke motoren i tide, står det hvilken motor og hvilken grense, for eksempel «Ollama svarte ikke innen 60 s», og søket går videre til neste motor.
- **Galaxy Fold og iPad:**
  - Ikonene i sidelinjen vises som ikoner igjen, ikke som teksten «cre», «for» og «squ».
  - Sidelinjen har samme farge som fanelinjen på telefonen.
  - En rød Hjem-knapp ligger øverst når du ikke er på Hjem.
  - Værsiden bruker to kolonner, med værkart rett på siden og detaljark i et sidepanel.
- **Fanelinje-stil:** velg mellom «Tekst», «Bare ikoner» og «Ikoner + navn på valgt», under Innstillinger eller «Rediger fanelinjen», med forhåndsvisning.
- **Mer** har ikoner ved hver rad.
- **«Ta meg dit →»** etter AI-søk i Innstillinger åpner riktig side og markerer innstillingen.
- **Innlogging og oppsett på web** i Papir-design: tofaktor, og oppsett i fire steg.
- **Apple Health på iOS:** viser hvorfor appen ikke får spørre om tilgang. Vanligste grunn er at sideloading-verktøyet har fjernet HealthKit fra profilen.
- **Google Kalender:**
  - «Test tilkobling» virker på web.
  - Etter innlogging via en offentlig adresse kommer du tilbake til adressen du startet fra.

## [4.16.0] – 18.10.2026 · prompt 24
- **Bursdager (ny):** finnes på web, i appene og i PWA.
  - Viser neste bursdag, søk, en liste per måned med alder og dager igjen, og legg til, rediger og slett.
  - Kobles til Google Kalender (innlogging, egen kalender, bursdager fra kontakter) og Home Assistant (import og synk begge veier).
  - Påminnelse kl. 09:00.
  - Widgets: på Hjem, på iOS (liten, medium og låseskjerm) og på Android (Material You).
- **Samsung-widgets:** egne widgets for Samsung-telefoner i samme størrelse som Samsungs Vær-widget (134 × 155 dp, radius 20). Gjelder Skann, Huskeliste, Bursdager, Sporing, Avganger og Saldo.
- **Lik layout på iOS og Android:** Ruter-visningen og Mer-menyen er bygd likt etter designet.
  - Ruter har ingen fanelinje eller logo.
  - Fanelinje-ikonene har riktig størrelse og høyde.
- **Familie:**
  - Én person vises én gang, selv med flere telefoner («· 2 enheter»). Du velger selv hvilken enhet posisjonen skal komme fra.
  - Helsedata telles ikke dobbelt.
  - iPhone og iPad bruker Apple Maps igjen.
- **Profiler** under Innstillinger → Profil: Standard, Finans + Boliger og Boliger-profil.
  - «Finans + Boliger» åpner rett i Boliger, og Hjem ligger under Mer.
  - Boliger viser domene-statistikk øverst.
- **Boliger:**
  - Toppbildet følger valgt bolig, og Strømstad-bildet følger med som valg.
  - Hold inne på en bolig for å redigere navn, adresse, budsjett, farge og bakgrunn.
- **Innstillinger:**
  - Søk og ✦ AI-søk.
  - Alle integrasjoner er samlet under Integrasjoner, med status, redigering og test. Hemmelige verdier lagres kryptert på serveren.
- **App-ikon og app-navn kan byttes på Android** (activity-alias). Navnet vises også inne i appen.
- **Pakker-widgeten vises alltid på Hjem.** Nye widgets legges til uten å fjerne noe.
- **Nyhetsleser:** ikonene vises med en gang.

## [4.15.0] – 18.10.2026 · prompt 23
- **Sveip tilbake viser forrige side:** når du sveiper fra venstre kant, ligger forrige side bak med parallakse og slør. Den er aldri svart. Android bruker Predictive Back, og PWA har samme gest.
- **Scrollposisjonen huskes:** går du inn i en underside og tilbake, havner du der du var. Nye undersider åpner øverst.
- **«Mer» følger modulen:** på Aksjer, Kvitteringer og de andre Finans-undersidene åpner «Mer» Finans → Mer.
- **Kvitteringer i Papir:**
  - «Ta bilde av kvittering» bruker dokumentskanneren på iOS. «Bilder» og «Filer» ligger rett under.
  - KØ viser status, for eksempel «Gemini svarte ikke innen 20 s · prøver Groq».
  - Under «Til gjennomgang» kan du redigere, godkjenne, analysere på nytt og slette.
  - «Bokført» har ↺ for å angre.
- **Aksjer:** nøyaktig kopi av designet, uten skann-knapp.
- **Abonnementer:**
  - Nøyaktig kopi av designet: første kort ligger opp i toppbildet, og tittelen står ikke lenger to ganger.
  - Hold inne og dra for å endre rekkefølgen på kortene.
  - «Endre abonnement» har fått Papir-farger.
- **Finn-annonsen åpnes i appen og på web:**
  - Viser bildekarusell, pris, Fiks ferdig, «Om annonsen», beskrivelse, e-poster fra Proton og meldinger.
  - Annonsen og bildene lagres lokalt, så de kan vises selv om annonsen er fjernet fra Finn.
- **Ikoner på fanene i Nyhetsleser:** la AI velge, eller søk i over 200 åpne ikonbiblioteker via Iconify. Ikonene caches på serveren.
- **Tidsgrenser for AI:** egen grense per motor (Gemini 20 s, Groq 15 s, Roboflow 15 s, Ollama 45 s), 0–3 nye forsøk, og valget om å prøve neste motor, bruke lokal OCR eller legge kvitteringen i kø.
- **Innstillinger → App → Integrasjoner:** Home Assistant med tilkobling og synk av Huskeliste.

## [4.14.0] – 18.10.2026 · prompt 22
- **Familie har fått nytt design**, likt på iOS, Android og web:
  - Fanelinje nederst med Kart · Soner · Helse · Mer, uten skann-knapp. Verktøyraden ligger over kartet.
  - Kartet bruker Kartverket topo. Hver sone har ikon og farge, og personene vises med profilbilde, fart og spor.
  - Soner kan nå få ett av 13 ikoner og en hvilken som helst farge.
  - Du kan sette et eget bilde på hver person. Bildet er bare synlig for deg.
- **Ny værside**:
  - Egen systemfont på værsiden.
  - Kartknapp nede til venstre åpner Windy med nedbør, temperatur, vind og skyer.
  - ☰ nede til høyre åpner Steder. Hold inne og dra for å endre rekkefølgen, og sveip mot høyre for å slette.
  - Animert bakgrunn etter været, med stjerner, dempet sol, skyer, regn, snø, tåke og lyn.
  - Kortet «Yr og Pent» sammenligner Yr med Pent (StormGeo-modell). Pent vises i oransje i timeraden.
  - Alle kort har detaljark med 7-dagers velger og graf: UV, føles som, nedbør, sikt, luftfuktighet, lufttrykk, vind, sol og måne.
- **Lys hovedbok er standardtema** i FinansHub for nye brukere og enheter. Det gamle designet heter nå «Nåværende (FinansHub v2)» under Utseende. Brukere som har valgt tema selv, beholder valget.
- **Huskeliste:**
  - «Ny oppgave …» ligger fast over fanelinjen, og knappen er nå «+».
  - Valgte chips er fylt.
  - Synk med Home Assistant To-do går begge veier, både lister og oppgaver. Bare admin kan koble listene.
- **Sporing:**
  - Status hentes fra Mybring og PostNord, med ParcelsApp som reserve. Den sjekkes straks pakken er funnet og deretter jevnlig.
  - Pakker som allerede er levert, går rett til Arkiv.
  - Siste hendelse, tidslinje og feilmelding vises.
  - Logoene til fraktselskapene er kontrollert manuelt. Posten får ikke lenger feil logo.
  - Legg inn Mybring- og PostNord-nøkler under Integrasjoner → Sporing.
- **Google-«G»** i søket bruker de offisielle banene.

## [4.13.0] – 18.10.2026 · brukerskille og prompt 21
- **Android krasjet ved oppstart:** appen krasjet hver gang den ble åpnet, sannsynligvis siden 4.11.0. Oppstartskoden brukte deler av appen som ikke var klare ennå. Dette er rettet.
- **Brukerskille:** hver bruker ser bare sine egne data. Unntakene er det som deles i FinansHub (Boliger og Delte mapper) og det du selv velger å dele.
  - **Admin-data:** Trading 212, skolekalenderen, Plex/Jellyfin og Integrasjoner vises bare for admin. Vanlige brukere ser ikke adresser, nøkler eller URL-er.
  - **Huskeliste:** hver liste har en eier. Eieren kan dele listen med utvalgte personer («Del liste»), og den du deler med kan forlate listen. Sanntidsoppdateringer går bare til dem som har tilgang.
  - **Familie:** deling er av som standard. Alle må slå på deling av posisjon på nytt etter oppdateringen.
    - Du ser bare dem som deler med deg.
    - Helse vises aldri når delingen er av.
    - Soner er dine egne til du slår på «Del med familien», og bare eieren kan endre dem.
  - **Boliger:** kvitteringer en bruker laster opp til en bolig, vises ikke for admin hvis admin ikke er medlem av boligen. Bare admin kan endre bolig-kategorier.
  - **Filer:** en fil kan bare hentes av den som eier den, og av admin.
  - **Brukerliste:** vanlige brukere ser bare navn og bilde av andre, ikke brukernavn eller rolle.
  - **Web og PWA:** ved utlogging og bytte av bruker tømmes cachene. Opplastingskøen for kvitteringer er nå per bruker.
  - **iOS og Android:**
    - Widgetene, opplastingskøen og innstillingene for familie og helse lagres per konto.
    - Posisjon og helse sendes bare for kontoen som har slått på deling.
- **Bakgrunner med ekte foto** (prompt 21): Oslo, Vær nå og Planeter er fotografier fra Wikimedia Commons og NASA, ikke tegninger. Planeter viser nå Jorda, Månen, Jupiter, Mars og Saturn. Fotoene følger med i serveren, og kildene er kreditert.
- **Kart:** Kartverket topo er standard. CARTO viste «API KEY REQUIRED».
- **Familie i appene:** fanelinjen nederst viser Kart, Soner, Helse og Mer.
- **Avganger:** trykk på en avgang for å se holdeplassene på turen, med plattform, forsinkelse og «Åpne i Ruter ›».
- **Pakker:** pakkekortet viser butikkens logo med et lite merke for fraktselskapet. Tittelen er varen eller butikken, ikke sporingsnummeret, og antallet vises som «+N pakker ›».
- **Hjem-widgets:** hold inne for å flytte dem. Siden åpnes ikke lenger ved et langt trykk, og et trykk mens du redigerer gjør ingenting. Finans-flisene kan dras på samme måte, og redigeringslinjen er en hvit pille.
- **Kvitteringer:** streken over køen er borte.
- **Finans-flisene:** fargene er justert.
- **Logoer:** flere alias, blant annet Tv2, Squarespace og «Claue». Admin kan velge domene for en logo selv.

## [4.12.0] – 18.10.2026 · prompt 20
- **Logobibliotek:** 368 norske butikker, kjeder og tjenester, sortert i 15 kategorier, følger med i serveren. 343 av dem har ferdig nedlastet logo, så logoene vises uten oppslag på nett.
  - Banktekster som `VIPPS*KIWI 123`, `KLARNA*KOMPLETT.NO`, `IZ *RUTER` og `ELKJOP STORO` gjenkjennes.
  - Coop Extra, Coop Obs, Coop Prix og Coop Mega har hver sin farge.
  - Logoene oppdateres hver måned med workflowen «Logoer».
  - Nye endepunkter: `/finans/api/logos/registry`, `/finans/api/logos/file/:id` og `/finans/api/logos/match`.
- **Kartet virker igjen:**
  - Kartflisene går gjennom serveren (`/tiles/...`) med cache i 30 dager. Det gamle oppsettet ga «403 Access blocked» fra OpenStreetMap på web.
  - Kartet bruker CARTO i lyst og mørkt tema og en lys sepiavariant i Papir. Kartverket topo er også valgbart.
  - MapTiler og Stadia kan legges inn under Integrasjoner → Kart.
- **Android:** kartet krasjet ikke lenger når Kart eller Familie åpnes.
  - Feil i kartvisningen, i bakgrunnstjenesten for posisjon og ved Health Connect-kall på hovedtråden ga krasj. Alle tre er rettet.
  - Hvis kartet likevel feiler, vises «Kartet kunne ikke lastes» med «Prøv igjen».
- **Helse og posisjon:**
  - Ny meny under Innstillinger → App, med hovedbryter, «Be om tilgang», bryter per datatype og valg for posisjonsdeling.
  - Onboardingen spør om Apple Health (iOS) eller Health Connect (Android). Etter det står appen under Helse → Apper.
  - Når hovedbryteren slås av, slettes helsedataene dine på serveren.
- **Posisjonskortet på Hjem** har nytt design på web, i PWA, på iOS og på Android:
  - «Du» står først og bare én gang.
  - Hver person har egen farge, to bokstaver og en statusprikk.
  - Kortet viser sonen, «Går · Bislett», strøket (via Nominatim) eller «Sist sett 14:32». Aldri «Ukjent sted».
- **Finans-flisene** har hver sin farge. Hold inne for å endre rekkefølge. Rekkefølgen synkes mellom enhetene.
- **Andre endringer:**
  - Papir-lasteskjerm når Økonomi åpnes fra Hjem på web.
  - Ikonene i bunnmenyen er sentrert mot teksten.
  - Google-«G» i søkefeltet.
  - «+ Stopp» i Ruter er lesbar over bildet.

## [4.11.0] – 18.10.2026 · prompt 18–19
- **Dynamiske bakgrunner (prompt 19), på web og i appene.** Velg i Innstillinger → Utseende → Bakgrunn:
  - **Vær:** bakgrunnen følger været der du er, med Oslo som reserve. Værdata kommer fra MET, med egen variant for dag og natt og diskret regn og snø.
  - **Planeter:** NASA-bilder av Jorda, Månen, Jupiter og Mars. Velg én, eller bytt automatisk daglig eller hver time.
  - **Oslo:** luftfoto fra Unsplash eller Pexels med kreditering av fotografen, eller egne bilder som admin laster opp. Getty krever kjøpt lisens og brukes ikke.
  - **Eget bilde** eller **Ingen**.
  - Forhåndsvisning av hver type, uskarphet 0–20 px, mørklegging 0–60 % og bryter for animasjon. I appene finnes også «Kun på Wi-Fi».
  - Teksten blir mørk eller lys etter bildet. I Papir dempes bildet og får papirtekstur.
  - Bildene caches og skaleres til skjermen som WebP. Valgene synkes mellom web og app.
  - Partiklene slås av ved «Reduser bevegelse», Low Power Mode eller batterisparing.
  - Nøkler for Unsplash og Pexels legges inn under Integrasjoner → Bakgrunner. Nytt API: `GET /api/background`, `/api/background/previews` og `/api/background/oslo`.
- **Prompt 18:**
  - Riktige farger i lyst tema på Backup og Kontoer.
  - Logoer for butikker, fraktselskaper og abonnementer.
  - Papir-design på Kvitteringer, Legg til abonnement og Innstillinger.
  - Ikoner ved hvert punkt i Finans-innstillingene.
- **Opplastingskø for kvitteringer:** kvitteringer som ikke kommer fram fordi du mangler nett, legges i «Venter på opplasting» og sendes automatisk når nettet er tilbake.
- **Brukernavn kan endres** i Innstillinger → Konto. Admin kan for eksempel bytte fra «benjamin» til «sebastian». Passord, data og app-tokener beholdes.
- **iOS:** logo-visningen er delt opp, så den bygger på Xcode 16.

## [4.10.3] – 18.10.2026
- **Ollama-modeller i Innstillinger → AI og tolkning.** Modellene hentes fra Ollama (`/api/tags`), og du kan velge egne modeller til tre oppgaver:
  - kvitteringer, som krever en modell som leser bilder
  - tekst: AI-søk, sammendrag og kategorier
  - søk med vektorer (embeddings)
- **Anbefalte modeller for Mac mini M4 med 16 GB:**
  - qwen2.5vl:7b, gemma3:12b, qwen3:8b og nomic-embed-text, med flere i listen.
  - **«Installer»** laster ned modellen i Ollama med fremdriftslinje.
  - Modeller som er for store for 16 GB, merkes.
- **Andre modeller:** du kan installere en hvilken som helst modell fra ollama.com/library ved navn, og slette installerte modeller.

## [4.10.2] – 18.10.2026
- **Flere Gemini-nøkler som reserve.** I FinansHub → Innstillinger → AI og tolkning legger du inn reservenøkler i rekkefølge.
  - Når en nøkkel svarer at kvoten er brukt opp (429), eller at den er ugyldig, brukes neste nøkkel med en gang.
  - Nøkkelen som er brukt opp, hviler til kvoten nullstilles: 1 minutt for minuttkvote, neste døgnskifte hos Google for dagskvote, og første dag i neste måned for månedskvote eller fakturering.
  - Hver nøkkel viser status (Aktiv, eller «Brukt opp til …»), og har knappene Test, Prøv igjen, ▲ (flytt opp) og Fjern. Bare de fire siste tegnene vises.
  - Gjelder all bruk av Gemini: kvitteringer, AI-søk, embeddings, Mat og sammendrag.

## [4.10.1] – 18.10.2026
- **Lokal OCR leser butikk og dato bedre:**
  - Kjente kjeder (REMA 1000, KIWI, Coop, MENY, Circle K, Elkjøp og mange flere) gjenkjennes hvor som helst på kvitteringen.
  - Ellers brukes linja over adressen, og gateadressen hoppes over. Navnet slås opp i Enhetsregisteret ut fra org.nr.
  - Datoen leses med vanlige OCR-feil (O/0, l/1) og med månedsnavn som «18. okt». Datoer som «best før», garanti og retur ignoreres.
  - Datoer fram i tid eller eldre enn fem år avvises.
- **Lokal OCR på tidligere kvitteringer:**
  - Hver kvittering har knappen «Les med lokal OCR», som viser resultatet side om side med det forrige før du velger.
  - Køen har «Les N som AI ikke klarte, med lokal OCR», som leser alle med feil eller manglende butikk eller beløp.
  - Finnes på web og i PWA-en (`POST /finans/api/receipts/:id/reanalyze {engine:'tesseract'}` og `POST /finans/api/receipts/ocr`).

## [4.10.0] – 18.10.2026 · prompt 16–17
- **Papir på alle skjermer i appene.** Innstillinger er gruppert som i designet: profil, Konto, Finans, appnavn og App, med Logg ut nederst.
- **Navn og ikon på appen:** velg et eget navn, for eksempel «Torskenes Verden», og et av tre nye ikoner (Hus, Monogram eller Fire rom).
  - iPhone: standard, mørk og tonet variant.
  - Android: Material You-ikon med monokromt lag.
  - Web: favicon og ikon på hjemskjermen.
- **Huskeliste (ny):** lister, forfall og hvem som skal gjøre hva. Lista deles i familien, oppdateres i sanntid og har widgets på iOS og Android.
- **Sanntid** via WebSocket for huskeliste, sporing og familie.
- **Familie:** fanene Kart, Soner og Helse, personkort med enhet og veibeskrivelse, og «Spill av lyd». Sonene sjekkes på telefonen.
- **Sporing:**
  - Velg flere og arkiver eller slett dem.
  - Ny fane Arkiv.
  - Ekte logoer i riktig størrelse.
  - ParcelsApp som reserve, med 3 oppslag i måneden. Oppslagene brukes bare når du selv ber om status.
- **Varsler samlet i Innstillinger:** stille timer, fem lyder eller din egen, volum, grupper og «Test varsel».
- **Vær:** «Yr mot Storm» sammenligner Yr med ECMWF i en graf og en 7-dagerstabell.
- **AI:**
  - AI-søket viser tydelig hvorfor det feiler.
  - Logg over alle AI-kall.
  - «Hvem gjør hva» lar deg velge motor per oppgave, med reserve.
  - Roboflow kan beskjære kvitteringer.
  - Strekkoder leses på serveren med zbar.
- **Lokal OCR-reserve (Tesseract):** kvitteringer leses uten AI når AI feiler. Kan slås av og på. Docker-imaget blir større.
- **Boliger:** nytt design på web med budsjett, farge, utgifter til gjennomgang med godkjenning, historikk og tilgang. Skann rett inn i en bolig fra mobilen.
- **Skanneknappen:** trykk åpner kameraet. Hold inne gir valg mellom Kvittering, Oppskrift, Bilder og Fil.
- **Mobil:** dra ned for å oppdatere, og innholdet scroller bak den røde +-knappen.
- **Homelab web:**
  - Kortene flytter seg først når du holder inne i 280 ms, så du kan markere, kopiere og lime inn tekst.
  - Menyer og nedtrekkslister lukker seg ikke lenger med en gang.
  - Søk i innstillinger tar imot skriving.
- **Nøkler i Integrasjoner lagres kryptert.**

### Gjenstår
- **Varsler for en bolig:** valget lagres, men ingen varsler bruker det ennå.
- **iOS:** godkjenning og budsjett i Boliger er ikke tatt i bruk, og strekkoder leses fortsatt med VisionKit.
- **Android:** sonene sjekkes av appen selv, ikke av Android sin innebygde sonevakt (geofencing).
- **Oslo-bilder fra Getty Images** kan ikke brukes uten lisens.

## [4.9.0] – 18.10.2026 · prompt 16
- **AI virker igjen.** Fire feil er rettet:
  - Standardmodellen var en Gemini-modell som er gått ut (`gemini-2.5-flash`). Nå brukes den nyeste flash-modellen, med automatisk bytte hvis en modell forsvinner.
  - AI-søket gikk ut på tid fordi den nye modellen tenker før den svarer.
  - Kallene ventet lenge når Ollama ikke svarte.
  - Feilene ble skjult. Nå vises den egentlige årsaken.
- **Nye AI-leverandører:** Groq (tekst og bilder) og en Roboflow-nøkkel, begge med testknapp.
- **Familie og kart (ny modul)** på web, PWA, iOS og Android:
  - Posisjon i sanntid med spor, fart og sensorer (batteri, lading, aktivitet og nøyaktighet).
  - Soner med varsel når noen kommer eller går, per person.
  - Personvern: pause, av, eller omtrentlig posisjon. Serveren håndhever valget.
  - Helse fra Apple Health og Health Connect. Bare det du velger deles.
- **Avganger:** egen side med flere avganger, plattform, sanntid og avvik. Du kan søke opp stopp i Entur og holde inne for å endre rekkefølge eller fjerne stopp.
- **Vær:** data fra MET (yr.no), og du kan søke opp, legge til og fjerne steder.
- **Papir på mobil:**
  - Innstillinger i Papir, med profil, bakgrunnsvelger og ikonfarger.
  - Redigerbar fanelinje: navn, ikon, rekkefølge, fjerne og legge til.
  - Sider åpner alltid øverst, og søkefeltet har Google-ikon.
  - Finans viser profilbilde og @brukernavn i stedet for fullt navn.
  - Aksjer og Boliger har fått fulle mobilsider.
  - Abonnementer har Hjem, Innsikt og Historikk i fanelinja.
- **Boliger på web:** ny meny med faner, kommende forfall, prosjekter med budsjett og dra-og-slipp av kvitteringer.

### Gjenstår
- **HealthKit ved sideloading:** jeg vet ikke om det godtas med gratis Apple-ID. Feiler installasjonen, fjern HealthKit-entitlementen i Sideloadly («Remove entitlements»).
- **Kart på iOS:** iOS bruker Apple Maps, ikke OpenStreetMap.
- **Undersider i Innstillinger:** de avanserte undersidene i iOS- og Android-appen har ikke fått Papir-layout.
- **Automatisk fjerde fane:** valget lagres som Domener på serveren og blir derfor ikke synket mellom enheter.

## [4.8.0] – 18.10.2026 · prompt 15
- **Tilpass hver side (Papir):** hold inne et kort, så vugger det dempet. Hvert kort får ▲, ▼ og − (skjul), og «Ferdig» står øverst. Det gjelder Hjem, Finans, Mat og Sporing, og valgene lagres per side og bruker.
- **Fanelinja:**
  - Flytende skanneknapp med Søk-fane. Du kan velge «I linjen» i stedet.
  - På Sporing blir knappen «Ny sending».
  - Fjerde fane er Domener, eller Sporing automatisk når pakker er på vei.
  - Finans-fanelinja kan tilpasses (opptil 4 faner + Mer).
- **Fold og iPad:** fanelinja blir en skinne til venstre, med bildet bak. Hjem får to kolonner, og Finn får flere kort i bredden.
- **Værapp i appene:** trykk på temperaturen. Du får timer, 7 dager, vind, måne, sol, UV og flere fliser, og et «Forhold»-ark med grafer. Dataene kommer fra Open-Meteo via serveren (`/api/weather/full`).
- **Finans:**
  - Banner for kvitteringer til gjennomgang.
  - 15 siste transaksjoner.
  - Detaljside med kvitteringen som papirlapp, endring av kategori og bankutskrift.
  - Søk med ✦ AI og Mer som rutenett.
  - Subscription OS på mobil.
  - Finn får en rad for «På vei».
- **Domener på mobil:** nytt toppkort med domenekort og perioder, og ett kort per domene i stedet for tabell. Tilbake går alltid til Hjem.
- **Hilsen etter tid på døgnet overalt** (God morgen / formiddag / ettermiddag / kveld / natt), på to linjer som krymper i stedet for å brytes.
- **Samsung-widgets:** navnet står under widgeten, og du kan slå det av og på under «Rediger widget».

### Gjenstår
- **Strekkodeskanning i «Ny sending»:**
  - iOS: virker med VisionKit.
  - Android: ikke bygget.
  - PWA: bare i nettlesere med BarcodeDetector.
- **PWA:** headerbildet scroller bort i stedet for at innholdet klippes under det. Rekkefølgen i Sporing er nullstilt én gang.
- **iOS:** arkene for å redigere abonnementer har fortsatt mørk stil.

## [4.7.1] – 18.10.2026
- **iOS Papir:** fanelinja står nå nederst, 12 pt over safe area i stedet for å flyte høyt over bunnen. Fotovinduet går helt opp under statuslinja, og innholdet i det tilpasser seg høyden på statuslinja.

## [4.7.0] – 18.10.2026 · prompt 14
- **Papir på mobil (PWA, iOS, Android):**
  - Hjem-fanen vises bare på Hjem. Finans har egen fanelinje (Oversikt, Liste, Finn, Mer, +), og Domener har sin (Oversikt, Publikum, Ytelse, Infra).
  - +-knappen: trykk for valg, hold inne for opplasting.
  - Finn som rutenett med bilder, netto i år, filtre og redigering av handler.
  - Sporing med faner, varsler og kilder, og omorganisering med langt trykk.
  - Fanelinja er senket og jevnt fordelt, og bakgrunnsvelgeren er egen.
  - Papir-innlogging med onboarding i 3 steg, og rettede farger i mørk Papir.
- **Bakgrunner** lagres på serveren (`/api/bg`) i stedet for å hente bildene fra Wikimedia. Oslo og Vær nå er illustrasjoner. Planeter er dagens NASA-bilde når serveren har nett.
- **Transportørlogoer** (PostNord, Posten, Bring, DHL, Helthjem, UPS, GLS, Instabox, Budbee) og **Ruter-farger** per linje.
- **Homelab Papir Web fullført:**
  - Flytende layout, egen bakgrunnsvelger og profilmeny.
  - Alle sider i avisstil, Rom med Starlink-kart og NASA-gallerier, og Domener med all statistikken.
  - Økonomi åpner FinansHub direkte.
- **FinansHub web:**
  - Finn-handler i nytt design (2a), og ny detaljvisning med lesbare overskrifter.
  - Innholdet starter ved sidemenyen, og Import er fjernet fra sidemenyen.
  - AI-knappen har fått riktig form.
  - Abonnementer kan redigeres og legges til med fakturadag og -måned, og med logo fra opplasting eller ✦ AI.
- **Nye installasjoner** får Papir som standard på web og mobil. Eksisterende valg beholdes.

### Gjenstår
- **iOS:** Domener i Papir bruker fortsatt den mørke klassiske visningen, og transportørlogoene vises som initialer.
- **Testing:** bevegelsene (hold inne og langt trykk) er bare testet i nettleseren, ikke på en telefon.

## [4.6.1] – 18.10.2026
- **Android-oppdatering uten å avinstallere:** APK-en signeres nå med en fast nøkkel (i stedet for en ny debug-nøkkel for hvert bygg), så nye versjoner installeres rett over den forrige. Fra 4.6.0 eller eldre må du avinstallere én siste gang.

## [4.6.0] – 18.10.2026 · prompt 13
- **FinansHub-temaer:** velg Nåværende (v2), Lys hovedbok, Mørk hovedbok eller Glød under Innstillinger → Utseende, og sidemenyen kan kollapses til bare ikoner. Valget lagres per bruker.
- **Homelab «Vindu og papir»:** nytt valgfritt tema med fotovindu (Oslo, Vær nå, Planeter, eget bilde), papir og avisspalter på dashbord, innlogging, innstillinger og Rom.
- **Nyhetsleser (RSS/Atom):** NRK, VG, E24, Aftenposten og Tek.no som standard, egne kilder, kategorifaner, ✦ AI-sammendrag og ✦ AI-kategorisering. Åpnes fra «SISTE NYTT ›» på web og fra Siste nytt i appene.
- **Mat (tidligere Matplan):** nytt design 2a, mapper, skanning av oppskrifter (bilde/PDF → AI), import fra nettside (JSON-LD, microdata eller AI, med forhåndsvisning) og lenker og filer per rett.
- **Mobil «Papir»:** nytt felles design for PWA, iOS og Android (lys/mørk), med fanene Hjem, Finans, Mat, Sporing, Mer og +Skann. Velg Klassisk eller Papir under Utseende → Mobildesign. Nyheter, Ruter og Yr åpnes i appene sine.
- **Finn-import fra e-post:** e-poster kobles til annonser du allerede har importert fra lenke, annonsen hentes fra finn.no etterpå, og du kan importere alle e-postene i Proton Mail-mappen **FINN**.
- Media i appene godtar app-token.

### Gjenstår
- iOS: Papir gjelder bare iPhone, og de klassiske sidene beholder mørk stil inne i lys Papir. Mer-siden mangler Media.
- Ruter- og Yr-lenkene er ikke testet mot appene på en telefon.

## [4.5.1] – 18.10.2026
- **iOS-widgets viste bare «Logg inn»:** den usignerte IPA-en manglet App Group i signaturen, så widgetene fikk ikke tilgang til innloggingen. IPA-en ad hoc-signeres nå med entitlements, og appen finner gruppen selv når AltStore/SideStore gir den nytt navn. Widgetene kan også hente fra lokal adresse.
- Ny **Innstillinger → Widgets** på iOS som viser om widgetene er koblet til appen, med «Oppdater widgetene nå».

## [4.5.0] – 18.10.2026 · prompt 12
- **Widgets:** iOS WidgetKit (Vær, Pakker, Budsjett, Finans, Neste trekk, Aksjer, Domener, Matplan, Finn, Boliger, Skann i liten/middels/stor) og Android Glance – 11 i Material You-stil og 11 i Samsung One UI-stil (4×1 søk, klokke + vær, FinansHub 4×4 m.m.). Data fra nye `GET /api/mobile/widgets` hvert 15. minutt, trykk åpner riktig side (`finanshub://`).
- **Import:** maler for DNB-kontoutskrift (Excel) og kortutskrift, kolonner via synonymer, og AI som finner formatet på ukjente filer og lagrer det som mal. Beløp som `11,616.00` og `1 234,50` tolkes riktig. Alt samlet i Innstillinger → Import, også Finn.no: .eml/.mbox, hent alle Finn-e-poster fra Proton Mail og lim inn annonselenker.
- **Skanning:** bilder med feil eller tom filtype (HEIC fra Filer, enkelte Android-gallerier) ble avvist – nå leses typen fra filen. Feil fra hver AI-motor vises med årsak, køen stopper ikke, og hvert steg logges. Ny **«✦ Analyser på nytt med Gemini»** med resultatene side om side (web, PWA, iOS, Android).
- **Søk:** Google-forslag og ny ✦ AI-modus på Homelab med feilmelding med årsak. Gemini-embeddings byttet til `gemini-embedding-001`.
- **Media:** eget kort med historikk (plakater, bruker, sesong/episode) fra Plex og Jellyfin.
- **Sporing:** leverte pakker vises ikke lenger som «registrert» (flere statuskoder, Finn-steg og e-postemner flytter status), transportørlogoer, og omorganisering med hold-inne på iOS.
- **Mobil:** enklere klokke/vær-kort, hilsen på to linjer, like høye kort i karusellen, kompakt Ruter-kort, ikonknapper og lavere Live-kort i Domener, Matplan følger appens tema i full høyde, «Netto i år» i designfarger. Domener på iOS feilet på dager uten måling – rettet.
- **iOS:** fargebakgrunnen virker, tilbake-sveip uten ikon. **Android:** «Samme overalt» eller «Egen farge per side» under Utseende → Sider, og HEIC-bilder konverteres alltid til JPEG.
- **Værkortet på web:** uten yr.no-lenker og nowcast-linje, tettere chips.

### Gjenstår
- Widgets bruker App Group på iOS, som krever signering; sideloadet IPA kan vise «Logg inn i FinansHub-appen» i widgetene.
- Tilbake-sveipet på iOS viser en dempet flate bak, ikke selve forrige side (appen bruker ikke NavigationStack).
- Ekte push-varsler.

## [4.4.0] – 18.10.2026 · prompt 11
- **Sporing:** ny Homelab-fane (web og mobil) for pakker fra Posten/Bring, PostNord, DHL, UPS og 17TRACK som reserve. Sporingsnumre hentes automatisk fra e-post og Finn-handler (Fiks ferdig), med filtre, tidslinje, arkiv og varselbrytere. Nøkler under Innstillinger → Integrasjoner → Sporing.
- **Dashboard:** Værmelding og Pakker i karusell nederst til høyre. Været hentes fra MET (Locationforecast, Nowcast og Sunrise), med kompakt kort og «Mer vær ▾».
- **Mobil:** karusell med klokke/vær og pakker på Homelab-hjem, Sporing-fane, nytt Aksjer-design som følger appens tema (med kursserie per aksje), nytt Subscription OS (Hjem/Innsikt/Historikk), haptikk-innstillinger, varselbrytere for sporing og sveip fra kanten for å gå tilbake på iOS.
- **Subscription OS på web:** fanene Oversikt og Kalender, AI-sparing, årsgraf per kategori, sorterbar tabell med «Lite brukt» og «Pris økt», helse 0–100, og «+ Legg til abonnement» (selv, fra kvittering eller fra transaksjoner).
- **Trading 212** ligger i FinansHub → Innstillinger → «Aksjer · Trading 212».
- **Søk:** korte søk (1–2 ord) bruker vanlig søk først, med «✦ Spør AI likevel».

### Gjenstår
- Ekte push-varsler fra serveren (i dag lokale varsler når appen er åpen).
- Transportør-API-ene og «Åpne hos …»-lenkene må testes mot ekte tjenester med egne nøkler.
- Haptikk virker ikke i nettleseren på iPhone (bare i appene og Android).

## [4.3.0] – 17.10.2026 · prompt 10
- **Matplan** ligger bare i Homelab (fjernet fra FinansHub), med API også på `/api/matplan`. **«Alltid på» Ma–Sø:** en rett kan være fast på flere ukedager (én fast rett per dag, valgfri kokk), og verken AI eller «Lag ny for uka» endrer faste dager. Ukekostnaden regnes mot «Mat og dagligvarer» på serveren.
- **FinansHub-sidemeny:** Oversikt, Transaksjoner, AI-søk, Kvitteringer, Budsjett, Faste utgifter, Kontoer, Aksjer, Rapporter, Subscription OS, Boliger, Finn-handler, Import, Innstillinger. Lagrede oppsett migreres.
- **Innstillinger → Boliger:** ny bolig, sletting i to steg, «Deling · N» med roller, oppsett av boligsiden (rekkefølge og vis/skjul per bruker) og kategorier for boliger med underkategorier. Boligsiden har ikke lenger Rediger/Del-knapper.
- **Boligkategorier med underkategorier** (Hage og uteområde › Blomster, Håndverker › Elektriker …). AI velger kategori etter skanning, opplasting eller kobling av transaksjon, og kan lage nye ✦-kategorier når det er slått på. **«Legg i bolig»** velger hvilken bolig utgiften havner i.
- **Finn-handler:** detaljside per handel med annonsen (✦ hentet fra finn.no med bilder lagret lokalt, eller lastet opp som PDF/skjermbilde), original kvittering, e-poster i handelen (koblet automatisk fra Proton Mail på Finn-kode, ordre- eller sporingsnummer) og egne bilder. Steg Betalt → Sendt → Mottatt → Godkjent / Solgt → Sendt → Levert → Utbetalt.
- **Finn-fane på mobil (design 2a)** i stedet for Budsjett, på web og i appene. Budsjett ligger øverst under Mer og kan slås på igjen.
- **Nytt app-ikon:** tak over tre søyler. iOS med lys, mørk og tonet variant; Android adaptivt ikon med monokrom lag (Material You «Tematiske ikoner»); nye PWA-ikoner med `maskable` og `monochrome`.
- **Trading 212:** dashbordet og FinansHub bruker samme nøkkel, og nøkkel, secret og miljø hentes alltid fra samme kilde.
- **E-post:** Bridge-imaget har libfido2, åpnede e-poster hentes når «Lest»-mappen finnes, Finn-e-poster i kvitteringsmappen går til Finn-handler, og «Kjør nå» viser feil.

### Gjenstår
- Icon Composer-ikon (`.icon`) med «Klar» Liquid Glass-variant – krever Xcode 26 i alle CI-jobber.
- Automatiske tester for boligkategorier og oppsett av boligsiden.
- Deling av boliger på mobil ligger fortsatt på boligsiden, ikke i mobilinnstillingene.
- Push-varsler.

## [4.2.0] – 17.10.2026 · prompt 09
- **Søk:** vanlig søk i butikker, bankstekst, kategorier, notater og varelinjer (med bøying), som reserve når AI-søk ikke svarer. «Sist jeg var på X», «kvitteringer med tomater», måneder, «over 500 kr», «største utgift», «til gjennomgang». Hvert treff viser hvorfor det traff, med «Prøv også» og «Flere forslag».
- **iPhone:** systemets fanelinje med drabar Liquid Glass-markør, Skann og tannhjul som runde glassknapper i samme rad, tilbakepil og profilbilde på samme rad.
- **Mobil:** Domener med alt fra PC (domenekort, verdenskart, 90 dagers oppetid, DNS, administrer domener). Ny Matplan med lyst «matapp»-design og mørk modus. Designstil iOS/Material per enhet, Material You i OKLCH, valgfri startside, redigerbar navigasjonslinje.
- Kartdata for Domener godtar app-token.

## [4.1.0] – 17.10.2026 · prompt 08
- **Innstillinger** bygget om: profil og søk i sidemenyen, gruppene Generelt, Tilkoblinger og Sikkerhet, ekte logoer for integrasjoner, «Lås skjermen» og «Logg ut».
- **Plex og Jellyfin:** Media-kort på dashbordet (spilles nå, nylig lagt til) med innstillinger og tilkoblingstest.
- **Trading 212:** riktig Basic-header med nøkkel og secret, rensing av limte verdier, Live/Demo lagres med nøkkelen, egne feilmeldinger og «Test tilkobling».
- **Kvitteringer fra Proton Mail** via Bridge (IMAP, STARTTLS med pinnet sertifikat, duplikatsjekk, flytting til «Lest»). Finn-e-poster går til Finn-handler.
- Snarveier med ekte logoer, Norgeskart under Starlink på Rom, Matplan-bakgrunn på alle faner unntatt Dashboard, fikset helsesjekk mot selvsignerte sertifikater.

## [4.0.0] – 17.10.2026 · prompt 05–07
- **Brukere og tofaktor:** flere brukere (admin/bruker), innlogging med brukernavn, TOTP med gjenopprettingskoder, pålitelige enheter per bruker, førstegangsoppsett av ny server, profilbilde.
- **FinansHub:** Aksjer (Trading 212), ✦ AI-søk, Subscription OS med 2-årig trekk, Boliger (tidligere Delte mapper) med prosjekter, avdrag og regninger, backup til JSON/Excel/CSV og kryptert SMB-share, redigerbar sidemeny, original bankrad og kvittering.
- **Homelab:** Google-søk med historikk, flyttbar topplinje, redigerbare faner, Domener med verdenskart, nytt Matplan-design, tilkoblingstester, innstillinger med grupperte lister.
- **Mobil:** Homelab som startside med redigerbar forside, Mer med alle funksjoner, redigering av transaksjoner, flere kontoer, biometrisk lås, Material You og lys/mørk modus.
- **Release:** APK og IPA bygges i GitHub Actions og legges i Releases.

## Tidligere (prompt 01–04)
- Homelab-dashboard med Ruter, vær, skolekalender, Trading 212, energi, Sonarr/Radarr, nyhetslinje, Starlink og NASA, og offentlig CV.
- FinansHub med AI-lesing av kvitteringer (Ollama/Gemini), bankimport, budsjett, faste utgifter, rapporter, logoer og ✦-sammendrag, Finn-handler og import.
- PWA og native apper for iOS og Android.
- Drift: Docker, Cloudflare Tunnel, Proxmox-skript, Unraid-mal og image på GHCR.
