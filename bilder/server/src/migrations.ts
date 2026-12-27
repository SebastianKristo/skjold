/**
 * Migrasjonene for hele datamodellen (se bilder/docs/KONTRAKT.md). Nye endringer legges til som en ny
 * versjon nederst. Endre aldri en migrasjon som er sluppet.
 */
export const MIGRATIONS: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  name text NOT NULL DEFAULT '',
  avatar_url text,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  password_hash text,
  skjold_sub text UNIQUE,
  is_disabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_idx ON users (lower(email));

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE oidc_states (
  state text PRIMARY KEY,
  code_verifier text NOT NULL,
  nonce text NOT NULL,
  redirect_uri text NOT NULL,
  return_to text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE libraries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  path text NOT NULL,
  exclude text[] NOT NULL DEFAULT '{}',
  scan_cron text,
  last_scan_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  library_id uuid REFERENCES libraries(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('image', 'video')),
  original_path text NOT NULL,
  original_name text NOT NULL,
  mime_type text,
  checksum text NOT NULL,
  file_size bigint NOT NULL DEFAULT 0,
  file_mtime timestamptz,
  width int,
  height int,
  duration_ms int,
  taken_at timestamptz,
  local_taken_at timestamp,
  timezone text,
  lat double precision,
  lon double precision,
  city text,
  country text,
  camera_make text,
  camera_model text,
  lens text,
  iso int,
  aperture real,
  shutter text,
  focal_length real,
  orientation int,
  description text,
  is_favorite boolean NOT NULL DEFAULT false,
  is_archived boolean NOT NULL DEFAULT false,
  is_trashed boolean NOT NULL DEFAULT false,
  is_offline boolean NOT NULL DEFAULT false,
  trashed_at timestamptz,
  live_photo_video_id uuid REFERENCES assets(id) ON DELETE SET NULL,
  live_photo_cid text,
  source text NOT NULL DEFAULT 'upload' CHECK (source IN ('library', 'upload', 'immich')),
  immich_id text,
  device_asset_id text,
  device_id text,
  thumbhash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX assets_owner_checksum_idx ON assets (owner_id, checksum);
CREATE INDEX assets_timeline_idx ON assets (owner_id, local_taken_at DESC) WHERE NOT is_trashed;
CREATE INDEX assets_path_idx ON assets (original_path);
CREATE INDEX assets_city_idx ON assets (owner_id, city);
CREATE INDEX assets_geo_idx ON assets (lat, lon) WHERE lat IS NOT NULL;
CREATE INDEX assets_immich_idx ON assets (immich_id);
CREATE INDEX assets_live_idx ON assets (live_photo_cid) WHERE live_photo_cid IS NOT NULL;

CREATE TABLE asset_files (
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('thumb', 'preview', 'video_web', 'still')),
  path text NOT NULL,
  PRIMARY KEY (asset_id, kind)
);

-- Når hver jobb sist ble gjort for en asset (brukes av «kjør manglende»).
CREATE TABLE asset_job_status (
  asset_id uuid PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
  metadata_at timestamptz,
  thumbnail_at timestamptz,
  video_at timestamptz,
  faces_at timestamptz,
  objects_at timestamptz,
  clip_at timestamptz
);

