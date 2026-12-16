# Skjold – samle-repoet

Dette repoet er **hjemmet for alt i Skjold Lab**: programvaren på enhetene, appene, Skjold Musikk, nettsiden,
maskinvaren og installasjonen. Alt nytt skal inn her. De gamle repoene (`pult-forsterker` og `skjold-klang`) skal
arkiveres når overgangen er ferdig. Se [docs/MIGRERING.md](docs/MIGRERING.md) for hvor langt den har kommet.

## Hvor ting ligger

| Mappe | Hva | Språk |
|---|---|---|
| `install/` | Proxmox-menyen (`proxmox.sh`), Docker-stackene (`compose/`), Unraid-maler (`unraid/`) og backup (`backup/`) | Bash, Compose |
| `pi/` | Programmet på enhetene (`ki_amp_daemon.py`, port 8765), installasjon, oppdatering, tester | Python |
| `skjold/app/` | Web-appen på enheten (Preact), også i Android-appen (Capacitor) og Mac-appen (WKWebView) | TypeScript |
| `skjold/ios/` | Skjold-appen for iPhone, iPad og Mac (SwiftUI). Har egen `CLAUDE.md` | Swift |
| `skjold/android/` | Skjold-appen for Android (Compose) | Kotlin |
| `skjold/os/`, `skjold/flasher/`, `skjold/nettside/`, `skjold/sky/` | Skjermprogrammet, Flasher, nettsiden, Skjold-hjem (Cloudflare Worker) | |
| `musikk/server/` | Skjold Musikk-serveren (Fastify + SQLite, port 4747): samler Navidrome/Jellyfin/Plex, podkaster, Recap, Yubal, Lyrion-utganger. Flyttet fra `skjold-klang`. **skjold er kilden:** `musikk/` endres bare her. Docker-imaget (`docker.yml`: `ghcr.io/sebastiankristo/skjold/musikk`), Android (`musikk-android.yml`, `musikk-android-latest`) og TestFlight (`musikk-testflight.yml`) bygges herfra. Serveren henter Android-bygg her, med `skjold-klang` som reserve (`musikk/server/src/androidApp.ts`). Mac-appen ligger i `musikk/desktop/` | TypeScript |
| `musikk/app/` | Skjold Musikk-appen (Expo/React Native): iPhone, iPad, Android, web, Apple Watch. Har egen `CLAUDE.md` (for Claude i Xcode) | TypeScript |
| `musikk/desktop/` | Skjold Musikk for Mac (Tauri): serverens web-app (`KLANG_WEB_DIR`) i et Mac-vindu, med oppsett for serveradressen, norsk meny, medietaster og Spilles nå. Samme bundle-ID som iOS-appen; TestFlight med `mac-testflight.yml` (`app=musikk`). Har egen README | TypeScript/Rust |
| `skriv/` | Skjold Skriv (LaTeX-rapporter, tidligere Kobling; flyttet fra `latex-editor`): `apps/web`, `apps/server`, `apps/desktop` (Tauri, Mac-DMG i `skriv-mac-latest`), `apps/mobile` (Capacitor: Android og iPhone/iPad via TestFlight), `packages/core`. Har egen README | TypeScript/JS |
| `stack/` | Skjold Stack (dashbord for homelabben, tidligere Labdeck, bygger på Glance; repo `glass-dash`): `server.js` og `public/` | JavaScript |
| `media/` | Skjold Media (filmer og serier, Jellyfin er motoren; flyttet fra `skjold-media-server`): `server`, `web`, `apps/apple`, `apps/android`. Har egen `CLAUDE.md` | TypeScript/Swift/Kotlin |
| `drive/` | Skjold Drive (filer, deling, synk, WebDAV; vår egen kode): `server` (Fastify + node:sqlite, port 8484), `web` (Preact), `app` (Expo), `desktop` (Tauri), `mac` (Finder: SwiftUI + File Provider), `merke`. Kontrakt i `drive/docs/KONTRAKT.md` | TypeScript/Rust |
| `kontor/` | Skjold Kontor (Dokument, Regneark og Presentasjon i Drive; bygger på Collabora Online/LibreOffice, MPL-2.0): `Dockerfile` (motoren + Skjold-temaet), `tema/`, `start.sh`, `maler/`, `merke/`, `app/` (Expo: iPhone, iPad, Android), `desktop/` (Tauri: Mac og Windows). WOPI-verten ligger i `drive/server/src/kontor/`, startvinduet i `drive/web/src/startvindu/`. Valget i `kontor/docs/VALG.md` | Docker/CSS (+ TypeScript i Drive) |
| `backup/` | Skjold Backup (tidligere Skjold Backup; versjonerte backuper med dedup over SSH/Tailscale og fra «Denne serveren»; flyttet fra `glass-dash`, grenen `backup-gui`): `server.js`, `public/`. Kjører i LXC på hytta og som Docker hjemme (`ghcr.io/sebastiankristo/skjold/backup`) | JavaScript |
| `bilder/` | Skjold Bilder (bygger på Immich, AGPL-3.0): `server`, `ml` (Python), `app` (Expo), `desktop` (Mac-appen, Tauri: serverens web-app i et Mac-vindu, samme bundle-ID som iOS-appen, TestFlight med `mac-testflight.yml`), `merke` (logoen). Kontrakt i `bilder/docs/KONTRAKT.md`. `bilder/app/` har egen `CLAUDE.md` (for Claude i Xcode) | TypeScript/Python/Rust |
| `docs/produkter/` | Produktsidene (én per tjeneste) og bannerne (`lag-bannere.mjs`) | Markdown |
| `notat/` | Skjold Notat (notater og databaser, tidligere Marg): `src/` (React), `server/` (Node + Postgres), `electron/` (Mac-appen). Flyttet fra `notat-program` (12.12.2026). **skjold er kilden:** `notat/` endres bare her. Docker-imaget (`docker.yml`: `ghcr.io/sebastiankristo/skjold/notat`, og det gamle navnet `skjold-notat`; røyktest `notat-royktest.yml`), Mac (`notat-mac.yml`, `notat-mac-latest` med `SkjoldNotat.dmg`), Android (`notat-android.yml`, `notat-android-latest`) og TestFlight (`notat-testflight.yml`) bygges herfra. Har egen `CLAUDE.md` (for Claude i Xcode) | JavaScript |
| `glimt/` | Skjold Glimt (KI-chat mot eierens Ollama; vår egen kode): `server.js` og `src/` (Node 22 uten avhengigheter, `node:sqlite`, port 8686), `public/` (web-app/PWA uten byggesteg), `merke/`. Tjeneste-API (`/api/v1/chat`, `/v1/chat/completions`) i `glimt/docs/KONTRAKT.md` | JavaScript |
| `torden/` | Skjold Torden (været for stedene dine; vår egen kode, data fra MET Norway, CC BY 4.0): `server.js` og `src/` (Node 22 uten avhengigheter, `node:sqlite`, port 8282), `public/` (web-app/PWA uten byggesteg, egne værsymboler), `merke/`. Kilder: MET Locationforecast, Nowcast, Sunrise, MetAlerts og luftkvalitet, Frost (valgfri), Open-Meteo, Kartverket, Nominatim og NOAA. Storm er av (krever avtale med StormGeo). API og kildereglene i `torden/docs/KONTRAKT.md`. Appen for iPhone, iPad og Mac (`torden/apps/apple/`) har egen `CLAUDE.md` (for Claude i Xcode) | JavaScript |
| `huske/` | Skjold Huske (påminnelser og huskelister, tidligere bare i Skjoldlab; vår egen kode): `server.js` og `src/` (Node 22 uten avhengigheter, `node:sqlite`, port 8383), `src/lab/` (Huske- og Gjøremål-koden kopiert fra `lab/server/`, `test/kopier.test.js` sjekker at de er like), `public/` (web-appen), Skjold Cloud som i Torden. Docker-imaget `ghcr.io/sebastiankristo/skjold/huske`. Kontrakt i `huske/docs/KONTRAKT.md` (samme API som `lab/docs/huske-kontrakt.md`) | JavaScript |
| `nettleser/` | Skjold Bifrost (privat nettleser; bygger på Firefox ESR fra Mozilla, ikke laget eller støttet av Mozilla; ingenting kompileres): `firefox/` (policies.json, autoconfig, `skjold.cfg`, temaet `chrome/skjold.css`), `utvidelse/` (startside, popup og synk, WebExtension), `lag.sh` (Linux, Mac, Windows), `chromium/` (Chromium-utgaven for Mac: Ungoogled Chromium med Skjold-navn, -tema og samme utvidelse; utgivelsen `nettleser-chromium-latest`), `android/` (Android-appen «Skjold Bifrost»: Kotlin, Compose og GeckoView fra Mozilla; oppdaterer seg selv fra `nettleser-android-latest`). Synk-kontrakt i `nettleser/docs/KONTRAKT.md` | Bash/JavaScript/CSS |
| `butikk/` | Skjold Torget (app-butikken for Android, vår egen kode): `android/` (Kotlin + Compose, `no.kristo.skjold.butikk`; installerer, oppdaterer og varsler, oppdaterer seg selv), `apper.json` (lista over appene), `katalog/` (lager `katalog.json`), `ikoner/`, `merke/`. Alt ligger i utgivelsen `butikk-latest` (`butikk-android.yml`, `butikk-katalog.yml`). Har egen README | Kotlin/JavaScript |
| `ikoner/` | Skjold Ikoner (ikonpakke for Android med ikoner for Skjold-appene, tegnet i stilen til Delta Icons sine designregler; vår egen pakke): `svg/` (kilden), `komponenter.json` (ComponentInfo per ikon), `lag.mjs` (PNG, forhåndsvisning, `delta/` til innsending og ressursene i appen), `android/` (Kotlin + Compose, `no.kristo.skjold.ikoner`; utgivelsen `ikoner-android-latest`, `ikoner-android.yml`, også i Torget). Har egen README | SVG/JavaScript/Kotlin |
| `lab/` | Skjoldlab (homelab-appen, tidligere FinansHub), Skjold Kalender og Skjold Huske (påminnelser på `/huske/`, bygger på Gjøremål; kontrakt i `lab/docs/huske-kontrakt.md`): `server/`, `public/`, `apps/` (iOS, Mac, Android), `shared/`, `tests/`. Flyttet fra `torskenes-verden` (designskissene i `design_handoff_homelab/` ble igjen der). **skjold er kilden:** `lab/` endres bare her. TestFlight (`lab-testflight.yml`), Android (`lab-android.yml`), utgivelser (`lab-release.yml`, tagger `lab-v*`), Docker-imagene (`lab-docker.yml`: `ghcr.io/sebastiankristo/skjold/lab` og `lab-oppdaterer`) og dokumentasjonssiden (`lab-docs.yml`) bygges herfra. Installerte servere og apper ser etter oppdateringer her, med `torskenes-verden` som reserve. Wikien venter. Har egen `CLAUDE.md` med strenge regler (designtokens, «Ikke fjern funksjoner», CHANGELOG), og `lab/apps/ios/CLAUDE.md` for Claude i Xcode (Kalender) | JavaScript/Swift/Kotlin |
| `kimsh/` | KI MSH Homey (dashbord-appen for Homey Pro, `no.kristo.kimsh.homey`). Kilden er fortsatt `ki-msh` (`app-homey/`, `src/`, `app/ios/`); herfra bygges TestFlight (`kimsh-testflight.yml`, hver time når appen er endret). Se `kimsh/README.md` | JavaScript |
| `custom_components/`, `ha-kort/`, `homey/`, `esphome/` | Integrasjoner og ESP-enhetene | |
| `pcb/`, `kabinett/`, `radio/`, `3d-visning/` | Maskinvare (CC BY-NC-SA) | |
| `docs/` | Veiledninger og API | |
| `.github/workflows/` | Aktive arbeidsflyter: `sjekk.yml`, Docker-bildene og Android-appene (`*-android.yml`, `*-app.yml`; se `docs/android.md`) | |
| `.github/workflows-venter/` | Utgivelsene, venter på overgangen (flyttes inn i `workflows/` i trinn 2) | |

