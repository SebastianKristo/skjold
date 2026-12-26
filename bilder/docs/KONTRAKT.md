# Skjold Bilder – arkitektur og API-kontrakt

Skjold Bilder er bilde- og videotjenesten i Skjold-familien: tidslinje, album, personer (ansiktsgjenkjenning),
ting og steder (objektgjenkjenning), kart over hvor bildene er tatt, smart søk («hund på stranden»), deling og backup
fra telefonen. Funksjonene og oppsettet er inspirert av Immich, men koden er vår egen. Den kan lese inn et eksisterende
Immich-bibliotek med personene, albumene og favorittene som allerede er kategorisert der.

Alt brukervendt er på norsk. Design: Skjold-paletten (bakgrunn #0b0b0c, kort #141415, linjer #242426, tekst #f2f2ee,
dempet #8b8b86, gull #f0c46a / #d9a441), fontene Sora og IBM Plex Mono, Skjold-merket (se
`skjold/design/merke/logo/svg/`). Ordmerket er «SKJOLD Bilder».

## Delene

| Mappe | Hva | Teknologi | Port |
|---|---|---|---|
| `bilder/server` | API, skanning av biblioteket, miniatyrer, EXIF/GPS, kart, album, personer, søk, deling, opplasting, Immich-import, Skjold-innlogging og -kobling. Server også web-appen (`bilder/app` eksportert til web) | Node 22, TypeScript, Fastify, Postgres 16 + pgvector, sharp, exiftool-vendored, ffmpeg | 2283 |
| `bilder/ml` | Maskinlæring: ansikter (deteksjon + 512-d innebygging), objekter (deteksjon med boks og navn), CLIP (bilde- og tekstinnebygging for smart søk og automatiske stikkord) | Python 3.12, FastAPI, onnxruntime (CPU; CUDA/OpenVINO valgfritt) | 3003 |
| `bilder/app` | Appen for iPhone, iPad og Android, og web-appen | Expo (React Native), TypeScript, expo-router | – |

**Drift:** Docker-imaget `ghcr.io/sebastiankristo/skjold/bilder` (`bilder/Dockerfile`) er én container med serveren,
Postgres 16 + pgvector (bare unix-socket, datamappe `/data/db`, UID 999) og ML-tjenesten (`127.0.0.1:3003`, kan slås av
med `BILDER_ML=av`). Prosessvakten er `bilder/docker/start.sh`. Ingen Redis. `DATABASE_URL` og `ML_URL` virker fortsatt
for en ekstern database og ML-tjeneste.

Modeller (lastes ned første gang til `/data/ml-cache` i containeren, `/cache` i den gamle ML-containeren; lisenser må tillate bruk):
- Ansikter: InsightFace `buffalo_l` (RetinaFace-deteksjon + ArcFace-innebygging) – eller tilsvarende ONNX-modeller.
- Objekter: YOLO (ONNX, COCO-klasser) med norske navn på klassene.
- CLIP: `ViT-B-32` (OpenCLIP) bilde- og tekst-ONNX; flerspråklig tekstmodell (f.eks. `XLM-Roberta-Large-ViT-H-14` eller
  `nllb-clip`) så søk på norsk virker. Standard er en flerspråklig modell.
- *Valgt i `bilder/ml` (se `bilder/ml/README.md`):* ansikter `buffalo_l` (512-d), objekter YOLOX-S (Apache-2.0, i stedet
  for Ultralytics som er AGPL), CLIP `XLM-Roberta-Base-ViT-B-32__laion5b_s13b_b90k` (flerspråklig, **512-d**).

## Datamodell (Postgres)

- `users` (id, email, name, avatar_url, avatar_custom, role 'admin'|'user', password_hash null, skjold_sub null, created_at)
  `sessions.skjold` er true når økten er startet med «Logg inn med Skjold».
- `assets` (id uuid, owner_id, type 'image'|'video', original_path, checksum sha1, file_size, width, height, duration_ms,
  taken_at, timezone, lat, lon, city, country, camera_make, camera_model, lens, iso, aperture, shutter, focal_length,
  orientation, is_favorite, is_archived, is_trashed, trashed_at, live_photo_video_id, source 'library'|'upload'|'immich',
  immich_id null, thumbhash, created_at, updated_at)
- `asset_files` (asset_id, kind 'thumb'|'preview'|'video_web', path)
- `albums` (id, owner_id, name, description, cover_asset_id, created_at) / `album_assets` / `album_members` (user_id, role)
- `people` (id, owner_id, name null, birth_date null, cover_face_id, is_hidden) / `faces` (id, asset_id, person_id null,
  box x1,y1,x2,y2 (0–1), embedding vector(512), score)
- `objects` (id, asset_id, label (norsk), label_en, score, box)
- `tags` (id, owner_id, name) / `asset_tags` (asset_id, tag_id, source 'user'|'clip'|'immich')
- `clip_embeddings` (asset_id, embedding vector(512 eller modellens dimensjon))
- `shared_links` (id, key, album_id|asset_ids, password_hash, expires_at, allow_download)
- `jobs` (id, type, asset_id, status, attempts, error, run_after) – køen for miniatyrer, metadata, ansikter, objekter, CLIP, video
- `libraries` (id, owner_id, path, exclude, scan_cron) – eksterne mapper som skannes (skrivebeskyttet)
- `skjermsparere`, `delingsregler`, `delingsregel_bilder` og `albums.is_private` (migrering 11): se «Minner og deling» nederst.
- `stacks` og `assets.stack_id`, `stack_left_at`, `burst_id`, `stack_hash`, `sharpness` (migrering 13): se «Stabler» nederst.

## API (alle under /api, JSON, `Authorization: Bearer <token>` eller cookie `skjold_bilder`)

Innlogging og konto
- `POST /api/auth/login {email, password}` → `{token, user}`; `POST /api/auth/logout`
- `GET /api/auth/skjold/login` → redirect til Skjold-ID (OIDC, PKCE S256); `GET /api/auth/skjold/callback` → setter økt.
  Appene: `POST /api/auth/skjold/app {code, code_verifier, redirect_uri}` → `{token, user}`. Appene bruker
  redirect_uri `skjoldbilder://auth`.
- «Koble til Skjold-konto» (innlogget lokal bruker): web `POST /api/auth/skjold/link {return_to}` → `{url}` (callbacken
  kobler kontoen), appene `POST /api/auth/skjold/app/link {code, code_verifier, redirect_uri}` → `{token, user}`.
- `GET /api/me` → brukeren med `skjold` (har Skjold-konto), `skjold_session` (økten er startet med Skjold) og `ring`
  (vis Skjold-ringen: for brukeren selv bare i en Skjold-økt; i brukerlister når brukeren har Skjold-konto). Navn og
  profilbilde følger Skjold ved innlogging og synk, unntatt bildet når brukeren har satt et eget
  (`PATCH /api/me {avatar_url}`; `null` går tilbake til bildet fra Skjold); `GET/PATCH /api/admin/users` (admin)
- Førstegangsoppsett: `GET /api/setup` → `{needsAdmin}`; `POST /api/setup {email, name, password}`
- Skjold Cloud-kobling (kode/QR, se `skjold/sky/README.md`): `POST /api/admin/cloud/pair` starter (kind `skjold-bilder`),
  `GET /api/admin/cloud/pair` status; brukere synkes fra `/api/cloud/servers/<id>/members`.
- Skjold Cloud med nøkkel: `SKJOLD_CLOUD_KEY` eller `PUT /api/admin/cloud/key {key}` → `POST /api/cloud/pair/auto`
  (Bearer-nøkkel, `instance_id`). `GET /api/admin/cloud` status `{paired, auto, auto_state, message, account,
  remote_url, tunnel, …}`, `DELETE /api/admin/cloud` kobler fra. Se `bilder/server/README.md`.

Tidslinje og bilder
- `GET /api/timeline/buckets?size=month` → `[{bucket:'2026-11', count}]` (for rask rullefelt)
- `GET /api/timeline/bucket?bucket=2026-11` → `[asset]` (nyeste først)
- Begge tar `stacks=true`: bare forsidebildet i hver stabel vises, og det har `stack_count` (se «Stabler»)
- Begge tar `filter` og `sort` (se «Filter og sortering» nederst)
- `GET /api/assets/:id` → asset med exif, faces (person, box), objects, tags, albums
- `GET /api/assets/:id/thumb` (250 px webp), `/preview` (1440 px webp), `/original`, `/video` (mp4 h264, Range)
- `PATCH /api/assets/:id {is_favorite, is_archived, description, taken_at, lat, lon}`; `DELETE /api/assets/:id` (til papirkurv)
- `POST /api/assets` (multipart: file, device_asset_id, device_id, taken_at) → `{id, duplicate}`; `POST /api/assets/check {checksums[]}` → hvilke finnes (backup fra telefonen)
- Papirkurv: `GET /api/trash`, `POST /api/trash/restore`, `POST /api/trash/empty`; arkiv: `GET /api/archive`; favoritter: `GET /api/favorites`

Album
- `GET/POST /api/albums`, `GET/PATCH/DELETE /api/albums/:id`, `PUT/DELETE /api/albums/:id/assets {ids}`, `PUT /api/albums/:id/members`

Personer og ansikter
- `GET /api/people` (med antall og omslag), `GET /api/people/:id`, `PATCH /api/people/:id {name, birth_date, is_hidden}`,
  `POST /api/people/:id/merge {ids}`, `GET /api/people/:id/assets`, `GET /api/people/:id/thumb`
- `PATCH /api/faces/:id {person_id}` (flytt et ansikt)
- Skjold-kontoer (migrering 7): en person kan kobles til en Skjold-konto, se «Personer og Skjold-kontoer» under.

