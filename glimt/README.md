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
| `src/ollama.js` | Ollama-klienten: flere adresser, modeller, evner, strømming og tenking (også `<think>`) |
| `src/v1.js` | Tjeneste-API-et (`/api/v1/chat` og OpenAI-kompatibelt `/v1/chat/completions`) |
| `src/db.js` | SQLite (`glimt.db`) |
| `src/pdf.js` | Henter teksten ut av PDF-er |
| `src/cloud.js`, `src/skjold-login.js`, `src/appvelger.js`, `src/skjold-tjenestetoken.js` | Skjold Cloud, «Logg inn med Skjold», appvelgeren og tjenestetokenet (samme moduler som i `backup/`) |
| `public/` | Web-appen (PWA): `app.js`, `markdown.js` (egen Markdown og kodefarger), `vendor/katex` (matte) |
| `merke/` | Logoen: `node merke/lag-merke.mjs` lager SVG-ene og PNG-ene, også ikonene i `public/` og Unraid-ikonet |
| `test/` | Testene, den falske Ollama-en og skriptet for skjermbildene |

Lisens: MIT. Skriftene (Sora, IBM Plex Mono) er under SIL Open Font License, KaTeX under MIT.
