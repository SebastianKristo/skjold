# Skjold – overlevering til en ny KI-assistent

**Hovedregel for selvhosting** Hver installasjon skal bruke egne kontoer, egne data og eget domene. Ingen standardkobling til utviklerens sky. Se [selvhosting og kontosøknader](docs/SELVHOSTING.md).

**Cloud og lokal KI** Ved arbeid med lokal KI, Finans eller Kalender skal begge agentene lese [felles meldinger](docs/CLOUD_LOKAL_KI.md) på oppdatert `origin/main` ved oppstart og før containerbytte. Svar i samme fil ved avklaringer, blokkeringer og fullført arbeid. Sjekk også åpne PR-er som endrer filen.

**Skjold Cloud** Meld inn behov og følg svar i [den felles behovslisten](docs/SKJOLD_CLOUD_BEHOV.md). Les siste versjon på `main` før du endrer listen.


Denne fila er for deg som tar over koding og design i Skjold Lab (for eksempel ChatGPT eller Codex).
Den samler det du må vite: hva som finnes, hva eieren har bestemt, hvordan vi jobber, og hva som står igjen.
Les også [CLAUDE.md](CLAUDE.md). Den har tabellen over alle mappene, og reglene der gjelder for deg også.
Undermappene har egne regelfiler (`*/CLAUDE.md`). De gjelder like mye for deg som for Claude. Se lista nederst.

Sist oppdatert: 18.12.2026.

---

## Nye beslutninger 18.12.2026

- Skjold er kilden. Gamle installasjoner må få én overgang via pult-forsterker. Se docs/MIGRERING.md.
- Musikk skal overta alle funksjonene i Skjold-appen. Behold den gamle appen underveis. Ikke fjern funksjoner uten å spørre.
- Helse venter. Stack, Glimt og Backup er fortsatt webapper. Ingen ny Bifrost-satsing nå.
- Media sendes automatisk til TestFlight for iOS, tvOS og macOS etter vellykket bygg ved Apple-endringer på main.
- Merge en avgrenset PR når testene og sjekkene er grønne. Kontroller deretter bygg på main.

## 1. Hva Skjold Lab er

Skjold Lab er eierens egne produkter. Alt er selvhostet og har ett felles merke og én felles konto (Skjold Cloud):

- **Skjold-enhetene** er lydsystemet: S1 (forsterker med skjerm), Touch (berøringsskjerm med høyttaler, LED-stripe og volumhjul) og ESP-enhetene. De er Lyrion-spillere (squeezelite) med eget API på port 8765 (`pi/`).
- **Skjold-appen** (iOS, Android, Mac og web) styrer enhetene.
- **Tjenestene**:
  - Musikk (med Navidrome)
  - Media (med Jellyfin)
  - Bilder (med Immich)
  - Drive
  - Kontor (med Collabora)
  - Skriv (LaTeX)
  - Notat
  - Glimt (KI-chat mot eierens Ollama)
  - Torden (været, med MET Norway)
  - Huske
  - Kalender og Skjoldlab
  - Stack (med Glance)
  - Backup
  - Bifrost (nettleser, med Firefox ESR)
  - Torget (app-butikk for Android)
  - Ikoner
- **Skjold Cloud / Skjold-hjem** (`skjold/sky/`, Cloudflare Worker) står for felles innlogging («Logg inn med Skjold», OIDC), konto, statusside, varsler og appvelgeren.
- **Maskinvare**: PCB, kabinett og 3D, lisensiert CC BY-NC-SA.

## 2. Repoene

| Repo | Rolle nå |
|---|---|
| `SebastianKristo/skjold` (dette) | **Hjemmet for alt.** Alt nytt skal hit. |
| `SebastianKristo/pult-forsterker` | Kun én overgangsendring for gamle installasjoner. All videre utvikling skjer i skjold. |
| `skjold-klang`, `notat-program`, `latex-editor`, `torskenes-verden`, `glass-dash`, `skjold-media-server` | Gamle. Innholdet er flyttet hit, og de skal arkiveres. Ikke gjør endringer der. |
| `ki-msh` | Kilden for KI MSH Homey (`kimsh/` bygger bare TestFlight herfra). |

