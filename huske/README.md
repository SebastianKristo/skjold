# Skjold Huske

Påminnelser og huskelister for deg og familien, som egen tjeneste. Node 22 uten avhengigheter (`node:sqlite`), port 8383.
Produktsiden: [docs/produkter/huske.md](../docs/produkter/huske.md). API-et: [docs/KONTRAKT.md](docs/KONTRAKT.md).

```bash
MOCK_DATA=1 DATA_DIR=/tmp/huske-demo node server.js   # http://localhost:8383
npm test                                              # kontrakten, tolkeren, oppsettet, flyttingen, Google Tasks og kopiene fra lab
```

## Hvordan den er bygget

- `src/lab/`: Huske- og Gjøremål-koden fra Skjoldlab (`lab/server/gjoremal/`, `dates/`, `webpush.js`), kopiert uendret
  (bare importen av Hono og `ws` er byttet). Små mellomlag på de samme stiene (`db.js`, `auth/session.js`, `notify.js`,
  `realtime.js` …) gjør at kopiene virker her. `node scripts/kopier-fra-lab.mjs` kopierer på nytt, og `test/kopier.test.js`
  feiler når lab er endret uten at kopien er oppdatert.
- `src/hono.js`: en liten ruter med samme form som Hono. `src/ws.js`: WebSocket-serveren for `/api/ws`.
- `src/app.js`: innloggingen (økter, app-token `hk_…`, «Logg inn med Skjold» med PKCE til appene), oppsettet, administrasjonen
  og de statiske filene. `src/importer.js`: eksport, import og «Hent fra Skjoldlab».
- `src/skjold/*.cjs`: Skjold Cloud, «Logg inn med Skjold» og appvelgeren, kopiert fra Skjold Torden.
- `public/`: web-appen (`/huske/`, samme som i Skjoldlab) og innloggingen (`/login`).

Google Tasks og Påminnelser: [docs/google-tasks.md](docs/google-tasks.md). `src/google.js` er synken med Google Tasks
(OAuth med PKCE, toveis, hvert 5. minutt og etter endringer), `src/hemmelig.js` krypterer secret og refresh-tokens
(AES-256-GCM, nøkkelen `hemmelig-nokkel` i datamappen), og `src/eksterne.js` lagrer koblingene Apple-appen bruker for
Påminnelser. `test/google.test.js` kjører mot en falsk Google (`test/falsk-google.js`), uten nettverk.

Skjermbilder: `node test/skjermbilder.mjs http://localhost:8383 ./bilder` (Playwright).
