# Skjold Drive – arkitektur og API-kontrakt (v1, v1.1 og v1.2)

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

## Lagring (viktig for Skjold Backup)

Filene lagres som **vanlige filer** i en vanlig mappestruktur, så backup og gjenoppretting virker uten Drive:

- `/data/drive.db` – SQLite (WAL): brukere, økter, metadata, deling, versjonsliste, endringslogg.
- `/filer/<brukernavn>/…` – brukerens filer, med samme navn og mapper som i appen (volum, f.eks. `/mnt/user/drive`).
- `/filer/.skjold/versjoner/<fil-id>/<versjon>` – eldre versjoner (standard: 30 versjoner eller 90 dager).
- `/filer/.skjold/papirkurv/<bruker>/<id>` – papirkurven (tømmes etter 30 dager).
- `/data/cache/` – miniatyrer (tas ikke med i backup).

Endringer gjort direkte i `/filer` (f.eks. over SMB) oppdages av en skanner (`fs.watch` + full skanning hver time).
Backup: Skjold Nattkopi (`skjold-nattkopi`) tar `drive.db` av seg selv (SQLite i data-mappa). Skjold Backup: egen jobb for appdata og for
fil-mappa. Lokal kopi: fil-mappa monteres som `/bibliotek/drive` i `skjold-nattkopi`.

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
  `skjold-nattkopi`, valg i `install/proxmox.sh`, produktside `docs/produkter/drive.md`.

## Slik serveren er laget (tillegg og presiseringer, v1.1)

Alt over gjelder. Dette er det serveren har i tillegg, eller som er presisert. Klientene kan stole på det.

Generelt
- Feil gir `{error: "<norsk melding>"}` med riktig status (400, 401, 403, 404, 409, 410, 412, 413, 415, 507).
- Rotmappa har `id: "root"`. `?id=root` er det samme som `?path=/`.
- Andre brukeres filer (delt med meg) brukes med `?id=`. `Entry.owner = {id, username, name}` er satt når filen eies av
  en annen. `path` er da eierens sti.
- Mål som ikke finnes ennå kan gis som `parent_id` + `name` i stedet for `path` (opplasting, `POST /api/files/folder`,
  `POST /api/uploads`, flytt og kopi). Det er slik man laster opp i en mappe som er delt med en som redaktør.
- `X-Device-Name` (header) gir enhetsnavnet i konfliktkopier. Ellers brukes `device_name` fra innloggingen.
- Filer som operativsystemene lager selv (`.DS_Store`, `._*`, `Thumbs.db`, `desktop.ini`) lagres, men vises ikke i
  lister, søk eller `/api/changes`. WebDAV viser dem.
- `?t=<token>` virker i stedet for `Authorization` (for `<img>` og `<video>`).

Innlogging og konto
- `POST /api/setup` og `POST /api/auth/login` svarer `{token, user}`, der `user` er det samme som `GET /api/me`.
  Brukernavn: små bokstaver, tall, `.`, `_`, `-` (1–32 tegn). Det blir mappenavnet i `/filer`.
- `PATCH /api/me {name?, email?, password?, current_password?, avatar_url?}`.
- `POST /api/me/app-passwords {name}` → `{id, name, created_at, password, username}` (passordet vises bare her).
  `GET` → `{app_passwords:[{id, name, created_at, last_used_at}]}`. `DELETE /api/me/app-passwords/:id`.
- `POST /api/auth/skjold/link` (web) og `POST /api/auth/skjold/app/link` (appene): koble Skjold-konto til innlogget bruker.
- `GET /api/users/search?q=` → `{users: User[]}` (uten meg selv). `User.ring` følger Skjold-kontoen.
- Admin: `GET /api/admin/users` → `{users}`, `POST /api/admin/users {username, email?, name?, password?, role?, quota_bytes?}`,
  `PATCH /api/admin/users/:id` (eller med `id` i body) `{name?, email?, role?, disabled?, quota_bytes?, password?}`,
  `GET /api/admin/stats`, `POST /api/admin/scan` (skann `/filer` nå).