Overgangen er beskrevet i [docs/MIGRERING.md](docs/MIGRERING.md). Disse mappene har **skjold som eneste kilde** og endres bare her: `musikk/`, `lab/`, `notat/`, `skriv/`, `stack/`, `skjold/sky`, `media/`.
Endre også `pi/`, `skjold/app/`, enhetsappene og nettsiden her. Ikke importer fra gamle repoer.

## 3. Faste beslutninger fra eieren (ikke endre uten å spørre)

### Språk og tone
- **Norsk bokmål** i alt brukerne ser, i kommentarer, i commit-meldinger og i dokumentasjon. Klart språk og korte setninger.
- Navnene brukerne ser er «Skjold Musikk», «Skjold Media» og så videre. Internt heter Musikk fortsatt «Klang» mange steder: `KLANG_*`, Xcode-prosjektet `SkjoldKlang` og containeren `skjold-klang`. Det skal stå. Navnet på hjemskjermen er «Musikk».

### Design
- **Alt design skal være originalt.** Ta gjerne inspirasjon fra Plex, Jellyfin, Silo, Apple Music, Yr og andre, men **kopier aldri** logoer, navn, ikoner eller grafikk.
  - I Torden: ingen Yr-, Storm-, Windy-, NRK- eller Apple-merker.
  - Apples `WeatherUI`-ressurser (`Resources.zip`) er avvist to ganger. Ikke bruk dem.
- **Merkevaren** (bestemt 29.11.2026, ligger i `media/brand/` og `docs/merke/`):
  - Fonter: Sora og IBM Plex Mono.
  - Skjold-gull: `#D9A441` og `#F0C46A`.
  - Bakgrunn: `#0B0B0C`.
  - Ordmerket SKJOLD er satt i Sora SemiBold.
- **Apple-appene bruker Liquid Glass** på iOS, iPadOS og macOS 26, med materialer som reserve på eldre OS. Hver app har egne hjelpere (for eksempel `skjoldGlass` i Media og `tordenGlass` i Torden).
- **Oppsett og innlogging følger samme mal** i alle klienter. Se `media/CLAUDE.md`, punkt 3:
  - svart bakgrunn med pustende glød
  - logo øverst til venstre og stor tittel
  - skjemaet nederst
  - «Avanserte valg» med protokoll og port
  - hvit kapselknapp
- **Skjoldlab (`lab/`):** bruk designtokens, aldri hex (`lab/shared/design/tokens.json`).
- **Appvelgeren** (menyen «Skjold-tjenestene», rutenettet øverst til høyre) åpnes alltid ved **høyre kant av skjermen** (bestemt 18.12.2026).
  - Web-versjonen lages fra `scripts/appvelger/skjold-appvelger.mal.js` med `node scripts/appvelger/lag-appvelger.mjs`. Rediger malen, ikke kopiene.
  - Expo-appene har sin egen versjon: `musikk/app/src/components/Appvelger.tsx` og `bilder/app/src/components/Appvelger.tsx`.
- **Animasjoner** holder seg på maks 30 fps (Torden og skjermene på enhetene).

### Motorer vi bygger på (skal stå tydelig i dokumentasjonen)

| Tjeneste | Bygger på |
|---|---|
| Musikk | Navidrome (og Jellyfin, Plex og Lyrion som kilder og utganger) |
| Media | Jellyfin (motoren) og Silo (stilen) |
| Bilder | Immich (AGPL-3.0) |
| Stack | Glance |
| Kontor | Collabora Online og LibreOffice (MPL-2.0) |
| Bifrost | Firefox ESR. Skal stå «ikke laget eller støttet av Mozilla». |
| Backup av VM-er | Proxmox Backup Server |