Ting, steder og søk
- `GET /api/explore` → `{people:[…], places:[{city, count, cover}], things:[{label, count, cover}], tags:[…]}`
- `GET /api/search?q=hund på stranden&person=…&place=…&from=&to=&type=` → `[asset]` (CLIP + filtre; «q» kan også treffe
  filnavn, stikkord, steder og objekter)
- `GET /api/map/markers?bbox=&from=&to=` → `[{id, lat, lon}]` (samles i klynger i klienten); `GET /api/places/:city/assets`
- `GET /api/memories` → «For ett år siden» o.l.

Deling
- `GET/POST/DELETE /api/shared-links`; offentlig `GET /s/:key` (web-appens delte side, `app/app/s/[token].tsx`; serveren leverer `index.html` for stien, eller en enkel egen side uten web-appen) og `GET /api/shared/:key` (med passord)

Biblioteker, jobber og Immich-import (admin)
- `GET/POST/DELETE /api/admin/libraries`, `POST /api/admin/libraries/:id/scan`
- `GET /api/admin/jobs` (køstatus per type), `POST /api/admin/jobs/:type {run:'missing'|'all'}`
- Immich: `POST /api/admin/immich {url, api_key}` (test), `POST /api/admin/immich/import {albums, people, favorites, tags,
  archived, mode:'link'|'copy'}` → importerer assets (lenker til samme originalfiler når Immichs bibliotek er montert
  skrivebeskyttet, ellers kopierer via API), album, personer med navn, ansiktsbokser, favoritter, arkiv og stikkord.
  `GET /api/admin/immich/import` → fremdrift. Ansikter fra Immich gjenbrukes; mangler innebygging, lages den av `bilder/ml`.
- `GET /api/health` → `{ok:true, version, server_id}` (offentlig). `server_id` er avledet av instans-ID-en og ikke
  hemmelig; appen bruker den til å sjekke at en lokal adresse er samme server.
- `GET /api/server` → `{server_id, version, local_urls, public_url}` (innlogget). `local_urls` er adressene på
  hjemmenettet: `SKJOLD_LOCAL_URL` (komma), så adressene serveren faktisk er åpnet på hjemme (privat IP eller `*.local`
  i Host, ikke via proxy; de siste fem huskes), og til sist maskinens IP. Samme liste meldes til Skjold Cloud.

## ML-tjenesten (bilder/ml, intern, ikke eksponert ut)

- `POST /faces` (multipart image) → `{faces:[{box:[x1,y1,x2,y2] (0–1), score, embedding:[512 floats]}]}`
- `POST /objects` → `{objects:[{label_en, label (norsk), score, box}]}`
- `POST /clip/image` → `{embedding:[…]}`; `POST /clip/text {text}` → `{embedding:[…]}`
- `GET /health` → `{ok, models:{faces, objects, clip}}`
- Tillegg fra `bilder/ml` (bakoverkompatibelt, bare nye felt):
  - Bildet sendes i multipart-feltet `image` (`file` godtas også). Alle innebygginger er L2-normalisert.
  - CLIP-dimensjonen er **512**, så `clip_embeddings.embedding` er `vector(512)`.
  - `/faces` gir også `landmarks` (fem punkter, 0–1), `width` og `height`. `/objects` gir også `width` og `height`.
  - `/clip/*` gir også `dim`.
  - `POST /clip/labels` (multipart image) → `{embedding, dim, labels:[{label (norsk), score, similarity}]}`, med
    forslag til stikkord (`asset_tags.source = 'clip'`).
  - `/health` gir også `device`, `loaded`, `status` og `clip_dim`. `models.*` er modellnavnet som tekst.
  - Valgfrie spørreparametere: `min_score` (`/faces`, `/objects`, `/clip/labels`), `iou` (`/objects`), `top_k` (`/clip/labels`).
  - Feilkoder: `400` for ugyldig bilde, `413` for et for stort bilde og `503` når en modell ikke kan lastes.
- Grupper ansikter til personer gjøres i serveren: DBSCAN/inkrementell klyngedanning på cosinusavstand
  (terskel ~0.5, min 3 ansikter for ny person), som Immich.

## Appen (bilder/app)

Faner: **Bilder** (tidslinje med måned og dag som overskrifter, avkrysning per dag, knipe-zoom og rask rulling,
store minnekort øverst), **Søk** (smart søk, filter og sortering, filterbrikker for personer, sted, kamera og dato, ansikter, nylige søk,
snarveier og «Nylig sett/redigert/delt»), **Album** (Alle / Delt med meg / Mine album, sortering, liste eller rutenett)
og **Bibliotek** (favoritter, arkivert, delte lenker, papirkurv, personer, steder med kart, på denne enheten, minner,
mapper). Kartet åpnes fra Steder. På iPhone og iPad er fanelinja systemets egen (UITabBarController via NativeTabs), som
iOS 26 tegner i Liquid Glass, med Søk som egen rund knapp på iPhone. På Android og web er fanene en flytende glasskapsel
med en egen rund søkeknapp.
Visning: sveip mellom bilder, zoom, info-panel (dato, sted på kart, kamera, personer, ting, album), del, favoritt,
slett. Kontrollene ligger i glass over bildet: datokapsel (trykk gir info), «…»-meny (Kopier, Dupliser, Skjul,
lysbildefremvisning, legg til i album eller avlukket mappe, endre dato og sted, ikke vis en person) og filmstripe.
**Redigering** (Stiler, Juster, Beskjær, Verktøy) gjøres i appen. Serveren har ingen versjoner av et bilde: det redigerte
lastes opp som et nytt bilde med `POST /api/assets` (samme `taken_at`), og sted, beskrivelse og favoritt kopieres med
`PATCH /api/assets/:id`. «Erstatt» legger det nye i de samme albumene og flytter originalen til papirkurven. **Backup**: velg album på telefonen, bakgrunnsopplasting, bare Wi-Fi, status. Innlogging: serveradresse +
e-post/passord, eller «Logg inn med Skjold». Mørk modus som standard, Skjold-design. iPad og nettbrett: sidemeny.

## Presiseringer og tillegg fra serveren (bilder/server)

Serveren følger kontrakten over. Dette er det som ble presisert eller lagt til underveis.

**Datamodell (tillegg).** Se `bilder/server/src/migrations.ts` for hele skjemaet.
- `users.is_disabled` (sperret, f.eks. fjernet fra Skjold Cloud). Nye tabeller: `sessions` (bare sha256 av tokenet
  lagres), `oidc_states` (state, PKCE og nonce), `settings` (Skjold Cloud-kobling, Immich-nøkkel o.l.) og
  `asset_job_status` (når hver jobb sist ble gjort per asset, for «kjør manglende»).
- `assets` har i tillegg `original_name`, `mime_type`, `library_id`, `file_mtime`, `local_taken_at` (lokal tid uten sone;
  tidslinjen grupperes på den), `description`, `is_offline` (biblioteksfil som er borte fra disken), `live_photo_cid`,
  `device_asset_id`, `device_id`. Sjekksummen er unik per eier.
- `asset_files.kind` kan også være `still` (stillbilde fra video).
- `faces` lagrer boksen som `x1, y1, x2, y2` og har `owner_id`, `source` ('ml' | 'immich' | 'user') og `immich_id`.
  `embedding` kan være tom en stund: ansikter fra Immich får innebyggingen når ansikts-jobben kjører (ML-ansiktene
  kobles til Immich-boksene etter overlapp).
- `objects` lagrer boksen som `x1, y1, x2, y2`. `clip_embeddings.embedding` er `vector` uten fast dimensjon, så
  modellen i bilder/ml kan byttes; søket bruker bare innebygginger med samme dimensjon som tekstvektoren.
- `album_members.role` er 'viewer' eller 'editor'. `album_assets.added_by`. `shared_links.owner_id` og `description`.
  `jobs.payload` og `priority`. `libraries.name` og `last_scan_at`. `people.immich_id`, `albums.immich_id`.

**Innlogging.** Tokenet kan også sendes som `?t=<token>` (for `<img>` og `<video>`). Nye endepunkter:
`GET /api/auth/skjold/config` → `{enabled, issuer, client_id, authorization_endpoint, scope, app_redirect_uri}` (det appene
trenger for sin egen PKCE-flyt), `PATCH /api/me {name, password, current_password}`, `POST /api/admin/users
{email, name, password?, role}`, `PATCH /api/admin/users/:id` (i tillegg til `PATCH /api/admin/users` med `id` i kroppen),
`POST /api/admin/cloud/sync` (synk brukerne nå) og `GET /api/users` (brukere å dele album med). Brukere fra Skjold kobles
etter `sub`, ellers etter e-post. Ukjente Skjold-brukere avvises (403) med mindre `OIDC_AUTO_REGISTER=true`.

**Assets i lister** (tidslinje, album, søk, personer, steder): `{id, owner_id, type, original_name, mime_type, width,
height, duration_ms, taken_at, local_taken_at, timezone, lat, lon, city, country, is_favorite, is_archived, is_trashed,
trashed_at, live_photo_video_id, thumbhash (base64), source, file_size, created_at, updated_at}`. `GET /api/assets/:id`
har i tillegg `exif {camera_make, camera_model, lens, iso, aperture, shutter, focal_length, …}`, `faces [{id, box, score,
source, person: {id, name} | null}]`, `objects [{label, label_en, score, box}]`, `tags [{id, name, source}]`,
`albums [{id, name}]`, `files` (hvilke av thumb/preview/still/video_web som finnes) og `is_owner`.
Videoen av et Live Photo hentes med `/api/assets/<bilde-id>/video`; selve videodelen vises ikke i tidslinjen.

