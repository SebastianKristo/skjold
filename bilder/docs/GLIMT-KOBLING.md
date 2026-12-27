# Skjold Bilder og Glimt

## Flytende søk fra Bilder

Trykk på Glimt-kulen i søkefeltet med en innlogget konto. Bilder sender søket først ved innsending. «Søk uten Glimt» bruker bare Bilder-serveren. Resultatene kommer fra kontoens bibliotek og tilgjengelige indeks. Demomodus har ingen Glimt-knapp.

Sett `BILDER_GLIMT_URL` til tjenestenavnet i Docker (`http://glimt:8686` eller `http://skjold-glimt:8686`), HTTP på 127.0.0.1 eller [::1], eller HTTPS på privat IP. Sett `BILDER_GLIMT_NOKKEL` til en egen tjenestenøkkel på Bilder-serveren. Velg eventuelt en lokal modell med `BILDER_GLIMT_MODELL`. Hold nøkkelen utenfor klienter, logger og versjonskontroll. Bilder spør først Glimt hvilke modeller som finnes, og sender aldri søket til en modell som kjører hos Ollama i skyen (`…-cloud`). En Ollama-adresse som selv videresender, kan Bilder ikke se. Feil i oppsettet skrives i loggen ved start.

Når serveranalyse er aktiv og ikke satt på pause, kan Bilder be Glimt tolke søket via `POST /api/v1/chat`. Bare søketeksten og faste modellinstruksjoner sendes. Bilder avgjør selv hvilke filer brukeren har tilgang til. Ved manglende oppsett, ugyldig svar eller tidsavbrudd etter tolv sekunder søker Bilder med originalteksten.

Tolkningen kan aldri gjøre søket dårligere (`slaSammen` i `server/src/sokeplan.ts`). Navn, sted, tid, farge, «snakker om» og medietype kommer alltid fra det brukeren skrev. Mistet modellen et ord, brukes forslaget bare når brukerens egne ord ikke gir treff. La den til et navn, en farge, et tall eller en tid, brukes det aldri. Svaret har `tolket` (teksten som ble brukt, eller null) og `glimt`: `tolket`, `egne-ord`, `av`, `pause`, `ikke-koblet` eller `svarte-ikke`.

## Kall fra Glimt

Bruk Bilder-serveren til den innloggede brukeren. Send den vanlige autentiseringen for denne brukeren på hvert kall, også for miniatyrer. Ikke send en bruker-ID eller bruk et delt administratortoken. Ikke logg URL, innhold eller navn. Ikke gjenbruk resultater mellom brukere eller etter at plassering eller tilgang er endret.

```http
GET /api/skjold/search?mode=innhold&q=Kari%20pakkene&type=video&limit=6
```

Følgende er et faktisk svar fra rutetesten i PGlite med oppdiktede data. Testen satte inn en talelinje på forhånd.

```json
{
    "items": [
        {
            "title": "IMG_2041.MOV",
            "sub": "24. des. 2024 · Bergen, Norge",
            "why": "tale",
            "url": "/bilde/d1d4fab3-675c-406e-b33f-9f1454698197?t=73",
            "at": 73,
            "id": "d1d4fab3-675c-406e-b33f-9f1454698197",
            "type": "video",
            "taken_at": "2024-12-24T17:02:00.000Z",
            "place": "Bergen, Norge",
            "people": [
                "Kari"
            ],
            "excerpt": "Vi tar pakkene etter middagen",
            "thumb": "/api/assets/d1d4fab3-675c-406e-b33f-9f1454698197/thumb"
        }
    ],
    "status": {
        "enabled": true,
        "indexed": 0,
        "total": 31,
        "missing": [
            "tekst"
        ]
    }
}
```

