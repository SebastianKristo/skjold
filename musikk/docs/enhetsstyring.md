# Fra Skjold-appen til Skjold Musikk

## Lokal styring uten innlogging

Koble telefonen eller nettbrettet til samme nett som enheten. Åpne Skjold Musikk og velg
«Styr Skjold lokalt» på velkomstsiden eller ved innlogging. Velg en kjent enhet eller
«Legg til Skjold-enhet». Velg «Til innlogging» for å åpne Musikk med en konto.

Lokalt trengs verken Skjold Cloud eller Musikk-server. Lyrion må være tilgjengelig for
å gruppere rom. Grupper opprettes per Lyrion-server. Bruk bare enhetsstyring på et
betrodd nett. Innloggede brukere har fortsatt den faste Skjold-fanen.

Appen bruker samme liste, oppsett og enhetsside i begge tilfeller. Lokal tilgang
gjelder bare disse tre sidene med LAN-støtte. Den oppretter ingen bruker eller
serverøkt. Enhetene huskes på denne installasjonen av appen, også ved bytte av konto.
Kall går direkte til enheten eller Lyrion. Cloud-reléet for avspilling er en egen vei.

En vanlig nettleser mangler LAN-modulen. Bruk enhetens egen webapp på port 8765.
Den skal bestå. Mac-appen kan bruke lokal styring når webappen er lastet og
LAN-broen er tilgjengelig. En helt ny Mac uten tilgang til webappen er ikke dekket.

## Oppsett på enheten

Velg enheten under Skjold. Under avspilleren finner du lyd, skjerm og strøm,
rom og høyttalere, radio og nettverk. Valgene følger modell og fastvare.
Under «Enhet og nettverk» kan du kjøre oppsett på nytt uten å nullstille enheten.
Ved første oppsett velger du mellom enheter på nettet, oppsett uten Wi-Fi og
adresse, innlimt QR-tekst eller «Skann QR» i mobilappen.

Touch har egne valg for rolle, utgang, startside, standby, nattmodus,
ringeklokke og trykkelyd. På S1 kan du blant annet stille lys i knappene,
dobbelttrykk på av/på og nattlys. Endre ett valg om gangen og sjekk at
enheten rapporterer riktig verdi etter omstart.

## Funksjonsmatrise før utfasing

Grunnlag 18.12.2026. «Finnes» betyr funnet i kode. «Delvis» betyr at deler av
arbeidsflyten finnes. «Åpen» betyr at tilsvarende funksjon må kartlegges eller testes.
«Mangler» gjelder den aktuelle flyten i Musikk. Ingen rad er godkjent på maskinvare ennå.

| Funksjon | Musikk | Kontroll før godkjenning |
|---|---|---|
| Lokal styring uten konto | Finnes | Start uten nett mot internett og uten lagret server. Gå tilbake og logg inn. |
| Oppdagelse, adresse og huskede enheter | Finnes | Prøv S1, Touch, Node og Core, også etter adressebytte. |
| Ny enhet, navn, rom og Wi-Fi | Finnes | Kontroller at enheten finnes igjen etter nettbytte. |
| QR-kode for ny enhet | Implementert | Skann QR på iOS og Android eller lim inn teksten. Test med fysisk enhet gjenstår. |
| Automatisk valg av oppsett-nett og BLE | Mangler | Prøv førstegangsoppsett og avbrutt oppsett på begge mobilplattformene. |
| Kilde, volum, demping, strøm og transport | Finnes | Sammenlign fysisk knapp, app og skjerm under avspilling. |
| Lyrion, rom og grupper | Finnes | Prøv to servere, flytt spiller, oppløs gruppe og sjekk kø. |
| Romvolum, gruppevolum og festede rom | Åpen | Sammenlign med Rom i Apple-appen. |
| EQ per inngang, loudness og testtoner | Finnes | Kontroller lagring per inngang etter omstart. |
| Høyttalerprofil og romkorreksjon | Delvis | Velg profil og slå filtre av og på. Måling og deling gjenstår. |
| Mikrofonmåling | Mangler | Sammenlign med V4RoomEQ og måling på enheten. |
| Avansert lyd, utganger, automatisk kilde og hodetelefoner | Delvis | Sammenlign med lyd og advaudio i webappen. |
| Touch-lys, effekter og retning på hjul og søyle | Finnes | Prøv alle effekter, av/på og omstart. |
| Touch-rolle, skjerm, standby, nattmodus og mikrofon | Delvis | Prøv spiller, fjernkontroll og begge samtidig. |
| S1-skjerm, LED, knapper, GPIO og strømvalg | Delvis | Kontroller relevante kortrevisjoner og skjermretning. |
| Radiofavoritter på enheten | Delvis | Spill, legg til, flytt og fjern. Kontroller navneendring, startkanal og knappetildeling. |
| Røst og fysiske radioknapper | Åpen | Kontroller oppsett og samsvar med lagrede favoritter. |
| ESPHome, Hjul, Stav, Dokk, IR, brytere og sensorer | Åpen | Test tilkobling, tilordning og gjenoppkobling for hvert tilbehør. |
| Kassett, NFC og Hylle | Åpen | Prøv læring, deling, bibliotek og fysisk uttak. |
| Rutiner, ringeklokke, stemme og hjemskjerm | Åpen | Sammenlign handlinger, tidsvalg og varsler. |
| Home Assistant, Homey, MQTT og Music Assistant | Åpen | Test oppsett, tilstand begge veier og frakobling. |
| Lokale tjenester, programtillegg og programmer | Åpen | Sammenlign installasjon, valg og status på enheten. |
| Musikkilder, podkast, radio og avspilling i rom | Delvis | Sammenlign direkte enhetskilder med avspilling via Musikk. |
| Skjold-hjem, steder, deling og familietilganger | Delvis | Test eier, voksen, barn og tilbakekalt tilgang separat. |
| Fjernstyring | Delvis | Sammenlign Cloud-utgang og lokal enhetsside utenfor hjemmet. |
| Programvare, versjon og omstart | Finnes | Prøv avbrudd og gjenoppkobling. Følg migreringsplanen. |
| Kanalvalg, tilbakestilling og gjenoppretting | Åpen | Prøv kun på testenhet med avtalt tilbakeføring. |
| Klokke, widgets, snarveier og Mac-meny | Åpen | Sammenlign enhetskommandoer per plattform. |
| Lokal webapp | Beholdes | Kontroller oppsett og drift uten Cloud og uten Musikk-server. |