CREATE TABLE albums (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  cover_asset_id uuid REFERENCES assets(id) ON DELETE SET NULL,
  immich_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE album_assets (
  album_id uuid NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  added_by uuid REFERENCES users(id) ON DELETE SET NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (album_id, asset_id)
);
CREATE INDEX album_assets_asset_idx ON album_assets (asset_id);

CREATE TABLE album_members (
  album_id uuid NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'viewer' CHECK (role IN ('viewer', 'editor')),
  PRIMARY KEY (album_id, user_id)
);

CREATE TABLE people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text,
  birth_date date,
  cover_face_id uuid,
  is_hidden boolean NOT NULL DEFAULT false,
  immich_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE faces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  person_id uuid REFERENCES people(id) ON DELETE SET NULL,
  x1 real NOT NULL,
  y1 real NOT NULL,
  x2 real NOT NULL,
  y2 real NOT NULL,
  embedding vector(512),
  score real NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'ml' CHECK (source IN ('ml', 'immich', 'user')),
  immich_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX faces_asset_idx ON faces (asset_id);
CREATE INDEX faces_person_idx ON faces (person_id);
CREATE INDEX faces_owner_idx ON faces (owner_id);
ALTER TABLE people ADD CONSTRAINT people_cover_face_fk FOREIGN KEY (cover_face_id) REFERENCES faces(id) ON DELETE SET NULL;

CREATE TABLE objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  label text NOT NULL,
  label_en text NOT NULL,
  score real NOT NULL,
  x1 real NOT NULL,
  y1 real NOT NULL,
  x2 real NOT NULL,
  y2 real NOT NULL
);
CREATE INDEX objects_asset_idx ON objects (asset_id);
CREATE INDEX objects_label_idx ON objects (label);

CREATE TABLE tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tags_owner_name_idx ON tags (owner_id, lower(name));

CREATE TABLE asset_tags (
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'user' CHECK (source IN ('user', 'clip', 'immich')),
  PRIMARY KEY (asset_id, tag_id)
);

-- Dimensjonen følger CLIP-modellen i bilder/ml (512 for ViT-B-32, 1024 for større modeller).
CREATE TABLE clip_embeddings (
  asset_id uuid PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
  embedding vector NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE shared_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  album_id uuid REFERENCES albums(id) ON DELETE CASCADE,
  asset_ids uuid[],
  description text NOT NULL DEFAULT '',
  password_hash text,
  expires_at timestamptz,
  allow_download boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE jobs (
  id bigserial PRIMARY KEY,
  type text NOT NULL,
  asset_id uuid REFERENCES assets(id) ON DELETE CASCADE,
  payload jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'done', 'failed')),
  priority int NOT NULL DEFAULT 0,
  attempts int NOT NULL DEFAULT 0,
  error text,
  run_after timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jobs_pick_idx ON jobs (status, priority, run_after, id);
CREATE UNIQUE INDEX jobs_once_idx ON jobs (type, asset_id) WHERE status IN ('pending', 'running');
`,
  },
  {
    // Universell Skjold-bruker: om økten er startet med «Logg inn med Skjold» (for ringen),
    // om brukeren har satt et eget profilbilde, og «Koble til Skjold-konto» på en lokal konto.
    version: 2,
    sql: `
ALTER TABLE sessions ADD COLUMN skjold boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN avatar_custom boolean NOT NULL DEFAULT false;
ALTER TABLE oidc_states ADD COLUMN link_user_id uuid REFERENCES users(id) ON DELETE CASCADE;
`,
  },
  {
    // «Nylig sett» og «Nylig redigert» i appen: når eieren sist åpnet bildet, og sist endret dato, sted,
    // beskrivelse eller stikkord (ikke jobbene, som også endrer updated_at).
    version: 3,
    sql: `
ALTER TABLE assets ADD COLUMN viewed_at timestamptz;
ALTER TABLE assets ADD COLUMN edited_at timestamptz;
CREATE INDEX assets_viewed_idx ON assets (owner_id, viewed_at DESC) WHERE viewed_at IS NOT NULL;
CREATE INDEX assets_edited_idx ON assets (owner_id, edited_at DESC) WHERE edited_at IS NOT NULL;
`,
  },
  {
    // Immich-import for alle brukerne: koblingen Immich-bruker → Bilder-bruker, Immich sin opprinnelige sti (så filen
    // kan finnes igjen hvis monteringen endres) og hvorfor en fil er borte.
    version: 4,
    sql: `