Torden, Glimt, Drive, Huske og Torget er vår egen kode. Torden henter data fra **MET Norway sitt API**. Ikke hent data fra nettsider som storm.no. Storm er avslått fordi det krever avtale med StormGeo.

### Sikkerhet og personvern
- **Ingen hemmeligheter i kode eller i chat**: tokens, passord, nøkler, `.env` og `secrets.yaml`. Bruk GitHub Secrets.
- **Ingen private adresser i kode.** Ikke bruk hjemmenettets IP-er, eierens domener, enhetenes IP-er eller IP-en til Ollama-maskinen. Bruk eksempler som `192.168.1.20` og `musikk.eksempel.no`.
  - Unntak: `hjem.skjold-lab.com` er den offentlige adressen til Skjold-hjem og står allerede i koden.
  - Unntak: Passordet til oppsett-nettet på S1 (`skjoldoppsett`) er en offentlig standard. Det står i `pi/skjold_setupnet.py`.
- Del aldri eierens e-post eller personlige data med eksterne tjenester.
- Loggene skal ikke vise brukernavn eller passord i radioadresser. Det er rettet i `pult-forsterker` PR 675.

### Utgivelser og bygg
- **Ikke lag tagger for hånd.** Arbeidsflyten «Ny release» lager dem (`hva` = `enheter`, `app` eller `flasher`).
  - Kjør den **bare når eieren ber om det**.
  - Bruk skjold. Bare siste overgangsutgivelse skal kjøres i pult-forsterker. Begge krever egen bestilling.
- **TestFlight skal skje automatisk.** Hver app har en arbeidsflyt (`*-testflight.yml`) som starter ved push til `main` når appens mappe er endret.
  - Unntak: `lab-testflight.yml` starter bare av seg selv for `lab/apps/ios/**`. Ellers start den manuelt med `app=alle`.
- Hvis en Mac-jobb blir avbrutt fordi ingen runner var ledig, kjør bare de mislykkede jobbene på nytt. Sjekk først at det ikke er en ekte feil.
- **Versjonen må stemme mellom appen og klokka/widgeten.** Musikk sin `Info.plist` bruker `$(MARKETING_VERSION)`. Ellers avviser App Store opplastingen.

### Måten vi jobber på
- **Ikke fjern funksjoner** eieren ikke har bedt om å fjerne. Spør først.
- **Lag en PR per endring, og merge når sjekkene er grønne.** Sjekk så at appene og imagene bygger på `main`.
- **Tester før commit.** Kjør disse:
  - `cd pi && python3 -m pytest -q tests`
  - `cd skjold/app && npx tsc --noEmit -p . && npm run build`
  - `cd musikk/server && npm test`
  - `cd skriv && pnpm test && pnpm --filter @kobling/web build`
  - `cd huske && npm test`

  `sjekk.yml` kjører det samme på hver push.
- Aldri skru av eller hopp over en test for å få grønt. Rett årsaken.
- Ikke skriv `@navn` på GitHub.
- **Spør før du endrer web-appen til Torden.** Ikke rør `torden/apps/apple/Torden/Sources/Vaer/Lab/`; de filene kopieres fra Skjoldlab.
- **Prosjektfiler som lages av verktøy endres ikke direkte:**
  - XcodeGen: `project.yml` i Torden, Skjoldlab og Kalender.
  - Expo prebuild: `bilder/app/ios`.
  - Capacitor: `notat`.
  - Musikk sin `ios/` **er** i git. Ikke kjør `expo prebuild --clean` der; det fjerner klokka og widgeten.
- **systemd-filer tåler ikke kommentarer på samme linje.** I `config.txt` står kommentarer på egen linje.
- **Lisens:** programvaren er MIT, maskinvare og design er CC BY-NC-SA 4.0, og nettsiden har alle rettigheter forbeholdt.

