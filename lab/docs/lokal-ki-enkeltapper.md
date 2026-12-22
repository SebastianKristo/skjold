# Lokal KI for selvstendig Finans og Kalender

Begge appene kan bruke samme private OpenAI-kompatible Strata/Splash-adapter direkte. Installer adapteren på KI-verten, begrens innkommende trafikk til appserveren og sett miljøvariablene i hver appcontainer. Bruk din egen private adresse og modell.

```dotenv
SKJOLD_LOCAL_AI_ONLY=1
AI_BACKEND=strata
STRATA_URL=http://<privat-ki-vert>:<port>
STRATA_MODEL=<modell-id-fra-v1-models>
# STRATA_API_KEY=<nøkkel dersom adapteren krever Bearer-autentisering>
```

Bruk en URL uten brukerinfo, spørring eller fragment. `STRATA_MODEL` kan utelates dersom `GET /v1/models` returnerer nøyaktig én modell. Adapteren skal tilby strømmende `POST /v1/chat/completions`. Den eksisterende Mac-adapteren tilbyr i tillegg `GET /v1/status` og `POST /v1/receipt-ocr` for Apple Vision. Andre private adaptere kan brukes uten Vision-endepunktet, med lokal OCR og manuell gjennomgang som reserve. Eksisterende `OLLAMA_URL` og `OLLAMA_MODEL` er eldre kompatibilitetsinnstillinger og kan fjernes når den nye modusen er aktiv.

Lokalmodusen er et servervalg. Brukernes lagrede modellvalg kan ikke åpne skyreserve. Tekst, kvitteringer og kalender går til konfigurert adapter. Lokal vektorsøking er deaktivert i denne modusen fordi adapteren ikke tilbyr embeddings. Vanlige søk og kalenderens regelbaserte tolkning fortsetter. Hvis KI ikke svarer, får brukeren manuell behandling eller lokale regler. Kontoer, transaksjoner, avtaler og bilag forblir knyttet til den innloggede brukeren.

## Oppdatering

Bytt bare appimage og KI-miljøvariabler. Ta en SQLite-sikkerhetskopi med verifisert integritet og behold eksakt forrige image. Bevar eksisterende `SKJOLD_APP`, øvrig miljø, datamappe, `innlogging.json`, Cloud-konfigurasjon, tunnelidentitet, porter, nettverk og restart-policy. Oppdater ett image om gangen etter koordinering med Cloud-ansvarlig. Kontroller `/healthz`, Cloud-innlogging, et fiktivt bilag, en kategori og et kalenderutkast, inklusive utilgjengelig KI i en isolert test. Tilbakeføring bruker forrige image og miljø med samme data. Gjenopprett database fra backup bare hvis nødvendig.

Ingen privat vertsinformasjon eller nøkler skal inn i GitHub. Lagre eventuell API-nøkkel i driftens hemmelighetslager.
