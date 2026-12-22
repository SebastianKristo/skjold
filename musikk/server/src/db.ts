import type { StoredLyrics } from './lyrics.js';

export interface PodcastSub { feedUrl: string; title: string; author: string | null; image: string | null; addedAt: string }
export interface AdSegment { id: number; startSec: number; endSec: number; kind: 'reklame' | 'intro' | 'outro'; origin: 'auto' | 'user' }
export interface EpisodeProgress { positionSec: number; durationSec?: number; completed: boolean; updatedAt: string }
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import type { SourceConfig, SourceKind } from './types.js';

export interface PlayRow {
  user_id: number;
  track_id: string;
  source_id: string;
  title: string;
  artist: string;
  album: string | null;
  album_id: string | null;
  cover_id: string | null;
  genre: string | null;
  duration_ms: number | null;
  played_ms: number;
  played_at: string;
  /** Utgivelsesåret (fra kilden), til musikkalderen i Recap. */
  year?: number | null;
}

export interface YubalJobRow {
  id: string;
  user_id: number;
  url: string;
  title: string | null;
  artist: string | null;
  kind: string | null;
  created_at: string;
}

export type Role = 'admin' | 'user';

export interface UserRow {
  id: number;
  username: string;
  display_name: string | null;
  password_hash: string;
  role: Role;
  token_version: number;
  created_at: string;
  totp_secret: string | null;
  totp_pending: string | null;
  totp_last: number;
  totp_recovery: string | null;
  avatar: string | null;
  /** Kontoen i Skjold Cloud («Logg inn med Skjold»), hvis brukeren er koblet til en. */
  skjold_sub: string | null;
  /** E-post. Brukes til å koble en Skjold-konto til en bruker som finnes fra før. */
  email: string | null;
  /** Profilbildet fra Skjold (offentlig adresse med ?v=<versjon>). */
  skjold_picture: string | null;
  /** Når profilbildet fra Skjold sist ble endret (ms). Et eget bilde lastet opp senere vinner. */
  skjold_picture_at: number;
}

export class Db {
  readonly sql: DatabaseSync;