## Hvordan delene henger sammen

- **Skjold-enhetene** spiller lyden. De er Lyrion-spillere (squeezelite) og har eget API på port 8765.
- **Lyrion** (LMS) er felles for alle spillerne: grupper, synk og køer. Skjold Core kan kjøre sin egen Lyrion, eller
  bruke en som allerede finnes på nettet (`pi/ensure_lyrion.sh`). Stacken i `install/compose/` har en.
- **Skjold Musikk** er biblioteket og podkastene. Den spiller på Lyrion-spillerne via `/api/outputs`.
- **Skjold-appen** (iOS) bruker Skjold Musikk som kilde (`skjold/ios/Skjold/Klang.swift`, kilden «Skjold Musikk») og
  spiller i rommene via Skjold-enheten (`/api/lyrion/play`, `/api/pod/play`).
- **Backup:** Skjold Nattkopi (`skjold-nattkopi`) i alle stackene (`install/backup/skjold-nattkopi.sh`) tar alt unntatt filmer og serier:
  databasekopier i `<data>/hytte/` (Skjold Backup henter over Tailscale) og en lokal kopi til `LOKAL_BACKUP_DIR`.
  Flere backupsteder (hytta og nye Proxmox-PC-er med Proxmox Backup Server, `install/backup-maal.sh`): `docs/backup.md`.
