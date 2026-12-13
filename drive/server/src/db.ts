import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/**
 * SQLite (node:sqlite) med WAL. Alt er synkront, så en spørring blokkerer ikke lenge, og vi slipper
 * samtidighetsfeil inne i én forespørsel.
 */
export type Param = SQLInputValue | boolean | undefined;

export class Db {
  readonly raw: DatabaseSync;
  constructor(file: string) {
    this.raw = new DatabaseSync(file);
    this.raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
    migrate(this);
  }

  private norm(params: Param[]): SQLInputValue[] {
    return params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
  }

  all<T = Record<string, any>>(sql: string, ...params: Param[]): T[] {
    return this.raw.prepare(sql).all(...this.norm(params)) as T[];
  }

  get<T = Record<string, any>>(sql: string, ...params: Param[]): T | undefined {
    return this.raw.prepare(sql).get(...this.norm(params)) as T | undefined;
  }

  run(sql: string, ...params: Param[]) {
    return this.raw.prepare(sql).run(...this.norm(params));
  }

  /** Kjør fn i én transaksjon. */
  tx<T>(fn: () => T): T {
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      this.raw.exec('COMMIT');
      return out;
    } catch (e) {
      this.raw.exec('ROLLBACK');
      throw e;
    }
  }

  getSetting<T>(key: string): T | undefined {
    const r = this.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
    return r ? (JSON.parse(r.value) as T) : undefined;
  }

  setSetting(key: string, value: unknown) {
    this.run(
      `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      key,
      JSON.stringify(value),
    );
  }

  deleteSetting(key: string) {
    this.run('DELETE FROM settings WHERE key = ?', key);
  }

  close() {
    this.raw.close();
  }
}

const MIGRATIONS: string[] = [
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE users (
     id TEXT PRIMARY KEY,
     username TEXT NOT NULL UNIQUE,
     email TEXT,
     name TEXT NOT NULL DEFAULT '',
     avatar_url TEXT,
     avatar_custom INTEGER NOT NULL DEFAULT 0,
     role TEXT NOT NULL DEFAULT 'user',
     password_hash TEXT,
     skjold_sub TEXT UNIQUE,
     quota_bytes INTEGER,
     disabled INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL
   );
   CREATE UNIQUE INDEX users_email ON users (lower(email)) WHERE email IS NOT NULL;
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     device_name TEXT,
     skjold INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     last_seen_at INTEGER NOT NULL
   );
   CREATE TABLE app_passwords (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     hash TEXT NOT NULL UNIQUE,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER
   );
   CREATE TABLE files (
     id TEXT PRIMARY KEY,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     parent_id TEXT REFERENCES files(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     path TEXT NOT NULL,
     type TEXT NOT NULL,
     size INTEGER NOT NULL DEFAULT 0,
     mime TEXT,
     mtime INTEGER NOT NULL,
     etag TEXT NOT NULL,
     starred INTEGER NOT NULL DEFAULT 0,
     trashed_at INTEGER,
     trash_root TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE UNIQUE INDEX files_path ON files (owner_id, path) WHERE trashed_at IS NULL;
   CREATE INDEX files_parent ON files (parent_id);
   CREATE INDEX files_trash ON files (owner_id, trash_root);
   CREATE INDEX files_updated ON files (owner_id, updated_at);
   CREATE TABLE versions (
     id TEXT PRIMARY KEY,
     file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
     size INTEGER NOT NULL,
     etag TEXT NOT NULL,
     mtime INTEGER NOT NULL,
     created_at INTEGER NOT NULL,
     path TEXT NOT NULL
   );
   CREATE INDEX versions_file ON versions (file_id, created_at);
   CREATE TABLE shares (
     id TEXT PRIMARY KEY,
     file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kind TEXT NOT NULL,
     token TEXT UNIQUE,
     user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
     role TEXT NOT NULL DEFAULT 'viewer',
     password_hash TEXT,
     expires_at INTEGER,
     allow_upload INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX shares_file ON shares (file_id);
   CREATE INDEX shares_user ON shares (user_id);
   CREATE TABLE changes (
     seq INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id TEXT NOT NULL,
     file_id TEXT,
     path TEXT NOT NULL,
     op TEXT NOT NULL,
     from_path TEXT,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX changes_user ON changes (user_id, seq);
   CREATE TABLE uploads (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     owner_id TEXT NOT NULL,
     path TEXT NOT NULL,
     size INTEGER NOT NULL,
     mtime INTEGER,
     offset INTEGER NOT NULL DEFAULT 0,
     if_match TEXT,
     conflict TEXT,
     device TEXT,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE oidc_states (
     state TEXT PRIMARY KEY,
     code_verifier TEXT NOT NULL,
     nonce TEXT NOT NULL,
     redirect_uri TEXT NOT NULL,
     return_to TEXT,
     link_user_id TEXT,
     created_at INTEGER NOT NULL
   );`,
  // v1.2: farge på mapper, etiketter, festede, prosjekter (samlinger av filer fra hvor som helst) og når brukeren sist åpnet en fil.
  `ALTER TABLE files ADD COLUMN color TEXT;
   ALTER TABLE files ADD COLUMN labels TEXT;
   CREATE TABLE projects (
     id TEXT PRIMARY KEY,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     description TEXT NOT NULL DEFAULT '',
     color TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX projects_owner ON projects (owner_id, updated_at);
   CREATE TABLE project_files (
     project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
     added_at INTEGER NOT NULL,
     PRIMARY KEY (project_id, file_id)
   );
   CREATE INDEX project_files_file ON project_files (file_id);
   CREATE TABLE file_opens (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
     opened_at INTEGER NOT NULL,
     PRIMARY KEY (user_id, file_id)
   );
   CREATE INDEX file_opens_user ON file_opens (user_id, opened_at);
   CREATE INDEX changes_file ON changes (file_id, seq);
   CREATE TABLE pins (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
     pinned_at INTEGER NOT NULL,
     PRIMARY KEY (user_id, file_id)
   );`,
  // «Godkjenn innlogging»: refresh_token fra Skjold Cloud (kryptert) per økt. Forsvinner med økten.
  `CREATE TABLE skjold_godkjenn (
     token_hash TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
     rt TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   );`,
  // Eksterne disker (Skjold Drive Lager): en mappe på en annen maskin (f.eks. TrueNAS hos et medlem) som vises i
  // brukerens Drive. Filene blir der de er. token_hash: Lagers nøkkel (sha256). backup: med i Skjold Backup.
  `CREATE TABLE disks (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     token_hash TEXT NOT NULL UNIQUE,
     host TEXT,
     version TEXT,
     read_only INTEGER NOT NULL DEFAULT 0,
     total_bytes INTEGER,
     free_bytes INTEGER,
     backup INTEGER NOT NULL DEFAULT 0,
     backup_at INTEGER,
     created_at INTEGER NOT NULL,
     last_seen_at INTEGER
   );
   CREATE INDEX disks_user ON disks (user_id);
   CREATE TABLE disk_codes (
     code_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     expires_at INTEGER NOT NULL
   );`,
  // «Glemt passordet?»: engangsnøkler for nytt passord (bare sha256 lagres, 30 minutter, én gang). Se glemt.ts.
  `CREATE TABLE password_resets (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL,
     used_at INTEGER,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX password_resets_user ON password_resets (user_id);`,
  // Import fra nettverksdeling (SMB): lagrede delinger. Passordet er kryptert (AES-256-GCM, se smb/krypt.ts) og
  // sendes aldri tilbake til nettleseren. utvalg: JSON-liste med stier i delingen. mal_id: mappa i Drive.
  `CREATE TABLE smb_delinger (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     navn TEXT NOT NULL,
     adresse TEXT NOT NULL,
     brukernavn TEXT NOT NULL DEFAULT '',
     domene TEXT NOT NULL DEFAULT '',
     passord TEXT,
     mal_id TEXT,
     utvalg TEXT NOT NULL DEFAULT '["/"]',
     erstatt INTEGER NOT NULL DEFAULT 0,
     sist_importert INTEGER,
     sist_status TEXT,
     sist_melding TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX smb_delinger_user ON smb_delinger (user_id);`,
  // Påloggede enheter: en kort offentlig id (pub_id) som vises i stedet for tokenet, nettleseren (user_agent),
  // en maskert IP (192.168.1.x) og hvordan brukeren logget inn (passord, passkey, skjold, kode, oppsett).
  // Egne passkeyer for Drive (WebAuthn, discoverable). Utfordringene er engangs og bundet til økten eller nettleseren.
  `ALTER TABLE sessions ADD COLUMN pub_id TEXT;
   ALTER TABLE sessions ADD COLUMN user_agent TEXT;
   ALTER TABLE sessions ADD COLUMN ip TEXT;
   ALTER TABLE sessions ADD COLUMN method TEXT;
   UPDATE sessions SET pub_id = lower(hex(randomblob(8))),
     method = CASE WHEN skjold = 1 THEN 'skjold' WHEN device_name = 'oppsett' THEN 'oppsett' ELSE 'passord' END;
   CREATE UNIQUE INDEX sessions_pub ON sessions (pub_id);
   CREATE INDEX sessions_user ON sessions (user_id);
   CREATE TABLE passkeys (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     public_key BLOB NOT NULL,
     counter INTEGER NOT NULL DEFAULT 0,
     transports TEXT NOT NULL DEFAULT '[]',
     device_type TEXT,
     backed_up INTEGER NOT NULL DEFAULT 0,
     aaguid TEXT,
     rp_id TEXT NOT NULL,
     name TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     last_used_at INTEGER
   );
   CREATE INDEX passkeys_user ON passkeys (user_id);
   CREATE TABLE webauthn_challenges (
     id TEXT PRIMARY KEY,
     kind TEXT NOT NULL,
     user_id TEXT,
     binding TEXT NOT NULL,
     challenge TEXT NOT NULL,
     rp_id TEXT NOT NULL,
     origin TEXT NOT NULL,
     expires_at INTEGER NOT NULL
   );`,
  // Felles mapper per bolig (husstand): administratoren lager en bolig med medlemmer. Mappa /Bolig/<navn> ligger hos
  // eieren og deles automatisk (redaktør) med alle medlemmene. shares.bolig_id: delingen styres av boligen. Se bolig.ts.
  `CREATE TABLE boliger (
     id TEXT PRIMARY KEY,
     navn TEXT NOT NULL,
     eier_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     mappe_id TEXT REFERENCES files(id) ON DELETE SET NULL,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE UNIQUE INDEX boliger_navn ON boliger (lower(navn));
   CREATE TABLE bolig_medlemmer (
     bolig_id TEXT NOT NULL REFERENCES boliger(id) ON DELETE CASCADE,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     added_at INTEGER NOT NULL,
     PRIMARY KEY (bolig_id, user_id)
   );
   CREATE INDEX bolig_medlemmer_user ON bolig_medlemmer (user_id);
   ALTER TABLE shares ADD COLUMN bolig_id TEXT;`,
  // Felles utlogging fra Skjold Cloud: økter fra «Logg inn med Skjold» husker Skjold-økten (sid i id_token).
  `ALTER TABLE sessions ADD COLUMN skjold_sid TEXT;
   CREATE INDEX sessions_skjold_sid ON sessions (skjold_sid);`,
  // Login-CSRF: «Logg inn med Skjold» er bundet til nettleseren som startet den (sha256 av en informasjonskapsel).
  `ALTER TABLE oidc_states ADD COLUMN bind TEXT;`,
  // Opplasting via delelenke: hvor mye som er lastet opp gjennom lenken (grensen LENKE_OPPLASTING_GB).
  `ALTER TABLE shares ADD COLUMN uploaded_bytes INTEGER NOT NULL DEFAULT 0;`,
  // Tofaktor med kode (TOTP): hemmeligheten, en ventende hemmelighet under oppsettet, siste brukte tidssteg (mot
  // gjenbruk) og reservekodene (JSON-liste med sha256). Vises aldri i API-svar.
  `ALTER TABLE users ADD COLUMN totp_secret TEXT;
   ALTER TABLE users ADD COLUMN totp_pending TEXT;
   ALTER TABLE users ADD COLUMN totp_last INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE users ADD COLUMN totp_recovery TEXT;`,
  // Deling med e-post til gjester uten konto (gjest.ts, docs/epost.md): invitasjonen, gjesteøktene (sha256 av nøkkelen i
  // informasjonskapselen) og loggen. shares.invitasjon_id: delelenken hører til en invitasjon og krever gjesteøkt.
  `CREATE TABLE invitasjoner (
     id TEXT PRIMARY KEY,
     share_id TEXT,
     file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     email TEXT NOT NULL,
     role TEXT NOT NULL,
     melding TEXT,
     navn TEXT,
     expires_at INTEGER NOT NULL,
     created_at INTEGER NOT NULL,
     sendt_at INTEGER,
     sendt_antall INTEGER NOT NULL DEFAULT 0,
     apnet_at INTEGER,
     sist_sett INTEGER,
     fjernet_at INTEGER
   );
   CREATE INDEX invitasjoner_fil ON invitasjoner (file_id, owner_id);
   CREATE TABLE gjest_okter (
     key_hash TEXT NOT NULL,
     invitasjon_id TEXT NOT NULL REFERENCES invitasjoner(id) ON DELETE CASCADE,
     navn TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     sist_sett INTEGER NOT NULL,
     PRIMARY KEY (key_hash, invitasjon_id)
   );
   CREATE TABLE invitasjon_logg (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     invitasjon_id TEXT NOT NULL REFERENCES invitasjoner(id) ON DELETE CASCADE,
     at INTEGER NOT NULL,
     hva TEXT NOT NULL,
     ip TEXT
   );
   CREATE INDEX invitasjon_logg_inv ON invitasjon_logg (invitasjon_id, at);
   ALTER TABLE shares ADD COLUMN invitasjon_id TEXT;`,
  // Låste mapper (laast/): mappenøkkelen pakket med passordet (scrypt) og med gjenopprettingsnøkkelen (HKDF), aldri i
  // klartekst. feil/sperret_til: feil passord på rad og ventetiden. files.laas_id: den låste mappa raden hører til
  // (også i papirkurven). files.laas_nokkel: filnøkkelen pakket med mappenøkkelen (null = fila er ikke kryptert).
  // laast_logg: hendelser (låst opp, feil passord, nytt passord …), uten passord.
  `CREATE TABLE laaste_mapper (
     id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kdf TEXT NOT NULL,
     salt TEXT NOT NULL,
     pakket_passord TEXT NOT NULL,
     gjen_salt TEXT NOT NULL,
     pakket_gjen TEXT NOT NULL,
     feil INTEGER NOT NULL DEFAULT 0,
     sperret_til INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX laaste_mapper_eier ON laaste_mapper (owner_id);
   ALTER TABLE files ADD COLUMN laas_id TEXT;
   ALTER TABLE files ADD COLUMN laas_nokkel TEXT;
   CREATE TABLE laast_logg (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     laas_id TEXT NOT NULL,
     owner_id TEXT NOT NULL,
     at INTEGER NOT NULL,
     hva TEXT NOT NULL,
     ip TEXT,
     enhet TEXT
   );
   CREATE INDEX laast_logg_laas ON laast_logg (laas_id, id);`,
];

function migrate(db: Db) {
  db.raw.exec('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
  const row = db.get<{ v: number }>('SELECT v FROM schema_version');
  let v = row?.v ?? 0;
  if (!row) db.run('INSERT INTO schema_version (v) VALUES (0)');
  while (v < MIGRATIONS.length) {
    db.tx(() => {
      db.raw.exec(MIGRATIONS[v]);
      db.run('UPDATE schema_version SET v = ?', v + 1);
    });
    v++;
  }
}
