# Skjold Drive – arkitektur og API-kontrakt (v1)

Skjold Drive er filtjenesten i Skjold-familien, et selvhostet alternativ til Google Drive: mapper og filer, opplasting,
forhåndsvisning, deling med lenke og med andre Skjold-brukere, versjoner, papirkurv, søk, nylige og stjernemerkede,
synk med Mac og Windows, og apper for iPhone, iPad og Android. Koden er vår egen (MIT). Den bygger ikke på et annet
prosjekt. WebDAV gjør at Finder, Utforsker og Filer-appen kan åpne Drive direkte.

Alt brukervendt er på norsk. Design: Skjold-paletten (bakgrunn #0b0b0c, kort #141415, linjer #242426, tekst #f2f2ee,
dempet #8b8b86, gull #f0c46a / #d9a441), fontene Sora og IBM Plex Mono. Ordmerket er «SKJOLD Drive». Logoen er
original (ikke lik Google Drive, Dropbox, OneDrive eller iCloud): en avrundet flis med Skjold-gradienten og et motiv
av lagdelte ark/mappe. Kildene i `drive/merke/` (SVG + PNG 96/128/512/1024).

## Delene

| Mappe | Hva | Teknologi | Port |
|---|---|---|---|
| `drive/server` | API, WebDAV, lagring, miniatyrer, deling, versjoner, Skjold-innlogging og -kobling. Server også web-appen (`drive/web`) | Node 22, TypeScript, Fastify, `node:sqlite`, sharp, ffmpeg (videobilder), pdftoppm (PDF-bilder) | 8484 |
| `drive/web` | Web-appen | Vite + Preact (eller React), TypeScript | – |
| `drive/app` | Appen for iPhone, iPad og Android | Expo (React Native), TypeScript, expo-router | – |
| `drive/desktop` | Synkprogrammet for Mac og Windows (menylinje/systemstatusfelt, «Skjold Drive»-mappe) | Tauri 2 (Rust) + liten web-UI | – |
| `drive/merke` | Logoen | SVG/PNG | – |

## Lagring (viktig for Hytte Backup)

Filene lagres som **vanlige filer** i en vanlig mappestruktur, så backup og gjenoppretting virker uten Drive:

- `/data/drive.db` – SQLite (WAL): brukere, økter, metadata, deling, versjonsliste, endringslogg.
- `/filer/<brukernavn>/…` – brukerens filer, med samme navn og mapper som i appen (volum, f.eks. `/mnt/user/drive`).
- `/filer/.skjold/versjoner/<fil-id>/<versjon>` – eldre versjoner (standard: 30 versjoner eller 90 dager).
- `/filer/.skjold/papirkurv/<bruker>/<id>` – papirkurven (tømmes etter 30 dager).
- `/data/cache/` – miniatyrer (tas ikke med i backup).

Endringer gjort direkte i `/filer` (f.eks. over SMB) oppdages av en skanner (`fs.watch` + full skanning hver time).
Backup: `skjold-backup` tar `drive.db` av seg selv (SQLite i data-mappa). Hytte Backup: egen jobb for appdata og for
fil-mappa. Lokal kopi: fil-mappa monteres som `/bibliotek/drive` i `skjold-backup`.

## Datamodell (SQLite)

- `users` (id, username, email, name, avatar_url, role 'admin'|'user', password_hash null, skjold_sub null, quota_bytes null, created_at)
- `sessions` (token_hash, user_id, device_name, skjold 0|1, created_at, last_seen_at)
- `app_passwords` (id, user_id, name, hash, created_at, last_used_at) – for WebDAV
- `files` (id, owner_id, parent_id null, name, path (relativ til brukerens rot), type 'file'|'folder', size, mime, mtime,
  etag (sha256 av innhold, eller av mtime+størrelse for mapper), starred 0|1, trashed_at null, created_at, updated_at)
- `versions` (id, file_id, size, etag, mtime, created_at, path)
- `shares` (id, file_id, owner_id, kind 'link'|'user', token null, user_id null, role 'viewer'|'editor',
  password_hash null, expires_at null, allow_upload 0|1, created_at)
- `changes` (seq INTEGER PRIMARY KEY, user_id, file_id, path, op 'upsert'|'delete'|'move', from_path null, created_at)

## API (alle under /api, JSON, `Authorization: Bearer <token>` eller cookie `skjold_drive`)

Stier er alltid relative til brukerens rot og starter med `/` (`/Dokumenter/rapport.pdf`). `id` kan brukes i stedet
for `path` overalt (`?id=`).

Innlogging og konto (samme mønster som Skjold Bilder)
- `GET /api/setup` → `{needsAdmin}`; `POST /api/setup {username, email, password}` (første konto blir admin)
- `POST /api/auth/login {username|email, password, device_name?}` → `{token, user}`; `POST /api/auth/logout`
- `GET /api/auth/skjold/login?return_to=` → OIDC (PKCE S256) mot Skjold Cloud; `GET /api/auth/skjold/callback` → økt.
- Appene: `POST /api/auth/skjold/app {code, code_verifier, redirect_uri}` → `{token, user}`. Redirect-URI
  `skjolddrive://auth` (mobil) og `skjolddrive-desktop://auth` (Mac/Windows). Skjold Cloud godtar app-skjemaer som
  starter med `skjold`.
- `GET /api/auth/skjold/config` (åpen) → `{enabled, issuer, client_id, authorization_endpoint, scope, app_redirect_uris}`,
  eller `{enabled: false}`. Appene og synkprogrammet henter den før «Logg inn med Skjold» (samme som Skjold Bilder).
  `redirect_uris` som sendes til Skjold Cloud ved kobling inneholder alltid `skjolddrive://auth` og
  `skjolddrive-desktop://auth` (i tillegg til `<adresse>/api/auth/skjold/callback`).
- `GET /api/me` → `{id, username, email, name, avatar_url, role, skjold, skjold_session, ring, quota_bytes, used_bytes}`.
  `ring` = vis Skjold-ringen (for brukeren selv bare i en Skjold-økt; i lister når brukeren har Skjold-konto).
- `GET /api/system/info` (åpen) → `{name: "Skjold Drive", version, setup: bool, skjold: {login: bool}, webdav: "/dav"}`
- App-passord for WebDAV: `GET/POST/DELETE /api/me/app-passwords`
- Admin: `GET/PATCH /api/admin/users`, `GET /api/admin/stats`
- Universal bruker: når serveren er koblet til Skjold Cloud, synkes brukere fra `/api/cloud/servers/<id>/members`
  (navn, e-post, bilde). Eieren blir admin.

Filer
- `GET /api/files?path=/&sort=name|mtime|size&order=asc|desc` → `{folder: Entry, entries: Entry[]}`
  `Entry = {id, name, path, type, size, mime, mtime, etag, starred, shared, has_thumb}`
- `GET /api/files/info?path=` → `Entry & {versions: number, shares: Share[]}`
- `GET /api/files/download?path=` → filen (Range, `ETag`, `Content-Disposition`). `?inline=1` for forhåndsvisning.
- `GET /api/files/zip?path=` → mappe som zip (strømmes)
- `PUT /api/files/upload?path=&mtime=<ms>` (rå body) → `Entry`. `If-Match: <etag>` gir 412 ved konflikt;
  `?conflict=rename` lagrer som «navn (konflikt fra <enhet> <dato>).ext».
- Store filer (> 50 MB): `POST /api/uploads {path, size, mtime}` → `{id, chunk_size}`; `PUT /api/uploads/:id?offset=`
  (rå bit); `POST /api/uploads/:id/finish {sha256?}` → `Entry`; `GET /api/uploads/:id` → `{offset}` (fortsett etter brudd)
- `POST /api/files/folder {path}`; `POST /api/files/move {from, to}`; `POST /api/files/copy {from, to}`;
  `DELETE /api/files?path=` (til papirkurven); `POST /api/files/star {path, starred}`
- `GET /api/thumb?path=&size=256|1024` → webp (bilder, video, PDF). 404 hvis det ikke finnes.
- `GET /api/search?q=&type=` → `{entries}` (navn; tekst i PDF/dokumenter senere)
- `GET /api/recent`, `GET /api/starred`, `GET /api/shared-with-me`
- Versjoner: `GET /api/files/versions?path=` → `{versions:[{id,size,mtime,created_at}]}`;
  `POST /api/files/versions/:id/restore`; `GET /api/files/versions/:id/download`
- Papirkurv: `GET /api/trash`, `POST /api/trash/restore {ids}`, `DELETE /api/trash {ids?}` (tøm)
- `GET /api/usage` → `{used_bytes, quota_bytes, by_type}`

Synk (for skrivebordsprogrammet og offline i appene)
- `GET /api/changes?cursor=<seq>&limit=1000` → `{cursor, more, changes:[{seq, op, path, from_path, entry}]}`.
  `cursor=0` gir hele treet som `upsert`. Klienten lagrer siste `cursor`.
- `GET /api/changes/wait?cursor=` – long-poll (opptil 55 s) som svarer når noe er endret.

Deling
- `POST /api/shares {path, kind:'link', expires_at?, password?, allow_upload?, role?}` → `Share {id, url, ...}`
- `POST /api/shares {path, kind:'user', user_id|email, role}`; `GET /api/shares?path=`; `DELETE /api/shares/:id`
- `GET /api/users/search?q=` – andre brukere på serveren (for deling)
- Offentlig: `GET /s/:token` (web-side med forhåndsvisning/nedlasting/opplasting), `GET /api/public/:token/...`

WebDAV
- `/dav/` (RFC 4918, klasse 1 og 2 med enkel LOCK for Finder/Office). Basic auth med brukernavn + app-passord.
  Virker i Finder (Gå → Koble til tjener), Windows Utforsker (Tilordne nettverksstasjon), Filer-appen på iPhone/iPad.

Skjold Cloud
- `SKJOLD_CLOUD_KEY` (koblingsnøkkel): `POST https://hjem.skjold-lab.com/api/cloud/pair/auto` med
  `{kind: "skjold-drive", name: "Skjold Drive", version, port: 8484, upstream: "127.0.0.1", urls, redirect_uris, instance_id, remote: {name: "drive"}}`.
  Samme kontrakt som de andre tjenestene (instance_id lagret varig, 401 = ikke prøv igjen før ny nøkkel, ellers
  backoff). Tunnelen kjøres med cloudflared (fast versjon med SHA-256-sjekk, `TUNNEL_TOKEN` i miljøet).
  Kobling med kode (`/api/cloud/pair/start|poll`) i innstillingene også. Se `bilder/server/src/cloud*.ts` for en ferdig
  implementasjon å følge.

## Klientene

- **Web** (`drive/web`): oppsett som Google Drive i Skjold-stil (originalt, ikke kopi): sidestolpe (Min Drive, Delt med
  meg, Nylige, Stjernemerket, Papirkurv, lagringsmåler), søk øverst, rutenett/liste, dra-og-slipp-opplasting med
  fremdrift, forhåndsvisning (bilde, video, lyd, PDF, tekst), del-dialog, versjoner, høyreklikkmeny, mørk og lys.
- **Mobil** (`drive/app`, bundle-ID `no.kristo.skjold.drive`, skjema `skjolddrive`): bla, søk, forhåndsvisning, last opp
  fra bilder/kamera/filer, del-lenke, del til Drive fra andre apper (share extension/intent når mulig), «tilgjengelig
  offline» for filer og mapper, iPad med sidestolpe og to kolonner. Pålogging: serveradresse eller «Logg inn med
  Skjold». Følg `bilder/app` (xcode.sh, android-studio.sh, EAS/arbeidsflyt).
- **Skrivebord** (`drive/desktop`, Tauri 2, identifier `no.kristo.skjold.drive.desktop`): menylinje/systemstatusfelt,
  velger lokal mappe (standard `~/Skjold Drive`), toveis synk med `/api/changes` + opplasting/nedlasting, konflikter som
  «(konflikt)»-kopier, pause/fortsett, valgfrie mapper (selektiv synk), starter ved innlogging. Bygg: `.dmg` (universal)
  og `.msi`/`.exe`.

## Installasjon

- Image `ghcr.io/sebastiankristo/skjold/drive` (bygges av `.github/workflows/docker.yml`).
- Unraid-mal `install/unraid/skjold-drive.xml` (+ ikon), compose `install/compose/docker-compose.drive.yml` med
  `skjold-backup`, valg i `install/proxmox.sh`, produktside `docs/produkter/drive.md`.
