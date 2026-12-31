# Skjold Drive for Mac og Windows

Synkprogrammet for Skjold Drive. Det ligger i menylinjen på Mac og i systemstatusfeltet på Windows, og holder
mappen **Skjold Drive** på maskinen i synk med din egen Skjold Drive-server (begge veier).

Bygget med Tauri 2: Rust for synk-motoren og programmet, og en liten web-UI i TypeScript for innstillingsvinduet.
Identifier `no.kristo.skjold.drive.desktop`. Lisens MIT.

## Windows – filer på forespørsel (0.1.2)

Bruk Windows 10 (versjon 1809 eller nyere) eller Windows 11 og en lokal NTFS-mappe utenfor OneDrive og andre synkmapper. Logg inn og velg «Åpne i Filutforsker». La programmet kjøre. Mappene du har valgt i innstillingene vises med filnavn, størrelse og dato før innholdet hentes. Alle mapper er valgt som standard. Ved lesing henter Windows innholdet gjennom Cloud Files. Også forhåndsvisning, antivirus og andre programmer kan be om innhold. En fil du aldri har åpnet krever nett.

Lokale filer fra før oppgraderingen blir liggende. Dra inn nye filer for å laste dem opp. Sletting synkroniseres også. Ikke slett filer for å spare diskplass. Registreringen er knyttet til konto og server. Velg en egen mappe når du bytter konto. Hvis Windows avviser registreringen, stopper synken i stedet for å laste ned hele kontoen.

## Dette gjør programmet

- **Pålogging** med serveradresse og brukernavn/passord, eller **«Logg inn med Skjold»**: programmet henter
  `GET /api/auth/skjold/config`, åpner innloggingen i nettleseren (PKCE S256) og får svaret tilbake på
  `skjolddrive-desktop://auth`. Koden byttes med `POST /api/auth/skjold/app`. Tokenet lagres i nøkkelringen
  (Nøkkelring på Mac, Legitimasjonsbehandling på Windows), aldri i klartekst.
- **Mappe:** standard `~/Skjold Drive` (Mac) og `%USERPROFILE%\Skjold Drive` (Windows). Kan endres.
- **Toveis synk:**
  - Lokal tilstand i SQLite (sti, etag, mtime, størrelse og siste cursor) i programmets datamappe.
  - Endringer fra serveren med `GET /api/changes`, og long-poll mot `/api/changes/wait` for å få dem med en gang.
  - Lokale endringer med `notify` (med 1,5 s debounce), og en full runde hvert tiende minutt.
  - Opplasting med `If-Match`; 412 betyr konflikt. Filer over 50 MB lastes opp i biter (`/api/uploads`) og
    fortsetter etter brudd.
  - Nedlasting til en midlertidig fil i samme mappe, som så flyttes på plass (atomisk).
  - **Konflikt** (endret begge steder): serverens versjon beholder navnet, og din blir
    «navn (konflikt fra <enhet> <dato>).ext» og lastes opp. Du får et varsel. Har filene samme innhold
    (sha256 = etag), er det ingen konflikt.
  - Sletting lokalt går til **serverens papirkurv**. Navnebytte lokalt blir en flytting på serveren.
  - Flytting på serveren flyttes lokalt uten ny nedlasting.
  - Ignoreres: `.DS_Store`, `Thumbs.db`, `desktop.ini`, `~$*`, `*.tmp`, `._*`, `.~lock.*` og lignende.
  - **Selektiv synk:** velg bort mapper på toppnivå. Lokale kopier fjernes (filer du har endret, røres ikke);
    filene blir på serveren.
  - Pause/fortsett og valgfri båndbreddegrense for opp- og nedlasting.
  - Mangler mappen (f.eks. en frakoblet disk), stopper synken i stedet for å slette alt på serveren.
  - Ved lesefeil i en undermappe eller ved henting av filmetadata avbrytes synkrunden før endringer utføres. Neste runde skanner på nytt.
- **Menylinje / systemstatusfelt:** status (synkronisert / synker n filer / feil), åpne mappen, åpne Drive på
  nett, synk nå, pause, innstillinger, avslutt. Starter ved innlogging (kan slås av).