- Uten `mode` beholdes dagens format og søk. Bruk `mode=innhold` for bilder og videoer. `q` er maks 200 tegn og 24 søkeord. Tomt søk uten filtre gir status og tom liste. `limit` er normalt 6, maks 20. `type` kan være `image` eller `video`.
- `from` er inkludert, `to` er ekskludert. Bruk ISO-dato i UTC eller tidspunkt med tidssone. «Kari på stranda i fjor sommer» bruker lokal bildedato fra 1. juni til 1. september året før serverens inneværende år.
- `title` er filnavn. `sub` viser dato og eventuelt sted. `why` er navn, person, sted, dato, tekst, motiv eller tale. `id`, `type`, `taken_at`, `place`, `people` og `labels` kommer fra lagrede data. Tidspunkt gjengis i UTC. `excerpt` gir opptil 1200 tegn. `thumb` er den eksisterende innloggede ruten `/api/assets/:id/thumb`. Åpne `url` relativt til Bilder, inkludert `?t=`. `at` er sekunder fra videostart, med mulige desimaler. Feltet mangler når tidspunktet er ukjent.
- Ukjente valgfrie felt utelates. Ingen `score` fordi ordtreff fra flere kilder ikke har en kalibrert sannsynlighet. Rekkefølgen tar hensyn til treff i person, motiv, sted og tekst og deretter dato. Hvert ord må treffe. Dette er et lesesøk i lagrede data, inkludert CLIP-stikkord. Appens vanlige smartsøk kan i tillegg bruke CLIP-vektorer.
- `status.enabled` viser om serveren er satt opp for AI. Den sjekker ikke om tjenesten svarer akkurat nå. `total` teller tillatte filer. `indexed` teller dem som har alle valgte og tilgjengelige analysetrinn ferdig. `missing` viser kategorier som er avslått eller mangler konfigurasjon. Ved avslått AI virker vanlige treff som dato, filnavn og sted. Tesseract kan være satt opp separat.
- Skjulte personer skjuler hele filen fra innholdssøk. Arkiv, papirkurv, avlukkede mapper, utilgjengelige filer, delte filer som tilhører andre og videodelen av levende bilder utelates. Filene sjekkes ved søket. Et tidligere utdrag kan fremdeles ligge hos klienten, så Glimt må forkaste gamle resultater.

## Lokal testserver

Bruk Node 22, FFmpeg og ffprobe, Perl og Tesseract med norsk og engelsk. Kjør fra `mobil-start/bilder`. Bruk egne testmapper. Uten DATABASE_URL er databasen midlertidig. Stopp serveren etter testen.

```sh
(cd app && npm ci && npm run build:web)
cd server
npm ci
npm run build
HOST=127.0.0.1 PORT=2283 UPLOAD_DIR="$(mktemp -d)" WEB_DIR=../app/dist ML_URL='' START_WORKER=false npm start
```

Opprett administrator via `POST /api/setup` med name, email og password på tom server. Velg lokal server ved innlogging. Lag bruker nummer to i administrasjonen. For analyse, start ML som beskrevet i [ML-veiledningen](../ml/README.md) og start testserveren med `START_WORKER=true ML_URL=http://127.0.0.1:3003 BILDER_OCR=1`. Last opp egne testfiler. Under Innstillinger → Lokal analyse kan hver bruker aktivere kategorier. Når en type slås på, leses også det som lå i biblioteket fra før. «Analyser på nytt» leser alt igjen. Sjekk at samme søk hos den andre brukeren ikke gir treff. Kontroller arkivering, skjuling og flytting mellom søk. For en reproduserbar prøve uten modeller, kjør `npx vitest run test/innhold.test.ts test/analyse.test.ts` fra server.

## Hva Skjold OS og Glimt må endre

Dette ligger utenfor Bilder. Uten det virker søket lokalt, og appen viser «Glimt er ikke koblet til».

1. Et felles internt nettverk der `bilder` når `glimt` på port 8686, og omvendt.
2. En tjenestenøkkel som OS lager selv og gir begge som hemmelighet: `GLIMT_TJENESTENOKKEL` i Glimt og samme verdi i `BILDER_GLIMT_NOKKEL`. Da slipper brukeren å kopiere noe.
3. `BILDER_GLIMT_URL=http://glimt:8686` på Bilder.
4. `BILDER_ML='av'` fjernes for Bilder. Så lenge den står, virker verken motiv, ansikter eller tale. `BILDER_TALE=1` må være med når imaget bygges.
5. Modellene (rundt 2,5 GB med tale) må lastes ned til `/data/ml-cache` før containeren mister internett.
6. Glimt i Kjerne må ha en lokal modell i Ollama. Med bare skymodeller tolkes ikke bildesøk.
7. `glimt_context.py` må kalle `mode=innhold` med hele spørsmålet og bruke sted, dato og `excerpt` i svaret, ikke bare filnavn.

## Til Skjold OS og Beta2