- **Bygger på** (skal stå tydelig i dokumentasjonen): Musikk bruker Navidrome, Media er basert på Silo og Jellyfin,
  Bilder på Immich, Stack på Glance, backup av VM-er på Proxmox Backup Server (AGPL-3.0), Kontor på Collabora Online og LibreOffice, Nettleser på Firefox ESR fra Mozilla
  (ikke laget eller støttet av Mozilla). Glimt er vår egen kode, og bruker
  eierens Ollama. Torden er vår egen kode, med data fra MET Norway.
- Internt heter Skjold Musikk-serveren fortsatt «Klang» mange steder (variabler `KLANG_*`, `KlangAPI`, containeren
  `skjold-klang`, Xcode-prosjektet `SkjoldKlang`). Det gamle repoet `skjold-klang` er ikke lenger kilden. Navnet brukerne
  ser er **Skjold Musikk**.

## Regler

- **Norsk** i alt brukerne ser, i kommentarer og i dokumentasjon. Klart språk, korte setninger.
- **Hemmeligheter** (tokens, passord, nøkler, `secrets.yaml`, `.env`) committes aldri. Bruk GitHub Secrets.
  Private adresser (hjemmenettets IP-er, egne domener) hører ikke hjemme i koden; bruk eksempler som
  `192.168.1.20` og `musikk.eksempel.no`.