**Andre presiseringer.**
- `POST /api/assets` multipart: filfeltet kan hete hva som helst (første fil brukes), andre felt er tekst. Svar `{id, duplicate}`.
- `POST /api/assets/check {checksums}` (sha1, hex eller base64) → `{existing: [{checksum, id, is_trashed}], missing: [...]}`.
- `POST /api/assets/exist {assets: [{id, name, taken}]}` (id på telefonen, filnavn, tidspunkt i ms) → `{existing: [id]}`. Treff på `device_asset_id` (også importert fra Immich), ellers samme filnavn og tidspunkt (±1,5 s). Dette er bare mulige treff. De bekrefter ikke backup.
- Fra app 0.2.5 brukes `POST /api/assets/check {checksums, verify: true}` med opptil 50 SHA-1-summer.
  Serveren leser originalene til innlogget bruker og returnerer `{verified, blocked}` i heksadesimal.
  Papirkurv, frakoblede filer, lesefeil og feil innhold gir `blocked`. Filer uten treff kan lastes opp.
  Appen kontrollerer også etter opplasting. Begge delene av et Live Photo må bekreftes.
  Kontrollen gjelder tidspunktet filen ble sjekket. Den erstatter ikke en uavhengig sikkerhetskopi.
  Oppdater helst serveren først. Med eldre server sender appen manglende filer, men venter med å bekrefte dem. Eldre klienter kan fortsatt bruke de opprinnelige endepunktene.
  En oppgitt SHA-1 i heksadesimal som avviker fra den mottatte filen, gir HTTP 422.
- Flere på en gang: `PATCH /api/assets {ids, is_favorite?, is_archived?}`, `DELETE /api/assets {ids, force?}`.
  `POST /api/trash/restore {ids?}` (uten ids: alt). Papirkurven tømmes automatisk etter 30 dager.
  **Sikkerhetsbuffer** (`src/slettevern.ts`): det brukeren selv sletter for godt (`POST /api/trash/empty`,
  `DELETE /api/assets {ids, force: true}`), ligger som original i `UPLOAD_DIR/.slettet/` i `SLETTET_DAGER` dager
  (standard 7, `0` = av). Med aktiv buffer gir feil ved sikring HTTP 503 før den aktuelle originalen slettes.
  Tidligere filer i samme kall kan allerede være behandlet. Uleselige metadata krever manuell gjennomgang.
  Brukeren ser det ikke. Administratoren: `GET /api/admin/slettet` → `{dager, entries}` og
  `POST /api/admin/slettet/:id/gjenopprett` → `{id}` (nytt bilde i biblioteket; album og personer kommer ikke tilbake).
  `GET /api/admin/slettet/:id/fil` gir originalen til forhåndsvisning. Appen: Administrasjon → Lagring →
  «Sikkerhetsbuffer» (`app/(tabs)/(bibliotek)/admin/slettet.tsx`), gruppert per eier, med «Legg tilbake».
  **Massevakt** (samme mønster som Drive): `MASSE_GRENSE` (standard 500, `0` = av) bilder lagt i papirkurven eller
  slettet for godt av samme bruker innen `MASSE_MINUTTER` (standard 10) gir et kritisk varsel i Skjold Cloud (til
  brukeren og eieren av serveren, høyst ett i timen) og logges. Ingenting stoppes. De siste 50 står i
  `GET /api/admin/slettet` som `massevakt: [{at, antall, hva, owner_id, owner_name}]`.
  Delte lenker og skjermsparere fra en deaktivert bruker virker ikke (lenken gir `404`) før brukeren aktiveres igjen.
  Filer i eksterne biblioteker og Immich-filer i `link`-modus slettes aldri fra disken.
- Stikkord: `GET /api/tags`, `PUT /api/assets/:id/tags {names}`.
- `GET /api/timeline/buckets?size=month|day` og `GET /api/timeline/bucket?bucket=2026-11|2026-11-29` (valgfritt
  `favorites=true`, `type=image|video`).
- `GET /api/search`: i tillegg `favorite=true`, `tag=`, `album=`, `archived=true`, `limit` (≤ 500) og `page`. `search_type`
  velger hva `q` søker i: `smart` (standard: CLIP og tekst), `filename`, `description` eller `path` (stien/mappen).
  Ukjent søketype gir 400. `person` kan
  være flere ID-er med komma (alle må være med). `to` uten klokkeslett tar med hele dagen. Hvert treff har `text_match`
  og `distance` (cosinusavstand fra CLIP, null uten ML). Smartsøk avgrenser til navngitte personer i fritekst og
  rangerer treff med objektfarge og bildelikhet. Se [motivsøk](motivsok.md).
- `GET /api/explore` inkluderer `motifs` med `label`, `cover` og `count` for gjentatte farge- og objektkombinasjoner.
- `GET /api/map/markers?bbox=vest,sør,øst,nord`. `GET /api/things/:label/assets` (som steder, for ting).
- `GET /api/memories?date=YYYY-MM-DD` → `[{title: "For ett år siden", years_ago, year, assets}]` (samme dag ±1 tidligere år).
- `GET /api/memories/highlights?date=YYYY-MM-DD` → `[{title, subtitle, kind, assets}]`: «Høydepunkter fra oktober»
  (`kind: 'month'`, forrige måned, favorittene først, minst 4 bilder) og «Den gylne timen» (`kind: 'golden'`,
  `subtitle: 'Gjennom årene'`, bilder tatt kl. 6–7 og 18–20 lokal tid, fra minst to år).
- `GET /api/recent?kind=added|viewed|edited|shared&limit=` → `[asset]`, nyeste først. Uten `kind`:
  `{added, viewed, edited, shared}` med `limit` (standard 4) hver. *Sett* = sist åpnet av eieren
  (`POST /api/assets/:id/viewed`, appen sender det når et bilde vises). *Redigert* = dato, sted, beskrivelse eller
  stikkord endret (`assets.edited_at`; favoritt og arkiv teller ikke). *Delt* = i en delt lenke eller et album med lenke.
- `GET /api/folders?path=` → `{path, parent, root, folders: [{name, path, count, cover}], assets}`: mappene på serveren
  (stien til originalfilen). Uten `path` begynner lista der mappene deler seg; felles start hoppes over (`root`).
  En sti utenfor gir 404.
- Kamera: `GET /api/explore` har `cameras: [{make, model, count}]`, og `GET /api/search?camera=` filtrerer på modell
  eller «merke modell» (uten hensyn til store og små bokstaver).
- `assets.viewed_at` og `assets.edited_at` (migrering 3).
- `GET /api/people?with_hidden=true`; hver person har `face_count`, `asset_count`, `cover_face_id`, `cover_asset_id`.
  `PATCH /api/faces/:id {person_id}` godtar også `null` (fjern) og `"new"` (ny person, med `name`).
- **Personer og Skjold-kontoer** (migrering 7). En person kan kobles til en Skjold-konto: et medlem av serveren i Skjold
  Cloud (`sub`) eller en bruker her. Kontoen hører til høyst én person per bibliotek (unik per eier). Bare eieren av
  biblioteket kobler, og e-posten vises bare for eieren.
  - `GET /api/people/:id/kandidater?q=` → `{cloud, cloud_error, candidates: [{sub, user_id, name, email, picture,
    has_user, source 'cloud'|'server', is_me, person: {id, name} | null}]}`. Medlemmene hentes fra
    `/api/cloud/servers/<id>/members` når serveren er koblet; ellers bare brukerne her. Deg først.
  - `PUT /api/people/:id/skjold {sub | user_id, share_photos?, use_avatar?}` → personen. Kobler (409 hvis kontoen er
    koblet til en annen person), gir personen kontoens navn hvis den ikke har et, og endrer valgene. Bytter personen
    konto, slås delingen av. `DELETE /api/people/:id/skjold` fjerner koblingen og delingen.
  - Personen har `skjold_linked`, `skjold_sub`, `skjold_name`, `skjold_email`, `skjold_picture`, `linked_user_id`,
    `is_me` (kontoen er eieren selv: «Deg», først i lista), `share_photos` og `use_avatar` (thumb sender da 302 til
    Skjold-profilbildet).
  - «Del bildene av <navn> med <navn>» (`share_photos`, av som standard): et automatisk album (`albums.person_id`)
    «Bilder av <navn>» delt med den koblede brukeren som `viewer`. Det har alltid personens bilder (ikke papirkurv eller
    arkiv): det synkes når ansikter flyttes, personer slås sammen eller får nytt navn, og når albumlista eller albumet
    hentes. Mottakeren ser det som «Bilder av deg» (`person_share: true`). Bilder og medlemmer kan ikke endres for hånd
    (400). Sletter eieren albumet, slås delingen av. Krever at kontoen har en bruker her, og ikke er eieren selv.
  - Søk: `GET /api/people?q=` og `GET /api/search?q=` finner personen på navnet og på Skjold-navnet og -e-posten.
- Deling: `POST /api/shared-links {album_id | asset_ids, description, password?, expires_at?, allow_download}` → med `url`
  og `has_password`. `GET /api/shared/:key` (passord som `?password=` eller header `x-share-password`) → `{key,
  description, allow_download, expires_at, owner_name, album, access, assets}`, eller 401 `{password_required: true}`.
  Filene: `GET /api/shared/:key/assets/:id/thumb|preview|video|original?access=<access>`. Utløpt lenke gir 410.
- Biblioteker: `POST /api/admin/libraries {path, name?, exclude?, scan_cron?, owner_id?}`; skanning straks ved oppretting.
  `POST /api/admin/libraries/:id/scan?wait=true` venter og gir `{added, updated, offline, duplicates}`.
