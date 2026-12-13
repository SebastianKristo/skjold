# Skjold Dokument, Regneark og Presentasjon for Mac og Windows

Tre egne programmer på Mac og Windows fra samme kode, bygget med Tauri 2 (samme versjoner som Skjold Drive for Mac og
Windows, `drive/desktop`). Lisens MIT.

| Program | Identifier | Oppsett | Filtyper | «Logg inn med Skjold» |
|---|---|---|---|---|
| **Skjold Dokument** | `no.kristo.skjold.dokument` | `src-tauri/tauri.dokument.conf.json` | .docx .odt .doc .rtf .txt | `skjolddokument-desktop://auth` |
| **Skjold Regneark** | `no.kristo.skjold.regneark` | `src-tauri/tauri.regneark.conf.json` | .xlsx .ods .xls .csv | `skjoldregneark-desktop://auth` |
| **Skjold Presentasjon** | `no.kristo.skjold.presentasjon` | `src-tauri/tauri.presentasjon.conf.json` | .pptx .odp .ppt | `skjoldpresentasjon-desktop://auth` |
| Skjold Kontor (alle tre) | `no.kristo.skjold.kontor` | `src-tauri/tauri.conf.json` alene | alle over | `skjoldkontor-desktop://auth` |

**Slik henger det sammen:** `tauri.conf.json` er Skjold Kontor. For de tre andre legges et lite overlag oppå med
`tauri build --config src-tauri/tauri.dokument.conf.json` (Tauri slår dem sammen): `identifier`, `productName`,
ikonene (`src-tauri/icons/<app>/`), filtilknytningene og skjemaet for innloggingen. Koden er den samme; Rust ser
hvilket program det er ut fra `identifier` (`src-tauri/src/variant.rs`), og startvinduet får det i adressen
(`index.html?app=dokument`). Hvert program har egne innstillinger, egen innlogging i nøkkelringen og egen
«ett vindu»-lås, så alle tre kan være åpne samtidig. En test (`cargo test`) sjekker at overlagene stemmer med
`variant.rs`.

## Bygg på Macen

```sh
cd kontor/desktop
./scripts/mac.sh dokument        # → target/release/bundle/macos/Skjold Dokument.app og bundle/dmg/Skjold Dokument_0.1.0_aarch64.dmg
./scripts/mac.sh regneark        # Skjold Regneark
./scripts/mac.sh presentasjon    # Skjold Presentasjon
./scripts/mac.sh dokument --universal   # Apple Silicon og Intel: target/universal-apple-darwin/release/bundle/…
```

Skriptet sjekker Node, Rust og Xcode-verktøyene, kjører `npm ci` og `npx tauri build --config …`, og sier hvor
`.app` og `.dmg` havnet. Uten signering: høyreklikk › Åpne › Åpne første gang. Med `APPLE_SIGNING_IDENTITY` (og
`APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` for notarisering) i miljøet blir programmet signert.

**Programmet trenger nett.** Redigeringen skjer i Skjold Kontor (motoren) på serveren. Programmet snakker bare med
**Skjold Drive** (filer, maler og engangslenker), aldri med motoren.

## Dette gjør programmet

- **Startvinduet** (samme som `/kontor/ny` i Drive-web, fila `drive/web/src/startvindu/startvindu.ts`, med bare
  programmets egne maler og filer i Skjold Dokument, Regneark og Presentasjon): smal skinne
  med profil, Hjem, Ny, Nylig, Delt og Åpne; **Maler** som sider; **Anbefalt** (det andre har delt med deg); fanene
  **Nylig / Favoritter / Delt med meg** over en tabell med «Sist åpnet av deg»; **Avbryt** og **Opprett** nede til
  høyre. Tittellinja viser «Skjold Dokument» (eller Regneark, Presentasjon) i midten og søk til høyre. På Mac ligger
  trafikklysene i tittellinja (`titleBarStyle: Overlay`), loddrett midt i den (46 px), med 84 px plass til venstre
  (14 px i fullskjerm). Dra i tittellinja flytter vinduet, dobbeltklikk zoomer.
- **Ett vindu per dokument.** Programmet ber Drive om en engangslenke (`POST /api/kontor/lenke`, 2 minutter, bare én
  gang) og åpner Drive sin Kontor-side i et eget vindu med filnavnet som tittel. Er dokumentet åpent fra før, kommer
  vinduet fram. Dokumentvinduene er vanlige nettsider uten tilgang til programmets kommandoer.
