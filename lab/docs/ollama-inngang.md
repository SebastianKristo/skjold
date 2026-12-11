# Ollama-inngangen for andre Skjold-tjenester

Skjoldlab eier husets Ollama. Alle AI-kall går gjennom køen i `server/ai/gate.js`: én modell om gangen, gruppering per modell,
ingen tvungen utlasting. En annen tjeneste som snakket rett med Ollama (som Skjold Glimt gjorde), gikk utenom køen. Den kunne
laste inn en annen modell midt i en brief eller en kvittering, og da ble Skjoldlabs svar trege eller brutt.

Ollama-inngangen løser det. Den svarer som Ollama, men hvert kall går i Skjoldlabs kø med prioriteten **ekstern**:

| Prioritet | Hvem | Rekkefølge |
|---|---|---|
| `interactive` | Skjoldlab: Chat, AI-søk, Glimt, kalender | Først |
| `background` | Skjoldlab: brief, kategorisering, domener, kunnskapsbase | Etter interaktive |
| `ekstern` | Andre Skjold-tjenester gjennom inngangen | Sist. Starter bare når ingen av Skjoldlabs egne venter |

Regelen «aldri to ulike modeller samtidig» gjelder også for eksterne kall. «Pause kø» i AI → Jobber stopper både bakgrunn og ekstern.
Ollama (port 11434) eksponeres fortsatt aldri: bare Skjoldlab-serveren snakker med den.

## Koble til en tjeneste

1. I Skjoldlab: **Innstillinger → Glimt og AI → AI → Tjenester → Skjold-tjenester** (bare admin).
2. Skriv navnet på tjenesten (f.eks. «Skjold Glimt») og trykk **+ Ny tjenestenøkkel**. Velg eventuelt hvilke modeller den får
   bruke (tom = alle lokale) og en grense per minutt (standard 30).
3. Kopier nøkkelen (`skl_…`). Den vises bare én gang. Skjoldlab lagrer bare en SHA-256-hash av den.
4. I tjenesten: sett Ollama-adressen til `http://<skjoldlab>:3000/api/ai/ollama` (f.eks. `http://192.168.1.20:3000/api/ai/ollama`)
   og nøkkelen som Bearer. For Skjold Glimt: `OLLAMA_URL` og `OLLAMA_NOKKEL`, eller Innstillinger → Ollama i Glimt.

Tjenesten må nå Skjoldlab. Står Skjoldlab bak `BIND_ADDR=127.0.0.1` (standard i `docker-compose.yml`), sett
`BIND_ADDR=0.0.0.0` (hjemmenettet) eller bruk den eksterne adressen.

Trekk tilbake nøkkelen i samme rad. Tjenesten mister tilgangen med en gang.

Med rettigheten **Glimt for brukere** på nøkkelen kan Skjold Glimt også bruke Glimt-minnet og samtalene i Skjoldlab for brukere
som selv har slått det på. Se [glimt-tjeneste.md](glimt-tjeneste.md).

## Endepunktene

Alle under `/api/ai/ollama`, med `Authorization: Bearer skl_…`. En vanlig innlogging (økt eller app-token) gir ikke tilgang.

| Metode | Sti | Svar |
|---|---|---|
| GET | `/` | `Ollama is running` |
| GET | `/api/version` | `{version, skjoldlab:{inngang:true, versjon, ko:true}}`. `skjoldlab` sier at klienten går via Skjoldlab |
| GET | `/api/tags` | Bare lokale modeller. Sky-modeller i Ollama (navn som slutter på `cloud`, eller `remote_host`) tas bort. Filtrert med nøkkelens modelliste |
| POST | `/api/show` | Som Ollama (`capabilities`, `details`). Bare tillatte, lokale modeller |
| POST | `/api/chat` | Som Ollama: NDJSON-strøm (standard) eller ett JSON-svar med `stream:false` |

Andre stier gir 404. Feil har Ollamas form, `{"error":"…"}`: 401 nøkkel mangler eller er ugyldig, 403 modellen er ikke tillatt
eller er en sky-modell, 404 modellen finnes ikke, 429 over grensen (med `Retry-After`), 502 Ollama svarer ikke, 504 tidsavbrudd.

### `/api/chat`

- **Bare ren chat.** Meldingene får `role` (`system`, `user`, `assistant`), `content` og `images`. Verktøy (`tools`) og
  `tool`-meldinger tas bort. Skjoldlab legger ikke til noe: ingen minner, ingen kalender og aldri finansdata.
- `keep_alive` og `num_ctx` styres av køen (modellen holdes varm for Skjoldlab). Vanlige `options` (temperatur, `num_predict` …)
  og `format` sendes videre.
- **Tenking:** `message.thinking` sendes videre, unntatt når klienten sendte `think:false`.
- **Avbrudd:** lukker klienten forbindelsen, tas kallet ut av køen. Har det startet, avbrytes det hos Ollama.
- **Køstatus:** venter kallet i køen, kommer det linjer med tomt innhold og feltet `skjoldlab`, hvert 5. sekund:

  ```json
  {"model":"llama3.2","created_at":"…","message":{"role":"assistant","content":""},"done":false,"skjoldlab":{"ko":"venter","plass":2}}
  ```

  Når kallet starter, kommer `"skjoldlab":{"ko":"i_gang","kald":true}` (kald = modellen lastes inn). Er modellen kald, kommer
  den linja også når kallet ikke ventet i køen. Vanlige Ollama-klienter ser bare tomme biter. Skjold Glimt viser
  «Venter på tur hos Skjoldlab …» og «Laster inn modellen …».
- Svaret har headeren `X-Skjoldlab-Inngang: 1`.

## Grenser

- Per nøkkel: maks forespørsler per minutt (standard 30, 1–600) og maks 3 som venter eller kjører samtidig.
- Nøkler logges aldri. Logglinjer viser bare navnet på nøkkelen. Kallene står i AI-køen med navnet «Ekstern · <navn>».
- Store kropper (bilder over 1 MB) tas imot bare med gyldig nøkkel (`server/http/anon-body-limit.js`).

## Filene

| Fil | Hva |
|---|---|
| `server/ai/ollama-inngang.js` | Rutene, køstatus og avbrudd |
| `server/ai/tjenestenokler.js` | Nøklene (hash i kv hos eieren), admin-API-et `/api/ai/tjenester` og hastighetsgrensen |
| `server/ai/gate.js` | Prioriteten `ekstern` i køen |
| `public/js/ai-tjenester.js` | Raden «Skjold-tjenester» i AI → Tjenester |
| `test/ai-ollama-inngang.test.js` | Tester mot den falske Ollama-en (`test/ollama-sim.js`) |