## Kilder og testløp

- Musikk bruker app/(main)/(skjold), src/skjold og modules/klang-lan under musikk/app.
- Sammenlign med skjold/app/src/screens, skjold/app/src/lib/settings.ts,
  skjold/ios/Skjold/UI, skjold/android og enhets-API-et i pi/ki_amp_daemon.py.
- Test på iPhone, iPad, Android-telefon og nettbrett. Kontroller Mac med og uten
  lastet webapp. Kontroller vanlig nettleser og enhetens lokale webapp separat.
- Avvis nettverkstilgang, prøv igjen, koble fra nettet, lukk appen og åpne på nytt.
  Kontroller at bibliotek, søk, spiller og kontosider krever innlogging.
- Test lokal konto og «Logg inn med Skjold» etter lokal styring. Prøv også utlogging,
  tilbakeknapp og ny innlogging med annen konto.
- Registrer klientversjon, enhet, fastvare, resultat og eventuelle avvik per rad.
  Behold gammel app til alle funksjoner er verifisert og eieren godkjenner utfasing.

Se [Cloud](skjold-cloud.md), [lydadresser](lydadresse.md) og [migreringsplan](../../docs/MIGRERING.md).

## Touch og radiofavoritter

På Touch styrer én bryter LED-stripen. Når den gamle effekten «Av» er lagret,
starter stripen med «Pust» neste gang du slår den på. Velg en fargeprøve eller
skriv fargekoden og trykk «Lagre farge». Regnbue og fargeskift bruker egne farger.

Velg «Organiser favoritter» på enhetssiden for å flytte radiokanaler.
Rekkefølgen gjelder også de fysiske knappene. Enheten pakker ledige plasser
sammen. På telefon og nettbrett må du bekrefte fjerning av en kanal.
På Mac bruker du webappen på enheten for å fjerne en kanal.

## Skjold Cast på et annet nett

Koble telefonen til samme lokalnett som spillerne. Åpne Cast og se under «På dette nettet».
«Søk på nytt» leter både lokalt og via Musikk-serveren. På iPhone og iPad må Musikk ha
tilgang til Lokalt nettverk. Et gjestenett kan blokkere kontakt mellom enhetene.

iOS bruker Bonjour for Skjold (`_kipultamp._tcp`) og Lyrion (`_slimhttp._tcp`).
TestFlight bygger det innsjekkede Xcode-prosjektet. Hold Info.plist og app.config.ts i samsvar.
Hvis Lyrion ikke svarer direkte, kan en lokal Skjold-enhet med `/api/lms/rpc` formidle
spillersøk og styring. En aktiv spiller som serveren allerede kjenner, vises bare én gang.
En frakoblet kopi på serveren får ikke skjule en aktiv lokal spiller.

Lyrion må ha kontakt med spilleren og kunne hente [lyden](lydadresse.md) fra Musikk-serveren
appen bruker. En passiv reserveserver er ikke i seg selv en aktiv lydkilde.

## Modellvalg i Musikk

Trykk på plussknappen i Skjold. **Automatisk** viser enheter på nettet.
**Nytt nett** hjelper deg til oppsett-nettet. **Manuelt** viser S1, Touch,
Røst, Node og Generisk. Du kan fortsatt skrive inn adressen eller lime inn
QR-tekst uten å velge modell. Enhetens eget modellsvar avgjør bildet etter
tilkobling. Core og Generisk vises med Skjolds lydmerke.
Et romnavn skrevet inn under manuelt oppsett følger med til romvalget.
For en enhet som allerede er satt opp, må du bekrefte før navnet endres.

Røst bruker Lyrion. Velg **Manuelt → Skjold Røst** for veiledning til
radioens egen oppsettside. Når Lyrion oppdager Røst, finner du den under
**Andre høyttalere**. Røst bruker ikke oppdateringsmenyen for S1 og Touch.

**Skann QR** leser en enhetsadresse eller Wi-Fi-koden til et Skjold-oppsettnett.
Gi kameratilgang og kontroller adressen eller navnet før du trykker **Fortsett**.
Appen åpner ingen lenke automatisk. Du kan også bruke **Manuelt** uten kamera.