- **Dokumentvinduet på Mac** (desember 2026, `src-tauri/src/dokvindu.rs`): ingen egen tittellinje
  (`titleBarStyle: Overlay`). Trafikklysene står i motorens tittellinje, som er tegnet som i kontorprogrammene på Mac:
  «Lagre automatisk», Hjem, Lagre, Angre, Gjør om, Skriv ut og ⋯ til venstre, navnet i midten, kommentarer,
  «Redigerer ⌄», Del ⌄ og søk til høyre, så fanene, båndet, arket og statuslinja (se `kontor/README.md`). Vinduet
  flyttes ved å dra i tittellinja, og dobbeltklikk zoomer. Slik er det koblet:
  - Programmet legger `window.__skjoldSkrivebord = {os, app}` i alle rammer før sidene lastes. Motoren (`kontor/tema/
    branding.js`) ser det og legger plass til trafikklysene (`html.skjold-mac`) og skjuler Fil-fanen (den er i
    menylinja).
  - I Drive-siden (bare hovedrammen) tar et lite skript imot `{skjoldVindu: …}` fra motorrammen og sender det videre:
    «dra» og «zoom» til vinduet, resten som hendelsen `skjold-dok` (Hjem, filer fra motoren). Programmet sender
    kommandoer til motoren med `window.__skjoldTilMotor(...)` (`Skjold_Skrivebord`).
  - Programmet legger selv plass til trafikklysene og dra-flaten i tittellinja (`MAC_TITTELLINJE` i `dokvindu.rs`), så
    det virker også når serveren har en eldre motor: 84 px til venstre i motorens tittellinje (`#skjold-topp`) og i
    Drive sin reservelinje (`.kontor-topp`), linja er 44 px høy, og lysene står loddrett midt i den (16, 15).
    Dra i tomme deler av linja flytter vinduet, dobbeltklikk zoomer, knapper og felt drar ikke. I fullskjerm er
    lysene borte, og plassen tas bort (klassen `skjold-fullskjerm`, sjekket når vinduet endrer størrelse).
  - Drive-siden får bare fire tillatelser, lagt til mens programmet kjører, for akkurat den serveren og bare vinduene
    `dok-*`: flytte vinduet, zoome det, se om det er i fullskjerm og sende hendelser. Tillatelsene gjelder både
    adressen brukeren skrev inn og adressen Drive gir lenken med (bak en proxy kan de være ulike). Den kan fortsatt
    ikke kalle programmets kommandoer.
- **Lagre en kopi** (⌘/Ctrl+⇧+S, `lagre.html`): et lite ark over dokumentet med **Navn**, **Plassering** (Skjold Drive
  med mappene, eller «På min Mac» / «På denne PC-en», som åpner systemets lagre-dialog) og **Filformat** (Dokument:
  DOCX, ODT, PDF, RTF, TXT, HTML, EPUB; Regneark: XLSX, ODS, PDF, CSV; Presentasjon: PPTX, ODP, PDF), og **Avbryt** og
  **Lagre** (gull). Motoren lager fila (`downloadAs` med `DownloadAsPostMessage`), og programmet skriver den dit du
  valgte: til maskinen, eller til Drive med et ledig navn (`PUT /api/files/upload`, ingenting skrives over). En fil
  fra motoren tas bare imot når programmet venter på den (tilfeldig id fra samme vindu).
- **Skriv ut** (⌘/Ctrl+P eller knappen): motoren lager en PDF, og programmet åpner den i Forhåndsvisning (Mac) eller
  PDF-programmet (Windows), der du skriver ut. Vevvisningen i programmet har ingen utskriftsdialog for rammer.
- **«Lagre automatisk»**: bryteren i tittellinja (huskes for alle dokumenter). Av: «Ikke lagret» til du trykker
  Lagre. **Merk:** motoren tar likevel vare på endringene i bakgrunnen, så ingenting går tapt. Det kan ikke slås av fra
  programmet uten endringer i Drive.
- **Menylinja** (norsk). Valgene for dokumentet går til vinduet som har fokus. Motoren tar hurtigtastene selv først
  når dokumentet har fokus, så ingenting kjøres to ganger:
  - Fil: Nytt dokument / Nytt regneark / Ny presentasjon (⌘/Ctrl+N; i Skjold Kontor også ⌘/Ctrl+⌥/Alt+N og
    ⌘/Ctrl+⌥/Alt+⇧+N), Ny fra mal (⌘/Ctrl+⇧+N), Åpne fra Skjold Drive (⌘/Ctrl+⇧+O), Åpne fra Mac (⌘/Ctrl+O), Lukk,
    Lagre (⌘/Ctrl+S), Lagre en kopi (⌘/Ctrl+⇧+S), Eksporter (PDF og formatene over, rett til maskinen), Lagre
    automatisk av/på, Skriv ut (⌘/Ctrl+P)
  - Rediger: Angre (⌘Z), Gjør om (⌘⇧Z), Klipp ut, Kopier, Lim inn, Lim inn uten formatering, Merk alt, Søk (⌘F),
    Søk og erstatt (⌘⌥F)
  - Vis: Utskriftsoppsett, Weboppsett, Navigator (Dokument), Normal og Sideskift (Regneark), Linjal, Statuslinje,
    Fokus, Zoom inn/ut (⌘= / ⌘-), Faktisk størrelse (⌘0), Mørkt tema
  - Sett inn: sideskift, fotnote, sidetall, innholdsfortegnelse (Dokument); rader, kolonner, ark, funksjon,
    pivottabell (Regneark); lysbilde (Presentasjon); tabell, bilde, diagram, lenke (⌘K), kommentar (⌘⌥M), spesialtegn
  - Format: fet (⌘B), kursiv (⌘I), understreket (⌘U), gjennomstreket, hevet/senket, skrift (⌘D), avsnitt, lister,
    sideoppsett og spalter (Dokument), celler (⌘1) og betinget formatering (Regneark), fjern formatering
  - Verktøy: stavekontroll, synonymer, ordtelling og spor endringer (Dokument), målsøking, sorter og autofilter
    (Regneark), kontroller tilgjengelighet
  - Vindu: Minimer, Zoom, Fullskjerm, Startvindu. Hjelp.