  constructor(dataDir: string | ':memory:') {
    const file = dataDir === ':memory:' ? ':memory:' : join(dataDir, 'klang.db');
    try {
      this.sql = new DatabaseSync(file);
    } catch (err) {
      throw new Error(`Får ikke åpnet databasen ${file}. Sjekk at mappa finnes og at serveren har skrivetilgang. (${(err as Error).message})`);
    }
    this.sql.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS sources (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        username TEXT,
        password TEXT,
        token TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        priority INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS plays (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        track_id TEXT NOT NULL,
        source_id TEXT NOT NULL,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        album TEXT,
        album_id TEXT,
        cover_id TEXT,
        genre TEXT,
        duration_ms INTEGER,
        played_ms INTEGER NOT NULL,
        played_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS plays_at ON plays(played_at);
      CREATE TABLE IF NOT EXISTS yubal_jobs (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        title TEXT,
        artist TEXT,
        kind TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        token_version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS podme_access (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS podcast_subs (
        user_id INTEGER NOT NULL,
        feed_url TEXT NOT NULL,
        title TEXT NOT NULL,
        author TEXT,
        image TEXT,
        added_at TEXT NOT NULL,
        PRIMARY KEY (user_id, feed_url)
      );
      CREATE TABLE IF NOT EXISTS podcast_progress (
        user_id INTEGER NOT NULL,
        guid TEXT NOT NULL,
        feed_url TEXT NOT NULL,
        position_sec REAL NOT NULL,
        duration_sec REAL,
        completed INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, guid)
      );
      CREATE TABLE IF NOT EXISTS ad_segments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guid TEXT NOT NULL,
        feed_url TEXT NOT NULL,
        start_sec REAL NOT NULL,
        end_sec REAL NOT NULL,
        kind TEXT NOT NULL,
        origin TEXT NOT NULL,
        user_id INTEGER,
        hidden INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ad_segments_guid ON ad_segments(guid);
      CREATE TABLE IF NOT EXISTS ad_analysis (
        guid TEXT PRIMARY KEY,
        feed_url TEXT NOT NULL,
        compared INTEGER NOT NULL DEFAULT 0,
        analyzed_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS playlist_sync (
        key TEXT PRIMARY KEY,
        keys_json TEXT NOT NULL,
        sources_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS lyrics (
        key TEXT PRIMARY KEY,
        lyrics_json TEXT,
        fetched_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS favorites (
        user_id INTEGER NOT NULL,
        track_id TEXT NOT NULL,
        track_json TEXT NOT NULL,
        added_at TEXT NOT NULL,
        PRIMARY KEY (user_id, track_id)
      );
      CREATE TABLE IF NOT EXISTS playlist_owners (
        playlist_id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS passkeys (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        public_key TEXT NOT NULL,
        counter INTEGER NOT NULL DEFAULT 0,
        transports TEXT,
        name TEXT,
        created_at TEXT NOT NULL,
        last_used TEXT
      );
      CREATE TABLE IF NOT EXISTS pending_adds (
        playlist_id TEXT NOT NULL,
        url TEXT NOT NULL,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        user_id INTEGER NOT NULL,
        added_at TEXT NOT NULL,
        PRIMARY KEY (playlist_id, url)
      );
      CREATE TABLE IF NOT EXISTS listen_places (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        outputs_json TEXT NOT NULL DEFAULT '[]',
        nets_json TEXT NOT NULL DEFAULT '[]',
        lat REAL,
        lon REAL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS play_places (
        play_id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL,
        output_id TEXT,
        room TEXT,
        net TEXT,
        lat REAL,
        lon REAL
      );
      CREATE INDEX IF NOT EXISTS play_places_user ON play_places(user_id);
      CREATE TABLE IF NOT EXISTS dislikes (
        user_id INTEGER NOT NULL,
        key TEXT NOT NULL,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        added_at TEXT NOT NULL,
        PRIMARY KEY (user_id, key)
      );
    `);
    // Eldre databaser (før flere brukere): legg til user_id. Alt fra før tilhører admin (id 1).
    for (const table of ['plays', 'yubal_jobs']) {
      const cols = this.sql.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      if (!cols.some((c) => c.name === 'user_id')) this.sql.exec(`ALTER TABLE ${table} ADD COLUMN user_id INTEGER NOT NULL DEFAULT 1`);
    }
    this.sql.exec('CREATE INDEX IF NOT EXISTS plays_user ON plays(user_id, played_at)');
    // Utgivelsesår per avspilling (musikkalder i Recap, tiår i anbefalingene). Eldre rader fylles inn
    // fra albumet i kilden; svarene huskes i album_years så samme album bare slås opp én gang.
    const pcols = (this.sql.prepare('PRAGMA table_info(plays)').all() as { name: string }[]).map((c) => c.name);
    if (!pcols.includes('year')) this.sql.exec('ALTER TABLE plays ADD COLUMN year INTEGER');
    this.sql.exec('CREATE TABLE IF NOT EXISTS album_years (album_id TEXT PRIMARY KEY, year INTEGER, checked_at TEXT NOT NULL)');
    // Podme: om fremdriften er sendt til Podme (0 = venter, prøves igjen ved neste synk).
    const ppcols = (this.sql.prepare('PRAGMA table_info(podcast_progress)').all() as { name: string }[]).map((c) => c.name);
    if (!ppcols.includes('remote_synced')) this.sql.exec('ALTER TABLE podcast_progress ADD COLUMN remote_synced INTEGER NOT NULL DEFAULT 1');
    // Tofaktor og profilbilde.
    const ucols = (this.sql.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name);
    for (const [col, def] of [['totp_secret', 'TEXT'], ['totp_pending', 'TEXT'], ['totp_last', 'INTEGER NOT NULL DEFAULT 0'], ['totp_recovery', 'TEXT'], ['avatar', 'TEXT'], ['skjold_sub', 'TEXT'], ['email', 'TEXT'], ['skjold_picture', 'TEXT'], ['skjold_picture_at', 'INTEGER NOT NULL DEFAULT 0']] as const) {
      if (!ucols.includes(col)) this.sql.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
    }
  }

  // ---------- brukere ----------
  listUsers(): UserRow[] {
    return this.sql.prepare('SELECT * FROM users ORDER BY id').all() as unknown as UserRow[];
  }

  getUser(id: number): UserRow | undefined {
    return this.sql.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  }

  getUserByName(username: string): UserRow | undefined {
    return this.sql.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined;
  }

  countAdmins(): number {
    return (this.sql.prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin'").get() as { n: number }).n;
  }

  /** Bruker med denne e-posten (store og små bokstaver er likt). */
  getUserByEmail(email: string): UserRow | undefined {
    const e = email.trim().toLowerCase();
    if (!e) return undefined;
    return this.sql.prepare('SELECT * FROM users WHERE lower(email) = ? ORDER BY id LIMIT 1').get(e) as UserRow | undefined;
  }

  createUser(u: { username: string; displayName?: string; passwordHash: string; role: Role; email?: string }): UserRow {
    const r = this.sql
      .prepare('INSERT INTO users(username, display_name, password_hash, role, created_at, email) VALUES(?, ?, ?, ?, ?, ?)')
      .run(u.username, u.displayName ?? null, u.passwordHash, u.role, new Date().toISOString(), u.email?.trim() || null);
    return this.getUser(Number(r.lastInsertRowid))!;
  }

  updateUser(id: number, patch: { displayName?: string | null; passwordHash?: string; role?: Role; username?: string }): void {
    const cur = this.getUser(id);
    if (!cur) return;
    // Nytt passord eller ny rolle logger ut alle økter for brukeren.
    const bump = patch.passwordHash !== undefined || (patch.role !== undefined && patch.role !== cur.role);
    this.sql
      .prepare('UPDATE users SET username = ?, display_name = ?, password_hash = ?, role = ?, token_version = token_version + ? WHERE id = ?')
      .run(
        patch.username ?? cur.username,
        patch.displayName !== undefined ? patch.displayName : cur.display_name,
        patch.passwordHash ?? cur.password_hash,
        patch.role ?? cur.role,
        bump ? 1 : 0,
        id,
      );
  }

  /** Tofaktor-felter. Slås tofaktor på eller av, logges andre økter ut. */
  setTotp(id: number, patch: { secret?: string | null; pending?: string | null; last?: number; recovery?: string[] | null }, bump = false): void {
    const cur = this.getUser(id);
    if (!cur) return;
    this.sql
      .prepare('UPDATE users SET totp_secret = ?, totp_pending = ?, totp_last = ?, totp_recovery = ?, token_version = token_version + ? WHERE id = ?')
      .run(
        patch.secret !== undefined ? patch.secret : cur.totp_secret,
        patch.pending !== undefined ? patch.pending : cur.totp_pending,
        patch.last ?? cur.totp_last,
        patch.recovery !== undefined ? (patch.recovery ? JSON.stringify(patch.recovery) : null) : cur.totp_recovery,
        bump ? 1 : 0,
        id,
      );
  }

  getUserBySub(sub: string): UserRow | undefined {
    return this.sql.prepare('SELECT * FROM users WHERE skjold_sub = ?').get(sub) as UserRow | undefined;
  }

  /** Kobler brukeren til en Skjold-konto (null fjerner koblingen). Én konto hører til én bruker. */
  setUserSub(id: number, sub: string | null): void {
    if (sub) this.sql.prepare('UPDATE users SET skjold_sub = NULL WHERE skjold_sub = ? AND id != ?').run(sub, id);
    this.sql.prepare('UPDATE users SET skjold_sub = ? WHERE id = ?').run(sub, id);
  }

  setEmail(id: number, email: string | null): void {
    this.sql.prepare('UPDATE users SET email = ? WHERE id = ?').run(email?.trim() || null, id);
  }

  /**
   * Navn, e-post og bilde fra Skjold. Bildet får nytt tidspunkt bare når adressen endres (ny versjon),
   * så et eget bilde lastet opp etter det vinner til Skjold-bildet byttes.
   */
  setSkjoldProfile(id: number, p: { name?: string; email?: string; picture?: string | null }, now = Date.now()): void {
    const cur = this.getUser(id);
    if (!cur) return;
    const name = p.name?.trim() || cur.display_name;
    const email = p.email?.trim() || cur.email;
    const picture = p.picture === undefined ? cur.skjold_picture : p.picture || null;
    const at = picture !== cur.skjold_picture ? (picture ? now : 0) : cur.skjold_picture_at;
    this.sql.prepare('UPDATE users SET display_name = ?, email = ?, skjold_picture = ?, skjold_picture_at = ? WHERE id = ?').run(name, email, picture, at, id);
  }

  setAvatar(id: number, avatar: string | null): void {
    this.sql.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(avatar, id);
  }

  deleteUser(id: number): void {
    this.sql.prepare('DELETE FROM users WHERE id = ?').run(id);
    this.sql.prepare('DELETE FROM favorites WHERE user_id = ?').run(id);
    this.sql.prepare('DELETE FROM plays WHERE user_id = ?').run(id);
    this.sql.prepare('DELETE FROM play_places WHERE user_id = ?').run(id);
    this.sql.prepare('DELETE FROM listen_places WHERE user_id = ?').run(id);
  }

  // ---------- favoritter (per bruker) ----------
  favoriteIds(userId: number): Set<string> {
    const rows = this.sql.prepare('SELECT track_id FROM favorites WHERE user_id = ?').all(userId) as { track_id: string }[];
    return new Set(rows.map((r) => r.track_id));
  }

  favorites(userId: number): unknown[] {
    const rows = this.sql.prepare('SELECT track_json FROM favorites WHERE user_id = ? ORDER BY added_at DESC').all(userId) as { track_json: string }[];
    return rows.map((r) => JSON.parse(r.track_json));
  }

  setFavorite(userId: number, trackId: string, track: unknown | null): void {
    if (track) {
      this.sql
        .prepare('INSERT INTO favorites(user_id, track_id, track_json, added_at) VALUES(?, ?, ?, ?) ON CONFLICT(user_id, track_id) DO UPDATE SET track_json = excluded.track_json')
        .run(userId, trackId, JSON.stringify(track), new Date().toISOString());
    } else {
      this.sql.prepare('DELETE FROM favorites WHERE user_id = ? AND track_id = ?').run(userId, trackId);
    }
  }

  // ---------- avspillinger per artist (artistsiden) ----------
  /** Hvor mye du har hørt på en artist, og hvor mange ganger hver sang (nøkkel: tittel i små bokstaver). */
  artistPlays(userId: number, name: string): { plays: number; minutes: number; tracks: Record<string, number> } {
    const where = 'user_id = ? AND instr(lower(artist), lower(?)) > 0 AND played_ms >= 30000';
    const tot = this.sql.prepare(`SELECT COUNT(*) n, SUM(played_ms) ms FROM plays WHERE ${where}`).get(userId, name) as { n: number; ms: number | null };
    const rows = this.sql.prepare(`SELECT lower(title) t, COUNT(*) n FROM plays WHERE ${where} GROUP BY lower(title)`).all(userId, name) as { t: string; n: number }[];
    return { plays: tot.n, minutes: Math.round((tot.ms ?? 0) / 60000), tracks: Object.fromEntries(rows.map((r) => [r.t, r.n])) };
  }

  // ---------- podkaster ----------
  hasPodmeAccess(userId: number): boolean {
    return Boolean(this.sql.prepare('SELECT 1 FROM podme_access WHERE user_id = ?').get(userId));
  }

  setPodmeAccess(userId: number, enabled: boolean): void {
    this.sql.prepare(enabled ? 'INSERT OR IGNORE INTO podme_access(user_id) VALUES(?)' : 'DELETE FROM podme_access WHERE user_id = ?').run(userId);
  }

  clearPodmeAccess(): void {
    this.sql.exec('DELETE FROM podme_access');
  }

  podcastSubs(userId: number): PodcastSub[] {
    return this.sql.prepare('SELECT feed_url AS feedUrl, title, author, image, added_at AS addedAt FROM podcast_subs WHERE user_id = ? ORDER BY added_at DESC').all(userId) as unknown as PodcastSub[];
  }

  subscribePodcast(userId: number, s: { feedUrl: string; title: string; author?: string; image?: string }): void {
    this.sql
      .prepare('INSERT INTO podcast_subs(user_id, feed_url, title, author, image, added_at) VALUES(?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, feed_url) DO UPDATE SET title = excluded.title, author = excluded.author, image = excluded.image')
      .run(userId, s.feedUrl, s.title, s.author ?? null, s.image ?? null, new Date().toISOString());
  }

  unsubscribePodcast(userId: number, feedUrl: string): void {
    this.sql.prepare('DELETE FROM podcast_subs WHERE user_id = ? AND feed_url = ?').run(userId, feedUrl);
  }

  podcastProgress(userId: number, feedUrl?: string): Record<string, EpisodeProgress> {
    const rows = (feedUrl
      ? this.sql.prepare('SELECT guid, position_sec, duration_sec, completed, updated_at FROM podcast_progress WHERE user_id = ? AND feed_url = ?').all(userId, feedUrl)
      : this.sql.prepare('SELECT guid, position_sec, duration_sec, completed, updated_at FROM podcast_progress WHERE user_id = ?').all(userId)) as {
      guid: string; position_sec: number; duration_sec: number | null; completed: number; updated_at: string;
    }[];
    return Object.fromEntries(rows.map((r) => [r.guid, { positionSec: r.position_sec, durationSec: r.duration_sec ?? undefined, completed: Boolean(r.completed), updatedAt: r.updated_at }]));
  }

  // ---------- reklame og jingler i podkaster ----------
  /** Bitene appen skal tilby å hoppe over (skjulte = merket «ikke reklame»). */
  adSegments(guid: string): AdSegment[] {
    return (this.sql.prepare('SELECT id, start_sec, end_sec, kind, origin FROM ad_segments WHERE guid = ? AND hidden = 0 ORDER BY start_sec').all(guid) as {
      id: number; start_sec: number; end_sec: number; kind: string; origin: string;
    }[]).map((r) => ({ id: r.id, startSec: r.start_sec, endSec: r.end_sec, kind: r.kind as AdSegment['kind'], origin: r.origin as AdSegment['origin'] }));
  }

  addAdSegment(p: { guid: string; feedUrl: string; startSec: number; endSec: number; kind: AdSegment['kind']; userId: number }): number {
    const r = this.sql.prepare('INSERT INTO ad_segments(guid, feed_url, start_sec, end_sec, kind, origin, user_id, created_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
      .run(p.guid, p.feedUrl, p.startSec, p.endSec, p.kind, 'user', p.userId, new Date().toISOString());
    return Number(r.lastInsertRowid);
  }

  /** «Ikke reklame»: egne markeringer slettes, automatiske skjules (så de ikke kommer tilbake ved neste analyse). */
  hideAdSegment(id: number): boolean {
    const row = this.sql.prepare('SELECT origin FROM ad_segments WHERE id = ?').get(id) as { origin: string } | undefined;
    if (!row) return false;
    if (row.origin === 'user') this.sql.prepare('DELETE FROM ad_segments WHERE id = ?').run(id);
    else this.sql.prepare('UPDATE ad_segments SET hidden = 1 WHERE id = ?').run(id);
    return true;
  }

  /** Erstatt de automatiske bitene for en episode. Biter som overlapper en skjult («ikke reklame») tas ikke med. */
  setAutoAdSegments(guid: string, feedUrl: string, list: { startSec: number; endSec: number; kind: AdSegment['kind'] }[], compared: number): void {
    const hidden = this.sql.prepare("SELECT start_sec, end_sec FROM ad_segments WHERE guid = ? AND origin = 'auto' AND hidden = 1").all(guid) as { start_sec: number; end_sec: number }[];
    const overlaps = (a: { startSec: number; endSec: number }) => hidden.some((h) => Math.min(a.endSec, h.end_sec) - Math.max(a.startSec, h.start_sec) > 2);
    const now = new Date().toISOString();
    this.sql.prepare("DELETE FROM ad_segments WHERE guid = ? AND origin = 'auto' AND hidden = 0").run(guid);
    const ins = this.sql.prepare("INSERT INTO ad_segments(guid, feed_url, start_sec, end_sec, kind, origin, created_at) VALUES(?, ?, ?, ?, ?, 'auto', ?)");
    for (const a of list) if (!overlaps(a)) ins.run(guid, feedUrl, a.startSec, a.endSec, a.kind, now);
    this.sql.prepare('INSERT INTO ad_analysis(guid, feed_url, compared, analyzed_at) VALUES(?, ?, ?, ?) ON CONFLICT(guid) DO UPDATE SET compared = excluded.compared, analyzed_at = excluded.analyzed_at')
      .run(guid, feedUrl, compared, now);
  }

  adAnalysis(guid: string): { compared: number; analyzedAt: string } | null {
    const r = this.sql.prepare('SELECT compared, analyzed_at FROM ad_analysis WHERE guid = ?').get(guid) as { compared: number; analyzed_at: string } | undefined;
    return r ? { compared: r.compared, analyzedAt: r.analyzed_at } : null;
  }

  /**
   * Lagre fremdriften fra appen. `synced: false` betyr at den også skal sendes til Podme (markeres som sendt
   * med markPodcastProgressSynced når det har gått bra). Gir tidspunktet som ble lagret.
   */
  savePodcastProgress(userId: number, p: { guid: string; feedUrl: string; positionSec: number; durationSec?: number; completed?: boolean; synced?: boolean }): string {
    const completed = p.completed ?? Boolean(p.durationSec && p.positionSec >= p.durationSec - 60);
    const now = new Date().toISOString();
    this.sql
      .prepare(`INSERT INTO podcast_progress(user_id, guid, feed_url, position_sec, duration_sec, completed, updated_at, remote_synced) VALUES(?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, guid) DO UPDATE SET position_sec = excluded.position_sec, duration_sec = COALESCE(excluded.duration_sec, duration_sec), completed = excluded.completed, updated_at = excluded.updated_at, remote_synced = excluded.remote_synced`)
      .run(userId, p.guid, p.feedUrl, p.positionSec, p.durationSec ?? null, completed ? 1 : 0, now, p.synced === false ? 0 : 1);
    return now;
  }

  /**
   * Fremdrift fra en annen tjeneste (Podme). Lagres bare når den er nyere enn det vi har, og med tidspunktet
   * fra tjenesten, så nyere lytting her ikke overskrives. Gir true når noe ble endret.
   */
  importPodcastProgress(userId: number, guid: string, feedUrl: string, p: EpisodeProgress): boolean {
    const r = this.sql
      .prepare(`INSERT INTO podcast_progress(user_id, guid, feed_url, position_sec, duration_sec, completed, updated_at, remote_synced) VALUES(?, ?, ?, ?, ?, ?, ?, 1)
        ON CONFLICT(user_id, guid) DO UPDATE SET position_sec = excluded.position_sec, duration_sec = COALESCE(excluded.duration_sec, duration_sec), completed = excluded.completed, updated_at = excluded.updated_at, remote_synced = 1
        WHERE excluded.updated_at > podcast_progress.updated_at`)
      .run(userId, guid, feedUrl, p.positionSec, p.durationSec ?? null, p.completed ? 1 : 0, p.updatedAt);
    return Number(r.changes) > 0;
  }

  /** Fremdrift som ikke er sendt til tjenesten ennå (eldste først). */
  unsyncedPodcastProgress(userId: number, feedPrefix: string, limit = 20): ({ guid: string; feedUrl: string } & EpisodeProgress)[] {
    const rows = this.sql
      .prepare("SELECT guid, feed_url, position_sec, duration_sec, completed, updated_at FROM podcast_progress WHERE user_id = ? AND remote_synced = 0 AND substr(feed_url, 1, ?) = ? ORDER BY updated_at LIMIT ?")
      .all(userId, feedPrefix.length, feedPrefix, limit) as { guid: string; feed_url: string; position_sec: number; duration_sec: number | null; completed: number; updated_at: string }[];
    return rows.map((r) => ({ guid: r.guid, feedUrl: r.feed_url, positionSec: r.position_sec, durationSec: r.duration_sec ?? undefined, completed: Boolean(r.completed), updatedAt: r.updated_at }));
  }

  /** Sendt til tjenesten. Bare hvis det ikke er lagret noe nyere i mellomtiden. */
  markPodcastProgressSynced(userId: number, guid: string, updatedAt: string): void {
    this.sql.prepare('UPDATE podcast_progress SET remote_synced = 1 WHERE user_id = ? AND guid = ? AND updated_at = ?').run(userId, guid, updatedAt);
  }

  // ---------- synkroniserte spillelister ----------
  /** Forrige synk: hele lista, og hvilke sanger hver tjeneste hadde etterpå. */
  getPlaylistSync(key: string): { keys: string[]; perSource: Record<string, string[]> } | null {
    const r = this.sql.prepare('SELECT keys_json, sources_json FROM playlist_sync WHERE key = ?').get(key) as { keys_json: string; sources_json: string } | undefined;
    return r ? { keys: JSON.parse(r.keys_json), perSource: JSON.parse(r.sources_json) } : null;
  }

  savePlaylistSync(key: string, keys: string[], perSource: Record<string, string[]>): void {
    this.sql
      .prepare('INSERT INTO playlist_sync(key, keys_json, sources_json, updated_at) VALUES(?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET keys_json = excluded.keys_json, sources_json = excluded.sources_json, updated_at = excluded.updated_at')
      .run(key, JSON.stringify(keys), JSON.stringify(perSource), new Date().toISOString());
  }

  // ---------- sangtekster (lagret fra LRCLIB/kildene; null = fant ingen) ----------
  getLyrics(key: string): { lyrics: StoredLyrics | null; fetchedAt: number } | undefined {
    const row = this.sql.prepare('SELECT lyrics_json, fetched_at FROM lyrics WHERE key = ?').get(key) as { lyrics_json: string | null; fetched_at: number } | undefined;
    if (!row) return undefined;
    return { lyrics: row.lyrics_json ? (JSON.parse(row.lyrics_json) as StoredLyrics) : null, fetchedAt: row.fetched_at };
  }

  saveLyrics(key: string, lyrics: StoredLyrics | null): void {
    this.sql
      .prepare('INSERT INTO lyrics(key, lyrics_json, fetched_at) VALUES(?, ?, ?) ON CONFLICT(key) DO UPDATE SET lyrics_json = excluded.lyrics_json, fetched_at = excluded.fetched_at')
      .run(key, lyrics ? JSON.stringify(lyrics) : null, Date.now());
  }

  lyricsStats(): { total: number; found: number; synced: number } {
    const r = this.sql.prepare(
      "SELECT COUNT(*) AS total, COUNT(lyrics_json) AS found, SUM(CASE WHEN lyrics_json LIKE '{\"synced\":true%' THEN 1 ELSE 0 END) AS synced FROM lyrics",
    ).get() as { total: number; found: number; synced: number | null };
    return { total: r.total, found: r.found, synced: r.synced ?? 0 };
  }

  // ---------- innstillinger ----------
  getSetting(key: string): string | undefined {
    const row = this.sql.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value;
  }

  setSetting(key: string, value: string): void {
    this.sql.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  /** «Ikke interessert»: sanger brukeren ikke vil se i forslag, mikser og Nytt. */
  // ---------- passkeys ----------
  passkeys(userId: number) {
    return this.sql.prepare('SELECT id, name, created_at, last_used FROM passkeys WHERE user_id = ? ORDER BY created_at').all(userId) as { id: string; name: string | null; created_at: string; last_used: string | null }[];
  }

  passkey(id: string) {
    return this.sql.prepare('SELECT * FROM passkeys WHERE id = ?').get(id) as { id: string; user_id: number; public_key: string; counter: number; transports: string | null } | undefined;
  }

  addPasskey(p: { id: string; userId: number; publicKey: string; counter: number; transports?: string[]; name?: string }) {
    this.sql.prepare('INSERT OR REPLACE INTO passkeys(id, user_id, public_key, counter, transports, name, created_at) VALUES(?, ?, ?, ?, ?, ?, ?)')
      .run(p.id, p.userId, p.publicKey, p.counter, JSON.stringify(p.transports ?? []), p.name ?? null, new Date().toISOString());
  }

  usePasskey(id: string, counter: number) {
    this.sql.prepare('UPDATE passkeys SET counter = ?, last_used = ? WHERE id = ?').run(counter, new Date().toISOString(), id);
  }

  removePasskey(userId: number, id: string) {
    this.sql.prepare('DELETE FROM passkeys WHERE user_id = ? AND id = ?').run(userId, id);
  }

  /** Sanger fra YouTube Music som skal inn i en spilleliste når Yubal har lastet dem ned. */
  pendingAdds() {
    return this.sql.prepare('SELECT playlist_id, url, title, artist, user_id, added_at FROM pending_adds ORDER BY added_at').all() as { playlist_id: string; url: string; title: string; artist: string; user_id: number; added_at: string }[];
  }

  addPending(p: { playlistId: string; url: string; title: string; artist: string; userId: number }) {
    this.sql
      .prepare('INSERT OR REPLACE INTO pending_adds(playlist_id, url, title, artist, user_id, added_at) VALUES(?, ?, ?, ?, ?, ?)')
      .run(p.playlistId, p.url, p.title, p.artist, p.userId, new Date().toISOString());
  }

  removePending(playlistId: string, url: string) {
    this.sql.prepare('DELETE FROM pending_adds WHERE playlist_id = ? AND url = ?').run(playlistId, url);
  }

  dislikes(userId: number) {
    return this.sql.prepare('SELECT key, title, artist, added_at FROM dislikes WHERE user_id = ? ORDER BY added_at DESC').all(userId) as { key: string; title: string; artist: string; added_at: string }[];
  }
  /** Hvem som eier spillelistene (laget i appen). Lister uten eier (fra før, eller laget i Navidrome) hører til admin. */
  playlistOwners(): Map<string, number> {
    const rows = this.sql.prepare('SELECT playlist_id, user_id FROM playlist_owners').all() as { playlist_id: string; user_id: number }[];
    return new Map(rows.map((r) => [r.playlist_id, r.user_id]));
  }
  forgetPlaylist(playlistId: string) {
    this.sql.prepare('DELETE FROM pending_adds WHERE playlist_id = ?').run(playlistId);
    this.sql.prepare('DELETE FROM playlist_owners WHERE playlist_id = ?').run(playlistId);
  }

  setPlaylistOwner(playlistId: string, userId: number) {
    this.sql.prepare('INSERT OR REPLACE INTO playlist_owners(playlist_id, user_id) VALUES(?, ?)').run(playlistId, userId);
  }

  setDislike(userId: number, key: string, title: string, artist: string, on: boolean) {
    if (on) this.sql.prepare('INSERT OR REPLACE INTO dislikes(user_id, key, title, artist, added_at) VALUES(?, ?, ?, ?, ?)').run(userId, key, title, artist, new Date().toISOString());
    else this.sql.prepare('DELETE FROM dislikes WHERE user_id = ? AND key = ?').run(userId, key);
  }

  /** Hemmeligheten som signerer innloggings-tokenene. Lages første gang. */
  secret(): string {
    let s = this.getSetting('secret');
    if (!s) {
      s = randomBytes(32).toString('hex');
      this.setSetting('secret', s);
    }
    return s;
  }

  // ---------- kilder ----------
  listSources(): SourceConfig[] {
    const rows = this.sql.prepare('SELECT * FROM sources ORDER BY priority DESC, name').all() as Record<string, unknown>[];
    return rows.map(rowToSource);
  }

  getSource(id: string): SourceConfig | undefined {
    const row = this.sql.prepare('SELECT * FROM sources WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? rowToSource(row) : undefined;
  }

  upsertSource(s: SourceConfig): void {
    this.sql
      .prepare(
        `INSERT INTO sources(id, kind, name, url, username, password, token, enabled, priority)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, name=excluded.name, url=excluded.url,
           username=excluded.username, password=excluded.password, token=excluded.token,
           enabled=excluded.enabled, priority=excluded.priority`,
      )
      .run(s.id, s.kind, s.name, s.url, s.username ?? null, s.password ?? null, s.token ?? null, s.enabled ? 1 : 0, s.priority);
  }

  deleteSource(id: string): void {
    this.sql.prepare('DELETE FROM sources WHERE id = ?').run(id);
  }

  // ---------- avspillinger ----------
  /** Lagrer avspillingen og gir id-en tilbake (til stedet i lyttekartet). */
  addPlay(p: PlayRow): number {
    const r = this.sql
      .prepare(
        `INSERT INTO plays(user_id, track_id, source_id, title, artist, album, album_id, cover_id, genre, duration_ms, played_ms, played_at, year)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(p.user_id, p.track_id, p.source_id, p.title, p.artist, p.album, p.album_id, p.cover_id, p.genre, p.duration_ms, p.played_ms, p.played_at, gyldigAar(p.year) ?? this.albumYear(p.album_id));
    return Number(r.lastInsertRowid);
  }

  /** Kjent utgivelsesår for et album (fra album_years), eller null. */
  albumYear(albumId: string | null | undefined): number | null {
    if (!albumId) return null;
    const r = this.sql.prepare('SELECT year FROM album_years WHERE album_id = ?').get(albumId) as { year: number | null } | undefined;
    return r?.year ?? null;
  }

  /** Husk året til et album, og fyll det inn i avspillingene som mangler år. */
  setAlbumYear(albumId: string, year: number | null): void {
    const y = gyldigAar(year);
    this.sql.prepare('INSERT INTO album_years(album_id, year, checked_at) VALUES(?, ?, ?) ON CONFLICT(album_id) DO UPDATE SET year = excluded.year, checked_at = excluded.checked_at').run(albumId, y, new Date().toISOString());
    if (y) this.sql.prepare('UPDATE plays SET year = ? WHERE album_id = ? AND year IS NULL').run(y, albumId);
  }

  /** Album i avspillingene som mangler år og ikke er slått opp ennå (mest spilte først). */
  albumsWithoutYear(limit: number, userId?: number): string[] {
    const rows = this.sql
      .prepare(
        `SELECT p.album_id FROM plays p LEFT JOIN album_years y ON y.album_id = p.album_id
         WHERE p.year IS NULL AND p.album_id IS NOT NULL AND y.album_id IS NULL AND p.source_id NOT IN ('podcast', 'youtube')
         ${userId === undefined ? '' : 'AND p.user_id = ?'}
         GROUP BY p.album_id ORDER BY SUM(p.played_ms) DESC LIMIT ?`,
      )
      .all(...(userId === undefined ? [limit] : [userId, limit])) as { album_id: string }[];
    return rows.map((r) => r.album_id);
  }

  // ---------- Yubal ----------
  /** Lenker som allerede er sendt til Yubal (så appen kan vise «I kø» i stedet for nedlastingsknappen). */
  requestedUrls(): Set<string> {
    return new Set((this.sql.prepare('SELECT url FROM yubal_jobs').all() as { url: string }[]).map((r) => r.url));
  }

  /** Hvem som la jobben i kø (undefined når den ikke er laget fra Skjold Musikk). */
  yubalJobOwner(id: string): number | undefined {
    const r = this.sql.prepare('SELECT user_id FROM yubal_jobs WHERE id = ?').get(id) as { user_id: number } | undefined;
    return r?.user_id;
  }

  /** Jobben slik Skjold Musikk la den i kø (tittel, artist og om det var en sang eller et album). */
  yubalJob(id: string): YubalJobRow | undefined {
    return this.sql.prepare('SELECT id, user_id, url, title, artist, kind, created_at FROM yubal_jobs WHERE id = ?').get(id) as YubalJobRow | undefined;
  }

  addYubalJob(j: YubalJobRow): void {
    this.sql
      .prepare('INSERT OR REPLACE INTO yubal_jobs(id, user_id, url, title, artist, kind, created_at) VALUES(?, ?, ?, ?, ?, ?, ?)')
      .run(j.id, j.user_id, j.url, j.title, j.artist, j.kind, j.created_at);
  }
}

/** Et utgivelsesår som gir mening (ikke 0 eller 9999). */
export function gyldigAar(y: unknown): number | null {
  const n = Number(y);
  return Number.isInteger(n) && n >= 1900 && n <= new Date().getFullYear() + 1 ? n : null;
}

function rowToSource(r: Record<string, unknown>): SourceConfig {
  return {
    id: String(r.id),
    kind: String(r.kind) as SourceKind,
    name: String(r.name),
    url: String(r.url),
    username: (r.username as string | null) ?? undefined,
    password: (r.password as string | null) ?? undefined,
    token: (r.token as string | null) ?? undefined,
    enabled: Number(r.enabled) === 1,
    priority: Number(r.priority),
  };
}