- Skjold Cloud for admin: `GET /api/admin/cloud` (status), `PUT /api/admin/cloud/key {key}`, `POST /api/admin/cloud/pair`
  (kobling med kode; serveren snakker med `/api/cloud/pair/start|poll` hos Skjold Cloud), `GET /api/admin/cloud/pair`,
  `POST /api/admin/cloud/sync`, `DELETE /api/admin/cloud`. Brukere fra Skjold Cloud får brukernavn laget av e-posten.
- `GET /api/system/info` har også `chunk_size`.

Filer
- `GET /api/files/info` gir i tillegg `role` ('owner'|'editor'|'viewer') og `ancestors:[{id, name, path}]` (for smuler).
- `POST /api/files/rename {path|id, name}`. `POST /api/files/move` og `copy` tar `{from|id, to}` eller
  `{id, parent_id, name?}`, og `overwrite: true` (det som lå der går i papirkurven). Ellers 409 når navnet er tatt.
- `DELETE /api/files?ids=a,b,c` sletter flere. Mapper som flyttes eller slettes tar med alt under.
- Opplasting: `If-None-Match: *` gir 412 hvis filen finnes. Samme innhold som før gir ingen ny versjon.
- `GET /api/files/download` på en mappe gir zip. Tekst/HTML/SVG vises som ren tekst med `?inline=1`.
- `GET /api/search?type=` tar `folder|image|video|audio|pdf|document|archive|other|file`.
- `GET /api/shared-with-me` → `entries` med `role` og `shared_at`.
- `GET /api/trash` → `entries` med `trashed_at` og `purge_at`. Gjenoppretting til et tatt navn gir «navn (gjenopprettet)».
- `GET /api/usage` har også `trash_bytes` og `versions_bytes`. `by_type` bruker samme typer som søk.
- Kvote: 507 ved opplasting når `quota_bytes` er nådd.

Store filer
- `POST /api/uploads` → `{id, chunk_size, offset: 0, size}`; tar også `if_match` og `conflict`.
- `PUT /api/uploads/:id?offset=` → `{offset, size}`. Feil offset gir 409 `{offset}` (fortsett derfra). Mer enn `size` gir 400.
- `POST /api/uploads/:id/finish` før alt er sendt gir 409 `{offset}`. Feil `sha256` gir 400, og opplastingen forkastes.
- `DELETE /api/uploads/:id` avbryter. Uferdige opplastinger slettes etter 7 dager.

Synk
- `GET /api/changes`: `entry` er `null` for `delete`, og for linjer der filen er borte senere. `move` og `delete` på en
  mappe gjelder alt under den; `upsert` sendes per element ved kopi og gjenoppretting. `reset: true` betyr at cursoren var
  ukjent (f.eks. etter gjenoppretting av databasen) og at svaret er hele treet (som `cursor=0`).
- `GET /api/changes/wait?cursor=&timeout=<s>` → `{changed, cursor}`. Gir straks svar hvis cursoren ikke er den nyeste.
  `cursor=-1` gir bare gjeldende cursor.
- Endringsloggen gjelder brukerens eget tre (ikke filer andre har delt med deg).

Deling
- `Share = {id, file_id, kind, role, token, url, user, has_password, expires_at, allow_upload, created_at}`.
  `expires_at` er ms eller ISO-dato. Bare eieren kan dele. Hele Min Drive kan ikke deles.
- `GET /api/shares` uten sti gir alle mine delinger (med `path`, `name`, `type`). `PATCH /api/shares/:id {role?, expires_at?,
  password?, allow_upload?}`. Deling med samme bruker igjen endrer rollen.
- Offentlig: `GET /api/public/:token` → `{share:{role, allow_upload, expires_at, needs_password, owner:{name, avatar_url, ring}},
  entry, entries}` (stier relative til det som er delt, `/` er roten). `POST /api/public/:token/access {password}` →
  `{access}`; send `?access=` (eller `X-Share-Access`) etterpå. `GET /api/public/:token/files?path=`, `/download?path=`,
  `/zip?path=`, `/thumb?path=&size=`, `PUT /api/public/:token/upload?path=` (når lenken tillater opplasting; samme navn gir
  «navn (2)»). Utløpt lenke: 410. Stoppet: 404.
- `/s/:token` er en side i web-appen.

WebDAV
- Bare app-passord (ikke kontopassordet) med Basic. `Authorization: Bearer` virker også.
- DELETE legger i papirkurven. PUT lager ny versjon. PROPPATCH svarer 207 uten å lagre egenskapene. LOCK på en fil som
  ikke finnes lager en tom fil (201). `quota-used-bytes` og `quota-available-bytes` på mapper.

