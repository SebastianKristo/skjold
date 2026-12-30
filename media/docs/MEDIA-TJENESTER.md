# Media-tjenester

Oppsettet gjelder Media-serveren og webklienten, også i Windows-appen. Apple- og Android-klientene har egne innstillingsmenyer. De får serverens valg av spor når de bruker avspillingssvaret. Eksisterende profiler beholder språkvalgene sine.

## Språk og undertekster

Administratoren kan velge lydspråk, tekstspråk, visningsmodus og inntil tre reservespråk for nye kontoer og husstandsprofiler. Under Undertekster velger hver bruker egne språk i prioritert rekkefølge. Begge avspillingsmotorene prøver først å finne riktig type spor blant språkene. Automatisk modus velger kun tvungne tekster ved samsvar mellom lyd og foretrukket tekstspråk.

I nettleseren kan du forhåndsvise skrift, farge, lysstyrke, størrelse, bakgrunn og plassering. Disse valgene gjelder vanlige tekstspor. Innebrent tekst og bildebaserte spor har ikke samme styling.

## E-post

Angi SKJOLD_EPOST_SMTP_URL, SKJOLD_EPOST_FRA og eventuelt SKJOLD_EPOST_SVAR_TIL i tjenestens private miljø. I isolert Skjold OS kan Media også lese SMTP_HOST, SMTP_PORT, SMTP_USER og SMTP_PASS. SMTP-tjeneren må kunne nås fra det interne nettet. Ikke åpne nettverket ut mot internett for å få varslene til å fungere.

Slå på e-post og velg varseltyper som administrator. Brukeren velger selv om det skal sendes varsler og bekrefter adressen med en kode. Koden utløper etter ti minutter og kan forsøkes fem ganger. Nye titler og serverfeil varsles høyst én gang per type per time så lenge prosessen kjører. Bare administratorer får feilvarsler. Ingen medietitler eller filstier følger med. Dette oppsettet endrer ikke passordflyten i Skjold OS.

## KI

Angi SKJOLD_MEDIA_AI_URL med API-prefiks, for eksempel http://modellserver:8000/v1 på eget internt nett. Legg eventuell nøkkel i SKJOLD_MEDIA_AI_KEY. Velg modell, døgnkvote og funksjoner før bruk. Leverandøren må støtte chat/completions. Forsøk teller mot kvoten, som følger UTC. Ved bruk sendes tekst til den valgte leverandøren. Bruk en lokal modell når teksten ikke skal forlate eget nett.