- Jobber: typene er `metadata`, `thumbnail`, `video` (bildet), `transcode` (omkoding, side om side med ML-jobbene), `live` (levende bilder, se under), `faces`, `objects`, `clip`, `face-cluster`, `library-scan`, `auto-deling` (regler for automatisk deling, se «Minner og deling»).
  `GET /api/admin/jobs` → `{queues: {<type>: {pending, running, failed}}, failed: [...], ml: <ML-helse>, progress: {<type>: {done,
  total}}}` (`progress` bare for typene som merkes per bilde).
- Oversikt: `GET /api/admin/oversikt` → `{version, uptime_s, disk: {total_bytes, free_bytes}, assets: {images, videos, trashed,
  offline, library, bytes}, users: {total, admins, disabled}, libraries, people: {people, named, faces}, jobs: {pending,
  running, failed}, progress: {<type>: {done, total}}, ml: {configured, ok, models}, cloud: {paired, account, remote_url, tunnel, last_sync_at}}`. En del som
  feiler, blir `null`.
- Immich: `GET /api/admin/immich` (er den satt opp). `POST /api/admin/immich/import` tar i tillegg `path_map`
  (liste `[{from, to}]` eller tekst `"/usr/src/app/upload=/immich"`; standard fra `IMMICH_PATH_MAP`), `copy_missing`
  (last ned filer som mangler i link-modus) og `owner_id`. Alle valgene er på hvis de ikke sendes. Svar 202 med fremdriften
  `{state, phase, total, done, imported, linked, copied, existing, skipped, failed, albums, people, faces, errors}`.

**Immich-import for alle brukerne** (se også «Import fra Immich» i `bilder/server/README.md`).
- Tabellen `immich_users` (immich_id, email, name, user_id null, skip, api_key null, last_import_at) kobler hver
  Immich-bruker til en Bilder-bruker. Den samme koblingen brukes av koblingstabellen i Immich-import og av «Ny bruker» /
  redigering under Brukere. `assets.immich_path` er Immich sin opprinnelige sti, `assets.offline_reason` hvorfor en fil er borte.
- Kilden er API-et eller Immich sin database. `POST /api/admin/immich {url, api_key}` og/eller `{db_url}` (Postgres, bare
  lesing; `null` fjerner den; `IMMICH_DB_URL` virker også) → `{ok, version, user, assets, users, source: 'api'|'db'}`.
  Med API-et ser en admin-nøkkel alle brukerne, men innholdet bare for brukeren som eier nøkkelen; andre brukere trenger
  sin egen nøkkel (`api_key` i koblingen). Med databasen trengs ingen nøkler. `GET /api/admin/immich` gir også `api`, `db`,
  `source`, `roots [{path, exists}]` og `learned_paths`.
- `GET /api/admin/immich/users` → `{source, users: [{immich_id, email, name, is_admin, avatar_url, asset_count, readable,
  has_key, user_id, skip, last_import_at, suggestion: {user_id, reason:'email'} | {create: {skjold_sub, email, name},
  reason:'cloud'} | null}], bilder_users: [{id, email, name, avatar_url, skjold}], cloud_members: [{sub, email, name,
  picture}]}`. Forslag: samme e-post som en Bilder-bruker, ellers et medlem i Skjold Cloud som ikke finnes her ennå.
  `GET /api/admin/immich/users/:immich_id/avatar` gir profilbildet fra Immich.
- `PUT /api/admin/immich/users {links: [{immich_id, user_id? | create?: {skjold_sub} | {email, name} | skip?: true,
  api_key?}]}` → `{ok, created: [user_id]}`. `create` med `skjold_sub` lager brukeren fra Skjold Cloud (uten passord; logger inn
  med «Logg inn med Skjold»).
- `POST /api/admin/immich/import {all: true | users: [immich_id], mode, albums, people, favorites, tags, archived, thumbs,
  copy_missing, path_map}` importerer alle koblede (ikke «hopp over»). Uten `all`/`users` som før: eieren av nøkkelen til
  `owner_id` (eller deg). `thumbs` (standard på) tar med miniatyrene og forhåndsvisningene Immich har laget; køen lager dem
  da ikke på nytt. Fremdriften (`GET`) har i tillegg `source`, `users: [{immich_id, name, email, user_id, state
  'waiting'|'running'|'done'|'failed', phase, total, done, imported, linked, copied, existing, skipped, failed, missing,
  people, faces, thumbs, relocated, error}]`, `shared_albums`, `partners` (telles, importeres ikke) og `notes`.
- Hver bruker får sine egne assets, personer, ansikter, stikkord, favoritter og arkiv. Album får eieren fra Immich (eller det
  første importerte medlemmet); medlemmene som også importeres, blir `album_members` med samme rolle. Bilder i et delt album
  som tilhører et medlem, blir værende hos medlemmet (`album_assets.added_by`). Partnerdeling har ikke noe tilsvarende ennå.
- Importen kan kjøres flere ganger: `immich_id` (og sjekksummen) hindrer duplikater, nye bilder kommer med, og filer som var
  borte, finnes igjen (`relocated`). Videodelen av et Live Photo (også `encoded-video/…-MP.mp4`) importeres bare sammen med bildet.
- Brukere: `POST /api/admin/users` tar også `skjold_sub` (medlem i Skjold Cloud: e-post, navn og bilde hentes derfra) og
  `immich_id` (kobler og starter importen; svaret har `immich_import: 'started'|'queued'`). `PATCH /api/admin/users/:id`
  tar `skjold_sub` og `immich_id` (`null` fjerner koblingen). `GET /api/admin/users` har `immich: {immich_id, name, email,
  last_import_at} | null` per bruker. `GET /api/admin/cloud/members` → `{paired, members: [{sub, email, name, picture, role,
  user_id, linked}]}`.
- Lagringsgrense: `users.quota_bytes` (byte, `null` = ingen grense). `PATCH /api/admin/users/:id {quota_bytes}` setter den,
  `GET /api/admin/users` har `quota_bytes` og `used_bytes` per bruker. `GET /api/me` har `quota_bytes` og `used_bytes`, og
  `GET /api/me/storage` → `{used_bytes, quota_bytes}`. Forbruket er filene brukeren eier, unntatt eksterne bibliotek.
  `POST /api/assets` over grensen → 507 `{error: "Lagringsgrensen din er nådd (X av Y).", used_bytes, quota_bytes}`; en fil
  serveren har fra før godtas fortsatt. Fra Skjold Cloud (synk hvert 5. minutt) følger grensen `quota_bytes` på medlemmet:
  tall = grense, `null` = ingen grense, feltet mangler = grensen her blir stående. Eieren får aldri grense.

**Filer som ikke finnes.** Finner en jobb ikke originalen, prøves stioversettelsen på nytt (`findLocal`: mappene i
`IMMICH_ROOTS`, standard `/immich`, `/external`, `/bibliotek`, med og uten `library/` og `upload/`, og Immich sin
`immich_path`); treffet huskes. Er den fortsatt borte, merkes asset-en `is_offline` med `offline_reason`, og jobben telles
ikke som feilet. `GET /api/admin/offline` → `{count, immich, examples: [{id, original_name, original_path, immich_path,
source, reason, owner_email}], roots, learned_paths, rescan}`. `POST /api/admin/offline/rescan` («Søk etter filene igjen»,
`?wait=true` venter) prøver alle offline-assets og legger de som finnes, i kø. `POST /api/admin/jobs/:type` (både
`missing` og `all`) legger også feilede jobber og offline-assets i kø på nytt.

**Video.** Stillbildet tas ett sekund inn bare når selve videosporet er over to sekunder, og prøves fra starten hvis ffmpeg ikke
gir noe bilde. HDR (HLG/PQ) tonemappes når ffmpeg har zscale. Omkodingen (`transcode`) går side om side med ML-jobbene,
ikke bakerst i køen, og HDR omkodes alltid til h264 SDR.

**Levende bilder** (Apple Live Photos, Google og Samsung Motion Photos). Vises som *ett* bilde i tidslinjen.
- Apple: bildet (HEIC/JPEG) og videoen (MOV) er to filer med samme `ContentIdentifier` (`live_photo_cid`). Metadata-jobben
  kobler dem uansett hvilken som kommer først (opplasting, bibliotek eller Immich).
- Google (Pixel, også `MVIMG_*.jpg` og `*.MP.jpg`) og Samsung: MP4 inne i JPEG/HEIC. Oppdages i `src/media/motion.ts`:
  Samsung-markøren `MotionPhoto_Data`; XMP `Camera:MotionPhoto` / `GCamera:MicroVideo` med `GCamera:MicroVideoOffset` eller
  `Container:Directory` (`Item:Semantic="MotionPhoto"`, `Item:Length`, `Item:Padding`); som reserve letes det bakfra etter
  `ftyp`-boksen når XMP, markøren eller filnavnet tyder på et levende bilde. MP4-boksene må være hele (`moov` og `mdat`).
- Videoen skrives ut til `encoded-video/<bruker>/<ab>/<cd>/<bilde-id>-live.mp4` (originalen endres ikke) og blir en
  video-asset koblet med `live_photo_video_id`. Den går gjennom de vanlige videojobbene (HEVC omkodes til h264), men får
  ikke ML-jobber. Har bildet en video fra før (Apple, eller Immich sin `livePhotoVideoId` / `encoded-video/…-MP.mp4`),
  brukes den. En ny Immich-import kobler videodelen til bilder som ble importert uten den.
- Videodelen telles og vises aldri for seg selv: ikke i tidslinjen, videoer, søk, album, delte lenker, papirkurven eller
  antall. Den følger bildet i arkivet, papirkurven (også gjenoppretting) og ved sletting for godt.