- **Dobbeltklikk i Finder og Utforsker:** hvert program har filtilknytninger for sine typer: `.docx .doc .odt .rtf
  .txt` (Skjold Dokument), `.xlsx .xls .ods .csv` (Skjold Regneark) og `.pptx .ppt .odp` (Skjold Presentasjon). Rolle *Editor*, rang *Alternate*: programmet står i «Åpne med»
  uten å ta over som standard. Velg det som standard selv (Mac: Vis info → Åpne med → Endre alle; Windows: Åpne med →
  Velg en annen app → Bruk alltid).
- **«Åpne fra maskinen»** (og dobbeltklikk, og filer dratt til ikonet i Dock): filen lastes opp til mappa
  **«Skjold Kontor»** i Drive (`PUT /api/kontor/last-opp`, ledig navn hvis det finnes fra før) og åpnes. Redigeringen
  skjer i Drive-kopien, ikke i filen på maskinen.
- **«Logg inn med Skjold»** (PKCE, programmets egen adresse i tabellen over) eller brukernavn og passord. Tokenet ligger i
  nøkkelringen (Nøkkelring på Mac, Legitimasjonsbehandling på Windows), aldri i klartekst og aldri i nettsiden.

## Utvikling

```sh
cd kontor/desktop
npm ci
npm run dev:web        # bare startvinduet i nettleseren, med eksempeldata (http://localhost:5179/?app=regneark)
npm run build          # TypeScript og Vite (startvinduet)
cd src-tauri && cargo test   # Rust-testene (adresser, filtyper, PKCE, svaret fra Skjold, argumentene)
npm run dev            # hele programmet (Tauri), som Skjold Kontor
npx tauri dev --config src-tauri/tauri.dokument.conf.json   # som Skjold Dokument
npx tauri build --config src-tauri/tauri.regneark.conf.json # .app/.dmg på Mac, .msi/.exe på Windows
```

På Linux trenger Tauri `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev`.

## Mappene

| | |
|---|---|
| `src/main.ts` | Innloggingen og startvinduet (kildene: Rust-kommandoene, eller eksempeldata uten Tauri) |
| `src/demo.ts` | Eksempeldata til å se på startvinduet i en nettleser |
| `src-tauri/src/lib.rs` | Vinduene, menyene, filtilknytningene, innloggingen og kommandoene |
| `src-tauri/src/variant.rs` | De fire programmene: navn, identifier, programmer, filtyper og skjema (med tester mot overlagene) |
| `src-tauri/tauri.<app>.conf.json` | Overlagene for Skjold Dokument, Regneark og Presentasjon |
| `scripts/mac.sh` | Bygger ett program for Mac på denne maskinen |
| `src-tauri/src/drive.rs` | Den lille klienten mot Drive og PKCE (med tester) |
| `src-tauri/src/nokkelring.rs` | Tokenet i nøkkelringen (kopi fra `drive/desktop`) |
| `scripts/ikoner.sh` | Ikonene fra `kontor/merke/skjold-<app>-1024.png` (`bash scripts/ikoner.sh dokument`) |

Hvorfor ikke synk-motoren i `drive/desktop/synk`? Den er laget for toveis synk (SQLite, filovervåking), og PKCE-delen
har Drive sin adresse tilbake fast. Kontor trenger bare noen få kall, så klienten her er liten og egen.

## Installer fra arbeidsflyten

`.github/workflows/kontor-desktop.yml` (Actions → «Kontor – Mac og Windows» → Run workflow, eller ved push til main)
kjører testene og bygger `.dmg` (universal, Apple Silicon og Intel) og `.msi`/`.exe` for hvert av de tre programmene.
Last ned fra kjøringen under **Artifacts**: `skjold-dokument-mac`, `skjold-dokument-windows`, `skjold-regneark-mac` …
Den samlede Skjold Kontor bygges når du starter arbeidsflyten selv og krysser av for den.

- **Mac:** åpne `.dmg`, dra programmet (f.eks. Skjold Dokument) til Programmer. Usignert: første gang høyreklikk › Åpne › Åpne. Med
  hemmelighetene `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY` (og `APPLE_ID`,
  `APPLE_PASSWORD`, `APPLE_TEAM_ID` for notarisering) blir den signert.
- **Windows:** kjør `.exe` (eller `.msi`). SmartScreen kan advare: Mer info › Kjør likevel.
