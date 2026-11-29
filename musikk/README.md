# Skjold Klang

Musikken din fra dine egne servere. Skjold Klang samler **Navidrome**, **Jellyfin** og **Plex**
i én app for iPhone, iPad, Android, Mac og nettleser, og kan hente det du mangler med **Yubal**.
Del av Skjold Lab.

```
 iPhone · iPad · Android · web ──▶ Skjold Klang Server ──┬──▶ Navidrome (Subsonic-API)
        (én Expo-app)              (Docker, port 4747)   ├──▶ Jellyfin
                ▲                                        ├──▶ Plex
                └── Cloudflare Tunnel utenfor hjemmet     └──▶ Yubal ──▶ musikkmappa ──▶ Navidrome skanner
```

Appene snakker bare med Skjold Klang Server. Passordene til Navidrome, Jellyfin og Plex
ligger på serveren og sendes aldri til telefonen.

## Innhold

| Mappe | Hva |
|---|---|
| `server/` | Skjold Klang Server (TypeScript, Fastify, SQLite). Samler kildene, fjerner duplikater, strømmer lyd, logger avspillinger til Recap og styrer Yubal. |
| `app/` | Appen (Expo / React Native). Samme kode for iOS, iPadOS, Android og web. `app/ios/` er klart for Xcode. |
| `docs/ios-publisering.md` | Steg for steg: Xcode, TestFlight og App Store |
| `docs/proxmox.md` | Oppsett i media-containeren (CT 104) på Proxmox |
| `docs/installasjon.md`, `deploy/` | Ferdig Docker-image for Docker, Portainer, Unraid og TrueNAS |
| `Dockerfile`, `docker-compose.yml` | Server, web-app, Yubal og Cloudflare Tunnel |

## Funksjoner

- **Én samlet musikksamling:** søk, album, artister, spillelister og favoritter fra alle kildene.
  Like sanger slås sammen, og den beste versjonen spilles (FLAC foran MP3), eller den fra kilden
  med høyest prioritet.
- **Hent med Yubal:** søker du etter noe du ikke har, vises treff fra YouTube Music med en
  «Hent»-knapp. Yubal laster ned og tagger, og serveren ber Navidrome skanne biblioteket når nedlastingen er ferdig.
  Spillelister kan synkes hver natt.
- **Klang Recap:** et år med lytting, i samme stil som Spotify Wrapped: minutter fordelt på kilde,
  topp artister og sanger, årets sang, nye album og et delekort. Avspillinger scrobbles også til Navidrome, Jellyfin og Plex.
- **Avspilling:** bakgrunnslyd, låseskjerm og Android-mediekontroller, kø, tilfeldig rekkefølge
  og gjenta.
- **Tilpasset skjermen:** fanelinje på mobil og sidemeny på iPad, Mac og web. Sidemenyen kan skjules.
- **Ti app-ikoner** å velge mellom (Vinyl × Glimt).

## Kom i gang: server

```bash
cp .env.example .env          # fyll inn KLANG_PASSWORD, MUSIC_DIR og kildene
docker compose up -d --build  # Klang + Yubal
# med Cloudflare Tunnel:
docker compose --profile cloudflare up -d --build
```

Åpne `http://<server-ip>:4747` i nettleseren (web-appen), eller logg inn fra appen med samme
adresse, brukernavnet `admin` (eller `KLANG_ADMIN_USER`) og `KLANG_PASSWORD`. Kilder kan også legges til og endres i appen under **Kilder**.

### Flere brukere

Admin lager brukere under **Kilder → Brukere**. Alle deler de samme kildene. Favoritter, «Mest spilt» og Recap er personlige. Bare admin kan endre kilder, innstillinger og brukere. Hver bruker kan bytte sitt eget passord. Har du glemt admin-passordet, endre `KLANG_PASSWORD` i `.env` og start serveren på nytt.

Uten Docker:

```bash
cd server && npm ci && npm run build
KLANG_PASSWORD=… KLANG_WEB_DIR=../app/dist npm start
```

### Fjerntilgang med Cloudflare Tunnel

1. Cloudflare Zero Trust → **Networks → Tunnels → Create a tunnel** (Cloudflared).
2. Kopier tokenet til `CLOUDFLARE_TUNNEL_TOKEN` i `.env`.
3. Under **Public Hostname**: f.eks. `klang.kristo.no` → Service `http://klang:4747`.
4. `docker compose --profile cloudflare up -d`.

Serveren har egen innlogging med en sperre mot gjetting av passord. Ikke legg Cloudflare Access foran
`/api`, for appen kan ikke logge inn gjennom Access sin nettleserside. Vil du begrense mer, legg en
WAF-regel som bare slipper inn trafikk fra Norge. Yubal har ingen innlogging, så den skal bare være
tilgjengelig på hjemmenettet. Gå gjennom Cloudflares vilkår for strømming av store mengder lyd
gjennom tunnelen. Er du usikker, kan du bruke Tailscale i stedet.

## Kom i gang: app

```bash
cd app
npm ci
npm run web           # i nettleseren
npm run ios           # iOS-simulator eller iPhone (krever Mac og Xcode)
npm run android       # Android (krever Android Studio)
npm run icons         # lag app-ikonene på nytt fra src/logos.ts
```

Publisering til iPhone og iPad: se **[docs/ios-publisering.md](docs/ios-publisering.md)**.
Android-prosjekt: `npx expo prebuild --platform android`, og åpne `app/android` i Android Studio.

## Utvikling og tester

```bash
cd server
npm test              # 17 tester mot falske Navidrome-, Jellyfin-, Plex- og Yubal-servere
npx tsx test/dev-harness.ts ../app/dist   # kjør alt lokalt med testdata på :4747 (passord: klang)
```

## API (kort)

Alle kall unntatt `/api/health` og `/api/auth/login` krever `Authorization: Bearer <token>`.
Adresser til lyd og bilder kan bruke `?t=<token>` i stedet.

| Metode | Sti | |
|---|---|---|
| POST | `/api/auth/login` | `{ password }` → `{ token }` |
| GET | `/api/home` | nylig lagt til, mest spilt, tilfeldig, spillelister |
| GET | `/api/search?q=` | sanger, album, artister + treff fra YouTube Music |
| GET | `/api/albums/:id` · `/api/artists/:id` · `/api/playlists/:id` | id-er er `<kilde>:<id>` |
| GET | `/api/stream/:id` · `/api/cover/:id` | proxy med Range-støtte |
| POST | `/api/plays` | avspilling → logg + scrobble |
| GET | `/api/recap/:år` | Klang Recap |
| GET/POST/PATCH/DELETE | `/api/sources` | administrer kilder |
| GET/POST | `/api/yubal`, `/api/yubal/jobs`, `/api/yubal/subscriptions` | Yubal |