- Jobben `live` («Levende bilder», `POST /api/admin/jobs/live {run:'missing'|'all'}`) går gjennom bildene som finnes fra før.
  `asset_job_status.live_at` (migrering 5).
- API: hver asset i lister har `live` (true for et bilde med video) og `live_photo_video_id`. `GET /api/assets/:id` har i
  tillegg `live_video: {id, duration_ms, ready} | null`. Videoen spilles fra `GET /api/assets/<bilde-id>/video` (og
  `/api/shared/:key/assets/<bilde-id>/video`). Filter: `GET /api/search?live=true` (eller `type=live`) og
  `GET /api/timeline/bucket(s)?type=live`.
- Appen: «LIVE»-merke i rutenettet, «LIVE»-knapp øverst til venstre i visningen (på/av, huskes på enheten), kort lydløs
  avspilling når bildet åpnes hvis det er på, og trykk og hold spiller bevegelsen så lenge man holder. Innstillingen
  «Spill av levende bilder automatisk» ligger under Innstillinger. Backup fra iPhone laster opp både bildet og videodelen.

## Låste mapper (avlukkede mapper, «Tronds bilder») og import til en annen bruker

Brukerne ser navnet **Låst mappe** («Låste mapper» i sidemenyen, «Flytt til låst mappe» i ⋯). I koden, API-et og
databasen heter de fortsatt avlukkede mapper (`folders`, `/api/private-folders`). En mappe uten `require_unlock` er bare
skjult (vises som «ikke låst»); nye mapper fra appen lages alltid låst med en kode.

Bilder som hører til brukeren, men som bare vises inne i en egen mappe. Typisk: admin henter bildene til en Immich-bruker
(Trond) inn i en mappe hos en annen bruker, uten at de blandes med resten av biblioteket.

- **Datamodell** (migrering 8): `folders` (id, owner_id, name, require_unlock, pin_hash), `assets.folder_id` (NULL = det
  vanlige biblioteket), `assets.left_folder_at` (brukeren flyttet selv bildet ut), `people.folder_id` (personen hører til
  mappa), `immich_imports` (lagrede importer: immich_id, user_id, kind 'library'|'album'|'folder', album_id, folder_id,
  on_duplicate 'move'|'skip', options, last_run_at).
- **Filteret:** `VISIBLE` i `server/src/assets.ts` har `a.folder_id IS NULL` (`IN_LIBRARY`) med, og alle listene bruker
  det: tidslinjen, søk, utforsk (steder, ting, stikkord, kameraer), personer, kart, minner, høydepunkter, «nylig», mapper
  på disken, favoritter, arkiv, papirkurv, stikkord, album (innhold, antall og omslag), delte lenker og «Bilder av deg».
  Album-medlemmer kommer ikke til et bilde fra en mappe selv om det står i albumet. Mappe-bilder kan ikke legges i album
  eller deles med lenke. `test/avlukket-filter.test.ts` går gjennom alle listene og ser at mappe-bildene ikke er med.
- **Personer:** ansiktene i en mappe gjenkjennes, men grupperes bare med ansikter i den samme mappa, og personene de lager
  hører til mappa. En person er altså enten i biblioteket eller i én mappe. Personene i en mappe vises bare inne i mappa,
  og kan ikke deles («Del bildene med personen»). Flyttes et bilde, slippes ansiktet fra personen på stedet det forlot og
  grupperes på nytt der det havner (jobben `face-cluster`). Slettes mappa med «tilbake til biblioteket», blir personene
  vanlige personer.
- **Backup** fra telefonen havner aldri i en mappe. Finnes filen i en mappe fra før, regnes den som lastet opp (ingen
  duplikat).
- **Lås** («Krev Face ID/PIN for å åpne», `require_unlock`) håndheves av serveren. Innholdet i en låst mappe (lista,
  `GET /api/assets/:id` med filene thumb/preview/original/video, personene i mappa, stablene, endring og sletting av
  bildene, flytting ut og sletting av mappa) krever en **opplåsingsnøkkel**. Uten den: `403 {error, locked: true,
  folder_id}`. Nøkkelen fås med `POST /api/private-folders/:id/unlock {pin} | {password}` (PIN-koden til mappa, 4–8
  sifre, eller passordet til kontoen; sperre mot gjetting som ved innlogging, `429` med `retry_after`). Den gjelder i
  15 minutter, bare for den ene mappa og den ene brukeren, og blir ugyldig når PIN-koden endres. Send den i hodet
  `X-Mappe-Nokkel` (flere med komma) eller som `?mk=` på bildeadressene (web). Appen husker PIN-koden i nøkkelringen
  bak Face ID / Touch ID (expo-secure-store med `requireAuthentication`), så Face ID er nok etter første gang. Har
  verken mappa PIN-kode eller kontoen passord (Skjold-innlogging), gir opplåsingen `400 {needs_pin: true}`, og appen ber
  om en ny PIN-kode først. Låste mapper har ikke omslag i lista.
- **Koden** (migrering 17): enten en PIN-kode (4–8 sifre) eller et passord bare for mappa (6–200 tegn),
  `lock_type` 'pin' | 'password'. Sendes som `pin` sammen med `lock_type` (mangler den: 4–8 sifre regnes som PIN-kode,
  alt annet som passord). Lagres som scrypt-hash (N = 2^15, r = 8, 16 byte salt), aldri i klartekst. Passordet til
  kontoen virker alltid også (reserve ved glemt kode). Har kontoen ikke passord (Logg inn med Skjold), finnes ingen vei
  tilbake ved glemt kode; appen advarer om det når mappa lages og når koden endres.
- **Tidsbegrenset opplåsing:** `POST …/unlock {pin | password, minutes?}` (1–15, standard 15) gir en nøkkel som gjelder
  så lenge. Appen tilbyr «Hold åpen» 1, 5 eller 15 minutter, og låser selv når tiden er ute eller appen går i bakgrunnen.
- **Lås nå:** `POST /api/private-folders/:id/lock` (og `POST /api/private-folders/lock` for alle brukerens mapper) øker
  `lock_epoch`. Den er med i signaturen til nøklene, så alle opplåsinger av mappa slutter å virke med en gang, på alle
  enheter. Trenger ingen kode. 401 ved feil kode har `retry_after` når sperren har slått inn.
- **Hva som er kryptert, og hva som bare er skjult:** innholdet er **ikke kryptert i ro**. Originalene, miniatyrene,
  forhåndsvisningene og videoene ligger som vanlige filer på disken, og metadata (sted, dato, ansikter, objekter) ligger
  i Postgres som for andre bilder; Skjold Nattkopi tar dem med i backupen som før. Det som beskytter dem, er serveren:
  ingen liste viser dem (`VISIBLE`), andre brukere, gjester, delte lenker og skjermsparere får 404, og eieren får 403
  uten en gyldig nøkkel. Den som har tilgang til disken eller databasen på serveren (administratoren), kan altså se
  bildene. Kryptering i ro er vurdert og lagt til side: miniatyrer, maskinlæring (ansikter, søk), videoomkoding,
  redigering, Immich-import og backup leser filene direkte, og en nøkkel fra koden ville gjort dem umulige mens mappa
  er låst.
- **Endre låsen:** å endre eller fjerne PIN-koden (når mappa har en eller er låst) eller slå av låsen krever
  `current_pin` (eller `password`) i `PATCH`. Mangler den: `403 {needs_current_pin | needs_password}`; feil: `401`.

API (brukeren, egne mapper):

- `GET /api/private-folders` → `[{id, name, require_unlock, has_pin, lock_type: 'pin'|'password'|null, asset_count, cover_asset_id}]`
- `POST /api/private-folders {name, require_unlock?, pin?, lock_type?, asset_ids?}`
- `GET /api/private-folders/:id` → `{...mappa, assets, people}`; `?trashed=true` gir bildene fra mappa i papirkurven
- `PATCH /api/private-folders/:id {name?, require_unlock?, pin?: '1234' | 'et passord' | null, lock_type?, current_pin?, password?}`
  (`current_pin` er den gjeldende koden, også når den er et passord)
- `DELETE /api/private-folders/:id {assets: 'library' | 'trash'}`
- `PUT /api/private-folders/:id/assets {ids}` flytter inn (fra biblioteket eller en annen mappe), `DELETE …/assets {ids}`
  flytter tilbake til biblioteket → `{moved}`. Videodelen av levende bilder følger med.
- `POST /api/private-folders/:id/unlock {pin} | {password}, minutes?` → `{ok: true, key, expires_at}` eller 400/401/429
- `POST /api/private-folders/:id/lock` → `{ok: true}` («Lås nå»); `POST /api/private-folders/lock` → `{ok: true, locked}`
- `GET /api/assets/:id` har `folder: {id, name, require_unlock} | null`. Listene har `folder_id`.

API (admin, import fra en Immich-bruker til en annen bruker):

- `POST /api/admin/immich/imports {immich_id, user_id, dest: {kind: 'library'|'album'|'folder', album_id? | album_name?,
  folder_id? | folder_name?, require_unlock?}, on_duplicate: 'move'|'skip', mode?, people?, favorites?, tags?, archived?,
  thumbs?, copy_missing?, run?}` lager albumet eller mappa hos brukeren, lagrer importen og starter den (202). Fremdriften
  er den vanlige (`GET /api/admin/immich/import`), med `dest` per bruker og tallene `moved` (flyttet til mappa) og `kept`
  (lå i biblioteket, hoppet over).
- `POST /api/admin/immich/imports/:id/run` kjører den igjen: nye bilder fra Immich havner samme sted.
  `GET /api/admin/immich/imports`, `DELETE /api/admin/immich/imports/:id` (bildene beholdes).
