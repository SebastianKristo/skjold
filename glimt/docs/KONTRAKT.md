# Skjold Glimt – kontrakten

Skjold Glimt er KI-chatten i Skjold. Den snakker med Ollama hos eieren og gir to ting:

1. **Web-appen** (PWA) med samtaler, modellvelger, vedlegg og innstillinger. Bare for innloggede brukere.
2. **Tjeneste-API-et** for de andre Skjold-tjenestene (f.eks. Skjold Notat og Skjold Skriv): `POST /api/v1/chat` og
   det OpenAI-kompatible `POST /v1/chat/completions`. Krever en tjenestenøkkel.

Serveren er vår egen kode: Node 22 uten avhengigheter (`node:http`, `node:sqlite`, `fetch`). Port **8686**.

## Oppsett

| Variabel | Standard | |
|---|---|---|
| `OLLAMA_URL` | | Ollama-adressen, f.eks. `http://192.168.1.20:11434`, eller Ollama-inngangen i Skjoldlab, f.eks. `http://192.168.1.20:3000/api/ai/ollama` (anbefalt når Skjoldlab eier Ollama). Flere skilles med komma |
| `OLLAMA_NOKKEL` | | Nøkkel til Ollama-adressen, sendt som `Authorization: Bearer`. Tjenestenøkkelen (`skl_…`) fra Skjoldlab. Trengs ikke rett mot Ollama |
| `OLLAMA_MODELL` | den første modellen | Standardmodellen (også `OLLAMA_MODEL`) |
| `GLIMT_TITTELMODELL` | samme som samtalen | Modellen som lager titlene |
| `OLLAMA_KEEP_ALIVE` | Ollamas standard | Hvor lenge Ollama holder modellen i minnet, f.eks. `30m` |
| `GLIMT_TJENESTENOKKEL` | | Fast tjenestenøkkel (minst 16 tegn), i tillegg til nøklene laget i appen |
| `SKJOLD_CLOUD_KEY` | | Koblingsnøkkel fra Skjold Cloud: «Logg inn med Skjold», appvelgeren og Skjold-adressen |
| `SKJOLD_LOCAL_URL` | | Adressen på hjemmenettet, f.eks. `http://192.168.1.20:8686` |
| `SKJOLDLAB_URL` | samme Skjoldlab som `OLLAMA_URL` (…/api/ai/ollama) | Skjoldlab for «Glimt i Skjoldlab», f.eks. `http://192.168.1.20:3000` |
| `SKJOLDLAB_NOKKEL` | `OLLAMA_NOKKEL` | Tjenestenøkkelen (`skl_…`) mot Glimt-tjenesten i Skjoldlab. Den må ha rettigheten «Glimt for brukere» |
| `PORT`, `DATA_DIR` | `8686`, `./data` (`/data` i Docker) | |

Admin kan overstyre Ollama-adressene, nøkkelen, standardmodellen, tittelmodellen og «hold i minnet» under
**Innstillinger → Ollama**. Det som står der går foran miljøvariablene. Nøkkelen lagres på serveren og sendes aldri til
nettleseren: `GET /api/admin/innstillinger` gir bare `ollamaNokkelSatt` og `ollamaNokkelMiljo` (sann/usann).

**Via Skjoldlab (anbefalt når Skjoldlab eier Ollama):** Skjoldlab har en Ollama-inngang (`/api/ai/ollama`) som svarer som
Ollama, men legger kallene i Skjoldlabs AI-kø. Der går Skjoldlabs egne kall alltid foran, og aldri to modeller lastes samtidig.
Pek `OLLAMA_URL` dit og sett `OLLAMA_NOKKEL` til en tjenestenøkkel fra Skjoldlab (Innstillinger → Glimt og AI → AI → Tjenester
→ Skjold-tjenester). Ellers fungerer Glimt likt. Forskjellene:

- `GET /api/admin/status` sier `via: 'skjoldlab'` eller `via: 'ollama'` per adresse (inngangen sender `skjoldlab.inngang` i
  `/api/version`), og `nokkel: true` når en nøkkel er satt. Innstillinger → Ollama viser det.