## v1.2: Hjem, Aktivitet, prosjekter, etiketter, festede og mappefarger

Alt fra v1 og v1.1 gjelder. Dette er nytt. Eldre klienter kan se bort fra feltene og rutene.

Datamodell (migrering 2)
- `files.color` (`#rrggbb` eller null, bare mapper) og `files.labels` (kommaliste med etiketter, eller null).
- `projects` (id, owner_id, name, description, color, created_at, updated_at) og `project_files` (project_id, file_id,
  added_at). En fil kan være med i mange prosjekter. Filer som slettes for godt forsvinner fra prosjektene (cascade).
- `file_opens` (user_id, file_id, opened_at): når brukeren sist åpnet en fil (for «Foreslåtte filer»).
- `pins` (user_id, file_id, pinned_at): det brukeren har festet på Hjem.
- Indeks `changes_file` (file_id, seq) for Aktivitet.

`Entry` har nå også
- `parent_id` (null i roten), `created_at` (ms, «opplastet»), `color` (`#rrggbb` eller null; alltid null for filer),
  `labels` (liste med `rod|gronn|bla|gra|gul`, i den rekkefølgen), `link_shared` (det finnes en lenke; `shared && !link_shared`
  betyr «begrenset», bare utvalgte personer).
- `owner` (delt med meg) har også `avatar_url` og `ring`.
- `GET /api/files/info` har også `projects:[{id, name, color}]` (mine prosjekter filen er med i) og `pinned`.

Filer
- `POST /api/files/folder` tar også `color`.
- `PATCH /api/files {path|id, color?, labels?, starred?}` → `Entry`. Farge bare på mapper (ellers 400), krever redaktør.
  `color: null` gir standardfargen. Ugyldig farge eller etikett gir 400. Kopi av en mappe tar med fargene.
- `GET /api/files/download?…&peek=1`: samme som før, men teller ikke som at filen er åpnet (web-appen bruker det til
  tekstutdrag i kortene, med `Range`). Alle andre nedlastinger av en fil oppdaterer `file_opens`.
- `GET /api/search` tar også `source=mine|shared|all` (standard `mine`; `shared` søker i alt som er delt med meg, også inni
  delte mapper), `modified_after=<ms>`, `label=<etikett>` og `sort=size`. Søk kan gjøres med bare filtre (uten `q`).
- Filtrene i web-appen (Type, Personer, Endret) virker i klienten på lista som allerede er hentet (`/api/files`,
  `/api/shared-with-me` osv.). Det holder for mapper, som sjelden har mer enn noen tusen elementer. Kilde, etikett og
  «endret etter» på tvers av hele Drive går gjennom `/api/search`.
- Sortering etter navn er naturlig både i serveren og klientene: «[2] B» kommer før «[10] A».

Aktivitet
- `GET /api/activity?limit=50&before=<ms>&id=<fil-id>` → `{items: ActivityItem[], next_before}`.
  `ActivityItem = {id, type, at, actor: User|null, entry: Entry|null, name, path, from_path, target: User|null, role, count, entries: Entry[]}`.
  `type`: `created`, `folder_created`, `edited`, `renamed`, `moved`, `trashed` (fra endringsloggen for eget tre) og
  `shared_link`, `shared_user` (mine delinger) og `shared_with_you` (andre har delt med meg; `actor` er eieren).
- Like hendelser i samme mappe innen ti minutter slås sammen (`count`, opptil seks `entries`). Samme fil endret flere ganger
  på rad vises én gang. `entry` er null når filen er slettet for godt eller ikke lenger er tilgjengelig.
- Endringsloggen lagrer ikke hvem som gjorde en endring, så `actor` er eieren av treet for hendelsene derfra.
- `next_before` er tidspunktet å sende som `before` for å hente eldre, eller null.

Hjem
- `GET /api/home` → `{folders, files, pins, storage}`:
  `folders` (opptil 8): mappene der det har skjedd noe sist, med `last_activity` og `item_count`.
  `files` (opptil 24): `Entry & {reason: 'opened'|'edited'|'uploaded'|'shared', reason_at}`, nyeste først.
  `pins`: som `GET /api/pins`. `storage`: `{used_bytes, quota_bytes, free_bytes, by_type: {<type>: {count, bytes}}}`, der
  `free_bytes` er det som er igjen av kvoten, eller ledig plass på disken uten kvote.