- `GET /api/admin/users/:id/destinations` → `{albums, folders}` (å velge et eksisterende mål).
- Filene leses der de er (lenke-modus, Immich-biblioteket montert skrivebeskyttet, også eksterne biblioteker som
  /external); originalene kopieres ikke. Samme fil importeres aldri to ganger til samme bruker (Immich-ID eller sha1).
  Finnes den i biblioteket, bestemmer `on_duplicate`: «flytt til mappa» eller «hopp over». Et bilde brukeren selv har
  flyttet ut av mappa, flyttes ikke tilbake. Album fra Immich tas ikke med for slike importer.

## Godkjenn innlogging («Er det deg?») og «Skriv inn kode»

Samme protokoll som Skjold Drive. Hele beskrivelsen står i `drive/docs/KONTRAKT.md` («Godkjenn innlogging»).

- Serveren: `src/godkjenn.ts` (samme fil som i Drive), tabellen `skjold_godkjenn` (migrering 6, kryptert
  `refresh_token` per økt) og rutene `GET /api/skjold/godkjenn`, `POST /api/skjold/godkjenn/:rid`,
  `GET /api/skjold/koble?kode=` og `POST /api/skjold/koble`. Scopet `skjold.godkjenn` bes om når Skjold Cloud har det.
- Appen: `src/godkjenn.tsx` (spør i forgrunnen, vinduet «Er det deg?» med Liquid Glass på iOS 26 og haptikk) og
  siden **Godkjenn innlogging** under Bibliotek og Innstillinger, med **Skriv inn kode**. Logikken som testes ligger i
  `src/godkjennLogikk.ts`.

## Tofaktor med kode (TOTP)

For innlogging med e-post og passord («Logg inn med Skjold» har sin egen tofaktor i Skjold Cloud). RFC 6238: SHA-1,
30 sekunder, 6 sifre, ±1 steg for klokkeavvik, og samme kode virker ikke to ganger. Koden ligger i `server/src/tofaktor.ts`
(bare node:crypto, samme mønster som Skjold Musikk) og `server/src/routes/tofaktor.ts`.

- Datamodell (migrering 14): `users.totp_secret` (kryptert med AES-256-GCM, nøkkel fra serverens hemmelighet; NULL = av),
  `totp_pending` (under oppsett), `totp_last` (siste tidssteg) og `totp_recovery` (sha256 av ubrukte reservekoder).
  Hemmeligheten sendes bare ut én gang, i svaret på `setup`.
- `GET /api/me/2fa` → `{enabled, recovery_left, has_password}`. `GET /api/me` har `two_factor`.
- `POST /api/me/2fa/setup {password}` → `{secret, uri}` (`otpauth://totp/Skjold%20Bilder:<e-post>?…`, appen tegner QR-koden).
- `POST /api/me/2fa/enable {code}` → `{enabled: true, recovery_codes}` (ti koder, «abcd-efgh», vises bare nå). Andre økter logges ut.
- `POST /api/me/2fa/disable {code | password}` og `POST /api/me/2fa/recovery {code | password}` → `{recovery_codes}`.
  `code` kan også være en reservekode. Sperre mot gjetting (`429`).
- Innlogging: `POST /api/auth/login {email, password, code?}`. Riktig passord uten kode gir `401 {two_factor: true}`;
  feil kode gir `401 {two_factor: true}` og teller i sperren.
- Admin: `PATCH /api/admin/users/:id {two_factor: false}` slår den av (mistet telefon og reservekoder). `GET /api/admin/users`
  har `two_factor` per bruker.
- Appen: Innstillinger → Konto → Tofaktor (`app/(tabs)/(bibliotek)/tofaktor.tsx`: QR-kode, nøkkelen, bekreft med første
  kode, reservekoder), trinn to i innloggingen, og «Slå av tofaktor» under Brukere.

## Glemt passordet? (Skjold Post)

Brukernes egne passord i Bilder (Skjold-kontoen har ikke passord). Koden ligger i `server/src/glemt.ts`; hele
spesifikasjonen står i `docs/SKJOLD_POST.md` i repoet.

- `GET /api/auth/glemt` → `{tilgjengelig}`; `POST /api/auth/glemt {bruker_eller_epost}` → alltid samme svar etter like lang tid.
- `POST /api/auth/tilbakestill/sjekk {t}` → `{ok, epost, navn, har_passord, utloper}`; `POST /api/auth/tilbakestill {t, passord}`
  logger ut alle øktene, nullstiller sperren og sender kvitteringen.
- `POST /api/admin/users/:id/tilbakestill` (admin): «Send lenke for nytt passord».
- Nøklene i `password_resets` (migrering 9): bare sha256, 30 minutter, én gang. Plassholder-e-post (`<sub>@skjold`) får ikke e-post.
- Appen: «Glemt passordet?» under innloggingen (egen side i `app/login.tsx`), siden `app/tilbakestill.tsx`
  (web: `/tilbakestill?t=…`, appen: `skjoldbilder://tilbakestill?t=…`) og valget i Brukere.

## Del et album med e-post (gjester uten konto)

Samme flyt som i Skjold Drive og Skriv; felles regler, e-postmalen og variablene står i `docs/epost.md` i repoet.
Koden ligger i `server/src/gjest.ts` (API), `server/src/gjestSide.ts` (gjestesiden `/g/<nøkkel>`) og
`server/src/epost/` (SMTP, malen og nøklene; samme filer som i Drive). Tabellene kommer i migrering 15.

- Eieren inviterer: `POST /api/albums/:id/invitasjoner {email, role: viewer|contributor, allow_download?, message?, dager?}`
  → `{invitasjon, url, email}`. `email` er `{sent, via}` eller `{sent:false, reason}` (`ikke_satt_opp` betyr at eieren
  kopierer `url` selv). `dager` er 1–365 (standard 30). Bare eieren av albumet kan invitere.
- «Delt med»: `GET /api/albums/:id/invitasjoner` → `{invitasjoner:[{id, email, navn, rolle, allow_download, status
  (invitert|apnet|utlopt), sendt_at, sendt_antall, apnet_at, sist_sett, utloper, melding}]}`.
- «Send på nytt» (ny melding valgfri): `POST /api/invitasjoner/:id/send {message?}`, høyst 5 ganger i døgnet.
  «Fjern tilgang»: `DELETE /api/invitasjoner/:id`. Lenken og alle gjesteøktene slutter å virke med en gang.
- `GET /api/epost` → `{oppsett: 'smtp'|'skjold-post'|null}` (om appen skal si at e-posten sendes, eller vise lenken).
- Gjesten: `POST /api/gjest/info {nokkel}` (hva som er delt), `POST /api/gjest/apne {nokkel, navn}` (lager økten
  `skjold_gjest`, HttpOnly, SameSite=Strict) → `{invitasjon, navn}`, `POST /api/gjest/glem` («Glem meg på denne enheten»).
  Nøkkelen står i JSON-kroppen, ikke i adressen.
- Med økten: `GET /api/gjest/album/:inv` (albumet, rettighetene og bildene, med `lagt_til_av` for bilder fra gjester),
  `GET /api/gjest/album/:inv/assets/:id/thumb|preview|video|original` (`original` bare med `allow_download`, logges) og
  `POST /api/gjest/album/:inv/upload` (multipart, bare `contributor`). Bilder fra gjesten lagres hos eieren av albumet
  (eierens lagringsgrense gjelder) og legges i albumet. Fantes bildet fra før, skjer ingenting, og gjesten får ikke vite det.
- Gjesten ser bare bildene i albumet som er i biblioteket: aldri bilder i avlukkede mapper, i papirkurven eller videodelen
  av levende bilder. Flyttes et bilde til en avlukket mappe, forsvinner det for gjesten med en gang. Ingen kommentarer
  eller likerklikk.
- Logg (`invitasjon_logg`): `sendt`, `apnet`, `lastet_ned`, `lagt_til`, `glemt`, `fjernet`, med maskert IP.
- Appen: «Del med e-post» i albumet (`src/components/InviterArk.tsx`): e-post, «Kan se» eller «Kan legge til»,
  nedlasting, melding, varighet og «Delt med».

## Del med en person (e-post fra «Del»)

«Del» (i visningen, i flervalget og «Del albumet») åpner et ark med «Del med en person» og et felt for e-post øverst.
Under står delingen som fantes fra før: «Send bildene …» (selve filene: AirPlay, AirDrop, Meldinger) og «Del lenke».
Koden: `server/src/routes/delMedPerson.ts`, sendingen i `server/src/delEpost.ts` (felles med gjesteinvitasjonene),
appen i `app/src/components/DelArk.tsx` og `app/src/delPerson.ts`. Migrering 16 legger `mottaker_epost` og `sendt_at`
til `shared_links`.

- `GET /api/deling/forslag` → `{brukere:[{id, name, email, avatar_url, skjold}], tidligere:[{email, navn, sist}], epost:
  'smtp'|'skjold-post'|null}`. Brukerne er alle aktive brukere unntatt deg selv; tidligere mottakere er lenker sendt herfra,
  gjesteinvitasjoner og medlemmer av dine album. Appen filtrerer mens du skriver.
- `POST /api/deling/person {email, asset_ids? | album_id?, rolle?: viewer|editor, melding?, expires_at?, password?,
  allow_download?}`:
  - E-posten er en bruker: albumet deles med personen (`album_id`), ellers legges bildene i «Delt med <navn>» (samme album
    hver gang). `rolle` er «Kan se» (`viewer`) eller «Kan legge til» (`editor`). Personen får e-post med lenke til albumet
    når serveren kan sende og noe er nytt. Svar `{type:'bruker', bruker, album, nytt_album, lagt_til, rolle, email}`.
  - Ellers: en delt lenke (valgfritt utløp og passord, minst 4 tegn) som sendes på e-post. Passordet står aldri i e-posten.
    Svar `{type:'lenke', url, lenke, email}`. Uten e-post (`email.reason: 'ikke_satt_opp'`) viser appen lenken med
    «Kopier» og «Del via …».