Modellnavnet kan skrives inn manuelt. For å hente listen automatisk, start Compose med profilen modeller. Den separate [modellistetjenesten](../tools/model-list/README.md) bruker kode fra [Silo](https://github.com/Silo-Server/silo-server/tree/51e73a177a9276aee79ad8ca70ad55a7f7fec8e9/internal/ai/llm). Kilde med lisens er tilgjengelig fra /api/media-model-source når tjenesten kjører. Bare modellisten er hentet fra Silo. Oppsummering, norsk beskrivelse og oversettelse av tekstutdrag bruker Medias egen tilkobling.

## Strømmenoder

Monter de samme filene skrivebeskyttet på hver node. Angi SKJOLD_STREAM_ROOT som lokal rot på hver maskin og SKJOLD_STREAM_KEY som en felles hemmelighet på 64 heksadesimale tegn. Bruk en tilfeldig nøkkel, for eksempel fra `openssl rand -hex 32`. Bygg serveren og kjør `node dist/streamNode.js` fra serverkatalogen. Standard er 127.0.0.1 på port 7980. HOST og PORT kan overstyres.

Bruk HTTPS foran noden, unngå logging av billettadresser og tillat HEAD og GET med Range. Angi SKJOLD_STREAM_NODES på hovedserveren som kommaseparerte HTTPS-adresser uten sti eller avsluttende skråstrek. Klienten og hovedserveren må begge kunne nå adressene. Aktiver i Media etter at dette er kontrollert.

Direkte videofiler kan fordeles mellom nodene. Hvis kontrollen av størrelse eller tilgjengelighet feiler før omdirigering, sendes filen lokalt. En billett gjelder i fem minutter. Etter utløp krever en ny forespørsel en ny billett via hovedserveren. Test lange økter og spoling på aktuelle avspillere før utrulling.

### Fordelt transkoding

Gi Media og hver node samme SKJOLD_TRANSCODE_KEY, en ny tilfeldig nøkkel fra `openssl rand -hex 32` som må være forskjellig fra SKJOLD_STREAM_KEY. Tillat POST /transcode over HTTPS fra hovedserveren og videresend Authorization uten logging. Installer FFmpeg med libx264 og AAC på alle maskiner. SKJOLD_TRANSCODE_FFMPEG kan angi programstien, SKJOLD_NODE_JOBS setter antall samtidige jobber per node (standard 2). Slå på «Fordel transkoding» under strømmingsnoder.

Media fordeler seks sekunders HLS-segmenter for kompatibel SDR-video fra delt lagring. Serveren prøver inntil to noder før lokal reserve. Utdata er H.264 og AAC stereo. HDR, innbrente undertekster, casting, TV, DVD og nedlastinger følger sine vanlige avspillingsveier. Nodene bruker Skjolds egen protokoll.

## Undertekster

Aktiver tekstbehandling under språk i webinnstillingene. Automatisk OCR leser innebygde bildespor med Tesseract lokalt. Docker-bildet inkluderer norsk, svensk, dansk, finsk, engelsk, tysk, fransk og spansk. For oversettelse må også KI, modell og oversettelse være aktivert. Tekst og to foregående linjer som kontekst sendes til valgt modell. Bruk en lokal modell hvis innholdet skal bli i eget nettverk.

Når avspilling starter uten et komplett tekstspor på ønsket språk, kan Media lage et nytt SRT-spor i bakgrunnen. Administratorer kan starte en jobb fra undertekstdialogen. Originalsporet beholdes. Åpne tittelen på nytt når jobben er ferdig. Kontroller tekster og timing, særlig ved stiliserte bokstaver.

## DVD-Video

Legg en ukryptert DVD-ISO eller en komplett mappe som Film/VIDEO_TS/VIDEO_TS.IFO med tilhørende VOB- og BUP-filer i filmbiblioteket. Skann biblioteket og åpne filmen med en voksenprofil. Velg DVD-meny på detaljsiden. Klikk eller trykk i bildet, eller flytt markeringen med pilene og velg OK. Lyd, undertekst og kapittelvalg følger menyene på platen. En løs VOB har ingen platemeny. Blu-ray og krypterte plater støttes ikke.

Bruk oppdatert serverbilde. Uten Docker kreves Python 3 med PyGObject, GStreamer med DVD-navigasjon, MPEG-2, JPEG og lyddekodere, samt PyAV, Pillow og Tesseract for OCR. Se pakkene i Dockerfile. Jellyfin og Media må se samme lokale filsti. Unngå proxybufring av DVD-strømmen. Bruk helst lokalnett siden JPEG-bilder og PCM-lyd krever høy båndbredde. Grensen er to økter per bruker, fire totalt og fire timer per økt.

## Andre valg

- Nedlastinger har grenser for kø, forespørsler siste døgn og lagrede filer. Plassgrensen sjekkes før nye jobber og reserverer ikke plass for pågående jobber.
- TV-guiden har søk, justerbart tidsrom og nylig brukte kanaler. Den krever en konfigurert TV-kilde.
- Utseende styrer logo, navn, ikon, innloggingsbakgrunn, aksentfarge og plassering av kvalitetsmerker.

## Kontroll

Kjør `npm run typecheck` og `node --import tsx --test --test-concurrency=2 test/*.test.ts` fra server. Kjør `npm run build` og `npm test` fra web og `go test ./...` fra tools/model-list. Test eksterne tjenester med egne testkontoer før produksjon.

## Meldinger og samlinger

På web og Windows kan voksne sende feilrapporter fra detaljsiden eller spilleren. Administratorer svarer under Innstillinger → Meldinger og samlinger. Skjold Cloud kan varsle om nye rapporter uten å sende filnavn eller meldingstekst. Alle voksne på serveren kan se en delt samling. Bare eieren kan endre den og avslutte delingen.

Frittstående Media krever SMTP og offentlig HTTPS-adresse for å invitere brukere. En engangslenke gjelder i 48 timer og gir en vanlig voksenkonto med tilgang til hele biblioteket. Del bare lenken med en person du vil gi denne tilgangen. Skjold OS styrer selv hvem som får bruke Media.

Kopien av seerhistorikken inneholder favoritter, sett-status, avspillinger og posisjoner. Oppbevar filen privat. Import oppdaterer samsvarende ID-er i aktiv profil på samme motor. Ta en ny kopi før import. Jellyfin kan hoppe over utilgjengelige titler. Kopien inneholder ikke kontoer, mediefiler eller innstillinger.

Filmtips sender ønsket, inntil 12 tidligere titler og inntil 36 kandidater med korte beskrivelser til valgt KI-tjeneste når brukeren ber om tips. Listeimport bruker TMDB-nøkkelen eller SKJOLD_MDBLIST_KEY og finner opptil 2 000 titler som allerede finnes i biblioteket.

Hurtigkontroll ser etter hull i sesonger, mulige duplikater og filproblemer. Grundig kontroll bruker også FFprobe. Kjør den utenom travle perioder. Kontrollen sletter ingenting og viser de første 500 funnene. Bruk Oppdater for å lese siste resultat. Statusnøkler gjelder i 90 dager og gir bare tilgang til GET /api/media-plus/health med Bearer-autentisering. Skjold OS krever også gyldig OS-økt.

## Bøker og plater

Sett SKJOLD_BOOK_ROOT til en egen absolutt mappe inne på serveren som alle voksne kan lese. Monter den skrivebeskyttet i containeren. Velg Innstillinger → Bøker og skann mappen. EPUB vises som ren tekst per kapittel. CBZ støtter JPEG, PNG og WebP. MP3, M4A, M4B, FLAC og OGG krever støtte i nettleseren. Bokmerker lagres per profil. Krypterte bøker støttes ikke.

For ukrypterte Blu-ray-mapper med én sammenhengende hovedfilm kan den innebygde motoren bruke SKJOLD_BLURAY_MAIN=1 ved skanning. Media velger den største M2TS-filen under BDMV/STREAM. Den kan være feil på plater med ekstramateriale eller flere deler. Test først i et eget bibliotek. Eksisterende enkeltklipp kan bli markert som borte. BD-J, menyer, spillelister over flere klipp og Blu-ray-ISO støttes ikke.

Avspilleren har dialogforsterkning og kapittelvalg når kilden har kapitler. Forhåndsbilder krever genererte spolebilder. Automatisk startkvalitet er valgfri per nettleser og følger faste kvalitetsvalg. Nettleserens anslag brukes først, og manuell måling er reserve i ti minutter.