- **Design** må være originalt. Fonter Sora og IBM Plex Mono. Regler for iOS i `skjold/ios/CLAUDE.md`.
- **Utgivelser:** ikke lag tagger for hånd. Arbeidsflyten «Ny release» lager dem (`hva` = `enheter`, `app` eller
  `flasher`). Til overgangen er ferdig gjøres utgivelser fortsatt fra `pult-forsterker`.
- **Tester før commit:** `cd pi && python3 -m pytest -q tests`, `cd skjold/app && npx tsc --noEmit -p . && npm run build`,
  `cd musikk/server && npm test`, `cd skriv && pnpm test && pnpm --filter @kobling/web build`, `cd huske && npm test`. `sjekk.yml` kjører det samme på hver push.
- systemd-filer tåler ikke kommentarer på samme linje. I `config.txt` står kommentarer på egen linje.
- Lisens: programvare MIT, maskinvare og design CC BY-NC-SA 4.0, nettsiden alle rettigheter forbeholdt (`LISENS.md`).

## Mens overgangen pågår (trinn 1)

`pult-forsterker` og `glass-dash` er fortsatt kilden for utgivelser og oppdateringer. Skjold Notat og Skjold Skriv er ferdig flyttet:
`notat/` og `skriv/` endres bare her, og `notat-program` og `latex-editor` hentes ikke lenger.
Endringer i `pi/`, `skjold/` og `stack/` gjøres der og hentes hit med `scripts/hent-fra-gamle-repoer.sh` til overgangen. Nytt som bare
finnes her (`install/`, dokumentasjonen på toppnivå) gjøres her. `lab/` og `musikk/` har allerede skjold som kilde og endres bare her. Se [docs/MIGRERING.md](docs/MIGRERING.md).