1. Sett `BILDER_ML=på` i tjenesteoppsettet for Bilder. Sjekk plasseringen i den aktuelle OS-grenen. Oppgitt `Skjold-OS/beta2/src/stack.py` ble ikke funnet på kontrollert main. Bruk `mode=innhold` i Bilder-kallet i `Skjold-OS/beta2/src/glimt_context.py`. Viderefør brukerens autentisering og ikke logg spørringen. Prøv med to brukere før aktivering.
2. Bruk persistent `/data/ml-cache` (MODEL_CACHE, skrivbar for UID 1000), database og opplastingsvolum som før. La ML_URL være tom for innebygd tjeneste i Docker. Ekstern ML krever lokal IP eller de støttede lokale tjenestenavnene bilder-ml, skjold-bilder-ml eller localhost. Avslått BILDER_ML har forrang. På svak maskin, bruk `BILDER_ML=av BILDER_OCR=0`.
3. Valgfri CPU-tale bygges med `docker build --build-arg BILDER_TALE=1 -t bilder-test .` fra Bilder. Da brukes lokal Python på samme ML-tjeneste. For separat Python-miljø, sett BILDER_TALE_PYTHON til absolutt sti til Python med torch 2.9.1 og transformers 4.57.6. På Node-serveren settes `BILDER_TALE_URL=http://127.0.0.1:3003/v1/audio/transcriptions` eller full URL med privat IP på hjemmenettet. Tjenesten må være betrodd, uten videresending til nettsky. Bruk HTTPS på delt nett. Ikke eksponer ML-porten offentlig.
4. Tale krever eget brukervalg. Først sjekkes lydspor og WebRTC VAD. Hver godkjent blokk er høyst 30 sekunder mono WAV, 16 kHz, 16 bit. Som i Lab brukes multipart med file, language=no, response_format=verbose_json og segment. Tjenesten må returnere `segments` med `start` i sekunder i blokken og `text`. Tilkoblingsfeil, 429 og 5xx venter to minutter før nytt forsøk. Ingen skyreserve.
5. NB-Whisper Small er [Apache 2.0](https://huggingface.co/NbAiLab/nb-whisper-small), revisjon `e9bb5cb83cb74c96239fd506163aa97cff2fce4c`. Modellfilene og SHA-256 ligger i `ml/skjold_ml/modeller.py`. Last ned til modellbufferen før frakobling og varm også opp ansikter, objekter og CLIP. Eksisterende InsightFace buffalo-vekter har egne begrensninger for kommersiell bruk. Kontroller lisens før eventuell distribusjon.
6. Én analysejobb om gangen per serverprosess, med lavere prioritet enn miniatyrer. Standard i samlet CPU-container er ML_THREADS=1 og BILDER_ML_MINNE_MB=8192 som grense for virtuelt minne per ML-prosess. Dette er ikke et samlet RAM-tak. Sett også en cgroup-grense og mål på målmaskinen. Bruk 16 GB som første testoppsett for alle modellene. Minstekravet er uavklart.

## Målt med ekte modeller (26. desember 2026)

Linux, fire CPU-kjerner, PostgreSQL 16, samme låste modellfiler som serveren laster ned. Fotografiene er 550 bilder fra Flickr8k, der fasiten er beskrivelser skrevet av mennesker. Talen er ti opptak av ekte norske stemmer fra FLEURS. Språkmodellen er Qwen2.5 1.5B via den ekte Glimt-serveren, med et lite mellomledd i Ollama-format. Ollama selv og eierens eget bibliotek er ikke prøvd.

| Prøve | Resultat |
| --- | --- |
| «hund på stranden», «sort hund» | 20 av 20 treff riktige |
| «hund i snø» / «fjell» / «sykkel» | 19 / 18 / 19 av 20 riktige |
| «bil» / «fotball» / «solnedgang» | 13 av 20 / 8 av 18 / 7 av 13 (fasiten nevner ikke alltid tingen, så noen av feilene kan være riktige) |
| Ting som ikke finnes («pingvin», «romskip») | 3 og 1 svake treff |
| De åtte akseptansesøkene | Riktige bilder øverst. Navn, sted og dato var lagt inn på testbildene. Bergen-søket er prøvd med ordet «Nigeria», som finnes i taleopptakene |
| Norsk tale | 11 % ordfeil. Treffet i videoen lå på 4,8 s, der talen begynte etter 5 s stillhet |
| Tekst i bilder | Norsk kvittering med æ, ø og å ble lest riktig (tegnet kvittering, ikke fotografert) |
| Ansikter | Samme person samlet fra tre varianter av ett fotografi |
| Fart | Rundt ett bilde i sekundet for ansikter, ting, motiv og tekst samlet. Rundt 20 s per lydblokk. Tolkning i Glimt under 1,5 s |
| Store bibliotek (oppdiktede data) | Innholdssøk 0,1–0,8 s ved 50 000 bilder og 0,4–1,4 s ved 100 000 |

## Testresultater og begrensninger

Målt lokalt med Apple M5 og 16 GiB minne, Node 22 og PGlite. Målingene er enkeltkjøringer.

| Prøve | Resultat | Avgrensning |
| --- | --- | --- |
| Seks byer × fem motiver | 0/30 til 30/30 rette førstetreff | Samme oppdiktede bildeposter med fasit i databasen. Sammenligner gammelt Skjold-søk og innholdssøk. Måler ikke hva modellene ser i piksler. |
| 1000 genererte WebP-bilder på 320 × 240 | 10,83 s, 213 936 byte bildefiler, 4 587 520 byte databasevekst, 1 210 480 KiB topp-RSS rapportert av testprosessen | Kø, faktisk fargelesing og lagring. Ansikter, CLIP og deteksjon simulert. OCR av. Tiden utelater generering. Testpakken kjørte samtidig. |
| 60 s stille video | 0,81 s, 1 614 751 byte videofil | 12 bilder og taledeteksjon. Ingen tekst produsert. Også testet ødelagt fil. |
| 60 s syntetisk norsk video | 38,34 s, 12 bilder, 17 tidskodede deler, treff i begge halvdelene | FFmpeg, WebRTC VAD og ekte NB-Whisper Small på CPU via lokal HTTP. Ingen visuell modell eller OCR i denne tiden. |
| Lokal norsk tale uten nett | 969 770 006 byte modellfiler, ca. 2,34 GiB topp-RSS under Python-testene | Kontrollert SHA-256. Syntetisk stemme, setningsstart og ordet Bergen sjekket med nettbasert filhenting sperret. Testen brukte forhåndslastede filer. Automatisk førstegangsnedlasting gjennom Python ble ikke bekreftet. |

- Serveren besto TypeScript og 360 tester med `BILDER_MAAL=1 BILDER_TEST_FFMPEG=1 npx vitest run --maxWorkers=2 --hookTimeout=120000`. Det inkluderer to brukere, arkiv, papirkurv, skjult person, avlukket mappe, endelig sletting, oppgradering fra 21, simulert avbrudd i køen og frakoblet ML.
- I ml besto 53 tester. Fem tester med ekte bildevekter ble hoppet over. Kjør `python -m pytest -q` med BILDER_TEST_PCM satt til en norsk PCM-prøve (16 kHz mono, signert 16 bit, under 30 s, minst to setninger med ordet Bergen), BILDER_TALE_PYTHON og MODEL_CACHE. For frakoblet prøve, plasser de sju filene i `MODEL_CACHE/tale/nb-whisper-small/`. Modellen får bare lese lokalt under inferens.
- Appens TypeScript, 321 tester, webbygget og Expo-eksport for iOS og Android besto. I nettleser er lokal innlogging, visning av analysevalg, pause, fortsett og endring av motivvalg sjekket. Ingen fullstendig gjennomgang av avspilling, markering eller flytting av ansikter på fysisk mobil.
- Gjenværende prøver omfatter Docker-bygget, fotograferte norske dokumenter, ressursbruk ved samtidig opplasting og visning på målmaskinen, reell hjemmenettstjeneste og integrasjon i Skjold OS. Ingen påstand om lik kvalitet med Umbrel. Det foreligger ingen måling som tilsier å erstatte CLIP eller Tesseract.
- Videotid for bilder er et utvalg, maks 12 scener i tillegg til det eksisterende omslaget. Korte hendelser kan falle mellom tidspunktene. Ansiktsomslag kan bruke videoens vanlige forhåndsvisning. Talegrenser avhenger av modellens tegnsetting, pauser og 30-sekundersblokker. Støy kan tolkes som tale. Ved avbrudd starter videojobben fra begynnelsen.