Festede
- `GET /api/pins` → `{entries}`. `POST /api/pins {id}` og `DELETE /api/pins/:id` → `{entries}`. Gjelder bare meg.

Etiketter
- Fem faste: `rod` (Rød), `gronn` (Grønn), `bla` (Blå), `gra` (Grå), `gul` (Gul). Settes med `PATCH /api/files {labels}`.
- `GET /api/labels` → `{labels:[{key, name, color, count}]}` (antall i mitt tre). Alt med en etikett: `GET /api/search?label=rod&source=all`.

Prosjekter (samlinger av filer og mapper fra hvor som helst, uten å flytte dem)
- `Project = {id, name, description, color, created_at, updated_at, file_count, size, preview: Entry[] (opptil 4)}`.
- `GET /api/projects` → `{projects}` (sist endret først). `POST /api/projects {name, description?, color?, ids?}` → `Project`.
- `GET /api/projects/:id` → `Project & {entries}`. `PATCH /api/projects/:id {name?, description?, color?}`. `DELETE /api/projects/:id`
  (filene blir der de er).
- `GET /api/projects/:id/files` → `{entries}`. `POST /api/projects/:id/files {ids}` → `Project & {added}`.
  `DELETE /api/projects/:id/files {ids}` (eller `?ids=a,b`) → `Project & {removed}`.
- Bare eieren ser og endrer et prosjekt (andre får 404). Filer kan være mine eller delt med meg; de som er i papirkurven
  eller som jeg ikke lenger har tilgang til, vises ikke.

Appvelgeren
- `GET /api/apps` → `{source: 'standard', cloud_url, apps:[{id, name, description, color, url}]}` for Musikk, Media, Bilder,
  Drive, Skriv, Notat, Stack, Cloud og Konto. Når serveren er koblet til Skjold Cloud, går lenkene til Skjold Cloud
  (`/konto/` og `/konto/?side=cloud`, der tjenestene står), ellers er `url` null (bortsett fra Drive). Skjold Cloud har ennå
  ikke en liste over brukerens tjenester for servere; når den kommer, fylles listen derfra og `source` blir `cloud`.

Klientene (v1.2)
- Web: Hjem er et dashbord (hilsen, lagringsoversikt med stablet stolpe, kategorier, festede, foreslåtte mapper og filer,
  opplastingssone, QR-kode til mobilen og adresse for skrivebordsprogrammet). Min Drive er utforskeren: tittel med
  nedtrekk, filterbrikker, sortering, mapper som kort og filer som store forhåndsvisningskort, liste med avkrysning,
  handlingslinje ved valg, detaljpanel (ⓘ), mappetre i sidestolpen, etiketter, prosjekter, Aktivitet, appvelger.
- Appen: mappefarger (vises og kan endres) og Aktivitet.

## Godkjenn innlogging («Er det deg?») og «Skriv inn kode»

Felles protokoll for alle Skjold-appene med egen server (Drive og Bilder nå; Media og Musikk i fase 2).
Når Skjold-kontoen logges inn på en ny enhet (med totrinn), kan brukeren godkjenne fra appene på de andre
enhetene sine, som på `/konto` i Skjold Cloud. Tre tall, trykk det som vises på den nye enheten.

```
App (telefon) ──► appserveren ──► Skjold Cloud (Bearer, scope skjold.godkjenn)
GET  /api/skjold/godkjenn           GET  /oauth/app/godkjenn
POST /api/skjold/godkjenn/:rid      POST /oauth/app/godkjenn/<rid>
GET  /api/skjold/koble?kode=…       GET  /oauth/app/koble?kode=…
POST /api/skjold/koble              POST /oauth/app/koble
```

### Skjold Cloud (pult-forsterker `skjold/sky`)

- Scopet `skjold.godkjenn` står i `scopes_supported` i discovery. Samtykkesiden sier «å godkjenne innlogginger på dine
  andre enheter». Et eldre samtykke uten scopet gir samtykkesiden én gang til.