- **Innstillingsvindu** i Skjold-stil: kontoen med profilbilde (med Skjold-ringen når `/api/me` gir `ring`),
  lagringsmåler, mappe, selektiv synk og valg.

## Mappene

| Sti | Hva |
|---|---|
| `synk/` | Synk-motoren (ren Rust, uten Tauri): `plan.rs` (hva som skal gjøres), `motor.rs` (utfører), `api.rs`, `tilstand.rs` (SQLite), `ignorer.rs`, `konflikt.rs`, `skann.rs`, `strupe.rs`, `pkce.rs` |
| `synk/tests/falsk_server.rs` | Tester mot en liten falsk Skjold Drive-server i minnet |
| `synk/tests/ekte_server.rs` | Toveis synk mot den ekte serveren (`drive/server`) når `SKJOLD_DRIVE_TEST_URL` er satt |
| `src-tauri/` | Programmet: menylinjen, kommandoene til vinduet, innlogging, nøkkelringen, innstillingene |
| `src/` | Innstillingsvinduet (Vite + TypeScript, ingen rammeverk) |
| `scripts/ikoner.sh` | Lager ikonene fra logoen i `drive/merke/` |

## Utvikling

```sh
cd drive/desktop
npm install
cargo test -p skjold-drive-synk   # synk-motoren, uten Tauri
# Mot den ekte serveren (start den med midlertidige mapper, se drive/README.md):
SKJOLD_DRIVE_TEST_URL=http://localhost:8484 cargo test -p skjold-drive-synk --test ekte_server
npm run dev                       # programmet med web-UI-en fra Vite
npm run build                     # .app/.dmg på Mac, .msi/.exe på Windows
```

På Linux trenger Tauri `libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev`.

Serveradressen kan være `http://192.168.1.20:8484` på hjemmenettet eller `https://drive.eksempel.no`.

## Ikonet

Ikonene lages av `scripts/ikoner.sh` fra logoen i `drive/merke/`: programikonet (icns, ico, png) fra
`skjold-drive-1024.png`, og menylinje-ikonet på Mac (`src-tauri/icons/meny-mal.png`, et malbilde macOS farger selv) fra
`skjold-drive-ikon-flat-mork.svg`. Innstillingsvinduet viser `skjold-drive-ikon.svg`. Arbeidsflyten kjører
`ikoner.sh` før bygget.

## Bygg i GitHub Actions

`.github/workflows-venter/drive-desktop.yml` kjører testene og bygger `.dmg` (universal) på macOS og `.msi`/`.exe`
på Windows, og laster dem opp som artefakter. Den ligger i `workflows-venter/` til overgangen (trinn 2).
Programmet er ikke signert ennå: på Mac må det åpnes med høyreklikk › Åpne første gang, og på Windows kan
SmartScreen advare (Mer info › Kjør likevel).

### Høyreklikk og oppdateringer i Windows (0.1.4)

Høyreklikk på en synkronisert fil eller undermappe. På Windows 11 bruker Drive den innebygde skyfilmenyen i Filutforsker. Windows velger hvilke handlinger som vises ut fra lagringsstatus og systemspråk. De klassiske handlingene finnes også som reserve. «Behold alltid på denne enheten» henter innholdet og fester det lokalt. «Frigjør plass» fjerner bare lokale data når synken og kontrollen mot serveren er fullført. Mappenavn og filer forblir synlige. Fortsett synkroniseringen før du bruker valgene.

Velg «Se etter oppdateringer» i vinduet og deretter «Installer» når en nyere versjon er tilgjengelig. Installer 0.1.3 manuelt første gang. Tauri kontrollerer signatur og versjon for begge pakketyper. Dette er en egen signatur for oppdateringer, ikke et Authenticode-sertifikat.

Ved ny versjon økes de fire versjonsfeltene (npm, Tauri, Rust og Cloud Files) og låsefilene oppdateres. Kjør «Skjold Drive for Mac og Windows» på main og velg publiser_windows etter grønne kontroller. Signeringsnøkkelen ligger i DRIVE_WINDOWS_UPDATER_KEY i GitHub Secrets. Ikke bytt nøkkel uten en plan for eksisterende klienter.
