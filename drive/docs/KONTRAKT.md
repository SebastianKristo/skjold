# Skjold Drive – arkitektur og API-kontrakt (v1, v1.1, v1.2, v1.3, ekstern disk, SMB-import, skanne-innboks, boliger og låste mapper)

Skjold Drive er filtjenesten i Skjold-familien, et selvhostet alternativ til Google Drive: mapper og filer, opplasting,
forhåndsvisning, deling med lenke og med andre Skjold-brukere, versjoner, papirkurv, søk, nylige og stjernemerkede,
synk med Mac og Windows, og apper for iPhone, iPad og Android. Koden er vår egen (MIT). Den bygger ikke på et annet
prosjekt. WebDAV gjør at Finder, Utforsker og Filer-appen kan åpne Drive direkte.

Alt brukervendt er på norsk. Design: Skjold-paletten (bakgrunn #0b0b0c, kort #141415, linjer #242426, tekst #f2f2ee,
dempet #8b8b86, gull #f0c46a / #d9a441), fontene Sora og IBM Plex Mono. Ordmerket er «SKJOLD Drive». Logoen er
original (ikke lik Google Drive, Dropbox, OneDrive eller iCloud): tre stablede, litt gjennomsiktige kort på skrå trapp
(indigo bakerst, grønn i midten, gull forrest), på en mørk avrundet flis, i samme stil som Skjold Bilder. Kildene i `drive/merke/` (SVG + PNG 96/128/512/1024, lages av `lag-merke.mjs`).

## Delene

| Mappe | Hva | Teknologi | Port |
|---|---|---|---|
| `drive/server` | API, WebDAV, lagring, miniatyrer, deling, versjoner, Skjold-innlogging og -kobling. Server også web-appen (`drive/web`) | Node 22, TypeScript, Fastify, `node:sqlite`, sharp, ffmpeg (videobilder), pdftoppm (PDF-bilder) | 8484 |
| `drive/web` | Web-appen | Vite + Preact (eller React), TypeScript | – |
| `drive/app` | Appen for iPhone, iPad og Android | Expo (React Native), TypeScript, expo-router | – |
| `drive/desktop` | Synkprogrammet for Mac og Windows (menylinje/systemstatusfelt, «Skjold Drive»-mappe) | Tauri 2 (Rust) + liten web-UI | – |
| `drive/merke` | Logoen | SVG/PNG | – |
| `drive/lager` | Skjold Drive Lager: en mappe på en annen maskin (f.eks. TrueNAS) som disk i Drive. Se «Ekstern disk» | Node 22, uten avhengigheter | ingen (kobler seg ut) |

## Lagring (viktig for Skjold Backup)

Filene lagres som **vanlige filer** i en vanlig mappestruktur, så backup og gjenoppretting virker uten Drive:

- `/data/drive.db` – SQLite (WAL): brukere, økter, metadata, deling, versjonsliste, endringslogg.
- `/filer/<brukernavn>/…` – brukerens filer, med samme navn og mapper som i appen (volum, f.eks. `/mnt/user/drive`).
- `/filer/.skjold/versjoner/<fil-id>/<versjon>` – eldre versjoner (standard: 30 versjoner eller 90 dager).
- `/filer/.skjold/papirkurv/<bruker>/<id>` – papirkurven (tømmes etter 30 dager).
- `/data/cache/` – miniatyrer (tas ikke med i backup).

Endringer gjort direkte i `/filer` (f.eks. over SMB) oppdages av en skanner (`fs.watch` + full skanning hver time).
Hvis et navn finnes i mappelisten, men metadata ikke kan leses, beholder serveren oppføringen og eventuelle barn.
Neste skanning prøver igjen. En bekreftet sletting registreres som før.
Backup: Skjold Nattkopi (`skjold-nattkopi`) tar `drive.db` av seg selv (SQLite i data-mappa). Skjold Backup: egen jobb for appdata og for
fil-mappa. Lokal kopi: fil-mappa monteres som `/bibliotek/drive` i `skjold-nattkopi`.

## Datamodell (SQLite)

- `users` (id, username, email, name, avatar_url, role 'admin'|'user', password_hash null, skjold_sub null, quota_bytes null, created_at)
- `sessions` (token_hash, user_id, device_name, skjold 0|1, created_at, last_seen_at, pub_id, user_agent, ip (maskert), method)
- `passkeys` (id = credential-id, user_id, public_key, counter, transports, device_type, backed_up, aaguid, rp_id, name, created_at, last_used_at)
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
  `skjolddrive://auth` (mobil) og `skjolddrive-desktop://auth` (Mac/Windows), og for Skjold Kontor
  `skjoldkontor://auth` (mobil) og `skjoldkontor-desktop://auth` (Mac/Windows), og for de tre Kontor-appene
  `skjolddokument://auth`, `skjoldregneark://auth`, `skjoldpresentasjon://auth` (mobil) og
  `skjolddokument-desktop://auth`, `skjoldregneark-desktop://auth`, `skjoldpresentasjon-desktop://auth` (Mac/Windows).
  Skjold Cloud godtar app-skjemaer som starter med `skjold`.
- `GET /api/auth/skjold/config` (åpen) → `{enabled, issuer, client_id, authorization_endpoint, scope, app_redirect_uris}`,
  eller `{enabled: false}`. Appene og synkprogrammet henter den før «Logg inn med Skjold» (samme som Skjold Bilder).
  `redirect_uris` som sendes til Skjold Cloud ved kobling inneholder alltid de ti app-adressene over (i tillegg til
  `<adresse>/api/auth/skjold/callback`; `OIDC_APP_REDIRECT_URIS` overstyrer lista). En Drive som ble koblet før
  Kontor-adressene (eller Dokument, Regneark og Presentasjon) kom med, sender dem neste gang den oppdaterer seg hos Skjold Cloud.
- `GET /api/me` → `{id, username, email, name, avatar_url, role, skjold, skjold_session, ring, quota_bytes, used_bytes}`.
  `ring` = vis Skjold-ringen (for brukeren selv bare i en Skjold-økt; i lister når brukeren har Skjold-konto).
- `GET /api/system/info` (åpen) → `{name: "Skjold Drive", version, setup: bool, skjold: {login: bool, passkey: bool}, passkey: bool, webdav: "/dav"}`
- App-passord for WebDAV: `GET/POST/DELETE /api/me/app-passwords`
- Admin: `GET/PATCH /api/admin/users`, `GET /api/admin/stats`
- Universal bruker: når serveren er koblet til Skjold Cloud, synkes brukere fra `/api/cloud/servers/<id>/members`
  (navn, e-post, bilde) hvert 5. minutt. Eieren blir admin. Lagringsgrensen følger `quota_bytes` på medlemmet: tall = grense
  i byte, `null` = ingen grense, feltet mangler = grensen her (satt av admin) blir stående. Eieren får aldri grense.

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
- `GET /api/thumb?path=&size=256|1024` → webp (bilder, video, PDF, dokumenter). 404 hvis det ikke finnes.
- `GET /api/files/<id>/thumbnail?w=256|1024` → samme miniatyr med fil-id i adressen (`w` over 300 gir 1024). Samme
  tilgang som fila (egne, delte og bolig-filer; ellers 404). 404 når miniatyren ikke finnes ennå: klienten viser ikonet.
- **Dokumenter** (`.odt .ods .odp .docx .xlsx .pptx .doc .xls .ppt .rtf .txt .md .csv`, `has_thumb: true`): første side.
  Lages i bakgrunnen når fila lagres (opplasting, synk, WebDAV, PutFile fra Skjold Kontor, gjenoppretting av versjon),
  én av gangen. Skjold Kontor lager siden (`POST <KONTOR_INTERN_URL>/cool/convert-to/png`); svarer den ikke, tegner Drive
  en enkel side med de første linjene (ODF og OOXML leses direkte; `.doc .xls .ppt` har ingen reserve og gir 404).
  PDF uten pdftoppm går også til Kontor. En forespørsel venter høyst 4 s på en miniatyr som lages nå.
  En tom fil (0 byte, nytt dokument som ikke er lagret ennå) får en hvit side. En miniatyr som ikke kunne lages, gir
  404 i seks timer; deretter prøver serveren igjen (eller straks når fila får ny etag).
- **Klientene** viser reserven når miniatyren gir 404 eller feiler: web et ark i typefargen med stort ikon og
  filendelsen, appen arket med typeikonet. Tilstanden hører til `id` + `etag` (ny versjon gir nytt forsøk).
- Miniatyrene ligger i `/data/cache/thumbs/<to tegn>/<id>-<størrelse>-<etag>.webp`. Ny etag gir ny miniatyr, og de gamle
  slettes. Når fila slettes for godt, slettes miniatyrene.
- `GET /api/search?q=&type=` → `{entries}` (navn; tekst i PDF/dokumenter senere)
- `GET /api/recent`, `GET /api/starred`, `GET /api/shared-with-me`
- Versjoner: `GET /api/files/versions?path=` → `{versions:[{id,size,mtime,created_at}]}`;
  `POST /api/files/versions/:id/restore`; `GET /api/files/versions/:id/download`
- Papirkurv: `GET /api/trash`, `POST /api/trash/restore {ids}`, `DELETE /api/trash {ids?}` (tøm)
- **Slettevern** (`src/slettevern.ts`): det brukeren tømmer fra papirkurven, ligger `SLETTET_DAGER` dager (standard 7) i
  `.skjold/slettet/` før det fjernes fra disken. Brukeren ser det ikke. Administratoren: `GET /api/admin/slettet` →
  `{dager, entries:[{id, name, path, type, size, purged_at, slettes_at, owner:{id, username}}], massevakt:[{at, antall, hva, owner}]}`
  (`massevakt`: de siste 50 gangene massevakten slo til, nyeste først) og
  `POST /api/admin/slettet/:id/gjenopprett` → `{ok, entry}` (tilbake i eierens papirkurv, med versjonene og ny frist).
  Den eldste versjonen fra de siste 7 dagene beholdes alltid, også over `VERSIONS_KEEP`, så mange overskrivinger på rad
  ikke kan presse ut den siste gode versjonen. Mange slettinger eller overskrivinger på kort tid (`MASSE_GRENSE` filer på
  `MASSE_MINUTTER` minutter) logges og gir et kritisk varsel i Skjold Cloud til brukeren og eieren av serveren.
  Web: Innstillinger → Administrasjon → **Sikkerhetsbuffer** viser bufferen (eier, sti, størrelse, slettet når, dager igjen)
  med «Legg tilbake», og de siste hendelsene fra massevakten.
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
- Deaktiveres eieren, slutter delingene hans å virke: lenkene gir `404` (også i Skjold Kontor, og WOPI-nøkler som
  allerede er gitt ut, gir `401`), og delinger med andre brukere forsvinner fra «Delt med meg», søk og tilgang. De slettes
  ikke, så alt virker igjen hvis brukeren aktiveres på nytt. Bolig-delinger styres av administratoren og gjelder uansett.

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
- **Finder** (`drive/mac`, SwiftUI + File Provider, bundle-ID `no.kristo.skjold.drive.mac` og `.fileprovider`): Skjold Drive
  som plassering under Steder i Finder. Filer på forespørsel, opplasting ved lagring med `If-Match` og
  `conflict=rename`, endringer med `/api/changes` (arbeidssettet) og `/api/changes/wait` (appen vekker utvidelsen),
  miniatyrer fra `/api/thumb`. Samme innlogging som skrivebordsprogrammet (`skjolddrive-desktop://auth`).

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
- `?t=<token>` virker i stedet for `Authorization`, men bare med GET og HEAD på rutene som gir filer og bilder
  (`/api/files/download`, `/api/files/zip`, `/api/thumb`, `/api/files/:id/thumbnail`, `/api/files/versions/:id/download`,
  `/api/disks/:id/download|thumb`), for `<img>` og `<video>`. Alle andre kall må bruke headeren eller cookien.
  Klientene bruker i dag cookien (web) eller headeren (appen og synkprogrammet).

Innlogging og konto
- `POST /api/setup` og `POST /api/auth/login` svarer `{token, user}`, der `user` er det samme som `GET /api/me`.
  Brukernavn: små bokstaver, tall, `.`, `_`, `-` (1–32 tegn). Det blir mappenavnet i `/filer`.
- `PATCH /api/me {name?, email?, password?, current_password?, avatar_url?}`.
- `POST /api/me/app-passwords {name}` → `{id, name, created_at, password, username}` (passordet vises bare her).
  `GET` → `{app_passwords:[{id, name, created_at, last_used_at}]}`. `DELETE /api/me/app-passwords/:id`.
- `POST /api/auth/skjold/link` (web) og `POST /api/auth/skjold/app/link` (appene): koble Skjold-konto til innlogget bruker.
- **Tofaktor (TOTP, RFC 6238: SHA-1, 30 s, 6 siffer)** for innlogging med passord (`src/routes/tofaktor.ts`):
  - `GET /api/me/2fa` → `{enabled, recovery_left, has_password}`. `GET /api/me` og admin-listen har `two_factor`.
  - `POST /api/me/2fa/setup` → `{secret, uri}` (base32 og `otpauth://`-adressen til QR-koden). Det eneste svaret med
    hemmeligheten. Krever passord på kontoen (400 ellers), 409 når det alt er på.
  - `POST /api/me/2fa/enable {code, password}` → `{recovery_codes, user}`. Ti reservekoder («abcd-efgh»), vises bare her.
  - `POST /api/me/2fa/recovery {code, password}` → `{recovery_codes}` (nye, de gamle slutter å virke).
  - `POST /api/me/2fa/disable {code, password}` → `{ok, user}`. `code` kan være en reservekode.
  - Innlogging: `POST /api/auth/login {…, code}`. Uten `code` (eller feil kode) svarer serveren 401
    `{error, two_factor: true}`, og klienten sender alt på nytt med koden. Feil passord gir 401 uten `two_factor`.
    Koden godtas ett steg før og etter (klokkeavvik), og samme steg bare én gang. Feil koder teller i innloggingssperren.
  - Feil passord eller kode i innstillingene gir 403 og egen sperre per bruker (429).
  - Admin: `PATCH /api/admin/users/:id {two_factor: false}` slår det av (brukeren har mistet telefonen og kodene).
  - Passkey, «Logg inn med Skjold», «Koble til en enhet» og app-passord (WebDAV) er egne innlogginger og påvirkes ikke.
  - Klientene: web (oppsett med QR-kode i Innstillinger, kode ved innlogging), appen og synkprogrammet (kode ved innlogging).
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
- `GET /api/changes`: hver linje har også `file_id` (id-en filen hadde, også for `delete`; `null` når en fil flyttes ut av
  en bolig). Finder-utvidelsen på Mac bruker den til å si hva som er borte.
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
  Opplasting via lenke: har eieren lagringsgrense, gjelder den (507). Ellers høyst `LENKE_OPPLASTING_GB` (standard 10) i alt
  per lenke (413, `shares.uploaded_bytes`). Disken skal ha `MIN_LEDIG_GB` (standard 2) ledig etterpå (507).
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
- `GET /api/apps` → `{source: 'standard' | 'skjold-cloud', cloud_url, apps:[{id, name, description, color, kind?, url, her?}]}` for
  Musikk, Media, Bilder, Drive, Kontor, Skriv, Notat, Stack, Backup, Cloud og Konto (appvelgeren, `src/appvelger.ts`).
  Lenkene går rett til tjenestene: naboene i Skjold Cloud (`GET {cloud}/api/cloud/servers/<id>/naboer`, huskes i fem
  minutter) gir den offentlige adressen (`urls.remote`), ellers den første lokale. Ingen adresse gir `url: null` (nedtonet).
  Cloud går til `{cloud}/konto/?side=cloud`, Konto til `{cloud}/konto/`, Kontor til `/kontor/ny`. Drive selv har
  `url: '/'` og `her: true`. De andre Skjold-serverne har det samme endepunktet.

Klientene (v1.2)
- Web: Hjem er et dashbord (hilsen, lagringsoversikt med stablet stolpe, kategorier, festede, foreslåtte mapper og filer,
  opplastingssone, QR-kode til mobilen og adresse for skrivebordsprogrammet). Min Drive er utforskeren: tittel med
  nedtrekk, filterbrikker, sortering, mapper som kort og filer som store forhåndsvisningskort, liste med avkrysning,
  handlingslinje ved valg, detaljpanel (ⓘ), mappetre i sidestolpen, etiketter, prosjekter, Aktivitet, appvelger.
- Appen: mappefarger (vises og kan endres) og Aktivitet.

## Snarveier til Skriv og Notat (v1.3)

Som Google Dokumenter i Google Disk: dokumenter fra **Skjold Skriv** og sider fra **Skjold Notat** ligger i Drive, og
trykker du på dem, åpnes de i riktig app for visning og redigering. Innholdet blir i appen. Drive har bare en liten
snarveifil. Alt fra v1–v1.2 gjelder, og eldre klienter ser snarveiene som vanlige små filer.

### Snarveifilen

`Rapport.skjold-skriv` eller `Møtenotat.skjold-notat`, UTF-8 JSON (pen, med linjeskift på slutten):

```json
{
  "skjold": "snarvei",
  "v": 1,
  "app": "skriv",
  "id": "8f0c…",
  "url": "https://skriv.eksempel.no/?doc=8f0c…",
  "tittel": "Rapport",
  "endret": "2026-11-30T12:00:00.000Z",
  "utdrag": "Valgfritt: de første ordene i dokumentet"
}
```

| Felt | Regel |
|---|---|
| `skjold`, `v` | Alltid `"snarvei"` og `1`. Annet gir «ikke en snarvei». |
| `app` | `skriv` eller `notat`. `app` + `id` er nøkkelen: samme dokument gir samme snarvei. |
| `id` | Dokument-ID i appen (Skriv: dokument-ID, Notat: side-ID), 1–200 tegn. |
| `url` | `http(s)` uten brukernavn/passord, høyst 2000 tegn. Skriv: `<server>/?doc=<id>`. Notat: `<server>/#page=<id>`. |
| `tittel` | Høyst 200 tegn (kontrolltegn fjernes). Tom gir «Uten tittel». Filnavnet er tittelen + endelsen. |
| `endret` | ISO-tid fra appen. `utdrag` er valgfritt (høyst 500 tegn) og vises på kortet. |

| App | Endelse | MIME | Farge | Standardmappe |
|---|---|---|---|---|
| Skriv | `.skjold-skriv` | `application/vnd.skjold.skriv+json` | `#7a8cff` | `/Skjold Skriv` |
| Notat | `.skjold-notat` | `application/vnd.skjold.notat+json` | `#5fb3a1` | `/Skjold Notat` |

- Filene er vanlige filer: de synkes til Mac/Windows, er med i backup, versjoner, deling, papirkurv og WebDAV.
  På skrivebordet åpnes de som tekst (et eget filformat i synkprogrammet kan komme senere).
- Snarveier er `document` i `GET /api/search?type=` og i bruksoversikten. Søk på navn, Nylige, Hjem og Aktivitet
  behandler dem som dokumenter. Store filer (over 16 kB) eller ugyldig JSON leses aldri som snarvei.

### Adressene til appene (tillatelseslisten)

Drive godtar bare snarveier (og sender bare brukeren videre) til adresser der Skriv og Notat faktisk kjører:

1. **Administrasjon → Skjold Skriv og Skjold Notat** i Drive (lagres i `settings.app_adresser`), ellers
2. miljøet: `SKJOLD_SKRIV_URL` og `SKJOLD_NOTAT_URL` (flere adresser skilles med komma, f.eks. hjemme og ute).

En adresse er tillatt når protokoll, vert og port er like, og stien er den samme eller under (`https://x.eksempel.no/skriv`
tillater `/skriv/?doc=1`, ikke `/skrivx`). Skjold Cloud har ennå ingen liste over brukerens tjenester for servere;
når den kommer (se Fase 2), fylles lista derfra.

- `GET /api/admin/apper` → `{skriv: {adresser, fra: 'innstilling'|'miljo'|'ingen'}, notat: {…}}` (admin).
- `PUT /api/admin/apper {skriv?, notat?}` (streng med komma eller liste; `null` eller `''` = bruk miljøet). Ugyldig gir 400.
- `GET /api/apps`: for Skriv og Notat er `url` adressen administratoren har lagt inn, ellers naboen i Skjold Cloud, ellers
  standardadressen. `snarvei = {ext, mime, ny}` og `adresser` (de kjente adressene). `ny: true`
  betyr at «Ny» kan lage dokumenter der.

### API

- `GET /api/snarvei?id=<fil-id>` → `{skjold, v, app, id, url, tittel, endret, utdrag?, kjent, produkt}`. Teller som at
  filen er åpnet (Hjem). `kjent: false` = adressen er ikke på tillatelseslisten; klientene spør før de åpner den.
  422 når filen ikke er en gyldig snarvei.
- `POST /api/snarvei {app, id, url, tittel?, endret?, utdrag?, mappe?}` → `{ny, snarvei, entry}`. Lager eller oppdaterer:
  - Finnes en snarvei med samme `app` + `id` (i mappa, også en delt mappe, eller i hele mitt tre), skrives den på nytt
    der den ligger (ny versjon), og får nytt navn hvis tittelen er endret. Brukeren kan altså flytte den fritt.
  - Ellers lages den i `mappe` (fil-ID, `root` for Min Drive; krever eier eller redaktør, ellers 404), eller i
    standardmappa. Tatt navn gir «Rapport (2).skjold-skriv».
  - 403 når adressen ikke er på tillatelseslisten (også når appen ikke har noen adresse), 400 ved ugyldig innhold.
- `GET /api/snarvei/ny?app=&id=&url=&tittel=&mappe=&utdrag=&endret=&tilbake=` – det samme fra nettleseren:
  - Ikke innlogget: 302 til `/?neste=<denne adressen>`. Web-appen logger inn (passord eller «Logg inn med Skjold»,
    `return_to` tar med `neste`) og går så tilbake hit.
  - `tilbake` på tillatelseslisten: 303 dit (tilbake til dokumentet). Ellers en liten side «Lagt i Drive» med lenke til
    mappa, som lukker seg selv når den er åpnet som eget vindu. Feil vises som en side med norsk melding.
  - Bevisst `GET` (en vanlig lenke fra appen, ingen ny tillit mellom serverne). Det verste en fremmed side kan gjøre, er
    å lage en snarvei til et dokument på en av dine egne app-adresser. Ingen åpen videresending.

### Flytene

```
Drive «Ny → Skriv-dokument»                     Skriv/Notat «Legg i Drive» (Fil-menyen / sidemenyen)
  ├─ spør om tittel                               └─ åpner <drive>/api/snarvei/ny?…  (lite vindu)
  └─ ny fane: <app>/?ny=1&tittel=…                     └─ «Lagt i Drive» og lukker seg
       &drive_mappe=<mappe>&drive=<drive-adresse>
         ├─ appen lager dokumentet (etter innlogging)
         ├─ første gang: «Legge dokumentet i Skjold Drive på drive.eksempel.no?»
         └─ <drive>/api/snarvei/ny?…&mappe=…&tilbake=<dokumentet>
              └─ Drive lager snarveien → 303 tilbake til dokumentet
```

- Fra Hjem og andre sider uten mappe sendes ingen `drive_mappe`, og snarveien havner i `/Skjold Skriv` eller `/Skjold Notat`.
- Appene husker Drive-adressen (localStorage `skriv:drive` / `marg:drive`) og hvilke Drive-adresser brukeren har sagt
  ja til. «Bytt Drive-adresse …» i menyen.
- **Dyplenker:** Skriv `/?doc=<id>` (også gjennom «Logg inn med Skjold»: `GET /api/auth/skjold/start?return_to=/…`,
  bare relative adresser) og Notat `/#page=<id>` (innloggingen skjer i et eget vindu, så adressen står). Notat åpner
  også siden når `#page=` endres mens appen kjører.
- **Nytt navn og sletting (fase 1):** snarveien oppdateres når brukeren trykker «Legg i Drive» igjen (samme `id`, ny
  tittel gir nytt filnavn). En snarvei til et slettet dokument blir liggende; appen åpner da startsiden. Fase 2 gjør
  dette av seg selv.

### Klientene

- **Web:** snarveien vises med appens flis (Skriv-pennen eller Notat-arket i appens farge), tittelen uten endelse og et
  merke «SKRIV»/«NOTAT». Kortet viser et ark med tittel og utdrag. Dobbeltklikk/Enter og «Åpne i Skjold Skriv» i menyen
  åpner dokumentet i ny fane. Ukjent adresse: spør først. «Ny» har «Skriv-dokument» og «Notat-side» når adressene er kjent.
- **Appen (iPhone, iPad, Android):** samme ikon og navn; trykk åpner adressen med `Linking.openURL` (nettleseren, eller
  appen selv hvis den eier adressen). Arket har «Åpne i Skjold Skriv/Notat».

### Fase 2: Drive holdes oppdatert uten nettleseren (forslag, ikke laget)

Målet: alle dokumenter i Skriv og Notat (nye, nytt navn, slettet) speiles i Drive av seg selv, også fra Mac- og
mobilappene, uten at brukeren trykker noe. Vurdering: det trengs to små tillegg i Skjold Cloud. Det kan ikke gjøres trygt
og enkelt bare i Drive, Skriv og Notat, så fase 2 er beskrevet her og ikke laget.

**Hvorfor ikke bare gjenbruke `skjold.godkjenn`?** Det `refresh_token` er knyttet til én økt i én app, varer så lenge
økten varer, og `access_token` har `aud` = Skjold Cloud. Drive kan ikke godta et token laget for noe annet (da kan
enhver Skjold-app som har et token skrive i Drive). Og sync må virke også når ingen økt er åpen.

**Forslaget: tokenbytte per bruker, med Drive som mottaker**

1. Nytt scope **`skjold.drive.snarvei`** («legge snarveier til dokumentene dine i Skjold Drive»). Notat og Skriv ber
   om det i «Logg inn med Skjold» når brukeren slår på **Hold Drive oppdatert** i innstillingene (samtykke én gang).
   Med scopet gir `/oauth/token` et `refresh_token` som Notat/Skriv lagrer **per bruker** (ikke per økt), kryptert med
   AES-256-GCM som i `src/godkjenn.ts`. Rotasjon og gjenbruk-sjekk som for `skjold.godkjenn`.
2. **Tokenbytte (RFC 8693)** i Skjold Cloud: `POST /oauth/token` med
   `grant_type=urn:ietf:params:oauth:grant-type:token-exchange`, `subject_token=<access_token>` og
   `audience=<Drive-serverens client_id>`. Svaret er et JWT som varer 5 minutter med `aud` = Drive, `sub` = brukeren,
   `scope=drive.snarvei`, `azp` = Notat/Skriv-serverens client_id og `kind` (`skjold-notat`/`skjold-skriv`). Cloud gir det
   bare når Drive-serveren og Notat/Skriv-serveren hører til samme Skjold-konto (eier eller medlem på begge).
3. **Tjenestelisten:** `GET /oauth/app/tjenester?kind=skjold-drive` (Bearer, samme scope) → `[{server_id, client_id, navn, urls}]`.
   Notat/Skriv finner Drive der (ingen adresse å skrive inn), og Drive kan hente sin tillatelsesliste med
   `?kind=skjold-notat,skjold-skriv` (erstatter innstillingen i Administrasjon).
4. **Drive:** `POST /api/snarvei` og nye `DELETE /api/snarvei {app, id}` (legger snarveien i papirkurven) godtar også
   `Authorization: Bearer <JWT fra punkt 2>`: sjekk signaturen mot Cloudens JWKS, `iss`, `aud` = egen client_id, `exp`,
   `scope`, at `kind` passer med `app`, og at `url` er på tillatelseslisten for `azp`-serveren. Brukeren finnes med
   `skjold_sub`. Tokenet gir bare disse to rutene, aldri resten av API-et. Grense: 600 kall i timen per bruker.
5. **Notat/Skriv:** en kø på serveren. Notat sammenligner sidene før og etter `PUT /api/workspace` (ny side, ny tittel,
   papirkurv); Skriv lytter på `POST/DELETE /api/docs` og tittelendringer i Yjs. Endringene slås sammen (30 s), sendes
   med nytt token, og prøves igjen med backoff. `401/403` slår av synken og viser «Logg inn med Skjold på nytt».
   «Fjern tilgang» i Skjold Cloud stopper alt med en gang (som for godkjenn).

Arbeid: Skjold Cloud (`skjold/sky`, pult-forsterker): scope, tokenbytte, tjenesteliste og samtykketekst. Drive: JWT-sjekk
for to ruter (gjenbruk `verifyIdToken`). Notat og Skriv: lagring av token per bruker, kø og innstillingen. Fase 1 virker
videre ved siden av (samme `app` + `id`, så ingenting dobles).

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

## Del med e-post (gjester uten konto)

Felles regler for alle tjenestene: `docs/epost.md` i repoet (oppsettet `SKJOLD_EPOST_*`, malen, nøkkelen, grensene).
Koden er i `server/src/gjest.ts` (invitasjonene), `server/src/epost.ts` (ruten) og `server/src/epost/` (SMTP, malen og
nøkkelen; samme filer som i Bilder).

- `POST /api/shares/email {path|id, email, role?, message?, dager?, expires_at?, password?, allow_upload?}` →
  `{share, invitasjon?, url, email: {sent: true, via: 'smtp'|'skjold-post'} | {sent: false, reason}}`.
- Har adressen en bruker på serveren: vanlig deling med brukeren (`kind: 'user'`), lenken går til `/delt-med-meg`
  (eller `/kontor/<id>` for filer Kontor åpner).
- Ellers: en **invitasjon**. Lenken er `<PUBLIC_URL eller Skjold-adressen>/g/<nøkkel>`, signert og bundet til
  invitasjonen, filen og e-posten. Utløp `dager` (1–365, standard 30) eller `expires_at`. Bak den ligger en delelenke
  (`shares.invitasjon_id`, `Share.invitasjon: true`) som **bare virker med gjesteøkten**: alle `/api/public/:token/…`
  og Kontor-rutene for delelenken gir `401 {needs_guest: true}` uten den.
- E-posten: egen SMTP når `SKJOLD_EPOST_SMTP_URL` er satt, ellers Skjold Post (Skjold Cloud), ellers ingen
  (`reason: 'ikke_satt_opp'`, appen viser lenken). Lenker som ikke er HTTPS sendes ikke (`reason: 'link_not_https'`).
  Andre: `smtp_feil`, `rate_limited` (30 per bruker og 5 per mottaker i timen) og Skjold Post sine (`avmeldt`, …).
  Passordet (valgfritt) står aldri i e-posten.
- `GET /api/epost` → `{oppsett: 'smtp'|'skjold-post'|null, fra?}`.

Eieren («Delt med»)
- `GET /api/invitasjoner?path=|id=` → `{invitasjoner: [{id, email, navn, rolle, status: 'invitert'|'apnet'|'utlopt',
  melding, sendt_at, sendt_antall, apnet_at, sist_sett, utloper, created_at}]}`.
- `POST /api/invitasjoner/:id/send {message?}` → `{invitasjon, url, email}`: send på nytt (høyst 5 i døgnet).
- `DELETE /api/invitasjoner/:id` → «Fjern tilgang»: delingen og gjesteøktene slettes, lenken slutter å virke.
  `DELETE /api/shares/:id` på delelenken gjør det samme.

Gjesten (web: `/g/<nøkkel>`)
- `POST /api/gjest/info {nokkel}` → `{tjeneste, tittel, type, eier: {name, avatar_url}, rolle, utloper, navn}`.
- `POST /api/gjest/apne {nokkel, navn}` → `{til: '/s/<token>' | '/s/<token>/kontor', navn}` og informasjonskapselen
  `skjold_gjest` (HttpOnly, SameSite=Strict, Secure over HTTPS, varer til invitasjonen utløper). Navnet er 1–60 tegn.
  Grenser: 10 per invitasjon og 20 per IP i timen; feil nøkler 20 per IP i timen.
- `GET /api/public/:token` har `share.gjest: {navn}` for gjester. I Kontor er gjestens navn navnet i samredigeringen
  (`UserFriendlyName` «Navn (gjest)»), uansett hva klienten sender.
- `POST /api/gjest/glem` → «Glem meg på denne enheten».
- Loggen `invitasjon_logg`: `sendt`, `apnet`, `lastet_ned`, `lastet_opp`, `kontor`, `glemt`, `fjernet`, med
  maskert IP. Tabellene `invitasjoner` og `gjest_okter` (sha256 av nøkkelen i informasjonskapselen).

## Glemt passordet? (Skjold Post)

Gjelder brukernes egne passord i Drive (Skjold-kontoen har ikke passord). Koden ligger i `server/src/glemt.ts`.
Hele spesifikasjonen, også for de andre tjenestene, står i `docs/SKJOLD_POST.md` i repoet.

- `GET /api/auth/glemt` → `{tilgjengelig}`: serveren er koblet til Skjold Cloud og kan sende e-post. Ellers viser
  innloggingen «Glemt passordet? Spør administratoren av serveren.»
- `POST /api/auth/glemt {bruker_eller_epost}` → alltid `{ok, melding}` etter like lang tid (≈ 0,4 s), også når brukeren
  ikke finnes, ikke har e-post eller serveren ikke er koblet (det står da i loggen). Grenser: 10 per IP, 5 per konto
  (det som ble skrevet) i timen og 3 per IP + konto per kvarter → `429`.
- Engangsnøkkel: 32 tilfeldige byte (base64url), bare sha256 lagres i `password_resets` (migrering 5), virker i 30
  minutter, én gang; en ny nøkkel sletter de eldre. Lenken `<PUBLIC_URL eller Skjold-adressen>/tilbakestill?t=…` sendes
  av Skjold Cloud (`POST /api/cloud/epost/tilbakestill`).
- `POST /api/auth/tilbakestill/sjekk {t}` → `{ok, brukernavn, navn, har_passord, utloper}` eller `400`.
- `POST /api/auth/tilbakestill {t, passord}` → `{ok, brukernavn}`. Samme passordkrav som ellers. Logger ut alle øktene,
  nullstiller innloggingssperren for brukeren (alle IP-er) og sender kvitteringen «Passordet ditt er endret».
  App-passordene (WebDAV, synk) og ventende diskkoder slettes også; diskene som alt er koblet, beholdes.
- `POST /api/admin/users/:id/tilbakestill` (admin) → `{email: {sent, reason?}}`: «Send lenke for nytt passord».
- Brukere fra «Logg inn med Skjold» uten passord kan lage et passord med den samme lenken.
- Web: «Glemt passordet?» under innloggingsskjemaet og siden `/tilbakestill?t=…` (nytt passord to ganger).

## Påloggede enheter og egne passkeyer

Koden ligger i `server/src/routes/okter.ts` og `server/src/passkey.ts` (migrering 7). Vises i Innstillinger →
«Innlogging og sikkerhet» (`web/src/views/Settings.tsx`).

### Påloggede enheter (økter)

Hver økt har en kort offentlig id (`pub_id`, 16 hex-tegn, tilfeldig). Tokenet og hashen av det vises aldri.
Øktene lagrer nettleseren (user-agent), en maskert IP (`192.168.1.x`, `2001:db8:1::x`, «denne maskinen» for
127.0.0.1) og hvordan brukeren logget inn: `passord`, `passkey`, `skjold`, `kode` (kode/QR) eller `oppsett`.
IP-en og «sist brukt» oppdateres når økten brukes (sist brukt høyst hvert 30. sekund).

- `GET /api/me/sessions` → `{sessions:[{id, device, device_name, ip, method, created_at, last_seen_at, current}]}`.
  `device` er lest av user-agent og navnet appen sendte: «Safari på iPhone», «Chrome på Windows», «Skjold Drive for
  Mac» (synk-appen sender `SkjoldDrive-desktop/<versjon> (<os>)`), «WebDAV». `current`: «Denne enheten».
- `DELETE /api/me/sessions/:id` → `{ok, current}`. Bare egne økter (andres gir `404`). Er det denne økten, tømmes cookien.
- `POST /api/me/sessions/logout-others` → `{ok, removed}`: logger ut alle andre økter.
- Godkjenn-nøklene (Skjold) til øktene glemmes. Kontor-nøklene (WOPI `access_token` og engangslenken `start=`)
  bærer økt-id-en (`k`), så de slutter å virke ved neste kall når økten er logget ut. Gjestenøkler (delelenker) har
  ingen økt.
- Krever en ekte økt (ikke app-passord). App-passordene (WebDAV, synk) står for seg i `/api/me/app-passwords` med
  `last_used_at`, og røres ikke av «Logg ut alle andre».

### Egne passkeyer for Drive (WebAuthn)

For lokale brukere, altså de som ikke er koblet til Skjold. Skjold-brukere bruker den universelle Skjold-passkeyen via
«Logg inn med Skjold» (`/api/auth/skjold/login?passkey=1`). Biblioteket er `@simplewebauthn/server` (samme som
Skjold Media) og `@simplewebauthn/browser` på web.

- rpId er vertsnavnet Drive brukes på (fra `Host`/`X-Forwarded-Host`), og origin må være den samme adressen
  (`https://<vert>`; på `localhost` også andre porter). Discoverable credentials (`residentKey: required`), så
  brukernavn ikke trengs. `attestation: none`, ES256/RS256/EdDSA.
- Utfordringene ligger i `webauthn_challenges`, er engangs (slettes når de brukes, også ved feil) og varer i 5 minutter.
  Registreringen er bundet til økten (sha256 av tokenet), innloggingen til cookien `skjold_drive_pk`
  (HttpOnly, SameSite=Strict, `Path=/api/auth/passkey`), som nettleseren får med utfordringen.
- Telleren (signCount) lagres; går den bakover, avvises innloggingen.
- Sperre: `Innloggingssperre` per IP + passkey, og høyst 30 utfordringer i minuttet per IP → `429`.

Innlogget:

- `GET /api/me/passkeys` → `{passkeys:[{id, name, created_at, last_used_at, backed_up, provider}], can_register}`.
  `can_register` er `false` for Skjold-brukere.
- `POST /api/me/passkeys/register/options` → `PublicKeyCredentialCreationOptionsJSON` (`403` for Skjold-brukere).
- `POST /api/me/passkeys/register/verify {response, name?}` → passkeyen. Navnet foreslås fra leverandøren (AAGUID)
  hvis det mangler.
- `PATCH /api/me/passkeys/:id {name}` → passkeyen. `DELETE /api/me/passkeys/:id` → `{ok}`. Bare egne (ellers `404`).

Åpent («Logg inn med passkey» på innloggingssiden):

- `POST /api/auth/passkey/options` → `{challengeId, options}` (ingen `allowCredentials`) og cookien `skjold_drive_pk`.
- `POST /api/auth/passkey/verify {challengeId, response, device_name?}` → `{token, user}` og cookien `skjold_drive`.
  Økten får `method: "passkey"`. Feil passkey eller signatur → `401`, utløpt eller feil cookie → `400`, sperret bruker → `403`, for mange forsøk → `429`.
- `GET /api/system/info` har `passkey: true` når serveren har egne passkeyer.

## Skjold Kontor (v1.3)

Dokument, Regneark og Presentasjon redigeres i nettleseren av Skjold Kontor (redigeringsmotoren Collabora Online, som
bygger på LibreOffice). Drive er **WOPI-vert**. Alt er av til adressen til Kontor er satt. Se `kontor/README.md`.

Oppsett
- `KONTOR_URL` (adressen nettleseren bruker), `KONTOR_INTERN_URL` (der Drive henter `/hosting/discovery`),
  `KONTOR_WOPI_URL` (der motoren når Drive), `KONTOR_NOKKEL_MINUTTER` (standard 240), `KONTOR_MINIATYRER` (standard
  på; `false` gir bare reserven for miniatyrer av dokumenter). Miljøet vinner over
  innstillingen; uten begge brukes Skjold Cloud når Drive er koblet: Kontor på samme konto
  (`GET /api/cloud/servers/<id>/naboer?kind=skjold-kontor` → `urls.remote`). Ellers standardadressen: Drive på
  `https://drive.<resten>` gir `https://kontor.<resten>` (`kilde: 'standard'`; svarer den ikke, er Kontor av).
- Null oppsett: uten `KONTOR_INTERN_URL`/innstilling prøver Drive `http://skjold-kontor:9980` og Kontor sine
  `urls.local` fra Skjold Cloud; den første som svarer på `/hosting/discovery` brukes. Svarer Kontor internt, og
  `KONTOR_WOPI_URL`/innstilling mangler, er WOPISrc `http://skjold-drive:<port>` når navnet peker på Drive selv, ellers
  Drive sin egen IP (når Drive er koblet til Skjold Cloud, så Kontor kjenner den). Se `drive/server/src/kontor/intern.ts`.
- `GET /api/admin/kontor` → `{url, intern_url, wopi_url, kilde: 'miljø'|'innstilling'|'skjold-cloud'|'standard'|null, miljo, ok, melding,
  auto: {url, intern_url, wopi_url}}` (`auto`: det Drive fant selv; `intern_url`/`wopi_url` er bare det som er satt for hånd);
  `PUT /api/admin/kontor {url, intern_url?, wopi_url?}` (tomt = av).

For klientene
- `GET /api/kontor` → `{aktiv, typer: ['docx', …], ny: ['dokument', 'regneark', 'presentasjon'], feil?, lagring?}`. Skjul
  menyvalgene når `aktiv` er false. `lagring: true`: serveren har lagringsvalgene under.
- `POST /api/kontor/ny {slag, parent_id? | mappe?, mal?, navn?, midlertidig?}` → `Entry`. Fra en mal i galleriet (`mal`, se under),
  ellers tom .docx/.xlsx/.pptx. Ledig navn («Dokument uten navn (2).docx»; med mal: malens navn, f.eks. «CV.docx»).
  `midlertidig: true` («Bare på denne enheten» i appene): filen lages i `/Skjold Kontor/Midlertidig` og merkes midlertidig.
- Lagringen i Kontor-appene (`drive/server/src/kontor/lagring.ts`), som AutoSave i Word:
  - `GET /api/kontor/lagring/:id` → `{autolagre, midlertidig}`. `autolagre` er «Lagre i Skjold Drive», for hver bruker
    og fil, standard `true`.
  - `PUT /api/kontor/lagring/:id {autolagre?, midlertidig?: false}` → `{autolagre, midlertidig, entry?}`. `midlertidig:
    false` beholder en midlertidig fil i Drive (flyttes til `/Skjold Kontor`, `entry` er den nye plasseringen).
  - `DELETE /api/kontor/midlertidig/:id` → `{ok}`: sletter en midlertidig fil for godt (bare dine egne, ellers 404).
    Midlertidige filer som blir liggende, slettes etter 7 dager.
  - Når `autolagre` er av og økten kom fra appen (engangslenken, `a` i tilgangsnøkkelen), tar PutFile imot motorens
    egne lagringer (`X-COOL-WOPI-IsAutosave: true` eller `X-COOL-WOPI-IsExitSave: true`) uten å skrive filen, og svarer
    som for en vellykket lagring. Lagringer brukeren ber om (`Action_Save`, `IsAutosave: false`), skrives som vanlig.
    Økter fra nettleseren i Drive lagrer alltid fortløpende.
- Startvinduet (web, Mac/Windows og appene):
  - `GET /api/kontor/maler?slag=` → `{maler: [{id, slag, navn, beskrivelse, ext, bilde, gruppe?}]}`. Den tomme malen er
    `<slag>-tom`. `bilde` er `/api/kontor/maler/<id>/bilde` (WebP av første side, åpen uten innlogging).
    Malene med `gruppe: 'Hjem og økonomi'` er de norske ODF-malene (`drive/server/src/kontor/norske-maler.ts`, laget
    rett i Node uten motoren): `regneark-faktura` (.ods: varelinjer, MVA 25/15/12 %, sum, forfallsdato og KID),
    `regneark-husholdningsbudsjett` (.ods: tolv måneder, kategorier, sum og snitt, «Til overs» og en oversikt),
    `dokument-motereferat` (.odt) og `dokument-husleiekontrakt` (.odt, merket «MAL – IKKE JURIDISK RÅDGIVNING» øverst
    og i bunnteksten på hver side). Startvinduet viser gruppene først under «Ny fra mal».
  - `GET /api/kontor/nylige?limit=` (standard 50, høyst 200) → `{entries: [Entry & {apnet_at}]}`: Kontor-filene du sist
    åpnet (også delte med deg, så lenge du har tilgang), så dine sist endrede Kontor-filer (`apnet_at: null`).
    `POST /api/kontor/apne` teller som åpnet.
  - `PUT /api/kontor/last-opp?navn=&mappe=&midlertidig=` (rå body) → `Entry`. Fil fra maskinen eller en annen app. Mappa lages
    (standard `/Skjold Kontor`), navnet blir ledig («Rapport (2).docx»), mapper og punktum foran i navnet fjernes.
    Bare filtyper Kontor åpner (ellers 415). `midlertidig=1`: som `midlertidig` i `/api/kontor/ny` (redigeres og lagres
    tilbake på enheten).
- `POST /api/kontor/apne {id, modus?: 'se', tema?: 'lys'|'mork', start?}` →
  `{id, navn, modus: 'rediger'|'kommentar'|'se', rolle, action, form: {access_token, access_token_ttl, ui_defaults, theme}, motor}`.
  Klienten poster `form` til `action` i en iframe (aldri tokenet i adressen), og godtar `postMessage` bare fra `motor`.
- `POST /api/kontor/lenke {id}` → `{url, utloper}`: engangslenke (2 min) til `/kontor/<id>?start=…` for appene, som
  åpner den i nettleseren i appen uten Drive-økt.
- Web-rutene: `/kontor/<id>` (innlogget), `/kontor/<id>?start=` (fra appen), `/s/<token>/kontor?path=` (delelenke).
- Delelenker: `GET /api/public/:token/kontor` → `{aktiv, typer}`; `POST /api/public/:token/kontor {path?, navn?, tema?, access?}`
  → som `/api/kontor/apne`. `navn` er gjestens navn i samredigeringen.

Roller
- E-post (`POST /api/shares/email`, også `role: 'commenter'`): for filer Kontor åpner er `url`/lenken i e-posten
  `<delelenke>/kontor` (gjest) eller `<drive>/kontor/<id>` (bruker med konto).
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

## Ekstern disk (Skjold Drive Lager)

En bruker kan koble en disk på sin egen maskin til Drive, f.eks. et datasett på TrueNAS hjemme bak NAT. Disken vises som
en egen rot i *brukerens* Drive («PC-disk (TrueNAS)» under «Disker» i sidestolpen og øverst i Min Drive i appen).
Filene blir på disken. Drive leser og skriver gjennom appen **Skjold Drive Lager** (`drive/lager`, image
`ghcr.io/sebastiankristo/skjold/drive-lager`). Oppskriften for TrueNAS står i [`drive/lager/README.md`](../lager/README.md).

### Valgene, og hvorfor

- **Lager kobler seg ut til Drive** (lang spørring over HTTPS), i stedet for en tunnel eller en åpen port på TrueNAS.
  Medlemmet trenger verken portviderekobling, Tailscale eller en Skjold-adresse for Lager. TrueNAS har ingenting som
  lytter, så det finnes ingenting å angripe fra internett. Drive er allerede tilgjengelig (Skjold-adressen), og alle
  klientene (web, appen, Skjold Backup) snakker bare med Drive.
- **Lang spørring over vanlig HTTP**, ikke WebSocket: ingen avhengigheter på noen av sidene, virker gjennom
  Cloudflare-tunnelen og alle proxyer, og hver filoverføring er en egen strøm (ingen multipleksing å lage). Store filer
  leses i biter (`LAGER_BIT`, 16 MB) så hver forespørsel holder seg under Cloudflares grense på 100 MB.
- **Egen JSON- og strøm-protokoll**, ikke WebDAV: Drive trenger bare ti enkle operasjoner, og WebDAV mot en klient som
  ikke kan nås utenfra måtte uansett pakkes inn.
- **Kobling med kode fra brukerens egen Drive** (som «Koble til en enhet»), ikke tjenestetoken: medlemmets Skjold-konto
  er en annen enn eierens, og tjenestetoken gjelder bare servere på samme konto. Koden lages i en innlogget økt, så
  disken blir bundet til akkurat den brukeren (som har logget inn med Skjold). Skjold Cloud trengte ingen endring.

### Tilgang

- Koden (`ABCD-EFGH`, 8 tegn fra 32, sha256 i `disk_codes`) gjelder i 10 minutter og kan brukes én gang. Mer enn 20 feil
  fra samme adresse på 10 minutter gir 429.
- Lager får en nøkkel `lgr_…` (32 tilfeldige byte; bare sha256 i `disks.token_hash`). Den virker bare på `/api/lager/*`
  for den ene disken. Den gir ikke innlogging i Drive (onRequest-kroken ser ikke på `/api/lager/*`, og nøkkelen er ingen økt).
- Disken tilhører brukeren som laget koden. Alle `/api/disks/:id/*` gir 404 for andre (også administratoren).
- Lager kommer aldri utenfor rotmappa: `..` og navn med `\` eller NUL avvises, alt sjekkes med `realpath`, symbolske
  lenker ut av mappa følges ikke, og `.skjold-*` (Lagers egne mapper) kan ikke nås fra Drive. `LESEBESKYTTET=true` gir
  403 på alle skriveoperasjoner.
- Eieren av Drive-serveren kan i prinsippet se det som går gjennom serveren (som med alle filer i Drive). Det står i
  dialogen for backup, der det betyr mest.

### Datamodell (migrering 4)

- `disks` (id, user_id, name, token_hash, host, version, read_only, total_bytes, free_bytes, backup 0|1, backup_at,
  created_at, last_seen_at).
- `disk_codes` (code_hash, user_id, name, expires_at).
- Miniatyrer i `/data/cache/disker/<disk>/` (som de andre miniatyrene, ikke med i backup).

### API for brukeren (innlogget)

- `GET /api/disks` → `{enabled, disks: Disk[]}`. `Disk = {id, name, online, host, version, read_only, total_bytes,
  free_bytes, backup, backup_at, created_at, last_seen_at, root_id}`. `online`: Lager har spurt de siste
  `1,5 × LAGER_POLL_MS + 5 s`, eller venter nå. `enabled: false` når `EKSTERNE_DISKER=false`.
- `POST /api/disks/pair {name}` → `{code, expires_at, drive_url}`. `drive_url` er adressen Lager skal bruke
  (Skjold-adressen eller `PUBLIC_URL`, ellers adressen i forespørselen).
- `PATCH /api/disks/:id {name?, backup?}` → `Disk`. `DELETE /api/disks/:id` kobler fra (Lager får 401 og glemmer nøkkelen).
- `GET /api/disks/:id/files?path=&sort=&order=` → `{disk, folder: Entry, entries: Entry[]}`.
- `GET /api/disks/:id/info?path=` → `Entry`. `GET /api/disks/:id/download?path=&inline=1` (Range, ETag).
  `GET /api/disks/:id/thumb?path=&size=256|1024` (bilder opptil 40 MB; hele bildet leses én gang og miniatyren lagres).
- `PUT /api/disks/:id/upload?path=&mtime=&conflict=rename` (rå body) → `Entry`. I biter: `offset=&total=` → `{offset,
  size, done: false}` til siste bit, som gir `Entry`. Feil `offset` gir 409 `{offset}` (fortsett derfra).
- `POST /api/disks/:id/folder {path}`, `POST /api/disks/:id/move {from, to | name, overwrite?}`,
  `DELETE /api/disks/:id/files?path=` (til `.skjold-papirkurv` på disken, tømmes etter `PAPIRKURV_DAGER`).
- `GET /api/disks/:id/search?q=&path=` → `{entries, truncated}`. Lager går gjennom treet (høyst 200 treff, 50 000
  oppføringer eller 10 s). Disken er ikke med i `/api/search` (det ville gjort alle søk trege når disken er langt unna).
- `POST /api/disks/:id/copy-to-drive {path, parent_id?}` → `Entry` i Min Drive (teller i kvoten). Slik deler man en fil
  fra disken: delelenker og deling med andre gjelder filer i Drive, ikke på disken.
- Disken frakoblet: 503 `{error: "Disken er ikke tilkoblet", offline: true}`. Resten av Drive virker som vanlig.
- Kvote: disken teller ikke i `used_bytes` eller kvoten.

`Entry` for en fil på disken har `id = "disk:<disk-id>:<sti>"`, `parent_id` på samme form, `disk_id`, `starred: false`,
`shared: false`. Den id-en virker også i `GET /api/files/info` (med `ancestors` og `disk`), `GET /api/files/download` og
`GET /api/thumb`, så forhåndsvisningen i web og appen virker uten endringer.

### Protokollen mellom Drive og Lager

Alt starter hos Lager. `Authorization: Bearer lgr_…` på alt unntatt koblingen.

1. `POST /api/lager/pair {code, name?, host, version}` → `{disk_id, token, name, user: {name}}`. 404 ved feil kode.
2. `POST /api/lager/poll {version, host, read_only, total_bytes, free_bytes}` → `{jobs: Jobb[]}`. Svarer straks når noe
   venter, ellers etter `LAGER_POLL_MS` (standard 25 s, høyst 90 s) med `[]`. 401: disken er koblet fra.
   `Jobb = {id, op, path?, to?, offset?, length?, total?, mtime?, conflict?, overwrite?, q?, after?, limit?}`, med
   `op` = `stat | list | read | write | mkdir | move | delete | search | tree | info`.
3. `write`: Lager henter innholdet med `GET /api/lager/jobs/:id/body`.
4. Svaret: `POST /api/lager/jobs/:id` med `X-Lager-Status: <http-status>` og enten `Content-Type: application/json`
   (resultatet, eller `{error, …}`) eller `application/octet-stream` (innholdet ved `read`, med `X-Lager-Size`). Drive svarer
   Lager når mottakeren har lest hele strømmen. 410: oppgaven er borte (tidsavbrudd eller avbrutt).
5. Lager må hente oppgaven innen 30 s (504 «Disken svarer ikke» ellers). En opplasting kan ta opptil seks timer.

Oppføringene fra Lager: `{name, path, type, size, mtime (ms), etag}` (etag = sha1 av størrelse, mtime og inode).
`tree` gir `{entries: [[sti uten «/», 'f'|'d', størrelse, mtime i sekunder]], neste}` i fast rekkefølge (mappe før
innholdet, navnene etter tegnkode), `after` = siste sti fra forrige side.

### Backup av disken (Skjold Backup på hytta)

Brukeren kan slå på **Ta med i backup** for disken (innstillingene for disken i web-appen). Da kan Skjold Backup på
eierens Skjold-konto, f.eks. på hytta, ta versjonerte kopier:

```
Backup (hytta) ──Tailscale/hjemmenett/Skjold-adressen──► Drive (hjemme) ──Lagers egen forbindelse──► TrueNAS (medlemmet)
```

- Backup når aldri TrueNAS direkte, og medlemmet trenger ikke være i tailnetet.
- Tilgangen er et **tjenestetoken** fra Skjold Cloud (scope `backup.les`, `kind_fra` = `skjold-backup`, samme konto som
  Drive-koblingen, se [`docs/tjenestetoken.md`](../../docs/tjenestetoken.md)). Det er ikke medlemmets økt, og det virker
  bare på disse tre rutene, som bare leser:
  - `GET /api/skjold/lager` → `{disks: [{id, name, owner: {username, name}, online, total_bytes, free_bytes, backup_at, version}]}`
    (bare disker med bryteren på).
  - `GET /api/skjold/lager/:id/tre?etter=&grense=` → én side av treet (høyst 20 000).
  - `GET /api/skjold/lager/:id/fil?path=` → filen (Range).
- Bryteren av (eller disken fjernet): 404 med en gang. Skriveruter godtar aldri tjenestetokenet (401).
- Backup-jobben (`backup/drive-disker.js`): forslag i **Skjold-tjenester** («Disk: PC-disk (TrueNAS) (Ola)»), hver natt
  kl. 01:30, fartsgrense 20 Mbit/s (`kilde.mbit`), deduplisering og zstd som de andre jobbene, og fortsetter etter brudd
  (ferdige filer lagres underveis i `<data>/delvis/<jobb>.json`).
- **Gjenoppretting:** som for andre jobber i Backup: bla i snapshotet og last ned filer, eller gjenopprett til en mappe på
  en maskin Backup når (f.eks. hytta eller hjemmeserveren). Derfra legger medlemmet filene tilbake på disken (dra dem inn
  i disken i Drive, eller kopier dem rett inn på TrueNAS). Backup kan ikke skrive til disken: tjenestetokenet er bare
  `backup.les`, og det skal det være.

### Klientene

- **Web:** «Disker» i sidestolpen med grønn eller grå prikk. Siden for disken (`/disk/<id>?sti=`): smuler, liste med
  miniatyrer, forhåndsvisning, last ned, last opp (dra-og-slipp, i biter over 32 MB), ny mappe, gi nytt navn, slett,
  «Kopier til Min Drive», søk på disken, og «Disken er ikke tilkoblet» med «Sist sett». Tannhjulet: navn, «Ta med i
  backup» og «Koble fra». **Koble til en disk** under Lagring og Innstillinger: lager koden og viser oppsettet for
  TrueNAS (Install via YAML) med adressen og koden fylt inn, og `docker run` for andre maskiner. Dialogen ser selv når
  disken er koblet til.
- **Appen:** diskene øverst i Min Drive (med statusprikk), og hver disk som en rotmappe (`/disk?id=&name=&path=`).
  Forhåndsvisning via `/fil?id=disk:…`.

## Import fra nettverksdeling (SMB)

Brukeren henter mapper og filer fra en Windows-deling, Unraid, TrueNAS eller en annen NAS rett inn i sin Drive. Filene
**kopieres** (de teller i kvoten), i motsetning til eksterne disker, der filene blir der de er.

### Slik virker det

- **SMB-klienten er `smbclient`** fra Samba (`samba-client` i Docker-bildet). Den kan SMB2 og SMB3, NTLMv2, signering og
  kryptering, og krever ikke `mount` eller en privilegert container. De rene Node-pakkene for SMB er lite vedlikeholdt og
  kan bare SMB 2.0.2. SMB1 er slått av (`client min protocol = SMB2_02`).
- Programmet startes uten shell, med en fast argumentliste og et rent miljø. Passordet skrives til en midlertidig
  authfil (`-A`, 0600, i en egen mappe med 0700) som slettes etterpå. Det står aldri på kommandolinjen og logges aldri.
- **Adressen:** `//192.168.1.20/deling`, `\\nas\deling`, `smb://nas.eksempel.no/deling` eller
  `smb://nas.eksempel.no:445/deling/undermappe`. Vert = vertsnavn eller IPv4. Andre protokoller (`http:`, `file:` …) og
  brukernavn i adressen gir 400. Private adresser er lov; dette er et verktøy for hjemmet.
- **Stier** fra nettleseren renses: `/` og `\` er skille, `..`, `C:`, jokertegn (`* ?`), `"` og kontrolltegn gir 400.
  Navn fra delingen sjekkes på samme måte (og som alle andre filnavn i Drive); ugyldige hoppes over og står i feillista.
  Filer operativsystemene lager selv (`Thumbs.db`, `desktop.ini`, `.DS_Store`, `._*`) tas ikke med.
- **Importen** er en bakgrunnsjobb i serveren (i minnet; jobben er borte etter en omstart, filene som er kopiert blir
  liggende). Først skannes utvalget (grensene sjekkes før noe kopieres), så kopieres én fil om gangen. Mappestrukturen
  beholdes, og endringstiden (mtime, sekunder) settes fra delingen. Tomme mapper lages også.
  - Finnes en fil med samme størrelse og endringstid (± 2 s) under samme navn eller som «navn (2)», «navn (3)» …,
    hoppes den over. Ellers lagres den som «navn (2)», eller som en ny versjon av «navn» med `erstatt: true`.
  - Én fil som feiler stopper ikke jobben. Feilene listes (høyst 200, resten telles i `feil_flere`). Fem
    tilkoblingsfeil på rad stopper jobben («Mistet forbindelsen til delingen»).
  - **Kvoten** til eieren av målmappa sjekkes før hver fil. Når den er nådd, stopper jobben med status `kvote` og en
    melding om hvor mange filer som kom med.
  - Én import om gangen per bruker (409), og høyst tre på serveren (429). Ferdige jobber vises i 24 timer.
- **Tilgang:** bare innloggede brukere. Administrasjon bestemmer hvem: alle (standard), bare administratorer, eller
  ingen (`GET/PUT /api/admin/smb {tilgang: 'alle'|'admin'|'av'|null}`; `null` = bruk `SMB_IMPORT`).
- Miljø: `SMB_IMPORT`, `SMB_NOKKEL`, `SMB_MAKS_FILER` (100 000), `SMB_MAKS_GB` (1000), `SMB_TIDSAVBRUDD` (60 s),
  `SMBCLIENT`. Se `drive/README.md`.

### API

Tilkoblingen sendes i body som `{adresse, brukernavn?, passord?, domene?}` (tomt brukernavn = gjest), eller som
`{deling_id}` for en lagret deling. Feil fra delingen gir 502 `{error, kode}` med norsk melding (f.eks.
«Feil brukernavn eller passord», `kode: "NT_STATUS_LOGON_FAILURE"`). 501 når `smbclient` mangler. 403 når brukeren ikke
har lov.

- `GET /api/smb` → `{tilgjengelig, tillatt, tilgang, grenser: {maks_filer, maks_byte}}`. Klientene viser
  «Importer fra nettverksdeling» bare når `tilgjengelig && tillatt`.
- `POST /api/smb/test {…tilkobling}` → `{ok: true, adresse, deling, antall}` (antall elementer øverst).
- `POST /api/smb/bla {…tilkobling, sti?}` → `{adresse, deling, sti, oppføringer: [{navn, sti, type: 'file'|'folder', size, mtime}], avkortet}`.
  Mapper først, naturlig sortering, høyst 5000. `sti` er relativ til mappa i adressen.
- `POST /api/smb/import {…tilkobling, utvalg?: string[], mal_id?, mappe_navn?, erstatt?, lagre?: {navn?}}` → 202
  `{jobb: Jobb, deling: Deling|null}`.
  - `utvalg`: stier i delingen (filer og mapper). Utelatt eller `[]` = alt (`["/"]`).
  - `mal_id`: en mappe jeg eier eller kan redigere (`root` = Min Drive). Uten den: en mappe i Min Drive med navnet
    `mappe_navn` eller delingens navn (finnes den, brukes den).
  - `lagre`: lagre delingen (med utvalget, målmappa og `erstatt`) for senere import.
- `GET /api/smb/jobber` → `{jobber: Jobb[]}` (mine, nyeste først). `GET /api/smb/jobber/:id` → `Jobb`.
- `DELETE /api/smb/jobber/:id` → `Jobb`: avbryter en jobb som går (status blir `avbrutt`), eller glemmer en ferdig.
- `Jobb = {id, status: 'skanner'|'kopierer'|'ferdig'|'avbrutt'|'feilet'|'kvote', adresse, deling_id, mål: {id, path},
  filer_totalt, filer_ferdig, filer_hoppet, filer_feilet, byte_totalt, byte_ferdig, gjeldende, feil: [{sti, melding}],
  feil_flere, melding, startet, ferdig_at}`. Andre brukeres jobber gir 404.

Lagrede delinger (bare mine; andre får 404)
- `Deling = {id, navn, adresse, brukernavn, domene, har_passord, mål: {id, path}|null, utvalg, erstatt, sist_importert,
  sist_status, sist_melding, created_at, updated_at}`. **Passordet sendes aldri tilbake.**
- `GET /api/smb/delinger` → `{delinger}`. `POST /api/smb/delinger {navn?, adresse, brukernavn?, passord?, domene?, mal_id?,
  utvalg?, erstatt?}` → `Deling` (høyst 50). `PATCH /api/smb/delinger/:id` med de samme feltene: `passord` utelatt =
  behold, `''`/`null` = fjern. `DELETE /api/smb/delinger/:id` (filene som er importert blir liggende).
- `POST /api/smb/delinger/:id/import {utvalg?, erstatt?}` → 202 `{jobb, deling}`: samme utvalg og mål som sist, så bare nye
  og endrede filer hentes. Er målmappa borte, lages en ny, og delingen peker dit.
- Passordet lagres kryptert (AES-256-GCM, `v1.<iv>.<tag>.<data>`) med en nøkkel laget av `SMB_NOKKEL`, ellers av
  serverens hemmelighet i `drive.db`. Med `SMB_NOKKEL` gir ikke en kopi av databasen alene passordene. Endres nøkkelen,
  gir import 409 («skriv passordet inn på nytt»).

Datamodell (migrering 6): `smb_delinger (id, user_id, navn, adresse, brukernavn, domene, passord (kryptert), mal_id,
utvalg (JSON), erstatt, sist_importert, sist_status, sist_melding, created_at, updated_at)`.

### Klientene

- **Web:** «Importer fra nettverksdeling (SMB)» i «Ny»-menyen, og kortet **Nettverksdelinger (SMB)** i Innstillinger
  (lagrede delinger med «Importer» og «Glem»). Dialogen har tre steg: *Koble til* (adresse, brukernavn, passord,
  valgfritt domene, «Test tilkobling», lagrede delinger med «Importer på nytt»), *Velg* (bla i mappene, avkrysning for
  mapper og filer, størrelse og dato; ingenting valgt = hele delingen) og *Mål* (ny mappe med delingens navn eller
  mappa du står i, «Erstatt endrede filer», «Lagre delingen»). Fremdriften vises nederst til høyre (filer, byte,
  nåværende fil, Avbryt, feillista og «Åpne mappa»), også etter at siden er lastet på nytt. Administrasjon har
  **Import fra nettverksdeling (SMB)** med hvem som får bruke den.
- **Appen:** ikke ennå.

## Skanne-innboks

Appen tar bilde av sidene i et dokument («Skann dokument» → «Send til skanne-innboksen»). Serveren lager én PDF,
kjører tekstgjenkjenning og legger fila i riktig mappe etter brukerens regler. Koden: `drive/server/src/skann/`.

Slik virker det
- Sidene rettes opp (EXIF), skaleres ned til høyst 2480 px, får jevnere kontrast (`forbedre`, standard på) og blir JPEG.
- **Tekstgjenkjenning** med Tesseract (`tesseract <liste> <ut> -l nor+eng pdf txt`): PDF med usynlig tekstlag (søkbar)
  og ren tekst. Docker-imaget har `tesseract-ocr` med norsk og engelsk. Finnes ikke programmet, lages PDF-en av bildene
  uten tekst (`ocr: 'mangler'`), og fila går til standardmappa. Feiler det, det samme med `ocr: 'feilet'`.
  Én tekstgjenkjenning om gangen.
- **Regler**: nøkkelord → mappe. Den øverste regelen der minst ett nøkkelord treffer starten av et ord, vinner.
  Standard: Faktura → `/Økonomi/Fakturaer`, Kvittering → `/Økonomi/Kvitteringer`, Lønnsslipp → `/Økonomi/Lønn`,
  Forsikring → `/Forsikring`, Skatt → `/Økonomi/Skatt`. Uten treff: `/Innboks`. Reglene er per bruker
  (innstillingen `skann:<bruker>`), og redigeres i web (Innstillinger → Skanne-innboks).
- **Filnavn**: `<dato> - <type> - <avsender>.pdf`. Datoen er den på en linje med «fakturadato», «dato» o.l., ellers den
  første som ikke er en forfallsdato, ellers i dag. Avsenderen er en linje med selskapsform (AS, ASA, ANS …), linja før
  «Org.nr» eller den første navnelignende linja. Mangler avsender: `<dato> - <type>.pdf`. Ingen regel: typen er
  «Skannet». Finnes navnet, blir det «… (2).pdf».
- Mappa går gjennom samme stioppslag som resten av Drive, så en regel kan peke inn i en bolig-mappe (`/Bolig/<navn>/…`).

Miljø: `SKANN_TESSERACT` (standard `tesseract`), `SKANN_OCR_SPRAK` (standard `nor+eng`), `SKANN_MAKS_SIDER` (30),
`SKANN_MAKS_MB` (25 per side).

API (innlogget)
- `GET /api/skann/regler` → `{regler: [{id, navn, nokkelord, mappe}], standard_mappe, ocr: {tilgjengelig, sprak}, standard}`.
- `PUT /api/skann/regler {regler, standard_mappe}` → samme. 400 med forklaring ved feil (navn, nøkkelord, mappe, høyst 100).
- `POST /api/skann` → `{id, maks_sider, maks_byte}`. Skanningen lever en time (bare i minnet).
- `PUT /api/skann/:id/sider/:nr` (rå bildefil: JPEG, PNG, WebP, HEIC der sharp kan lese det) → `{sider}`. Ikke et
  bilde: 415. Andres skanning: 404.
- `POST /api/skann/:id/ferdig {tittel?, mappe?, forbedre?}` → `{fil: Entry, mappe, regel: {id, navn}|null, type, dato,
  avsender, ocr: 'ok'|'mangler'|'feilet', sider, tekst}` (`tekst`: de første 400 tegnene). `tittel` erstatter type og
  avsender i navnet; `mappe` overstyrer reglene.
- `DELETE /api/skann/:id` avbryter.

## Boliger (felles mappe per husstand)

Administratoren lager en bolig («Hjemme», «Hytta») med medlemmer. Boligen får mappa `/Bolig/<navn>` hos eieren
(standard: administratoren som lager den; lagringsplassen telles der), og den deles automatisk som redaktør med alle
medlemmene. Koden: `drive/server/src/bolig.ts`.

- For et medlem ligger mappa på **samme sti** i egen Drive: alle stier under `/Bolig/<navn>` peker til eierens tre
  (`resolveRow`/`resolveTarget` i `access.ts`), så opplasting, mapper, flytting, nedlasting og Kontor virker som
  ellers. `GET /api/files?path=/Bolig` viser bolig-mappene (med `owner`) sammen med egne mapper der.
- **Synk**: `/api/changes` tar med bolig-mappa og alt under den (samme sti, `entry.owner` er eieren), og endringer
  inne i den. Flyttes noe ut av boligen hos eieren, får medlemmet `delete`; flyttes noe inn, `upsert`. Long-poll
  våkner når noe endres i boligen. Når et medlem legges til eller fjernes (eller boligen får nytt navn eller slettes),
  får medlemmets klienter hele treet på nytt (`reset: true`), så mappa kommer og går uten noe eget i Mac-, Windows-
  eller app-klienten.
- Har et nytt medlem allerede en egen `/Bolig/<navn>`, flyttes den til `/Bolig/<navn> (egen)`.
- Bolig-mappa (og mappene over den hos eieren) kan ikke flyttes, gis nytt navn eller slettes fra Drive (400), og
  bolig-delingene (`share.bolig_id`) kan ikke fjernes for hånd (400). Det gjøres i Administrasjon → Boliger.
- WebDAV viser ikke bolig-mapper hos medlemmer ennå (bruk appen, web eller synken).

API
- `GET /api/boliger` → `{boliger: [Bolig]}` der du er medlem (eieren er alltid medlem).
- Administrator: `GET /api/admin/boliger`, `POST /api/admin/boliger {navn, medlemmer: [id | brukernavn], eier_id?}`,
  `PATCH /api/admin/boliger/:id {navn?, medlemmer?, legg_til?, fjern?}` (`medlemmer` = hele lista; eieren kan ikke
  fjernes), `DELETE /api/admin/boliger/:id` → `{ok, mappe}` (delingene fjernes, mappa blir liggende hos eieren).
- `Bolig = {id, navn, sti, mappe_id, eier: {id, username, name, avatar_url}, er_eier, medlemmer: [...], created_at, updated_at}`.
- Navnet er unikt (uten hensyn til store og små bokstaver), høyst 60 tegn, og et gyldig mappenavn.

Datamodell (migrering 8): `boliger (id, navn, eier_id, mappe_id, created_at, updated_at)`, `bolig_medlemmer (bolig_id,
user_id, added_at)` og `shares.bolig_id`. Innstillingen `synk_nullstill:<bruker>` er seq der medlemskapet sist ble endret.

### Klientene

- **Web:** Innstillinger → **Skanne-innboks** (tekstgjenkjenning på/av, reglene med opp/ned, standardmappe,
  «Standardregler»). Administrasjon → **Boliger** (ny bolig med eier og medlemmer, endre navn og medlemmer, fjerne).
- **Appen:** «Skann dokument» → «Send til skanne-innboksen» (standard), «Lagre som PDF her» eller som bilder. Sidene
  tas med kameraet; på Android kan hver side beskjæres. Bolig-mappene ligger i `/Bolig` og synkes som andre mapper.
- **Mac og Windows:** ingenting eget; bolig-mappene kommer med synken.

## Statusside, varsler, oppdateringer og felles utlogging (Skjold Cloud)

Kontrakten står i `skjold/sky/README.md` (pult-forsterker). Klienten er `src/cloudStatus.ts` (samme fil i Bilder og som
`media/server/src/cloud/status.ts` i Media).

- **Hjerteslag** `PUT /api/cloud/servers/<id>` hvert 2. minutt (ikke fra reserven på hytta) med `helse.disk` (filmappa og
  datamappa, målt med statfs; samme disk telles én gang) og `oppdatering: {kan_oppdatere: false, kan_rulle_tilbake: false}`.
  Drive oppdaterer seg ikke selv. Kommer det en kommando likevel, svarer Drive `feil` én gang (id-ene lagres i
  `cloud_kommandoer_sett`).
- **`oidc`** i kobling og hjerteslag: `backchannel_logout_uri` = `/api/auth/skjold/backchannel-logout`,
  `frontchannel_logout_uri` = `/api/auth/skjold/frontchannel-logout`, `initiate_login_uri` = `/api/auth/skjold/start`,
  `post_logout_redirect_uris` = `[<adresse>/]`.
- **Back-channel:** `logout_token` sjekkes (ES256 mot JWKS, `typ`, `iss`, `aud`, `iat`/`exp`, hendelsen, ingen `nonce`,
  samme `jti` godtas ikke to ganger). Øktene med samme `sid` slettes (`sessions.skjold_sid`), ellers alle Skjold-økter for
  `sub`. Svar 200, eller 400 ved ugyldig token.
- **Front-channel:** sletter øktene med `sid` og kan vises i en ramme fra Cloud (`frame-ancestors`).
- **`/api/auth/skjold/start?iss=&target_link_uri=`:** stille innlogging (`prompt=none`). Uten Skjold-økt sender callbacken
  videre til vanlig «Logg inn med Skjold». Bare stien i `target_link_uri` brukes.
- **Barneprofiler** (`barn` i medlemslisten eller id_token) blir aldri administrator.
- **Varsler** (`POST /api/cloud/servers/<id>/varsel`), høyst 10 i timen og samme hendelse høyst én gang per pause:
  synk-konflikt (info, til brukeren, høyst hver time), lagringsgrensen nesten full eller full (til brukeren, døgnet),
  tekstgjenkjenningen feilet (eieren) og disken nesten full (90 %) eller full (98 %) (eieren, døgnet). Varsler til
  brukeren går bare når brukeren er fra Skjold Cloud (e-posten), ellers bare til eieren når brukeren er administrator.

## Låste mapper

En bruker kan låse en mappe med et eget passord (ikke kontopassordet), eller lage en ny låst mappe. Innholdet
krypteres på serveren. Det er ikke bare skjult. Koden ligger i `server/src/laast/` (`krypto.ts`, `laas.ts`, `index.ts`).

### Kryptering

- **Mappenøkkel:** 32 tilfeldige byte per låst mappe. Den lagres aldri i klartekst. Den pakkes inn (AES-256-GCM) to ganger:
  - med en nøkkel avledet fra passordet (scrypt fra `node:crypto`, N = `LAAST_KDF_N`, standard 2^17, r = 8, p = 1, eget salt)
  - med gjenopprettingsnøkkelen (30 tilfeldige byte, HKDF-SHA256, eget salt)

  Mappens id er med som AAD, så en pakke kan ikke flyttes til en annen mappe.
- **Filnøkkel:** 32 tilfeldige byte per fil. Den er pakket med mappenøkkelen (AAD `skjold-drive laast fil:<mappe-id>`) og
  lagret i `files.laas_nokkel`. Alle versjonene til en fil bruker filens nøkkel.
- **Filformatet på disk:**
  - `SKJLAAS1` (8 byte), salt (16 byte), nonce-prefiks (7 byte), deretter segmenter.
  - Hvert segment er 64 KiB klartekst med en 16 byte GCM-tag.
  - Segmentnøkkelen er HKDF(filnøkkel, salt).
  - Noncen er prefiks, en teller (u32) og ett flagg for siste segment.

  Range-lesing dekrypterer bare de segmentene som trengs. Endrede, byttede og avkortede filer oppdages.
- **Passordet** og **mappenøkkelen** lagres aldri, og de logges aldri. Den åpnede mappenøkkelen ligger bare i minnet, per økt
  (`sessions.pub_id`). Den glemmes etter `LAAST_MINUTTER` minutter (standard 15) uten bruk, ved «Lås nå» (alle enheter)
  og ved omstart. Nøkkelen nullstilles i minnet.
- **Feil passord:** etter 5 feil må brukeren vente. Ventetiden er 30 s og dobles for hvert nytt forsøk, opptil 1 time.
  Den lagres i `laaste_mapper.feil` og `sperret_til`, så den gjelder også etter omstart. Forsøkene på én mappe kjøres ett om gangen.
- **Logg:** `laast_logg` får hendelsene låst, låst opp, feil passord, lås nå, nytt passord, ny nøkkel og fjernet lås,
  med tid, IP og enhet. Aldri passord eller nøkler.

### Datamodell

- `laaste_mapper(id → files.id, owner_id, kdf, salt, pakket_passord, gjen_salt, pakket_gjen, feil, sperret_til, created_at, updated_at)`
- `files.laas_id` (hvilken låst mappe raden hører til, også i papirkurven) og `files.laas_nokkel` (pakket filnøkkel)
- `laast_logg(id, laas_id, owner_id, at, hva, ip, enhet)`

`Entry` har `locked` (mappen er en låst mappe) og `encrypted` (innholdet er kryptert).

### API

- `GET /api/laast` → `{mapper: [{id, name, path, apen, utloper_at, minutter}], minutter}`
- `POST /api/laast {id | path, passord}` låser en mappe som finnes. `{parent_id, name, passord}` eller `{path, passord}`
  lager en ny låst mappe.
  - Svaret er `{mappe: Entry, laast: true, gjenopprettingsnokkel}`. Nøkkelen vises bare her: 48 tegn i grupper på fire,
    uten 0, O, 1 og I.
  - Svarer 409 for:
    - roten og bolig-mapper
    - mapper i en låst mappe, og mapper som har en låst mappe inni seg
    - mapper som er delt, ligger i noe som er delt, eller har noe delt inni seg
  - Passordet må ha minst 8 tegn.
- `POST /api/laast/:id/opp {passord | gjenopprettingsnokkel}` låser opp for denne økten.
  - Feil passord eller nøkkel gir 403 `{feil: 'passord' | 'nokkel'}`. Det er ikke 401, som ville logget ut klienten.
  - For mange forsøk gir 429 `{retry_after}` (sekunder).
- `POST /api/laast/:id/laas` («Lås nå», alle enheter) og `POST /api/laast/laas-alle`
- `PUT /api/laast/:id/passord {passord | gjenopprettingsnokkel, nytt_passord}`. Bare passordpakken byttes. Filene krypteres ikke på nytt.
- `POST /api/laast/:id/gjenopprettingsnokkel {passord}` → `{gjenopprettingsnokkel}` (den gamle slutter å virke)
- `DELETE /api/laast/:id {passord}` fjerner låsen. Filene dekrypteres.
- `GET /api/laast/:id/logg` → `{hendelser: [{at, hva, ip, enhet}]}` (de siste 50)

Er innholdet låst, svarer serveren `423 {error, laast: {id, name, path}}`. Det gjelder liste, nedlasting, info,
forhåndsvisning, versjoner og flytt. Klientene viser da låst-arket. Andre brukere får 404.

### Mens mappen er låst

Innholdet vises ikke i:

- søk, Nylige, Hjem og Aktivitet
- stjernemerkede
- papirkurven: kan ikke gjenopprettes før mappen er låst opp
- miniatyrer: lages aldri for krypterte filer, heller ikke når mappen er åpen
- `/api/files/bildeinfo`
- zip
- WebDAV: mappen vises ikke
- synk (`/api/changes`): Mac- og Windows-appene og Finder ser ikke mappen
- snarveier
- Kontor (WOPI)

Låst innhold deles aldri:

- Lenker, deling med brukere og gjester svarer 409.
- Offentlige lenker til noe over mappen hopper over den.

Søk, Nylige og synk skjuler låst innhold også når mappen er åpen. Det åpne innholdet vises bare når du går inn i mappen.

**Flytting:**

- Flytter du en fil ut av mappen, dekrypteres den, med alle versjonene.
- Flytter du en fil inn, krypteres den.
- Kopier gjør det samme.
- Mappen må være åpen for begge deler.
- En låst mappe kan ikke kopieres eller legges i en annen låst mappe.

### Begrensninger (kjente)

- Navnene på filer og mapper i en låst mappe er ikke kryptert. Det gjelder i databasen og på disken. Bare innholdet er kryptert.
- Er en fil låst etter at den ble lagret, kan klarteksten ligge igjen i ledige blokker på disken og i eldre backuper.
- Når en stor mappe låses eller låsen fjernes, krypteres eller dekrypteres alt mens du venter.
- Låsen fjernes? Da står filene som «endret» i Aktivitet.

### Klientene

- **Web:** `web/src/views/Laast.tsx` og `laast.css`.
  - Hengelås på mappen.
  - Låst-arket: felt med ikon foran, og rød ramme og rød feillinje når noe er feil.
  - «Glemt passordet?» med gjenopprettingsnøkkelen.
  - Nøkkelen kan kopieres eller lastes ned som `.txt`.
  - Linja «Låst opp. Låses igjen om N min» med «Lås nå».
  - I menyen: «Lås mappe …», «Endre passord …» og «Fjern lås …». Under «Ny»: «Ny låst mappe».
- **App (Expo):** `app/src/components/Laast.tsx` (`LaastHost` ligger i `app/_layout.tsx`).
  - Samme ark. Gylden hengelås på mappetegningen.
  - Face ID / Touch ID / fingeravtrykk: passordet lagres i nøkkelringen med `expo-secure-store` (`requireAuthentication`,
    `WHEN_PASSCODE_SET_THIS_DEVICE_ONLY`).
  - Er passordet endret et annet sted, glemmes det lagrede passordet.
  - Mapper som er låst, kan ikke gjøres tilgjengelige offline.
- **Mac/Windows/Finder:** ser ikke låste mapper (synk og WebDAV skjuler dem).

`LAAST_MINUTTER` (standard 15) og `LAAST_KDF_N` (standard 131072, en toerpotens mellom 2^14 og 2^20) settes i miljøet.

## Skybackup for administratorer

`GET /api/admin/skybackup` gir plan, tillatte tjenester, automatikk, aktive brukere, kjørestatus og siste resultat. `GET /api/admin/skybackup/mapper/:id` gir ulåste mappe-ID-er og stier for brukerens egne mapper når funksjonen er konfigurert. Begge krever administrator. `PUT /api/admin/skybackup` erstatter planen. Eksempel med automatikken av:

```json
{"mål":"proton","timer":24,"aktiv":false,"utvalg":[{"bruker":"bruker-id","bilder":true,"mapper":["mappe-id"]}]}
```

Målet er proton, google eller onedrive. Gyldige intervaller er 1, 6, 12, 24 og 168 timer. Bruk kun `["root"]` for hele brukerens tre. En tom liste avvises. `POST /api/admin/skybackup/start` starter lagret plan i bakgrunnen. Les status til kjører er false. `POST /api/admin/skybackup/pause` slår av automatiske jobber. Begge tar et tomt JSON-objekt. Se [driftsveiledningen](SKYBACKUP.md).