- Med scopet gir `/oauth/token` også `refresh_token` (`skr_…`). Det roteres ved hver bruk (`grant_type=refresh_token`).
  Forrige token godtas i 60 sekunder; et eldre token som brukes igjen, trekker tilbake hele innloggingen.
  `access_token` varer 5 minutter. `POST /oauth/revoke` (`token=<refresh_token>`) ved utlogging.
- Hver innlogging er knyttet til Skjold-økten den kom fra. Den økten kan ikke godkjennes fra appen.
- «Fjern tilgang» i Tilkoblede apper, sletting av appen og «Logg ut overalt» stopper appen med en gang.
- Grenser per innlogging: 2400 oppslag og 30 svar i timen (`429`).

### Appserveren (`src/godkjenn.ts`, samme fil i Drive og Bilder)

- Ber om `openid profile email skjold.godkjenn` når utstederen har scopet (`/api/auth/skjold/config` gir `scope`,
  og appene bruker det i sin egen PKCE-innlogging).
- `refresh_token` lagres **per økt** (tabellen `skjold_godkjenn`, nøkkel = sha256 av økttokenet), kryptert med
  AES-256-GCM (nøkkel avledet av serverens hemmelighet). Aldri i klartekst og aldri i loggen. Forsvinner med økten.
  Utlogging trekker det tilbake hos Skjold Cloud.
- Bare økter fra «Logg inn med Skjold» etter denne versjonen kan godkjenne. Passordøkter og eldre økter får
  `trengerNyInnlogging`. Det hindrer at en lekket økt i én app (f.eks. et gammelt passord) kan godkjenne innlogging
  på Skjold-kontoen.
- `access_token` holdes i minnet til det nesten er utløpt. Én fornyelse om gangen per økt. Svaret på
  `GET /api/skjold/godkjenn` huskes i 3 sekunder (flere klienter på samme økt).

| Kall | Svar |
|---|---|
| `GET /api/skjold/godkjenn` | `{ventende: [{rid, navn, sted, t, valg: [3 tall]}]}`, eller `{ventende: [], trengerNyInnlogging: true, tilgjengelig}` (`tilgjengelig: false` = «Logg inn med Skjold» er ikke satt opp) |
| `POST /api/skjold/godkjenn/:rid` `{svar: <tall> \| "avvis"}` | `{status: "godkjent" \| "avvist"}`. Feil tall avviser. `404` = utløpt (180 s). `409 {trengerNyInnlogging: true}` |
| `GET /api/skjold/koble?kode=XXXX-XXXX` | `{kode, navn, type, versjon, fra, adresser, innlogging, fjerntilgang}`. `404` ukjent/utløpt, `409` brukt |
| `POST /api/skjold/koble` `{kode, svar: "ja" \| "nei", fjern?: false}` | `{status: "koblet" \| "avvist", navn, adresse}` |

### Klientene

- Spør `GET /api/skjold/godkjenn` mens appen er åpen og i forgrunnen (AppState / `visibilitychange`): hvert 4. sekund
  mens noe venter, ellers hvert 12. sekund, hvert minutt ved `trengerNyInnlogging`. Ikke i bakgrunnen.
- Vinduet «Er det deg?» over alt: «Noen prøver å logge inn på Skjold-kontoen din», enhet · sted · klokkeslett,
  «Trykk tallet som vises på den andre skjermen», tre runde tallknapper (IBM Plex Mono), «Nei, det er ikke meg» og
  «Trykker du feil tall, avvises innloggingen.» Haptikk på iOS og Android (varsel når noe kommer, trykk, resultat).
- Menypunktet **Godkjenn innlogging** (Meg/Innstillinger) viser det som venter («Ingen venter nå») og **Skriv inn kode**.
  Ved `trengerNyInnlogging`: «Logg inn med Skjold på nytt for å godkjenne fra denne enheten.» med knapp.
- Ingen lokale varsler i bakgrunnen ennå (krever push fra Skjold Cloud; appen kjører ikke JavaScript i bakgrunnen).

### Fase 2 (Media og Musikk)

Kopier `src/godkjenn.ts` (bare lagringen er ulik), legg til tabellen, kall `husk(sha256(token), id.tokens)` der
«Logg inn med Skjold» lager en økt, `glem(...)` ved utlogging, be om scopet når discovery har det, og legg til de
fire rutene. Klientene bruker samme kall og ordlyd. Apple- og Android-appene trenger ikke noe nytt fra Skjold Cloud.

