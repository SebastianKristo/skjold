# Skjold Notat

> Skjold Notat lages i [skjold-repoet](https://github.com/SebastianKristo/skjold/tree/main/notat) (`notat/`), flyttet fra
> `notat-program` 12.12.2026. Mac-appen: [SkjoldNotat.dmg](https://github.com/SebastianKristo/skjold/releases/tag/notat-mac-latest).

Del av Skjold Lab-familien. Privat skrive- og notatapp (Notion-lignende) med blokkeditor, database, kalender, innboks og «Spør AI» mot egen Ollama-server.

- Web/kjerne: React + Vite (`src/`)
- iOS/iPadOS og Android: Capacitor
- macOS: Electron (DMG)

```bash
npm install
npm run dev        # utvikling i nettleser
npm run dist:mac   # DMG (på macOS)
```

GitHub Actions (`.github/workflows/release.yml`) bygger APK, IPA og DMG (Apple Silicon og Intel) på hver push. En GitHub-release
lages bare fra standardgrenen og fra tagger (`v*`).

## Appene

- **iPhone, iPad og Android** (Capacitor): `npx cap add android|ios`, så `python3 scripts/native-app.py android|ios`
  (http til egen server, norsk systemspråk på iOS, `skjoldnotat://` tilbake etter «Logg inn med Skjold», tastatur og statuslinje, og appens bakgrunn bak tastaturet i lyst og mørkt tema).
  `src/native.js` tar seg av statuslinjen (lys/mørk), tilbake-knappen på Android (lukker menyer først), lenker i nettleseren og tastaturet.
  På telefon er det en verktøylinje over tastaturet (blokk, gjør om til, blokkmeny, lenke, matte, flytt opp/ned), og /-menyen ligger over tastaturet.
  Utskrift og PDF går via systemets utskriftsvindu (`native/utskrift`, et lite eget Capacitor-tillegg). Eksport av filer åpner delingsarket.
  På iPhone og iPad med iOS 26 er de faste knappene på mobil (Hjem, Spør AI, kalender, innboks, søk, ny side, tilbake, del og ···)
  ekte Liquid Glass: `native/glass` legger systemets glassknapper over appvisningen, styrt av `src/glass.js`. Eldre iOS bruker CSS-knappene.
  iOS-bygget bruker Xcode 26 (iOS 26 SDK).
- **Mac** (Electron, `electron/`): skjult tittellinje med trafikklysene i fanelinjen, norsk appmeny (⌘N ny side, ⌘K, ⌘F, ⌘P skriv ut,
  ⇧⌘E eksporter som PDF, ⌘, innstillinger), vinduet husker størrelse og plass, lenker åpnes i nettleseren, PDF med `printToPDF`.

### Kjøre i Xcode (iPhone, iPad og Mac)

På Mac-en: `bash scripts/xcode.sh`. Skriptet installerer pakkene, bygger web-appen, lager `ios/` (ligger ikke i git),
legger inn ikoner, navn, norsk språk og `skjoldnotat://`, og åpner prosjektet i Xcode. I Xcode: velg Team under
«Signing & Capabilities» for målet «App», velg iPhone/iPad (eller simulator) og trykk ▶. På Mac med Apple-brikke velger du
«My Mac (Designed for iPad)». Den vanlige Mac-appen er Electron: `npm run dist:mac`. Kjør skriptet på nytt etter endringer i `src/`.

## Oppsett og innlogging

Samme «radar-stil» som de andre Skjold-appene (`src/Onboarding.jsx`, `src/onboarding.css`): Skjold-merket i pulserende
sirkler, «Finn serveren din» med lokal adresse (hjemme), ekstern adresse (ute), søk på hjemmenettet og «Avanserte valg»
(protokoll og port), og «Logg inn» med serverbrikken og «Logg inn med Skjold» først. Mac og mobil bruker den lokale
adressen når den svarer, ellers den eksterne (`velgAdresse` i `src/server.js`, sjekkes når appen kommer frem igjen).

## Arbeidsflaten

- **Databaser** (`src/Database.jsx`): en database er en side med `db: true` og et skjema. Radene er egne sider
  (`rowOf`). Egenskaper: tekst, tall (også prosent og fremdriftslinje), valg, flervalg, dato, person, avkrysning,
  lenke, relasjon (en- eller toveis), sammendrag (rollup) og opprettet. Visninger: Tabell, Tavle, Kalender, Liste,
  Galleri, Tidslinje, Diagram og Skjema, med filter, sortering, gruppering og søk. En database kan ligge inne i en
  side, eller vises som en lenket visning (`/` → «Lenket visning av database»). Gamle databaser flyttes over automatisk.
- **Lenker:** skriv `[[` og navnet på en side. Nederst på hver side står «Lenket fra» og «Nevnt uten lenke».
  Lenkene lagres med side-id (`[[#id]]`), så de følger med når siden får nytt navn. Gamle `[[Navn]]`-lenker gjøres
  om når navnet passer én side. Lenker til slettede sider vises gjennomstreket, med «Gjenopprett siden» og «Fjern lenken».
- **Sidekart** (`src/Graph.jsx`): et kart over hvordan sidene lenker til hverandre.
- **⌘K / Ctrl K** (`src/Palette.jsx`): søk med filtre, forhåndsvisning og «Spør KI».
- **Blokker:** `/`-meny med søk og grupper, ⋮⋮-håndtak (Gjør om til, Farge, Kopier lenke, Dupliser, Flytt til, Slett,
  Kommentar) og dra for å flytte. Markdown-snarveier som `#`, `-`, `1.`, `[]` og `>`.
- ⌘\ skjuler sidepanelet.
- **Kolonner** (`src/columns.js`): dra en blokk til venstre eller høyre kant av en annen blokk, eller skriv `/kolonner`.
  2–5 kolonner, bredden justeres ved å dra skillet. På mobil ligger kolonnene under hverandre.
- **Matte** (`src/math.js`): `/ligning` eller `$$` for en ligningsblokk, `$…$` eller ⌘⇧E for matte i teksten.
  KaTeX lastes bare når en side har matte. Publiserte sider gjengir matten på serveren (`server/publish.js`).
- Tester: `npm test` (matte og kolonner) og `cd server && npm test`.

Skjermbilder ligger i `docs/skjermbilder/`.

## Backend i én container (Skjold-stacken)

`Dockerfile` på toppen lager `ghcr.io/sebastiankristo/skjold-notat`: Postgres 16 med pgvector, API-et, web-appen (Caddy) og
sikkerhetskopien i én container, startet av `tini` og `server/docker/start.sh`. Postgres lytter bare på 127.0.0.1.
Datamappa fra den gamle `pgvector/pgvector:pg16`-containeren kan monteres rett inn. Brukes i Skjold-stacken
(`skjold/install/compose/docker-compose.dokumenter.yml`); overgangen fra fire containere står i `skjold/docs/produkter/notat.md`.

```bash
docker build -t skjold-notat .
docker run -d --name skjold-notat -p 8081:80 -e MARG_SECRET=… \
  -v ./data/db:/var/lib/postgresql/data -v ./data/filer:/data/files -v ./data/hytte:/hytte skjold-notat
```

Mapper: `/var/lib/postgresql/data` (databasen), `/data/files` (vedlegg), `/caddy` (sertifikater med `DOMAIN`), `/hytte`
(databasekopi hver natt, `notat-<dato>.sql.zst`, kl. `NOTAT_KOPI_TID`, standard 03:00). `DATABASE_URL` gir en ekstern database
i stedet. Røyktesten i `.github/workflows/docker.yml` starter containeren og sjekker web, API, Postgres og nattkopien.

## Backend (Docker Compose)

`server/` inneholder API (Node + Postgres/pgvector), Caddy, nattlig `pg_dump`-backup og en oppdateringstjeneste.

```bash
npm install && npm run build      # web-klienten serveres også av Caddy fra ../dist
cd server
cp .env.example .env              # sett POSTGRES_PASSWORD (og evt. DOMAIN for HTTPS)
docker compose up -d --build
```

Åpne appen i nettleseren. Er serveren ny, viser den en velkomstside der du lager administratoren
(eller logger inn med Skjold hvis serveren er koblet til Skjold Cloud; da blir eieren av koblingen administrator).
Dette virker selv om `ALLOW_SIGNUP=false`, men bare til serveren har en administrator. Etterpå bestemmer
administratoren under **Innstillinger → Personer** hvem som kan lage konto selv. Mac- og mobilappen spør først etter serveradressen.

Alt annet gjøres i appen under **Innstillinger** (profilknappen / ⚙️):
- **Skjold Notat AI:** lokal KI med Ollama (f.eks. en Mac, der Ollama bruker MLX på Apple silicon) eller en OpenAI-kompatibel server (`mlx_lm.server`, LM Studio, oMLX; adresse som `http://192.168.1.20:8080/v1`, valgfri API-nøkkel), Google Gemini (gratis nivå; «Automatisk» velger nyeste Gemini Flash) og Anthropic Claude (betalt, med månedsbudsjett). Innstillingene gjelder bare denne Notat-serveren, så Notat kan bruke en annen KI-server enn Kalender og Skjold Lab. API-nøkler lagres kryptert med `MARG_SECRET`. Standardmodell, reserve til lokal KI hvis en skytjeneste feiler, og «hold private sider lokalt». Ollama må lytte på nettverket: `launchctl setenv OLLAMA_HOST 0.0.0.0`. Startverdier fra miljøet: `OLLAMA_URL`, `OPENAI_COMPAT_URL`.
- **Sikkerhetskopi:** til en SMB-deling (NAS) med test, tidsplan, lagringstid, AES-256-kryptering, manuell backup og gjenoppretting.
- **Serverapplikasjon:** viser versjon og nye endringer, og «Oppdater server» henter siste kode og bygger tjenestene på nytt.
- **Revisjonslogg:** innlogginger, AI-bruk, backup og endringer i innstillinger.
- **Personer og sikkerhet:** medlemmer og gjester, tofaktor (TOTP), bytte passord, aktive enheter.
- **Publiser som nettside:** en side, og valgfritt undersidene, på `/p/<adresse>` (`server/publisering.js`). Tilgang for alle med lenken,
  med passord eller bare for innloggede Skjold-brukere («Logg inn med Skjold»). Utløpsdato, søkemotorer av/på (noindex som standard),
  vis/skjul forfatter og «sist endret». Server-rendret i Skjold-stil, lys og mørk, med innholdsfortegnelse på lange sider.
  Bilder følger med via publiseringstokenet, databaser vises skrivebeskyttet. Oppdateres automatisk, eller når du trykker
  «Publiser endringer». Listen og «Stopp publisering» ligger under Innstillinger → Domener og publisering.
- **Møtenotater:** opptak → whisper (`docker compose --profile whisper up -d`) → AI-sammendrag, beslutninger og gjøremål.
- **Skjold Notat MCP:** API-nøkler og MCP-endepunkt på `/api/mcp` for Claude og andre klienter.
- **Tilkoblinger:** webhooks med HMAC-signatur når sider endres.
- **E-post og kalender:** ICS-abonnement som vises i Kalender.
- **Synk med Skjold Kalender** (Skjoldlab, `server/kalender.js`): datoene i databasene vises som kalenderen «Notat» i Skjold Kalender,
  og hendelsene fra Skjold Kalender vises under Kalender i Notat. Toveis: endrer du tittel eller dato på en Notat-rad i Kalender,
  endres raden her, og du kan lage, endre og slette Kalender-hendelser fra Notat. Oppsett under Innstillinger → E-post og kalender:
  lag «Nøkkel for Skjold Kalender» (gjelder bare `/api/kalender/notat/*`) og lim inn adressen til Skjoldlab og nøkkelen fra Skjold Kalender.
  En database kan holdes utenfor med «Vis datoene i Skjold Kalender» i visningsvalgene. Lokale adresser må en administrator legge inn første gang.
- **Google Kalender fra Skjold-kontoen** (`server/google.js`): kobler du Google Kalender én gang til Skjold-kontoen i Skjold Cloud,
  kan Notat bruke den. Innstillinger → E-post og kalender → «Bruk Google Kalender fra Skjold-kontoen» (krever at Notat er koblet
  til Skjold Cloud og at kontoen din har Skjold). Første gang bekrefter du i Skjold Cloud. Hendelsene i hovedkalenderen vises
  under Kalender, der du kan lage, endre og slette dem. Serveren henter korte tilgangstokens fra Skjold Cloud
  (`google/konto-token` med kontoens `sub`) og snakker med Google Calendar API selv. Tokenet lagres ikke, logges ikke og sendes
  ikke til appen; refresh-tokenet forlater aldri Skjold Cloud. «Slutt å bruke» stopper bare bruken i Notat.
- **Import/eksport:** Notion-ZIP, Notion API, Obsidian-hvelv, Markdown og JSON inn; Markdown-ZIP, JSON og PDF ut.
- **Deling:** inviter andre på serveren til en side (kan lese / kan redigere). Den vises under «Delt med meg» hos dem, og endringer lagres rett på eierens side.
- **Filer og vedlegg** (`server/filer.js`): `/api/files/<id>` gis bare til den som lastet opp filen eller har den i en side de kan
  lese (egen eller delt). Ellers svarer serveren 404. Appene henter en filnøkkel (`/api/files/key`, gjelder 6–12 timer) og signerer
  hver bildeadresse med den (`?u=…&exp=…&sig=…`), fordi `<img>` ikke kan sende innloggingen. Lagrede adresser i sidene endres ikke.
  Bare vanlige bilder (ikke SVG), PDF, lyd og video vises i nettleseren; alt annet lastes ned (`nosniff`, `sandbox`).
- **SSO:** OpenID Connect (Authentik, Keycloak, Google …) under Innstillinger → Sikkerhet. Redirect-adresse: `<server>/api/sso/callback`.
- **Appikon:** Skjold-boksen i Standard, Mørk eller Gull på hjemskjermen (iOS/Android) og i Dock (Mac).

### Skjold Cloud

Notat kan koble seg til Skjold Cloud av seg selv. Lag en koblingsnøkkel (`skk_…`) i Skjold Cloud og sett den i `server/.env`,
eller lim den inn i appen under **Innstillinger → Skjold Cloud** (bare administrator).

| Variabel | Hva |
|---|---|
| `SKJOLD_CLOUD_KEY` | Koblingsnøkkelen. Er den satt og Notat ikke koblet, kobler API-et seg til ved oppstart. |
| `SKJOLD_CLOUD_UPSTREAM` | Containeren tunnelen sender trafikken til (web-appen med Caddy, port 80). Standard er `skjold-notat` (navnet i Skjold-stacken). `server/docker-compose.yml` setter `caddy`. |
| `SKJOLD_CLOUD_URL` | Adressen til Skjold Cloud, for eksempel `https://hjem.example.org`. Ingen standard: uten den kobler ikke Notat seg til Skjold Cloud. |

- Svaret (server-id, hemmeligheter, tunnel-token) lagres kryptert med `MARG_SECRET` i `settings`-tabellen. Det sendes aldri til nettleseren.
- `cloudflared` ligger i API-imaget og starter når Skjold Cloud gir et tunnel-token. Skjold-adressen brukes da i publiserte lenker.
- **Logg inn med Skjold** slås på når koblingen gir OIDC. Redirect-adressen er `<adresse>/api/auth/skjold/callback`. Kontoer kobles på e-post.
- Medlemmene i Skjold Cloud synkes til **Personer** ved oppstart og hver time. Nye medlemmer får konto.
- Er nøkkelen ugyldig, vises det i appen, og Notat prøver ikke igjen før nøkkelen er byttet. **Koble fra** stopper tunnelen; nøkkelen i miljøet brukes ikke igjen før en ny nøkkel legges inn i appen.

**Statusside, varsler og oppdateringer** (`server/cloud.js`, kontrakten står i `skjold/sky/README.md` i pult-forsterker):

- **Hjerteslag** hvert 4. minutt (`PUT /api/cloud/servers/<id>`), så statussiden i Skjold Cloud ser at Notat er nede etter 10 minutter.
  Det har med `helse` (disken for filene og siste vellykkede sikkerhetskopi når backup er satt opp) og `oppdatering`.
- **Oppdater med ett trykk:** versjonen er `1.0.0.<antall commits>` fra updater-tjenesten. «Oppdater» i Skjold Cloud kjører
  den samme oppdateringen som **Oppdater server** i appen (git pull og bygg). Hver kommando kjøres bare én gang, og resultatet
  meldes etter at API-et har startet på nytt. Notat kan ikke rulle tilbake (bruk en sikkerhetskopi).
- **Varsler** til eieren: disken er nesten full (over 90 %), sikkerhetskopien feilet eller er over 3 døgn gammel, oppdatering
  startet fra appen ble ferdig eller feilet, en administrator logget inn fra en ny enhet, og mange mislykkede innlogginger.
  Samme varsel sendes høyst én gang i døgnet (innlogging: én gang i timen), og høyst 10 varsler i timen.
- **Felles utlogging:** `POST /api/auth/skjold/backchannel-logout` (logout_token signert av Skjold Cloud) og
  `GET /api/auth/skjold/frontchannel-logout` sletter øktene fra «Logg inn med Skjold» med samme `sid` (eller alle for `sub`).
  Appen merker det ved neste synk og viser innloggingen.
- **Åpne fra «Mine tjenester»:** `GET /api/auth/skjold/initiate` logger inn stille (`prompt=none`) og åpner web-appen innlogget.
- **Familiekontoen:** `skjold_rolle`, `barn`, `skjold_grenser`, `skjold_tilgang` og `skjold_tjenester` lagres på brukeren.
  En barneprofil blir aldri administrator.

Testene for serveren kjøres med `cd server && npm install && npm test`.

Vil du heller kjøre Ollama i Docker: `docker compose --profile ollama up -d` og bruk `http://ollama:11434` i innstillingene.

## Navn, logo og farger

Appen het tidligere **Marg**. Navnet brukerne ser er nå Skjold Notat, men disse interne navnene er beholdt med vilje, så oppdateringer virker for dem som allerede har appen eller serveren:

- Pakkenavnene `marg` og `marg-server`, og Mac-appens datamappe (`~/Library/Application Support/Marg`).
- Docker Compose-prosjektet `marg`, database og bruker `marg`, volumer, `/opt/marg` og `marg-update`.
- Miljøvariablene `MARG_SECRET` og `MARG_DIR`, API-stier (blant annet `/api/mcp`), nøkkelprefikset `marg_`, webhook-headeren `X-Marg-Signature` og sikkerhetskopifilene `marg-*.marg-backup`.
- App-ID-en er `no.kristo.skjold.notat` (iOS, Android, Mac) fra versjon 1.2.37. Før var den `no.kristo.marg`. En app installert med den gamle ID-en oppdateres ikke av den nye; den nye installeres ved siden av.
- De interne appikon-navnene Ark, Krystall og Marg (bildene er ikonvariantene Mørk, Standard og Gull).

App-ikonet er «E · Skjold-boksen» (valgt 11.12.2026): en hvit flis med en litt skjev hvit boks med tykk svart kant og svarte sider nede og til høyre (en kloss), med Skjold-merket inni. Tegningen ligger i `assets/brand/logoer.mjs` (felles med skjold-repoet) og i `src/brand.mjs`. Kilden ligger i `assets/brand/skjold-notat-ikon.svg` (med PNG i 96, 128, 512 og 1024 px), og varianten uten avrundede hjørner (iOS, Android, maskable) i `skjold-notat-ikon-flat.svg`. Variantene Standard, Mørk og Gull tegnes i `src/brand.mjs`, og alle app-ikonene, Capacitor-kildene (`assets/icon-*.png`, `assets/splash*.png`) og Electron-ikonet lages med `npm run icons` (trenger Playwright med Chromium). Android: hvit bakgrunn og klossen innenfor den trygge sonen. iOS: hel flis uten gjennomsiktighet. Skjold-merket (fem streker) brukes fortsatt på AI-knappen. Fontene Sora og IBM Plex Mono er bundlet lokalt via `@fontsource`. Fargene ligger som temavariabler i `src/styles.css`.

## Proxmox

Anbefalt: velg **Skjold Notat** i Skjold-menyen (`install/proxmox.sh` i skjold-repoet). Det eldre skriptet under henter koden
fra `notat-program` (arkivert, oppdateres ikke lenger). Kjør på Proxmox-verten som root. Ingen spørsmål – ID, lagring, nettverk (DHCP) og passord velges automatisk:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/notat-program/HEAD/scripts/proxmox-install.sh)"
```

Skriptet skriver ut adressen (`http://<ip>`) til slutt. Valgfrie overstyringer: `CTID`, `IP`, `DOMAIN`, `RAM_MB`, `DISK_GB`, `STORAGE`, `BRANCH`, `GITHUB_TOKEN` (privat repo).