ALTER TABLE assets ADD COLUMN immich_path text;
ALTER TABLE assets ADD COLUMN offline_reason text;
CREATE INDEX assets_offline_idx ON assets (owner_id) WHERE is_offline;
CREATE TABLE immich_users (
  immich_id text PRIMARY KEY,
  email text NOT NULL DEFAULT '',
  name text NOT NULL DEFAULT '',
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  skip boolean NOT NULL DEFAULT false,
  api_key text,
  last_import_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
  {
    // Levende bilder: videoen hentet ut av Google/Samsung-bilder (jobben «live»), og en indeks så det går raskt å
    // skjule videodelen i tidslinjen (NOT EXISTS … live_photo_video_id = a.id).
    version: 5,
    sql: `
ALTER TABLE asset_job_status ADD COLUMN live_at timestamptz;
CREATE INDEX assets_live_video_idx ON assets (live_photo_video_id) WHERE live_photo_video_id IS NOT NULL;
`,
  },
  {
    // «Godkjenn innlogging»: refresh_token fra Skjold Cloud (kryptert) per økt. Forsvinner med økten.
    version: 6,
    sql: `
CREATE TABLE skjold_godkjenn (
  token_hash text PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
  rt text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
  {
    // Personer koblet til Skjold-kontoer: en person (ansiktsklynge) kan kobles til en Skjold-konto (sub fra Skjold Cloud)
    // og/eller en bruker her. Én konto hører til høyst én person per bibliotek (eier). Navn, e-post og profilbilde
    // lagres fra kontoen så søk og visning virker uten Skjold Cloud. «Del bildene av personen med personen» lager et
    // automatisk album (albums.person_id) som holdes likt med personens bilder.
    version: 7,
    sql: `
ALTER TABLE people ADD COLUMN skjold_sub text;
ALTER TABLE people ADD COLUMN user_id uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE people ADD COLUMN skjold_name text;
ALTER TABLE people ADD COLUMN skjold_email text;
ALTER TABLE people ADD COLUMN skjold_picture text;
ALTER TABLE people ADD COLUMN use_avatar boolean NOT NULL DEFAULT false;
ALTER TABLE people ADD COLUMN share_photos boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX people_owner_sub_idx ON people (owner_id, skjold_sub) WHERE skjold_sub IS NOT NULL;
CREATE UNIQUE INDEX people_owner_user_idx ON people (owner_id, user_id) WHERE user_id IS NOT NULL;
ALTER TABLE albums ADD COLUMN person_id uuid REFERENCES people(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX albums_person_idx ON albums (person_id) WHERE person_id IS NOT NULL;
`,
  },
  {
    // Avlukkede mapper: bilder som hører til brukeren, men som bare vises inne i mappa (ikke i tidslinjen, søk, minner,
    // personer, kart eller delte album). `assets.folder_id` er NULL for alt i det vanlige biblioteket. Personer som lages
    // av ansikter i en mappe, hører til mappa (`people.folder_id`), så de ikke blandes med de vanlige personene.
    // `left_folder_at`: når brukeren selv flyttet bildet ut av en mappe (en ny import flytter det da ikke tilbake).
    // `immich_imports`: «Importer fra en Immich-bruker til et album eller en mappe hos en annen bruker», så importen kan
    // kjøres igjen til samme sted.
    version: 8,
    sql: `
CREATE TABLE folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  require_unlock boolean NOT NULL DEFAULT false,
  pin_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX folders_owner_idx ON folders (owner_id);
ALTER TABLE assets ADD COLUMN folder_id uuid REFERENCES folders(id) ON DELETE SET NULL;
ALTER TABLE assets ADD COLUMN left_folder_at timestamptz;
CREATE INDEX assets_folder_idx ON assets (folder_id) WHERE folder_id IS NOT NULL;
ALTER TABLE people ADD COLUMN folder_id uuid REFERENCES folders(id) ON DELETE CASCADE;
CREATE INDEX people_folder_idx ON people (folder_id) WHERE folder_id IS NOT NULL;
CREATE TABLE immich_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  immich_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('library', 'album', 'folder')),
  album_id uuid REFERENCES albums(id) ON DELETE SET NULL,
  folder_id uuid REFERENCES folders(id) ON DELETE SET NULL,
  on_duplicate text NOT NULL DEFAULT 'skip' CHECK (on_duplicate IN ('move', 'skip')),
  options jsonb NOT NULL DEFAULT '{}',
  last_run_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
`,
  },
  {
    // «Glemt passordet?»: engangsnøkler for nytt passord (bare sha256 lagres, 30 minutter, én gang). Se glemt.ts.
    version: 9,
    sql: `
CREATE TABLE password_resets (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_resets_user_idx ON password_resets (user_id);
`,
  },
  {
    // Lagringsgrense per bruker (byte). NULL = ingen grense. Settes av admin her, eller av eieren i Skjold Cloud (synkes).
    version: 10,
    sql: `
ALTER TABLE users ADD COLUMN quota_bytes bigint;
`,
  },
  {
    // Minner og deling:
    // - `skjermsparere`: «På denne dagen» som skjermsparer på Skjold-enhetene og TV-en. Hver enhet har sin egen nøkkel
    //   (bare sha256 lagres) og sine egne valg: album, personer og om private album skal skjules.
    // - `albums.is_private`: et privat album vises aldri på skjermspareren.
    // - `delingsregler`: «Del alle bilder av <personer> med <brukere/delt album>». Jobben «auto-deling» legger nye bilder
    //   som passer i albumet. `delingsregel_bilder` husker hva regelen har lagt inn, så det kan angres, og så et bilde
    //   som er tatt ut for hånd ikke legges inn igjen.
    version: 11,
    sql: `
ALTER TABLE albums ADD COLUMN is_private boolean NOT NULL DEFAULT false;
CREATE TABLE skjermsparere (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  token_hash text NOT NULL UNIQUE,
  album_ids uuid[] NOT NULL DEFAULT '{}',
  person_ids uuid[] NOT NULL DEFAULT '{}',
  skjul_private boolean NOT NULL DEFAULT true,
  intervall_s int NOT NULL DEFAULT 15,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX skjermsparere_owner_idx ON skjermsparere (owner_id);
CREATE TABLE delingsregler (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  person_ids uuid[] NOT NULL,
  krav text NOT NULL DEFAULT 'noen' CHECK (krav IN ('noen', 'alle')),
  album_id uuid REFERENCES albums(id) ON DELETE SET NULL,
  laget_album boolean NOT NULL DEFAULT false,
  ta_med_eldre boolean NOT NULL DEFAULT true,
  pauset boolean NOT NULL DEFAULT false,
  sist_kjort timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delingsregler_owner_idx ON delingsregler (owner_id);
CREATE TABLE delingsregel_bilder (
  regel_id uuid NOT NULL REFERENCES delingsregler(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  delt_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (regel_id, asset_id)
);
`,
  },
  {
    // Felles utlogging fra Skjold Cloud: økter fra «Logg inn med Skjold» husker Skjold-økten (sid i id_token).
    version: 12,
    sql: `
ALTER TABLE sessions ADD COLUMN skjold_sid text;
CREATE INDEX sessions_skjold_sid_idx ON sessions (skjold_sid);
`,
  },
  {
    // Stabler: like bilder (serieopptak, samme motiv tatt mange ganger rett etter hverandre) samles bak ett forsidebilde.
    // Bare gruppering: ingen bilder endres eller slettes. Se stabler.ts.
    // - `stacks.source`: 'auto' (jobben «stack»), 'user' (slått sammen for hånd, jobben rører den ikke) eller 'immich'.
    // - `stacks.cover_chosen`: brukeren har valgt forsidebildet selv (jobben bytter det da ikke).
    // - `assets.stack_left_at`: brukeren tok bildet ut av en stabel (eller løste den opp); jobben legger det ikke inn igjen.
    // - `assets.burst_id`: serie-ID fra kameraet (Apple BurstUUID) eller filnavnet (Android «BURST…»).
    // - `assets.stack_hash` (dHash, 16 heksadesimale tegn) og `assets.sharpness` (varians av Laplace) regnes av
    //   forhåndsvisningen. Hashen brukes når CLIP mangler; skarpheten velger forsidebildet.
    version: 13,
    sql: `
CREATE TABLE stacks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cover_asset_id uuid REFERENCES assets(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'auto' CHECK (source IN ('auto', 'user', 'immich')),
  cover_chosen boolean NOT NULL DEFAULT false,
  immich_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stacks_owner_idx ON stacks (owner_id);
CREATE UNIQUE INDEX stacks_immich_idx ON stacks (owner_id, immich_id) WHERE immich_id IS NOT NULL;
ALTER TABLE assets ADD COLUMN stack_id uuid REFERENCES stacks(id) ON DELETE SET NULL;
ALTER TABLE assets ADD COLUMN stack_left_at timestamptz;
ALTER TABLE assets ADD COLUMN burst_id text;
ALTER TABLE assets ADD COLUMN stack_hash text;
ALTER TABLE assets ADD COLUMN sharpness real;
CREATE INDEX assets_stack_idx ON assets (stack_id) WHERE stack_id IS NOT NULL;
CREATE INDEX assets_taken_idx ON assets (owner_id, taken_at) WHERE type = 'image';
ALTER TABLE asset_job_status ADD COLUMN stack_at timestamptz;
`,
  },
  {
    // Tofaktor med kode (TOTP) for innlogging med passord. Se tofaktor.ts.
    // - `totp_secret`: hemmeligheten, kryptert (AES-256-GCM). NULL = av.
    // - `totp_pending`: hemmeligheten under oppsett (kryptert), til første kode er bekreftet.
    // - `totp_last`: siste tidssteg som ble brukt (samme kode virker ikke to ganger).
    // - `totp_recovery`: sha256 av reservekodene som ikke er brukt.
    version: 14,
    sql: `
ALTER TABLE users ADD COLUMN totp_secret text;
ALTER TABLE users ADD COLUMN totp_pending text;
ALTER TABLE users ADD COLUMN totp_last bigint NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN totp_recovery text[] NOT NULL DEFAULT '{}';
`,
  },
  {
    // Album delt på e-post med gjester uten konto (gjest.ts, docs/epost.md).
    // - `album_invitasjoner`: én per e-postadresse og album. `role` 'viewer' (se) eller 'contributor' (se og legge til).
    // - `gjest_okter`: sha256 av nøkkelen i informasjonskapselen `skjold_gjest`, én rad per invitasjon.
    // - `gjest_bidrag`: bilder en gjest har lagt til (navnet vises i albumet).
    // - `invitasjon_logg`: sendt, åpnet, lastet ned, lagt til, glemt, fjernet (IP-en maskert).
    version: 15,
    sql: `
CREATE TABLE album_invitasjoner (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  album_id uuid NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('viewer', 'contributor')),
  allow_download boolean NOT NULL DEFAULT true,
  melding text,
  navn text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sendt_at timestamptz,
  sendt_antall int NOT NULL DEFAULT 0,
  apnet_at timestamptz,
  sist_sett timestamptz,
  fjernet_at timestamptz
);
CREATE INDEX album_invitasjoner_album_idx ON album_invitasjoner (album_id);
CREATE TABLE gjest_okter (
  key_hash text NOT NULL,
  invitasjon_id uuid NOT NULL REFERENCES album_invitasjoner(id) ON DELETE CASCADE,
  navn text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sist_sett timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key_hash, invitasjon_id)
);
CREATE TABLE gjest_bidrag (
  asset_id uuid PRIMARY KEY REFERENCES assets(id) ON DELETE CASCADE,
  invitasjon_id uuid REFERENCES album_invitasjoner(id) ON DELETE SET NULL,
  navn text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE invitasjon_logg (
  id bigserial PRIMARY KEY,
  invitasjon_id uuid NOT NULL REFERENCES album_invitasjoner(id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  hva text NOT NULL,
  ip text
);
CREATE INDEX invitasjon_logg_inv_idx ON invitasjon_logg (invitasjon_id, at);
`,
  },
  {
    // «Del med en person» (routes/delMedPerson.ts): e-posten en delt lenke ble sendt til, og når. Gir forslag neste gang.
    version: 16,
    sql: `
ALTER TABLE shared_links ADD COLUMN IF NOT EXISTS mottaker_epost text;
ALTER TABLE shared_links ADD COLUMN IF NOT EXISTS sendt_at timestamptz;
CREATE INDEX IF NOT EXISTS shared_links_mottaker_idx ON shared_links (owner_id, mottaker_epost) WHERE mottaker_epost IS NOT NULL;
`,
  },
  {
    // Låste mapper (folders.ts): koden kan være en PIN-kode eller et passord (`lock_type` 'pin' | 'password'), og
    // «Lås nå» øker `lock_epoch`, så alle opplåsingsnøklene til mappa slutter å virke med en gang.
    // Hver versjon kjøres én gang, uansett rekkefølge (versjon 16 brukes av en annen endring).
    version: 17,
    sql: `
ALTER TABLE folders ADD COLUMN IF NOT EXISTS lock_type text;
ALTER TABLE folders ADD COLUMN IF NOT EXISTS lock_epoch int NOT NULL DEFAULT 0;
UPDATE folders SET lock_type = 'pin' WHERE pin_hash IS NOT NULL AND lock_type IS NULL;
`,
  },
  {
    version: 18,
    sql: `
ALTER TABLE objects ADD COLUMN color text;
-- Bruk eksisterende bokser og forhåndsvisning. Ingen ny ML-kjøring for gamle bilder.
INSERT INTO jobs (type, asset_id, payload, priority)
SELECT DISTINCT 'objects', o.asset_id, '{"colorsOnly":true}'::jsonb, -2
FROM objects o JOIN asset_files af ON af.asset_id=o.asset_id AND af.kind='preview'
JOIN assets a ON a.id=o.asset_id WHERE NOT a.is_trashed AND o.score >= 0.4
ON CONFLICT DO NOTHING;
`,
  },
  {
    version: 19,
    sql: `
CREATE TABLE meldinger (
  id bigserial PRIMARY KEY,
  fra uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  til uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  tid timestamptz NOT NULL DEFAULT now(),
  tekst text NOT NULL DEFAULT '',
  lest boolean NOT NULL DEFAULT false,
  album_id uuid REFERENCES albums ON DELETE CASCADE,
  bilder uuid[] NOT NULL DEFAULT '{}',
  CHECK (fra <> til)
);
CREATE INDEX meldinger_fra ON meldinger(fra,til,id);
CREATE INDEX meldinger_til ON meldinger(til,fra,id);
CREATE INDEX meldinger_bilder ON meldinger USING gin(bilder);
CREATE TABLE lagrede_bilder (
  bruker uuid REFERENCES users ON DELETE CASCADE,
  asset_id uuid REFERENCES assets ON DELETE CASCADE,
  PRIMARY KEY (bruker,asset_id)
);
`,
  },
  {
    version: 20,
    sql: `
ALTER TABLE asset_job_status ADD COLUMN ocr_at timestamptz;
CREATE TABLE asset_ocr (
  asset_id uuid PRIMARY KEY REFERENCES assets ON DELETE CASCADE,
  tekst text NOT NULL,
  ord jsonb NOT NULL
);
`,
  },
  {
    version: 21,
    sql: `
CREATE TABLE skykopier (
  plan uuid NOT NULL,
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  checksum text NOT NULL,
  kopiert timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan, asset_id)
);
CREATE INDEX skykopier_asset ON skykopier(asset_id);
`,
  },
  {
    version: 22,
    sql: `
ALTER TABLE faces ADD COLUMN video_ms integer;
ALTER TABLE objects ADD COLUMN video_ms integer;
ALTER TABLE asset_job_status ADD COLUMN scener_at timestamptz, ADD COLUMN tale_at timestamptz;
CREATE TABLE clip_motiv (
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  video_ms integer,
  label text NOT NULL
);
CREATE INDEX clip_motiv_asset ON clip_motiv(asset_id);
CREATE TABLE video_tekst (
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  kilde text NOT NULL CHECK (kilde IN ('tekst','tale')),
  video_ms integer NOT NULL CHECK (video_ms >= 0),
  tekst text NOT NULL,
  PRIMARY KEY(asset_id,kilde,video_ms)
);
`,
  },
];