- E-post sendes med `SKJOLD_EPOST_*` (egen SMTP) eller Skjold Post når serveren er koblet til Skjold Cloud (se «Del et album
  med e-post»). Lenken må være https (`PUBLIC_URL`).

## Minner og deling: skjermsparer, automatisk deling og fotobok

### «På denne dagen» som skjermsparer (Skjold-enhetene og TV-en)

Koden ligger i `server/src/skjermsparer.ts`, `server/src/routes/skjermsparer.ts` og siden i `server/src/skjermsparerSide.ts`.
Hver enhet (stua, TV-en, kjøkkenet) får sin egen rad i `skjermsparere` med en egen nøkkel. Bare sha256 av nøkkelen
lagres, og nøkkelen vises bare når enheten lages og ved «Ny nøkkel». Enheten trenger ingen innlogging.

Innstillinger (innlogget, bare egne):
- `GET /api/skjermsparere` → `[{id, name, album_ids, person_ids, skjul_private, intervall_s, last_seen_at, created_at}]`
- `POST /api/skjermsparere {name?, album_ids?, person_ids?, skjul_private? (standard true), intervall_s? (5–3600, standard 15)}`
  → samme felt pluss `token`, `side` og `api` (adressene under, med nøkkelen).
- `PATCH /api/skjermsparere/:id` (samme felt), `POST /api/skjermsparere/:id/nokkel` (ny nøkkel, den gamle slutter å virke),
  `DELETE /api/skjermsparere/:id`, `GET /api/skjermsparere/:id/bilder?dato=` (forhåndsvisning av lista i appen).
- `PATCH /api/albums/:id {is_private}` (bare eieren): et privat album vises aldri på skjermspareren når `skjul_private` er på,
  og navnet brukes aldri som sted i teksten.

Hvilke bilder: samme dag (±1 dag) tidligere år, nyeste år først og favorittene først. Er det færre enn 8, fylles lista opp
med favoritter og så nylige bilder (blandet, men i samme rekkefølge hele dagen), høyst 60. `album_ids` og `person_ids`
begrenser til bilder i de albumene eller med de personene (ett av dem holder; begge tomme = hele biblioteket).
Videoer, arkiverte bilder, papirkurven og avlukkede mapper er aldri med. Teksten er «For 3 år siden · Hytta» (stedet er
et album bildet ligger i, ellers byen) eller «Juli 2021 · Oslo» for bilder fra reserven.

**Slik henter Skjold-enhetene og TV-en den:**
- Med nettleser (TV, nettbrett, Skjold-enheter med skjermprogram i nettleser): åpne
  `https://bilder.eksempel.no/skjermsparer?enhet=<id>&token=<nøkkel>` i fullskjerm. Siden bytter bilde hvert
  `intervall_s` sekund med en myk overgang, viser klokka, henter lista på nytt hver halvtime og når datoen skifter.
- Uten nettleser (skjermprogrammet i `skjold/os` tegner selv): hent lista med
  `GET /api/skjermsparer?enhet=<id>&token=<nøkkel>&dato=YYYY-MM-DD` (nøkkelen kan også sendes i headeren
  `x-skjold-enhet-token`; `dato` er enhetens egen dato, ellers dagens dato i UTC) →
  `{dato, tittel: 'På denne dagen'|'Minner', navn, intervall_s, bilder: [{id, url, tekst, kilde: 'dagen'|'favoritt'|'nylig',
  years_ago, taken_at, width, height, sted}]}`. `url` er relativ til serveren og har nøkkelen med. Legg på `&w=<bredde>`
  for en JPEG i den bredden (64–3840 px, f.eks. `&w=320` for fargeskjermen på enhetene); uten `w` kommer forhåndsvisningen
  som WebP. Hent lista på nytt når datoen skifter, og ikke oftere enn hvert femte minutt.
- Feil nøkkel gir 401, og etter mange feil 429 (samme sperre som passordene). Slettes enheten, slutter nøkkelen å virke.

### Ansiktsbasert automatisk deling

«Del alle bilder av <personer> med <brukere/delt album>», f.eks. barna med besteforeldrene. Koden ligger i
`server/src/deling.ts` (regelmotoren) og `server/src/routes/deling.ts`. Personene er de samme som under Personer
(ansiktene fra ML-tjenesten eller fra Immich-importen).

- `GET /api/delingsregler` → `[{id, name, person_ids, personer: [{id, name}], krav: 'noen'|'alle', album: {id, name},
  mottakere: [{user_id, name, email, role}], ta_med_eldre, pauset, delt, sist_kjort, created_at}]`. `delt` = bilder regelen
  har lagt i albumet og som fortsatt ligger der.
- `POST /api/delingsregler {person_ids, krav?, album_id? | album_navn?, mottakere?: [user_id | e-post], ta_med_eldre?, name?}`.
  Uten `album_id` lages et nytt album («Bilder av Emma og Noah» eller `album_navn`). Mottakerne legges til som lesere av
  albumet (de som er der fra før, beholdes). Regelen kjøres med en gang; svaret har `lagt_til`.
  `krav: 'alle'` krever at alle personene er på bildet. `ta_med_eldre: false` tar bare bilder lagt inn etter regelen.
- `PATCH /api/delingsregler/:id {pauset?, name?, person_ids?, krav?, mottakere?}`. Settes den i gang igjen, kjøres den med en gang.
- `POST /api/delingsregler/:id/kjor` → `{lagt_til}`; `POST /api/delingsregler/:id/angre` → `{fjernet}`: tar ut bildene
  regelen har lagt i albumet (ikke bilder lagt inn for hånd) og setter regelen på pause.
- `DELETE /api/delingsregler/:id[?angre=true]`: med `angre` tas bildene ut først, og et album regelen laget slettes hvis det
  da er tomt. Uten blir albumet liggende.
- Bakgrunn: jobben `auto-deling` legges i køen etter ansiktsjobbene (`faces`) og grupperingen (`face-cluster`) når eieren har
  aktive regler, og hvert tiende minutt. Et bilde som er tatt ut av albumet for hånd, legges ikke inn igjen
  (`delingsregel_bilder` husker det). Bilder i avlukkede mapper, arkivet og papirkurven deles aldri.

### Fotobok som PDF

Koden ligger i `server/src/fotobok.ts` (pdf-lib, ny avhengighet) og `server/src/routes/fotobok.ts`.

- `GET /api/fotobok.pdf?…` eller `POST /api/fotobok {…}` → `application/pdf` som nedlasting (`content-disposition`),
  `x-skjold-bilder` = antall bilder. Valgene: `album_id` (eget eller delt med deg) eller `fra` og `til` (YYYY-MM-DD, egne
  bilder, `favoritter=true` for bare favoritter); `mal`: `enkel` (to bilder per side på A4, ett på kvadrat, med dato og
  sted), `kollasj` (2 × 3 på A4, 2 × 2 på kvadrat, beskåret), `ett-per-side`; `format`: `a4` eller `kvadrat` (21 × 21 cm);
  `tittel` (ellers albumnavnet eller tidsrommet) og `undertittel` (ellers tidsrommet).
- Forside med omslagsbilde og tittel, sidetall, og bakside med Skjold-merket. Bare bilder (ikke video), høyst 300.
  Bildene er forhåndsvisningene. Skriftene er PDF-standardskriftene (Helvetica og Courier), så tegn utenfor dem
  (f.eks. emoji) blir borte i PDF-en.
- Appen: last ned (web) eller del/lagre i Filer (telefon). «Lagre i Drive» er ikke laget ennå.


## Statusside, varsler, oppdateringer og felles utlogging (Skjold Cloud)

Kontrakten står i `skjold/sky/README.md` (pult-forsterker). Klienten er `src/cloudStatus.ts` (samme fil som i Drive).
Hendelsene er i `src/varsler.ts`.

- **Hjerteslag** `PUT /api/cloud/servers/<id>` hvert 2. minutt (ikke fra reserven på hytta) med `helse.disk` (UPLOAD_DIR,
  statfs) og `oppdatering: {kan_oppdatere: false, kan_rulle_tilbake: false}`. Bilder oppdaterer seg ikke selv; en kommando
  besvares med `feil` én gang.
- **`oidc`**, **back-channel**, **front-channel** og **`/api/auth/skjold/start`**: som i Drive (se `drive/docs/KONTRAKT.md`).
  Øktene har `sessions.skjold_sid` (migrering 12).
- **Barneprofiler** (`barn`) blir aldri administrator.
- **Varsler:** en jobb feilet for godt (etter alle forsøkene; ML-jobbene får egen tittel), gruppert per jobbtype, høyst
  hver 6. time; opplastingen fra en telefon har stoppet (minst 10 opplastinger siste 30 dager, ingen siste 3 døgn,
  sjekkes hver 6. time, til eieren av bildene); disken nesten full eller full.

## Stabler (like bilder)

Serieopptak og bilder av samme motiv tatt mange ganger rett etter hverandre (gruppebildet tatt 14 ganger) samles bak
ett forsidebilde. Det er bare gruppering: ingen bilder endres eller slettes (unntatt «Behold bare dette», som legger
de andre i papirkurven etter at brukeren har bekreftet). Inspirert av stablene i Immich, men koden er vår egen.

