# Skjold Kontor for Mac og Windows

Dokument, Regneark og Presentasjon som et eget program på Mac og Windows. Bygget med Tauri 2 (samme versjoner som
Skjold Drive for Mac og Windows, `drive/desktop`). Identifier `no.kristo.skjold.kontor`. Lisens MIT.

**Programmet trenger nett.** Redigeringen skjer i Skjold Kontor (motoren) på serveren. Programmet snakker bare med
**Skjold Drive** (filer, maler og engangslenker), aldri med motoren.

## Dette gjør programmet

- **Startvinduet** (samme som `/kontor/ny` i Drive-web, fila `drive/web/src/startvindu/startvindu.ts`): smal skinne
  med profil, Hjem, Ny, Nylig, Delt og Åpne; **Maler** som sider; **Anbefalt** (det andre har delt med deg); fanene
  **Nylig / Favoritter / Delt med meg** over en tabell med «Sist åpnet av deg»; **Avbryt** og **Opprett** nede til
  høyre. Tittellinja viser «Skjold Dokument» (eller Regneark, Presentasjon) i midten og søk til høyre. På Mac ligger
  trafikklysene i tittellinja (`titleBarStyle: Overlay`).
- **Ett vindu per dokument.** Programmet ber Drive om en engangslenke (`POST /api/kontor/lenke`, 2 minutter, bare én
  gang) og åpner Drive sin Kontor-side i et eget vindu med filnavnet som tittel. Er dokumentet åpent fra før, kommer
  vinduet fram. Dokumentvinduene er vanlige nettsider uten tilgang til programmets kommandoer.
- **Menyene og hurtigtastene** (norsk):
  - Fil: Nytt dokument (⌘/Ctrl+N), Nytt regneark (⌘/Ctrl+⌥/Alt+N), Ny presentasjon (⌘/Ctrl+⌥/Alt+⇧+N),
    Ny fra mal (⌘/Ctrl+⇧+N), Åpne fra maskinen (⌘/Ctrl+O), Startvindu (⌘/Ctrl+⇧+O), Lukk vindu (⌘/Ctrl+W)
  - Rediger: Angre, Gjenta, Klipp ut, Kopier, Lim inn, Merk alt. Vindu: Minimer, Zoom, Fullskjerm. Hjelp.
  - Inne i dokumentet gjelder motorens egne snarveier (⌘/Ctrl+B, ⌘/Ctrl+S, ⌘/Ctrl+P …).
- **Dobbeltklikk i Finder og Utforsker:** filtilknytninger for `.docx .doc .odt .rtf` (Dokument), `.xlsx .xls .ods
  .csv` (Regneark) og `.pptx .ppt .odp` (Presentasjon). Rolle *Editor*, rang *Alternate*: programmet står i «Åpne med»
  uten å ta over som standard. Velg det som standard selv (Mac: Vis info → Åpne med → Endre alle; Windows: Åpne med →
  Velg en annen app → Bruk alltid).
- **«Åpne fra maskinen»** (og dobbeltklikk, og filer dratt til ikonet i Dock): filen lastes opp til mappa
  **«Skjold Kontor»** i Drive (`PUT /api/kontor/last-opp`, ledig navn hvis det finnes fra før) og åpnes. Redigeringen
  skjer i Drive-kopien, ikke i filen på maskinen.
- **«Logg inn med Skjold»** (PKCE, `skjoldkontor-desktop://auth`) eller brukernavn og passord. Tokenet ligger i
  nøkkelringen (Nøkkelring på Mac, Legitimasjonsbehandling på Windows), aldri i klartekst og aldri i nettsiden.

## Utvikling

```sh
cd kontor/desktop
npm ci
npm run dev:web        # bare startvinduet i nettleseren, med eksempeldata (http://localhost:5179)
npm run build          # TypeScript og Vite (startvinduet)
cd src-tauri && cargo test   # Rust-testene (adresser, filtyper, PKCE, svaret fra Skjold, argumentene)
npm run dev            # hele programmet (Tauri)
npm run build:app      # .app/.dmg på Mac, .msi/.exe på Windows
```

På Linux trenger Tauri `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev`.

## Mappene

| | |
|---|---|
| `src/main.ts` | Innloggingen og startvinduet (kildene: Rust-kommandoene, eller eksempeldata uten Tauri) |
| `src/demo.ts` | Eksempeldata til å se på startvinduet i en nettleser |
| `src-tauri/src/lib.rs` | Vinduene, menyene, filtilknytningene, innloggingen og kommandoene |
| `src-tauri/src/drive.rs` | Den lille klienten mot Drive og PKCE (med tester) |
| `src-tauri/src/nokkelring.rs` | Tokenet i nøkkelringen (kopi fra `drive/desktop`) |
| `scripts/ikoner.sh` | Ikonene fra `kontor/merke/skjold-kontor-ikon.svg` |

Hvorfor ikke synk-motoren i `drive/desktop/synk`? Den er laget for toveis synk (SQLite, filovervåking), og PKCE-delen
har Drive sin adresse tilbake fast. Kontor trenger bare noen få kall, så klienten her er liten og egen.

## Installer fra arbeidsflyten

`.github/workflows/kontor-desktop.yml` (Actions → «Kontor – Mac og Windows» → Run workflow, eller ved push til main)
kjører testene og bygger `.dmg` (universal, Apple Silicon og Intel) og `.msi`/`.exe`. Last ned fra kjøringen under
**Artifacts**: `skjold-kontor-mac` og `skjold-kontor-windows`.

- **Mac:** åpne `.dmg`, dra Skjold Kontor til Programmer. Usignert: første gang høyreklikk › Åpne › Åpne. Med
  hemmelighetene `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` (og `APPLE_ID`,
  `APPLE_PASSWORD`, `APPLE_TEAM_ID` for notarisering) blir den signert.
- **Windows:** kjør `.exe` (eller `.msi`). SmartScreen kan advare: Mer info › Kjør likevel.