- Venter kallet i Skjoldlabs kø, sender inngangen tomme linjer med `skjoldlab: {ko: 'venter', plass}` og så
  `{ko: 'i_gang', kald}`. Glimt sender dem videre til appen som `{t: 'ko', status, plass, kald}`, og appen viser «Venter på tur
  hos Skjoldlab …». `kald: true` betyr at modellen lastes inn, og da viser appen «Laster inn modellen …». Inngangen sender
  `i_gang` med `kald: true` også når kallet ikke ventet. Rett mot Ollama ser Glimt det selv i `/api/ps` før kallet.
  Køstatusen lagres ikke og sendes ikke videre i tjeneste-API-et.
- Feil fra inngangen: 401 (nøkkelen mangler eller er feil) gir en melding om tjenestenøkkelen, 403 (modellen er ikke tillatt),
  429 (for mange forespørsler).

**Flere Ollama-adresser:** Glimt prøver dem i rekkefølge. Svarer ikke den første (ingen kontakt, tidsavbrudd), prøves
neste. Modellisten er alle modellene fra alle serverne som svarer; en modell kjøres på den første serveren som har den.

## Tjeneste-API-et

### Nøkler

Alle kall krever `Authorization: Bearer <nøkkel>`. Tre typer nøkler godtas:

| Nøkkel | Hvor den kommer fra |
|---|---|
| `glk_…` | Laget av admin under **Innstillinger → Tjenestenøkler**. Vises én gang; bare en hash lagres. Kan trekkes tilbake |
| `GLIMT_TJENESTENOKKEL` | Fast nøkkel fra miljøet (Docker, Unraid-malen) |
| Skjold-tjenestetoken | Kortlivet token fra Skjold Cloud med scopet `glimt.chat` (se [docs/tjenestetoken.md](../../docs/tjenestetoken.md)). Bare når begge serverne er på samme konto |

Uten gyldig nøkkel: `401` med `WWW-Authenticate: Bearer realm="Skjold Glimt"`.

**Grenser:** 20 feil nøkler fra samme adresse på ti minutter gir `429` resten av perioden. Hver nøkkel kan ha høyst
fire forespørsler i gang samtidig; den femte får `429` (vent til en er ferdig).

Samtalene fra API-et **lagres ikke** i Glimt. Avsenderen holder historikken selv og sender den med hver gang.

### `POST /api/v1/chat` (Ollama-formatet)

Samme form som `/api/chat` i Ollama, så kode som snakker med Ollama kan peke på Glimt i stedet.

```json
{
  "model": "llama3.2:3b",
  "messages": [
    { "role": "system", "content": "Svar kort, på norsk." },
    { "role": "user", "content": "Lag en tittel for et notat om hyttetur i påsken." }
  ],
  "stream": false,
  "think": false,
  "options": { "temperature": 0.4, "num_ctx": 8192 }
}
```

| Felt | | |
|---|---|---|
| `messages` | påkrevd | 1–500 meldinger med `role` (`system`, `user`, `assistant`, `tool`) og `content`. `images` er en liste med base64-bilder (bare modeller med syn) |
| `model` | valgfri | Tom: standardmodellen |
| `stream` | `false` | `true` gir NDJSON, én linje per bit. **Merk:** standarden er `false`, ikke `true` som i Ollama |
| `think` | modellens standard | `true`/`false` for modeller som kan tenke (qwen3, deepseek-r1 …) |
| `options` | | Sendes til Ollama: `temperature`, `top_p`, `top_k`, `min_p`, `num_predict`, `num_ctx` (høyst 1 048 576), `seed`, `stop`, `repeat_penalty`, `repeat_last_n`, `presence_penalty`, `frequency_penalty`. Andre valg (f.eks. `num_gpu`) tas bort |

Svar uten strømming:

```json
{
  "model": "llama3.2:3b",
  "created_at": "2026-12-04T10:00:00.000Z",
  "message": { "role": "assistant", "content": "Påsketur til hytta" },
  "done": true,
  "done_reason": "stop",
  "prompt_eval_count": 31,
  "eval_count": 6,
  "total_duration": 812000000
}
```