## 4. Hvordan enhetene oppdateres (viktig for feilsøking)

- Kildetreet på enheten ligger i `/opt/skjold/src`. Det er en git-klone av `pult-forsterker` som eies av root, så git trenger `sudo`.
  - `/usr/local/share/ki-amp/src` er en **fil** som inneholder stien til kildetreet.
- **«Oppdater» i appen (stabil kanal)** sjekker ut **nyeste `skjold-v*`-tag** og kjører `pi/update.sh`. Web-appen hentes som `skjold-web-skjold-vX.zip` fra samme utgivelse (`pi/install_webapp.sh`).
  - Derfor: **kode som er merget til `main`, når ikke enhetene før det er laget en ny utgivelse.** Det gjelder også ny UI i web-appen.
- **Beta-kanalen** henter siste `main`, men web-appen kommer fortsatt fra siste utgivelse.
- Manuell oppdatering fra `main`, over SSH:

  ```bash
  cd /opt/skjold/src && sudo git pull && sudo bash pi/update.sh
  ```
- Innstillinger per enhet står i `/etc/ki-amp.env`. Eksempler:
  - `SKJOLD_UI_INVERTER=1` snur fargene på S1-skjermen og på oppstartsskjermen.
  - `SKJOLD_UI_ROTATE` dreier skjermen.
  - `KI_SPLASH=0` slår av oppstartsskjermen.
- Pinnene til Touch står i `pi/config/touch_pins.yaml`:
  - `encoder.invert` snur volumhjulet.
  - `strip.snu` snur LED-stripen.

  Begge kan også snus i appen.

## 5. Det som ble gjort sist (desember 2026)

**Musikk**
- Yubal-spillelister fungerer:
  - Serveren finner spillelisten i biblioteket.
  - Appen viser «Spilleliste» og antall sanger.
  - Navidrome importerer spillelister automatisk og gjør dem offentlige som standard.
- Ny **«Skjold»-fane** i Musikk-appen. Der legger man til, setter opp og styrer Skjold-enhetene, så man slipper to apper (skjold PR 683).
  - «Nytt» er flyttet til en brikke på Hjem.
  - iPhone har fortsatt 5 faner.
  - Dette mangler sammenlignet med Skjold-appen:
    - mikrofonmåling
    - QR-skanning
    - automatisk tilkobling til oppsett-nettet
    - BLE
    - innstillinger for LED-stripen
    - radiofavoritter
- Versjon 0.3.0. TestFlight og Android er bygget.
- Statussiden (`musikk/server/src/statusside.ts`) viser en pen side når serveren bytter, oppdaterer eller er nede. Reserveserveren til eieren kjører gammel kode og må bygges på nytt (`musikk/docker-compose.reserve.yml`).

**Torden**
- Versjon 0.10.0 og Android på nivå med iPhone (PR 679 og 681).
- Mac-bygget trenger `torden/src` i sparse checkout (PR 682).

**Skjold Touch** (i `pult-forsterker`)
- Bryter, lys, volumhjul, LED-stripe og ReSpeaker-mikrofon er på plass.
- Volumhjulet og volumsøylen er snudd.
- Nye effekter for LED-stripen (pust, fast farge, regnbue, bølge, komet, gnister), med valg i appen.
- Utgitt i `skjold-v0.1.333` (18.12.2026).

**S1 rev F** (i `pult-forsterker`)
- Skjermen ble negativ etter et fall: hvit bakgrunn, og gull ble blått. Det er sannsynligvis polariseringsfilmen, altså maskinvare.
- `SKJOLD_UI_INVERTER=1` retter det i programvare, både på skjermen og på oppstartsskjermen (PR 680 og 681).

**Appvelgeren** åpnes ved høyre kant overalt (skjold PR 685).

## 6. Åpne saker

