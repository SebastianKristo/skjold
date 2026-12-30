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

Direkte videofiler kan fordeles mellom nodene. Hvis kontrollen av størrelse eller tilgjengelighet feiler før omdirigering, sendes filen lokalt. En billett gjelder i fem minutter. Etter utløp krever en ny forespørsel en ny billett via hovedserveren. Noder overtar ikke transkoding, HLS eller nedlastinger. Test lange økter og spoling på aktuelle avspillere før utrulling.

## Andre valg

- Nedlastinger har grenser for kø, forespørsler siste døgn og lagrede filer. Plassgrensen sjekkes før nye jobber og reserverer ikke plass for pågående jobber.
- TV-guiden har søk, justerbart tidsrom og nylig brukte kanaler. Den krever en konfigurert TV-kilde.
- Utseende styrer logo, navn, ikon, innloggingsbakgrunn, aksentfarge og plassering av kvalitetsmerker.

## Kontroll

Kjør `npm run typecheck` og `node --import tsx --test --test-concurrency=2 test/*.test.ts` fra server. Kjør `npm run build` og `npm test` fra web og `go test ./...` fra tools/model-list. Test eksterne tjenester med egne testkontoer før produksjon.