## Skjold Kontor (v1.3)

Dokument, Regneark og Presentasjon redigeres i nettleseren av Skjold Kontor (redigeringsmotoren Collabora Online, som
bygger på LibreOffice). Drive er **WOPI-vert**. Alt er av til adressen til Kontor er satt. Se `kontor/README.md`.

Oppsett
- `KONTOR_URL` (adressen nettleseren bruker), `KONTOR_INTERN_URL` (der Drive henter `/hosting/discovery`),
  `KONTOR_WOPI_URL` (der motoren når Drive), `KONTOR_NOKKEL_MINUTTER` (standard 240). Miljøet vinner over
  innstillingen; uten begge brukes Skjold Cloud `GET /api/apps` (`{apps: [{id: "kontor", url}]}`) når Drive er koblet.
- `GET /api/admin/kontor` → `{url, intern_url, wopi_url, kilde: 'miljø'|'innstilling'|'skjold-cloud'|null, miljo, ok, melding}`;
  `PUT /api/admin/kontor {url, intern_url?, wopi_url?}` (tomt = av).

For klientene
- `GET /api/kontor` → `{aktiv, typer: ['docx', …], ny: ['dokument', 'regneark', 'presentasjon'], feil?}`. Skjul
  menyvalgene når `aktiv` er false.
- `POST /api/kontor/ny {slag, parent_id? | mappe?, navn?}` → `Entry`. Tom .docx/.xlsx/.pptx fra en mal, ledig navn
  («Dokument uten navn (2).docx»).
- `POST /api/kontor/apne {id, modus?: 'se', tema?: 'lys'|'mork', start?}` →
  `{id, navn, modus: 'rediger'|'kommentar'|'se', rolle, action, form: {access_token, access_token_ttl, ui_defaults, theme}, motor}`.
  Klienten poster `form` til `action` i en iframe (aldri tokenet i adressen), og godtar `postMessage` bare fra `motor`.
- `POST /api/kontor/lenke {id}` → `{url, utloper}`: engangslenke (2 min) til `/kontor/<id>?start=…` for appene, som
  åpner den i nettleseren i appen uten Drive-økt.
- Web-rutene: `/kontor/<id>` (innlogget), `/kontor/<id>?start=` (fra appen), `/s/<token>/kontor?path=` (delelenke).
- Delelenker: `GET /api/public/:token/kontor` → `{aktiv, typer}`; `POST /api/public/:token/kontor {path?, navn?, tema?, access?}`
  → som `/api/kontor/apne`. `navn` er gjestens navn i samredigeringen.

Roller
- `shares.role` kan også være `'commenter'` («Kan kommentere»): som `'viewer'` i Drive, men kan kommentere i Kontor.
  Eier og `'editor'` redigerer.

WOPI (`/wopi/files/:id?access_token=`)
- Nøkkelen er `base64url(json).HMAC-SHA256` med `{f, u|s, w, o, g?, e, n}` (fil, bruker eller deling, ba om å skrive,
  nettleserens opprinnelse, gjestenavn, utløp, tilfeldig). Tilgangen sjekkes på nytt ved hvert kall (401 når den er borte).
- `GET` CheckFileInfo (`UserCanWrite`, `UserCanOnlyComment`, `SupportsLocks`, `SupportsRename`, `EnableShare` for eieren,
  `PostMessageOrigin` …), `GET /contents` GetFile, `POST /contents` PutFile, `POST` med `X-WOPI-Override` = `LOCK`
  (også UnlockAndRelock med `X-WOPI-OldLock`), `GET_LOCK`, `REFRESH_LOCK`, `UNLOCK`, `PUT_RELATIVE`, `RENAME_FILE`.
- Låsene varer 30 min (tabellen `kontor_locks`). PutFile: annen lås → 409 med `X-WOPI-Lock`; lås-hode uten lås → 409;
  `X-COOL-WOPI-Timestamp` som ikke stemmer med `LastModifiedTime` → 409 `{COOLStatusCode: 1010}`.
- Hver lagring blir en versjon (samme regler som opplasting). Enheten i konfliktkopier er «Skjold Kontor».