- **S1 mistet Wi-Fi** etter oppdatering og omstart. Ingen endring i koden ser ut til å være årsaken.
  - Sjekk først om oppsett-nettet «Skjold-oppsett-XXXX» har tatt over. Det starter etter 3 minutter uten nett.
  - Kjør `nmcli dev`, `nmcli con show`, `rfkill list` og NetworkManager-loggen.
- **Skjold Helse:** eieren har ikke bestemt om det skal være en egen app eller en del av Skjoldlab.
- **Ollama i Skjoldlab får tidsavbrudd** (5 sekunder i `lab/server/ai/control.js`). Det er trolig oppsettet hos eieren:
  - `OLLAMA_HOST=0.0.0.0`
  - brannmuren for port 11434
  - IP-en kan ha endret seg
- **Ting eieren må gjøre selv:**
  - bygge reserveserveren til Musikk på nytt
  - opprette Skriv og Kontor i App Store Connect
  - sette `KLANG_PUBLIC_URL`
  - bytte et radiopassord som ble lekket
  - ta backup av nøkkelen som signerer Android-appene
- **Overgangen**, trinn 2 og 3 i `docs/MIGRERING.md`:
  - flytte utgivelsene fra `.github/workflows-venter/`
  - gå gjennom koden for private adresser før repoet blir offentlig
  - arkivere de gamle repoene

## 7. Nyttige kommandoer

```bash
# Alle testene som sjekk.yml kjører
cd pi && python3 -m pytest -q tests
cd skjold/app && npx tsc --noEmit -p . && npm run build
cd musikk/server && npm test
cd huske && npm test
cd skriv && pnpm test && pnpm --filter @kobling/web build
```

```bash
# Appvelgeren etter endring i malen
node scripts/appvelger/lag-appvelger.mjs && node scripts/appvelger/lag-appvelger.mjs --sjekk
```

```bash
# Musikk-appen i Xcode (på Macen, Node 22 og CocoaPods)
cd musikk/app && npm ci && cd ios && pod install && cd .. && open ios/SkjoldKlang.xcworkspace
```

## 8. Regelfilene i undermappene

| Fil | Gjelder |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Hele repoet: mappene, hvordan delene henger sammen, reglene |
| [lab/CLAUDE.md](lab/CLAUDE.md) | Skjoldlab, Kalender og Huske: strenge regler (tokens, «Ikke fjern funksjoner», CHANGELOG) |
| [lab/apps/ios/CLAUDE.md](lab/apps/ios/CLAUDE.md) | Apple-appene til Skjoldlab og Kalender (XcodeGen) |
| [skjold/ios/CLAUDE.md](skjold/ios/CLAUDE.md) | Skjold-appen for iPhone og Mac |
| [musikk/app/CLAUDE.md](musikk/app/CLAUDE.md) | Musikk-appen (Expo, Xcode, klokka, widgeten) |
| [bilder/app/CLAUDE.md](bilder/app/CLAUDE.md) | Bilder-appen (Expo) |
| [media/CLAUDE.md](media/CLAUDE.md) | Skjold Media: Liquid Glass, innloggingsmalen, Plex-oppsett med Silo-stil |
| [notat/CLAUDE.md](notat/CLAUDE.md) | Skjold Notat (React, Capacitor, Electron) |
| [torden/apps/apple/CLAUDE.md](torden/apps/apple/CLAUDE.md) | Torden for iPhone, iPad og Mac (XcodeGen) |

API-kontraktene ligger i `*/docs/KONTRAKT.md` (Drive, Bilder, Glimt, Torden, Huske, Bifrost), `docs/api/` og `lab/shared/schemas/`.

**Skjold S1** (modellene som skal printes, bilder av delene, skjermbilder av skjermen, dokumentasjon og kode): [docs/s1/README.md](docs/s1/README.md).

**Skjold Touch** (bilder, skjermbilder av skjermen, dokumentasjon og kode; ingen printfiler ennå): [docs/touch/README.md](docs/touch/README.md).