**Datamodell (migrering 13).** `stacks` (id, owner_id, cover_asset_id, source `'auto'|'user'|'immich'`, cover_chosen,
immich_id). `assets.stack_id` peker på stabelen. `assets.stack_left_at` er satt når brukeren har tatt bildet ut av en
stabel (eller løst den opp): jobben legger det da ikke inn igjen. `assets.burst_id` er serie-ID-en fra kameraet (Apple
`BurstUUID`). `assets.stack_hash` (dHash, 64 bit som 16 heks-tegn) og `assets.sharpness` (varians av Laplace) regnes av
forhåndsvisningen. `asset_job_status.stack_at`.

**Jobben `stack`** (`bilder/server/src/stabler.ts`, reglene i `stablerLogikk.ts`). Kjøres for hvert nytt bilde etter
miniatyrene (og etter CLIP, som ligger før i køen), og for hele biblioteket fra Administrasjon → Jobber («Stabler»).
Den ser på eierens bilder tatt ±10 minutter rundt (samme avlukkede mappe). To nabobilder i tid hører sammen når
1. de har samme serie-ID (`burst_id`, eller `BURST<tall>` i filnavnet fra Android), eller
2. de er tatt med samme kamera (merke + modell), høyst **4 sekunder** fra hverandre, har samme form (stående/liggende)
   og ser like ut: CLIP-likhet (cosinus) **≥ 0,92** når begge har CLIP, ellers dHash-avstand **≤ 12** av 64.
Uten CLIP og hash (og uten serie-ID) grupperes ingenting. Jobben legger bare til: den tar aldri bilder ut, rører ikke
stabler brukeren har laget, og slår sammen to automatiske stabler som møtes.
Forsidebildet: en favoritt hvis det finnes, ellers det skarpeste, ellers det første. Brukerens eget valg
(`cover_chosen`) beholdes så lenge bildet er synlig. Havner forsidebildet i papirkurven eller arkivet, velges et nytt.
Fra Immich-importen følger Immich-stablene med (`source = 'immich'`, Immich sitt hovedbilde blir forsidebildet).

**API** (bare eieren ser og endrer stablene sine; andre får 404):
- `GET /api/assets/:id` → også `stack: {id, count, cover_asset_id, source}` eller `null`. Listene har `stack_id`.
- `GET /api/timeline/buckets?stacks=true` og `GET /api/timeline/bucket?bucket=…&stacks=true`: bare forsidebildet, med
  `stack_count` (synlige bilder i stabelen: ikke papirkurv, arkiv eller borte).
- `GET /api/stacks/:id` → `{id, cover_asset_id, source, cover_chosen, count, assets:[asset]}` (eldste først).
- `POST /api/stacks {ids, cover_asset_id?}` → «Slå sammen». Bilder som allerede er i en stabel, tar hele stabelen med.
  Minst to bilder (ikke videoer), ellers `400`. Gir stabelen (`source = 'user'`).
- `PATCH /api/stacks/:id {cover_asset_id}` → «Velg som forsidebilde».
- `DELETE /api/stacks/:id/assets {ids}` → «Ta ut av stabel». Er det bare ett bilde igjen, løses stabelen opp
  (`{ok, dissolved: true}`), ellers gis stabelen.
- `DELETE /api/stacks/:id` → «Løs opp stabel».
- `POST /api/stacks/:id/keep {asset_id}` → «Behold bare dette»: de andre bildene til papirkurven. `{ok, trashed}`.

**Appen.** Innstillinger → Visning → «Slå sammen like bilder» (på som standard, huskes på enheten; av viser alle
bildene hver for seg). Tidslinjen henter med `stacks=true` og viser antall og stabel-ikonet øverst til høyre på
forsidebildet («14 ⧉»). Visningen har en rad med bildene i stabelen under datokapselen (trykk viser bildet på samme
plass), og «…» → Stabel har Velg som forsidebilde, Behold bare dette, Ta ut av stabel og Løs opp stabel. Flervalg har
«Slå sammen». Når du velger bilder til et album, vises alle bildene hver for seg.

## Filter og sortering

Eieren: «i bilder jeg vil kunne sortere og feks bare få se skjermbilder». Logikken er i `server/src/bibliotekFilter.ts`.

**API.** `GET /api/timeline/buckets` og `GET /api/timeline/bucket` tar:
- `filter=all|image|video|screenshot|live|selfie|favorite|raw|panorama|no_location` (også flere med komma). `/api/search`
  tar det samme, og `type=screenshot`. Ukjent filter gir 400.
- `sort=newest|oldest|added|size|name` (standard `newest`). `oldest` gir månedene og bildene eldste først. `added` grupperer
  på måneden bildet ble lagt til (`created_at`). `size` og `name` gir sider i stedet for måneder: buckets er
  `[{bucket:'side-1', count}]` (300 per side), og `bucket=side-N` gir bildene i rekkefølge. Ukjent sortering gir 400.

**Slik kjennes de igjen** (bare metadataene vi har, så det virker uten ny skanning):
- Skjermbilder: filnavnet inneholder «Screenshot», «Screen Shot» (også «Simulator Screen Shot»), «Skjermbilde»,
  «Skjermdump», «Bildschirmfoto», «Capture d’écran», «Captura de pantalla», «Schermata», «Skärmavbild», «Skærmbillede» eller
  «Kuvakaappaus», eller det er en PNG uten kameramerke, kameramodell og objektiv i EXIF (slik iPhone lagrer dem).
- Selfier: objektivet inneholder «front» (iPhone og mange Android-telefoner), eller filnavnet «selfie».
- RAW: filendelsen (DNG, CR2, CR3, NEF, ARW, RAF, ORF, RW2, PEF, SRW og flere) eller MIME-typen `image/x-…`.
- Panorama: filnavnet «PANO…»/«panorama», eller et kamerabilde minst dobbelt så bredt som høyt.
- Uten sted: ingen koordinater, by eller land.

**Appen.** Raden med brikker (sortering, «Nullstill» når noe er valgt, og filtrene; `app/src/components/FilterBrikker.tsx`)
ligger i Søk-fanen, rett under søkefeltet. Den lå før over tidslinjen på Hjem; Hjem viser nå alltid alle bildene, nyeste
først. Uten søkeord, og med noe valgt, viser Søk tidslinjen med filteret og sorteringen (`/api/timeline/…?filter=&sort=`).
Med søkeord sendes filteret til `/api/search` (`filter=`), og treffene sorteres i appen («Nyeste først» beholder
rekkefølgen fra serveren, altså de beste treffene først). Sorteringsbrikken åpner et ark med alt; på iPad også «⋯» →
«Filtrer og sorter i Søk» på Hjem (åpner `/utforsk?filtre=1`). Valget huskes på enheten (`bilder.sok.filter`,
`app/src/bibliotekFilter.ts`); det gamle valget fra Hjem (`bilder.filter`) brukes ikke og slettes. Den valgte brikken er
gull. Sortert på størrelse eller navn vises bildene uten måneds- og dagsoverskrifter. «Skjermbilder» er også
en snarvei under Bibliotek, i sidepanelet og i Samlinger (`/skjermbilder`).

## Lokal analyse og innholdssøk (migrering 22)

- `GET /api/skjold/search` beholder det gamle svaret uten `mode`. Med `mode=innhold` returnerer den `{items,status}` for innlogget eier. Se [Glimt-koblingen](GLIMT-KOBLING.md) for felt, tidsgrenser og prøve. Ruten leser lagrede resultater og starter ingen modell.
- `GET /api/search` utvider videotreff med `treff_ms` når et konkret tidspunkt finnes. `GET /api/assets/:id/analyse` gir eieren en tidsordnet liste av `{video_ms,tekst,kilde}` med kilde `tekst` eller `tale`. Utilgjengelige treff gir tom liste. Bruk samme autentisering som for bildet.
- `GET /api/analyse` gir `{server,valg,enabled,indexed,total,missing,aktive,venter,feil}`. De tre siste teller jobber. `POST /api/analyse` tar delvise boolske valg `motiv,ansikter,tekst,tale,pause` og valgfri `handling` lik `igjen` eller `slett`. Sletting slår av valgene og fjerner automatisk analyse, inkludert maskinlagde ansikter og koblingene deres. Personposter, importerte og manuelt opprettede ansikter, album og originalfiler beholdes. Aktive jobber gir 409 ved sletting eller ny analyse. Sett først på pause og vent til kjørende arbeid er ferdig.
- `POST /api/admin/analyse` tar `{"aktiv":true}` eller `false`. Krever administrator. Servervalget kan ikke starte en ML-prosess som er slått av i driftsmiljøet. Begge POST-rutene svarer `{"ok":true}`.
- `POST /clip/image?labels=true` returnerer samme format som `/clip/labels`. Eldre ML-tjenester kan fortsatt svare med kun vektor. Valgfri tale bruker `POST /v1/audio/transcriptions` med WAV som `file`. Se Glimt-koblingen.
- Migrering 22 legger til `clip_motiv`, `video_tekst`, `faces.video_ms`, `objects.video_ms` og `asset_job_status.scener_at/tale_at`. Alle nye avledede rader følger filen med ON DELETE CASCADE. Jobbtypene `scener` og `tale` bruker samme kø som miniatyrer.

## Flytende søk

`POST /api/glimt/sok` krever innlogging og tar JSON med `q` (1–200 tegn, maks 24 ord), valgfri `type` (image eller video) og `tolk` (bare true tillater Glimt). Utelat type for alle medier. Svaret inneholder `items` som i innholdssøk (inntil 20 treff med `duration_ms` og `is_favorite`) , `tolket` (søkeord fra Glimt når de ble brukt, ellers null) og `glimt` (hvorfor søket ble tolket eller ikke). Se [Glimt-oppsett](GLIMT-KOBLING.md).
