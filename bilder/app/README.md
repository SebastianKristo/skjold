# Skjold Bilder – appen

Appen for iPhone, iPad og Android, og web-appen som serveren leverer. Expo (React Native), TypeScript og expo-router.
API-et står i `bilder/docs/KONTRAKT.md`. Bygger på Immich (se `NOTICE.md`).

## Kjøre

```sh
npm install
npm run build:web                    # web-appen til dist/ (serveren leverer den fra WEB_DIR)
node scripts/falsk-server.mjs        # falsk server med testdata og web-appen: http://localhost:2290
npm start                            # Expo (telefon: development build, siden appen har egne native moduler)
```

Falsk server: `admin@eksempel.no` / `skjold123` (administrator) eller `ola@eksempel.no` / `skjold123`.
`FALSK_TOM=1 PORT=2291 node scripts/falsk-server.mjs` gir en tom server som ber om førstegangsoppsett.
Skjermbilder: `node scripts/skjermbilder.mjs` (Playwright med Chromium) → `skjermbilder/`.
Ikonene: `npm run icons` (av merket i `bilder/merke`).

## Oppbygning

- `app/` – sidene (expo-router). `(tabs)/` har skallet: fanelinje på mobil, sidemeny på iPad og web.
- `src/api.ts`, `src/normalize.ts` – klienten mot serveren. Tåler både `taken_at` og `takenAt`.
- `src/components/PhotoGrid.tsx` – tidslinjen: måneder som lastes når de synes, dagsoverskrifter, 2–7 kolonner med
  knipe-zoom (Ctrl + hjul på web), flervalg og rask rullefelt (`FastScroller.tsx`).
- `app/bilde/[id].tsx` – visningen: sveip, zoom, video og infopanelet med ansiktsbokser.
- `src/backup/` – backup fra telefonen (expo-media-library, SHA-1, `/api/assets/check`, expo-background-task).
- `src/skjoldLogin.ts` – «Logg inn med Skjold» (PKCE) via `/api/auth/skjold/config` og `/api/auth/skjold/app`.

## Backup i bakgrunnen

iOS bestemmer selv når appen får kjøre i bakgrunnen (som regel når telefonen lader og er på Wi-Fi), og bare i omtrent
30 sekunder. Sveipes appen bort, stopper bakgrunnsbackupen til den åpnes igjen. Android kjører omtrent hvert 15. minutt,
men batterisparing kan utsette det. Appen sier dette til brukeren på Backup-siden.