Tenkingen kommer i `message.thinking` når modellen tenker (også når modellen skriver `<think>…</think>` i teksten:
Glimt skiller den ut). Med `stream: true` kommer det én slik linje per bit med `done: false`, og en siste linje med
`done: true` og tellingene. Feil midt i en strøm kommer som en linje `{"error": "…"}`.

### `GET /api/v1/modeller` (også `/api/v1/models`)

```json
{ "models": [ { "name": "llama3.2:3b", "model": "llama3.2:3b", "size": 2019393189,
               "details": { "family": "llama", "parameter_size": "3.2B", "quantization_level": "Q4_K_M" } } ] }
```

Innbyggingsmodeller (f.eks. `nomic-embed-text`) er ikke med.

### `POST /v1/chat/completions` (OpenAI-kompatibelt)

For biblioteker og programmer som snakker OpenAI-formatet. Sett «base URL» til `http://<server>:8686/v1` og nøkkelen
som API-nøkkel.

| Felt | |
|---|---|
| `messages` | `content` er tekst, eller en liste med `{type: "text"}` og `{type: "image_url", image_url: {url: "data:image/png;base64,…"}}` |
| `model` | Tom: standardmodellen |
| `stream` | `true` gir Server-Sent Events (`data: {…}` og til slutt `data: [DONE]`). `stream_options.include_usage` gir tellingene i siste bit |
| `temperature`, `top_p`, `seed`, `stop`, `max_tokens` / `max_completion_tokens` | Oversettes til Ollama-valg |
| `reasoning_effort: "none"` | Slår av tenkingen |

Tenkingen kommer i `reasoning_content` (i `message` eller `delta`). Feil har OpenAI-formen
`{ "error": { "message", "type", "code" } }`.

### `GET /v1/models`

`{ "object": "list", "data": [ { "id": "llama3.2:3b", "object": "model", "created": 0, "owned_by": "skjold-glimt" } ] }`

### Feil

Feilmeldingene er på norsk og sier hva som er galt:

| Status | Når |
|---|---|
| `400` | Ugyldig JSON, ingen meldinger, ukjent rolle, modellen kan ikke tenke eller lese bilder |
| `401` | Mangler eller ugyldig nøkkel |
| `404` | Modellen finnes ikke på Ollama («Hent den med `ollama pull …`») |
| `413` | Forespørselen er større enn 8 MB |
| `502` | Ollama svarte med en feil, eller forbindelsen ble brutt |
| `503` | «Får ikke kontakt med Ollama på …», eller ingen Ollama-adresse er satt |
| `507` | Ollama har ikke nok minne til modellen |

### Eksempler (Skjold Notat)

Notat lager en oppsummering av en side:

```bash
curl -s http://192.168.1.20:8686/api/v1/chat \
  -H "Authorization: Bearer $GLIMT_NOKKEL" -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"system","content":"Oppsummer i tre punkter, på norsk."},
                   {"role":"user","content":"<teksten på siden>"}],"stream":false}' \
  | jq -r .message.content
```

Strømming, bit for bit (NDJSON):

```bash
curl -sN http://192.168.1.20:8686/api/v1/chat \
  -H "Authorization: Bearer $GLIMT_NOKKEL" -H 'Content-Type: application/json' \
  -d '{"model":"llama3.2:3b","messages":[{"role":"user","content":"Skriv et dikt om fjellet."}],"stream":true}' \
  | jq -rj '.message.content // empty'
```

OpenAI-formatet:

```bash
curl -s http://192.168.1.20:8686/v1/chat/completions \
  -H "Authorization: Bearer $GLIMT_NOKKEL" -H 'Content-Type: application/json' \
  -d '{"model":"llama3.2:3b","messages":[{"role":"user","content":"Foreslå tre tagger for et notat om Lyrion."}]}' \
  | jq -r '.choices[0].message.content'
```

Fra Node (Notat-serveren):

