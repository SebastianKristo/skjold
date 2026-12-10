<p align="center"><img src="merke/skjold-glimt-ikon.svg" width="96" alt="Skjold Glimt"></p>

# Skjold Glimt

KI-chat med dine egne modeller, på din egen Ollama. Produktsiden: [docs/produkter/glimt.md](../docs/produkter/glimt.md).
API-et og arkitekturen: [docs/KONTRAKT.md](docs/KONTRAKT.md).

## Kjør lokalt

Trenger Node 22 (bruker `node:sqlite`). Ingen `npm install`: serveren har ingen avhengigheter.

```bash
cd glimt
OLLAMA_URL=http://192.168.1.20:11434 npm start      # http://localhost:8686
```

**Anbefalt når Skjoldlab eier Ollama:** gå via Ollama-inngangen i Skjoldlab. Da står Glimt i samme kø som Skjoldlab, og
Skjoldlabs egne kall får modellen først (aldri to modeller lastet samtidig). Lag en tjenestenøkkel i Skjoldlab
(Innstillinger → Glimt og AI → AI → Tjenester → Skjold-tjenester) og start slik:

```bash
OLLAMA_URL=http://192.168.1.20:3000/api/ai/ollama OLLAMA_NOKKEL=skl_… npm start
```

Adressen og nøkkelen kan også settes i appen (Innstillinger → Ollama), som viser om Glimt går via Skjoldlab eller rett til
Ollama. Mens Skjoldlab bruker modellen, viser chatten «Venter på tur hos Skjoldlab …». Må modellen lastes inn i minnet
først, viser den «Laster inn modellen …» med sekunder (det kan ta et minutt eller to for store modeller).

**Samme Glimt som i Skjoldlab:** med Glimt i Skjoldlab deler brukeren minnet, samtalene og personligheten med Glimt i
Skjoldlab. Skjoldlab er kilden, og økonomi og helse forlater aldri Skjoldlab. Admin gir tjenestenøkkelen rettigheten «Glimt for
brukere» i Skjoldlab, brukeren slår på «La Skjold Glimt bruke Glimt-minnet og samtalene mine» der, og kobler seg i Skjold Glimt
under Innstillinger → Glimt i Skjoldlab. Adressen og nøkkelen er de samme som Ollama-inngangen, eller `SKJOLDLAB_URL` og
`SKJOLDLAB_NOKKEL`. Detaljene står i [docs/KONTRAKT.md](docs/KONTRAKT.md#glimt-i-skjoldlab-samme-glimt).

Uten Ollama for hånden: start den falske Ollama-en i et annet vindu, og pek Glimt dit.

```bash
npm run falsk-ollama -- 11499                         # http://127.0.0.1:11499, fem modeller med faste svar
OLLAMA_URL=http://127.0.0.1:11499 npm start
```

## Tester

```bash
npm test                                              # serveren mot den falske Ollama-en (node --test)
node ../scripts/sjekk-pwa.mjs public                  # manifest, service worker og ikoner
node test/skjermbilder.mjs                            # skjermbildene i skjermbilder/ (trenger Playwright med Chromium)
```

`sjekk.yml` kjører de to første på hver push.

## Mappene

| | |
|---|---|
| `server.js` | Starter alt: Skjold Cloud, tunnelen, appvelgeren og appen. Miljøvariablene står øverst |
| `src/app.js` | Rutene, innlogging, samtaler, strømming av svar, vedlegg og admin |
| `src/ollama.js` | Ollama-klienten: flere adresser, nøkkel (Skjoldlab-inngangen), modeller, evner, strømming, tenking (også `<think>`) og køstatus |
| `src/skjoldlab.js` | Glimt i Skjoldlab: klienten mot Glimt-tjenesten i Skjoldlab (minnet, samtalene og personligheten) |
| `src/v1.js` | Tjeneste-API-et (`/api/v1/chat` og OpenAI-kompatibelt `/v1/chat/completions`) |
| `src/db.js` | SQLite (`glimt.db`) |
| `src/pdf.js` | Henter teksten ut av PDF-er |
| `src/cloud.js`, `src/skjold-login.js`, `src/appvelger.js`, `src/skjold-tjenestetoken.js` | Skjold Cloud, «Logg inn med Skjold», appvelgeren og tjenestetokenet (samme moduler som i `backup/`) |
| `src/skjold-cloud-status.js` | Statussiden i Skjold Cloud (hjerteslag hvert 3. minutt med diskplassen), varsler (Ollama svarer ikke, disken er nesten full, mange feil passord), felles utlogging og «Åpne» med `prompt=none`. Samme fil som i `stack/` og `backup/` |
| `public/` | Web-appen (PWA): `app.js`, `markdown.js` (egen Markdown og kodefarger), `glimt-merke.js` (det levende Glimt-merket, samme kode som i Skjoldlab), `vendor/katex` (matte) |
| `merke/` | Logoen, samme merke som Glimt i Skjoldlab: `node merke/lag-merke.mjs` lager SVG-ene og PNG-ene, også ikonene i `public/`, Unraid-ikonet, flisen i appvelgeren og ikonet på produktsiden |
| `test/` | Testene, den falske Ollama-en, den falske Skjoldlab-en og skriptet for skjermbildene |

Lisens: MIT. Skriftene (Sora, IBM Plex Mono) er under SIL Open Font License, KaTeX under MIT.
