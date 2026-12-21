# Skjold Drive

Filene dine på din egen server: mapper, deling, versjoner, papirkurv, søk, synk og WebDAV. Vår egen kode (MIT).
Produktsiden: [docs/produkter/drive.md](../docs/produkter/drive.md). API og arkitektur: [docs/KONTRAKT.md](docs/KONTRAKT.md)
(v1.2: Hjem, Aktivitet, prosjekter, etiketter, festede og mappefarger).

| Mappe | Hva |
|---|---|
| `server/` | API, WebDAV, lagring, miniatyrer, deling, versjoner, Skjold-innlogging og -kobling. Port 8484 |
| `web/` | Web-appen (Vite + Preact). Bygges inn i Docker-imaget og serveres av serveren |
| `app/` | Appen for iPhone, iPad og Android (Expo) |
| `desktop/` | Synkprogrammet for Mac og Windows (Tauri 2) |
| `mac/` | Skjold Drive i Finder: Mac-app med File Provider-utvidelse (SwiftUI). Plassering under Steder, filer på forespørsel, lagre rett fra alle programmer ([README](mac/README.md)) |
| `lager/` | Skjold Drive Lager: en mappe på TrueNAS eller en annen maskin som disk i Drive ([README](lager/README.md)) |
| `merke/` | Logoen. `node merke/lag-merke.mjs` lager SVG og PNG (sharp fra `server/`) |
| `Dockerfile` | Server + web, med ffmpeg, pdftoppm og cloudflared (sjekket med SHA-256) |

## Utvikle

```bash
cd drive/server && npm ci
DATA_DIR=./tmp/data FILES_DIR=./tmp/filer npm run dev        # http://localhost:8484
cd drive/web && npm ci && npm run dev                          # http://localhost:5173, /api og /dav går til 8484
```

Tester: `cd drive/server && npm test` (innlogging, filer, biter, synk, deling, WebDAV, miniatyrer og Skjold Cloud mot en
falsk Skjold Cloud). Bygg web: `cd drive/web && npm run build`.

## Lagring

- `/data/drive.db`: SQLite (WAL) med brukere, økter, metadata, deling, versjonslisten og endringsloggen.
- `/filer/<brukernavn>/…`: filene, som vanlige filer.
- `/filer/.skjold/versjoner/<fil-id>/<versjon>`: eldre versjoner. `/filer/.skjold/papirkurv/<bruker>/<id>`: papirkurven.
- `/data/cache/thumbs/`: miniatyrer (tas ikke med i backup).

## Miljøvariabler (serveren)

| Variabel | Standard | |
|---|---|---|
| `PORT` | `8484` | |
| `DATA_DIR` / `FILES_DIR` | `/data` / `/filer` | |
| `WEB_DIR` | | Den bygde web-appen (`web/dist`) |
| `PUBLIC_URL` | | Adressen i delte lenker |
| `ADMIN_USERNAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | | Lager administratoren ved første start |
| `SKJOLD_CLOUD_KEY` | | Koblingsnøkkel. Serveren kobler seg til Skjold Cloud selv |
| `SKJOLD_CLOUD_URL` / `OIDC_ISSUER` | `https://hjem.skjold-lab.com` | |
| `SKJOLD_CLOUD_REMOTE` | `drive` | Navnet på Skjold-adressen, eller `false` |
| `SKJOLD_LOCAL_URL` | maskinens IP | F.eks. `http://192.168.1.20:8484` |
| `SKJOLD_SKRIV_URL` | | Adressen til Skjold Skriv (snarveier og «Ny»). Flere med komma. Administrasjon går foran |
| `SKJOLD_NOTAT_URL` | | Adressen til Skjold Notat, som over |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | | Bare uten Skjold Cloud-kobling |
| `OIDC_AUTO_REGISTER` | `false` | Nye Skjold-kontoer får bruker uten å være medlem |
| `VERSIONS_KEEP`, `VERSIONS_DAYS` | `30`, `90` | |
| `TRASH_DAYS` | `30` | |
| `SLETTET_DAGER` | `7` | Det som tømmes fra papirkurven, ligger så mange dager i en sikkerhetsbuffer bare administratoren kan hente fra. `0` slår det av |
| `MASSE_GRENSE`, `MASSE_MINUTTER` | `500`, `10` | Så mange slettede eller overskrevne filer på så mange minutter gir et varsel (innbrudd eller løsepengevirus?). `0` slår det av |
| `LENKE_OPPLASTING_GB` | `10` | Opplasting via delelenke når eieren ikke har lagringsgrense: høyst så mye i alt per lenke (413 over). `0` = ingen grense |
| `MIN_LEDIG_GB` | `2` | Så mye ledig plass skal alltid være igjen på disken etter opplasting via delelenke (507 ellers) |
| `WATCH`, `SCAN_MINUTES` | `true`, `60` | Endringer gjort rett i `/filer` |
| `CHUNK_SIZE` | 8 MB | Bitene ved store opplastinger |
| `EKSTERNE_DISKER` | `true` | Eksterne disker med Skjold Drive Lager. `false` slår dem av |
| `LAGER_POLL_MS` | `25000` | Hvor lenge Lager venter på oppgaver i én spørring (under 100 s for Cloudflare) |
| `LAGER_BIT` | 16 MB | Største bit Drive leser fra Lager om gangen |
| `SMB_IMPORT` | `alle` | Hvem kan importere fra nettverksdeling (SMB): `alle`, `admin` eller `av`. Administrasjon går foran |
| `SMB_NOKKEL` | serverens hemmelighet | Egen nøkkel for passordene til lagrede delinger. Sett den hvis du vil at en kopi av `drive.db` alene ikke skal kunne gi passordene |
| `SMB_MAKS_FILER`, `SMB_MAKS_GB` | `100000`, `1000` | Grenser per import |
| `SMB_TIDSAVBRUDD` | `60` | Sekunder før et oppslag (eller en nedlasting som står stille) gir opp |
| `SMBCLIENT` | `smbclient` | Programmet for SMB (pakken `samba-client` i bildet) |

## Skjold Drive i Finder (Mac)

`mac/` er en innfødt Mac-app som legger Skjold Drive inn i Finder under **Steder**, som iCloud Drive. Kort fortalt:
installer appen (TestFlight), logg inn med serveradressen, og finn «Skjold Drive» i sidestolpen i Finder. Filene lastes
ned når du åpner dem, og du kan lagre rett i Skjold Drive fra alle programmer. Veiledning, oppbygging og signering:
[mac/README.md](mac/README.md). Bygges av `.github/workflows/drive-mac.yml`.

## Skybackup

Administratorer kan velge brukere, mapper og bare bilder for automatiske, krypterte kopier til Proton Drive (beta), Google Drive eller OneDrive. Se [oppsett og gjenoppretting](docs/SKYBACKUP.md).