```js
const r = await fetch(`${process.env.SKJOLD_GLIMT_URL}/api/v1/chat`, {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.SKJOLD_GLIMT_NOKKEL}`, 'content-type': 'application/json' },
  body: JSON.stringify({ messages: [{ role: 'user', content: 'Oppsummer: …' }], stream: false }),
  signal: AbortSignal.timeout(120_000),
});
if (!r.ok) throw new Error((await r.json()).error);   // norsk feilmelding, f.eks. «Får ikke kontakt med Ollama på …»
const { message } = await r.json();
```

Med Skjold Cloud trengs ingen fast nøkkel: Notat henter et tjenestetoken med `scope: "glimt.chat"` og `til: <server_id til
Glimt>` (se [docs/tjenestetoken.md](../../docs/tjenestetoken.md)), og bruker det som Bearer. Skjold Cloud må tillate
`glimt.chat` fra Notat, Skriv og Drive til `skjold-glimt`.

## Glimt i Skjoldlab (samme Glimt)

For brukere som kobler seg, er Glimt her og Glimt i Skjoldlab **samme Glimt**. Skjoldlab er kilden: minnet, samtalene og
personligheten bor der, og Skjold Glimt leser og skriver rett i Skjoldlab (én kopi). Skjold Glimt beholder sitt eget utseende.
Kontrakten på Skjoldlab-siden er Skjoldlabs `docs/glimt-tjeneste.md` (`/api/ai/glimt-tjeneste`). Koden her: `src/skjoldlab.js`.

**Tre ting må være på plass, og Skjoldlab sjekker alle tre på hvert kall:**

1. Admin i Skjoldlab gir tjenestenøkkelen rettigheten **Glimt for brukere**.
2. Brukeren slår på **La Skjold Glimt bruke Glimt-minnet og samtalene mine** i Skjoldlab (Konto og sikkerhet → Skjold Glimt).
   Det er av som standard.
3. Brukeren kobler seg i Skjold Glimt: Innstillinger → **Glimt i Skjoldlab**. Er brukeren logget inn med Skjold, og har koblet
   den samme Skjold-kontoen i Skjoldlab, trengs ingen kode (`skjold_sub`). Ellers skriver brukeren inn koden fra Skjoldlab
   (`ABCD-EFGH`, ti minutter, én gang).

Skjoldlab gir da en lenke (`sgl_…`) til akkurat den brukeren. Lenken og nøkkelen blir på serveren (tabellen `skjoldlab`) og
sendes aldri til nettleseren. En bruker kan aldri nå en annen bruker i Skjoldlab.

**Når koblingen er på** (`aktiv`):

- `GET /api/samtaler` viser Skjoldlabs samtaler (id `sl-<id>`, `skjoldlab: true`) sammen med de lokale. Svarer ikke Skjoldlab,
  vises de lokale med `skjoldlab: {feil}`.
- Nye samtaler lages i Skjoldlab (i mappen «Skjold Glimt» i Chat). Svaret lages i Skjoldlab, gjennom AI-gaten med lav prioritet,
  og strømmer hit med de samme hendelsene som over, også `ko`. Tenking, bilder og «rediger» brukes ikke i disse samtalene;
  tekstvedlegg sendes med som tekst.
- Minnet (`/api/minne`) er Skjoldlabs Glimt-minne. Økonomi, helse og hemmeligheter holdes alltid tilbake i Skjoldlab og vises
  aldri her (`holdtTilbake` er antallet). Det brukeren lagrer her, havner i Skjoldlab med kilden «Skjold Glimt».
- Personligheten (figur og tone) leses og endres i Skjoldlab.

Slår brukeren av koblingen i Skjold Glimt, er alt som før (de lokale samtalene). Sier Skjoldlab nei (samtykket er av, lenken
er fjernet, nøkkelen mangler rettigheten), svarer Skjold Glimt **409** med `kode` `skjoldlab-samtykke`, `skjoldlab-kobling` eller
`skjoldlab-rett` og en forklaring. Aldri 401, så appen logger ikke brukeren ut.

| Rute | |
|---|---|
| `GET /api/skjoldlab` | `{tilgjengelig, koblet, aktiv, via, navn, glimt, figurer, toner, samtykke?, feil?}` |
| `POST /api/skjoldlab/koble` | `{kode}`, eller tom når brukeren er logget inn med Skjold. 409 med forklaring når Skjoldlab sier nei |
| `PATCH /api/skjoldlab` | `{aktiv?, figur?, tone?}` |
| `DELETE /api/skjoldlab` | Kobler fra, og fjerner lenken i Skjoldlab |
| `GET/POST /api/minne`, `PATCH/DELETE /api/minne/:id` | Minnet i Skjoldlab. 409 `skjoldlab-av` uten kobling |
| `/api/samtaler/sl-*` | Samtalene i Skjoldlab (les, gi nytt navn, fest, slett, `svar`, `stopp`) |

## Web-appens API (internt)

Strømmen fra `POST /api/samtaler/<id>/svar` har også `{t: 'ko', status: 'venter'|'i_gang', plass}` når Glimt går via
Skjoldlab og kallet venter i køen der.


Brukes bare av web-appen. Innlogging med informasjonskapselen `glimt_okt` (HttpOnly, SameSite=Lax). Alle endringer må
være JSON fra samme opprinnelse (vern mot CSRF). Ti feil passord på ti minutter gir pause.

| Rute | |
|---|---|
| `GET /api/health` | `{ ok, app: "glimt", version }` (helsesjekken i Docker) |
| `GET /api/oppstart`, `POST /api/oppsett` | Første oppstart: lag administratoren |
| `POST /api/logg-inn`, `POST /api/logg-ut` | Passord |
| `GET /api/auth/skjold/start`, `/callback` | «Logg inn med Skjold» (OIDC med PKCE mot Skjold Cloud). Én bruker per Skjold-konto; eieren av Skjold-kontoen blir admin |
| `GET/PATCH /api/meg`, `POST /api/meg/passord` | Egen profil, instrukser («Om deg» og «Slik vil du ha svar»), standardmodell |
| `GET /api/modeller`, `GET /api/modeller/:navn/evner` | Modellene med størrelse, og om de kan se bilder eller tenke |
| `GET/POST /api/samtaler`, `GET/PATCH/DELETE /api/samtaler/:id` | Samtalene (`?q=` søker i titler og meldinger). Tittel, festet, modell, personlighet, instrukser, temperatur, kontekstlengde |
| `POST /api/samtaler/:id/svar` | Strømmer NDJSON: `bruker`, `start`, `tenk`, `tekst`, `ferdig` eller `feil`, og `tittel`. `handling`: `ny` (med `innhold` og `vedlegg`), `rediger` (`meldingId`, sender på nytt herfra) eller `pa-nytt` (lag svaret på nytt) |
| `POST /api/samtaler/:id/stopp` | Stopp svaret som skrives |
| `POST /api/vedlegg`, `GET /api/vedlegg/:id` | Bilder, tekstfiler og PDF (tekst hentes ut; skannede PDF-er avvises). Høyst 20 MB |
| `GET/POST/PATCH/DELETE /api/personligheter` | Personlighetene til brukeren |
| `GET /api/apps` | Appvelgeren (Skjold-tjenestene på kontoen) |
| `/api/admin/innstillinger`, `/status`, `/brukere`, `/nokler` | Bare admin: Ollama, tilkoblingsstatus, brukere og tjenestenøkler |
| `/api/cloud…` | Bare admin: koble til Skjold Cloud (nøkkel eller kode) |

## Data

Alt ligger i `DATA_DIR/glimt.db` (SQLite): brukere, økter (bare hash av tokenet), personligheter, samtaler, meldinger,
vedlegg, tjenestenøkler (bare hash), innstillinger og koblingene til Glimt i Skjoldlab (`skjoldlab`). Skjold Cloud-koblingen ligger i `DATA_DIR/cloud.json`.
Skjold Nattkopi tar en konsistent kopi av `glimt.db` hver natt.
