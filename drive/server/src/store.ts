import { createHash, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { cp, copyFile, lstat, mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform, type Readable } from 'node:stream';
import type { AppConfig } from './config.js';
import type { Db } from './db.js';
import { HttpError } from './http.js';
import { canThumb, mimeFor } from './mime.js';
import type { Buffret, Massevakt } from './slettevern.js';
import type { Laas } from './laast/laas.js';
import { krypterFil } from './laast/krypto.js';

/**
 * Lagringen. Filene ligger som vanlige filer i /filer/<brukernavn>/…, med samme navn og mapper som i appen.
 * Databasen holder metadata (id, etag, stjerne, deling, versjoner) og endringsloggen.
 *
 * Alle endringer for én eier går gjennom `lock(eier)`, så API-et, WebDAV og skanneren ikke tråkker på hverandre.
 */
export interface FileRow {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  path: string;
  type: 'file' | 'folder';
  size: number;
  mime: string | null;
  mtime: number;
  etag: string;
  starred: number;
  trashed_at: number | null;
  trash_root: string | null;
  created_at: number;
  updated_at: number;
  color?: string | null;
  labels?: string | null;
  share_count?: number;
  link_count?: number;
  /** Låste mapper (laast/): mappa raden hører til, og filnøkkelen pakket med mappenøkkelen (null = ikke kryptert). */
  laas_id?: string | null;
  laas_nokkel?: string | null;
}

export interface Entry {
  id: string;
  name: string;
  path: string;
  type: 'file' | 'folder';
  size: number;
  mime: string | null;
  mtime: number;
  etag: string;
  starred: boolean;
  shared: boolean;
  has_thumb: boolean;
  /** Mappa over (null i roten). */
  parent_id: string | null;
  /** Fargen på en mappe (`#rrggbb`), eller null. Alltid null for filer. */
  color: string | null;
  /** Etikettene (LABELS), i fast rekkefølge. */
  labels: string[];
  /** Delt med en lenke (ellers bare med utvalgte personer, «begrenset»). */
  link_shared: boolean;
  created_at: number;
  /** En låst mappe (eget passord, innholdet er kryptert). Se docs/KONTRAKT.md, «Låste mapper». */
  locked: boolean;
  /** Ligger i en låst mappe (filene er kryptert på disken). */
  encrypted: boolean;
  /** Bare for filer som eies av en annen bruker (delt med meg). */
  owner?: { id: string; username: string; name: string; avatar_url: string | null; ring: boolean };
  trashed_at?: number | null;
}

export const ROOT_ID = 'root';

/** Gyldig mappefarge: `#rrggbb` (små bokstaver), eller null for standardfargen. Kaster ved noe annet. */
export function checkColor(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new HttpError(400, 'Fargen må være på formen #rrggbb');
  return v.toLowerCase();
}

/** Dager den eldste versjonen i perioden alltid beholdes (vern mot løsepengevirus, se pruneVersions). */
export const VERN_DAGER = 7;

/** SELECT med antall delinger, så `shared` kan settes uten ekstra spørringer. */
export const SEL = `SELECT f.*, (SELECT count(*) FROM shares s WHERE s.file_id = f.id) AS share_count,
  (SELECT count(*) FROM shares s WHERE s.file_id = f.id AND s.kind = 'link') AS link_count FROM files f`;

/** Etikettene: fem faste farger. Navnene vises i appene. */
export const LABELS = ['rod', 'gronn', 'bla', 'gra', 'gul'] as const;
export type Label = (typeof LABELS)[number];
export const parseLabels = (v: string | null | undefined): Label[] => (v ? LABELS.filter((l) => v.split(',').includes(l)) : []);
/** Gyldige etiketter fra API-et. Kaster ved ukjente. Gir strengen som lagres (null for ingen). */
export function checkLabels(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !(LABELS as readonly string[]).includes(x))) {
    throw new HttpError(400, `Etiketter må være en liste med ${LABELS.join(', ')}`);
  }
  const set = LABELS.filter((l) => v.includes(l));
  return set.length ? set.join(',') : null;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const folderEtag = (mtime: number, size: number) => sha(`${mtime}:${size}`);

/** Filer som operativsystemene lager selv. De lagres, men vises ikke i appene (WebDAV ser dem). */
export const isHidden = (name: string) => name === '.DS_Store' || name.startsWith('._') || name === 'Thumbs.db' || name === 'desktop.ini' || name === '.localized';

/** Et gyldig fil- eller mappenavn. */
export function checkName(name: string): string {
  const n = name.normalize('NFC');
  if (!n || n === '.' || n === '..' || n.includes('/') || n.includes('\\') || n.includes('\0') || n.length > 255) {
    throw new HttpError(400, `Ugyldig navn: «${name}»`);
  }
  return n;
}

/** «Dokumenter//rapport.pdf/» → «/Dokumenter/rapport.pdf». Kaster ved «..» og andre ugyldige navn. */
export function normPath(p: unknown): string {
  if (typeof p !== 'string') throw new HttpError(400, 'path mangler');
  const parts = p.split('/').filter((s) => s !== '' && s !== '.');
  return '/' + parts.map(checkName).join('/');
}

export const parentPath = (p: string) => (p === '/' ? '/' : p.slice(0, p.lastIndexOf('/')) || '/');
export const baseName = (p: string) => p.slice(p.lastIndexOf('/') + 1);
export const joinPath = (dir: string, name: string) => (dir === '/' ? `/${name}` : `${dir}/${name}`);
/** Ligger p i (eller er lik) mappa dir? */
export const within = (p: string, dir: string) => dir === '/' || p === dir || p.startsWith(dir + '/');

export interface CommitOpts {
  size: number;
  etag: string;
  mtime?: number;
  ifMatch?: string;
  ifNoneMatch?: string;
  conflict?: string;
  device?: string;
}

/** Strømmer body til en midlertidig fil og regner ut sha256 og størrelse underveis. */
export async function receive(store: Store, body: Readable, maxBytes = Infinity, overFeil?: () => HttpError): Promise<{ tmp: string; size: number; etag: string }> {
  const tmp = store.tmpFile();
  const hash = createHash('sha256');
  let size = 0;
  let over = false;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length;
      // Over grensen: les resten uten å lagre den, så klienten får svaret (507).
      if (size > maxBytes) over = true;
      if (over) return cb();
      hash.update(chunk);
      cb(null, chunk);
    },
  });
  try {
    await pipeline(body, counter, createWriteStream(tmp));
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
  if (over) {
    await rm(tmp, { force: true });
    throw overFeil?.() ?? new HttpError(507, 'Det er ikke nok lagringsplass igjen');
  }
  return { tmp, size, etag: hash.digest('hex') };
}

export async function hashFile(path: string): Promise<string> {
  const h = createHash('sha256');
  await pipeline(createReadStream(path), h);
  return h.digest('hex');
}

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
}

export function freeFolderName(name: string, taken: (n: string) => boolean): string {
  const stem = name.replace(/ \([1-9]\d*\)$/, '');
  for (let i = 1; ; i++) {
    const suffix = ` (${i})`;
    let prefix = stem.slice(0, 255 - suffix.length);
    while (Buffer.byteLength(prefix + suffix) > 255) prefix = prefix.slice(0, -1);
    prefix = prefix.replace(/[\uD800-\uDBFF]$/, '');
    if (!taken(prefix + suffix)) return prefix + suffix;
  }
}

/** «rapport.pdf» → «rapport (konflikt fra Mac 2026-11-30 14.05).pdf» */
export function conflictName(name: string, device: string | undefined, d = new Date()): string {
  const i = name.lastIndexOf('.');
  const stem = i > 0 ? name.slice(0, i) : name;
  const ext = i > 0 ? name.slice(i) : '';
  const dev = (device || 'en annen enhet').replace(/[/\\\0]/g, '-').slice(0, 40);
  return `${stem} (konflikt fra ${dev} ${stamp(d)})${ext}`;
}

/** «rapport.pdf» → «rapport (2).pdf», til det første ledige navnet. */
export function freeName(name: string, taken: (n: string) => boolean, label?: string): string {
  if (!taken(name)) return name;
  const i = name.lastIndexOf('.');
  const stem = i > 0 ? name.slice(0, i) : name;
  const ext = i > 0 ? name.slice(i) : '';
  if (label && !taken(`${stem} (${label})${ext}`)) return `${stem} (${label})${ext}`;
  for (let n = 2; ; n++) {
    const c = `${stem} (${label ? `${label} ` : ''}${n})${ext}`;
    if (!taken(c)) return c;
  }
}

/** Hendelser som kan bli varsler i Skjold Cloud (events.emit('hendelse', …), se app.ts). */
export type StoreHendelse =
  | { type: 'konflikt'; ownerId: string; navn: string }
  | { type: 'masse'; ownerId: string; antall: number; hva: string }
  | { type: 'kvote'; ownerId: string; brukt: number; grense: number };

export class Store {
  readonly events = new EventEmitter();
  /** Teller slettinger og overskrivinger (slettevern.ts). Settes av app.ts. */
  vakt?: Massevakt;
  /** Låste mapper (laast/). Settes av app.ts. */
  laas?: Laas;
  private locks = new Map<string, Promise<unknown>>();
  private usernames = new Map<string, string>();

  constructor(readonly db: Db, readonly config: AppConfig) {
    this.events.setMaxListeners(0);
  }

  // ---------- mapper på disk ----------
  get skjoldDir() {
    return join(this.config.filesDir, '.skjold');
  }
  tmpFile() {
    return join(this.skjoldDir, 'tmp', randomUUID());
  }
  async init() {
    for (const d of ['tmp', 'versjoner', 'papirkurv', 'opplastinger', 'slettet']) await mkdir(join(this.skjoldDir, d), { recursive: true });
    await mkdir(join(this.config.dataDir, 'cache', 'thumbs'), { recursive: true });
    // Rester fra en opplasting som ble avbrutt da serveren stoppet.
    for (const f of await readdir(join(this.skjoldDir, 'tmp')).catch(() => [] as string[])) await rm(join(this.skjoldDir, 'tmp', f), { force: true, recursive: true });
  }

  username(ownerId: string): string {
    let u = this.usernames.get(ownerId);
    if (!u) {
      u = this.db.get<{ username: string }>('SELECT username FROM users WHERE id = ?', ownerId)?.username;
      if (!u) throw new HttpError(404, 'Eieren finnes ikke');
      this.usernames.set(ownerId, u);
    }
    return u;
  }

  rootDir(ownerId: string) {
    return join(this.config.filesDir, this.username(ownerId));
  }

  /**
   * Full sti på disk for en sti i brukerens tre. normPath har allerede stoppet «..», men vi sjekker likevel at
   * resultatet ligger i brukerens mappe (en sti som ikke er gått gjennom normPath, skal aldri nå resten av disken).
   */
  abs(ownerId: string, path: string) {
    const rot = this.rootDir(ownerId);
    if (path === '/') return rot;
    const deler = path.split('/').filter(Boolean);
    if (deler.some((d) => d === '..' || d === '.' || d.includes('\\') || d.includes('\0'))) throw new HttpError(400, 'Ugyldig sti');
    const full = join(rot, ...deler);
    if (!full.startsWith(rot + sep)) throw new HttpError(400, 'Ugyldig sti');
    return full;
  }

  versionFile(fileId: string, versionId: string) {
    return join(this.skjoldDir, 'versjoner', fileId, versionId);
  }

  trashFile(ownerId: string, id: string) {
    return join(this.skjoldDir, 'papirkurv', this.username(ownerId), id);
  }

  async ensureRoot(ownerId: string) {
    await mkdir(this.rootDir(ownerId), { recursive: true });
    await mkdir(join(this.skjoldDir, 'papirkurv', this.username(ownerId)), { recursive: true });
  }

  /** Kjør fn alene for denne eieren (ingen andre endringer i treet samtidig). */
  lock<T>(ownerId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(ownerId) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(fn);
    const tail = next.catch(() => undefined);
    this.locks.set(ownerId, tail);
    void tail.then(() => {
      if (this.locks.get(ownerId) === tail) this.locks.delete(ownerId);
    });
    return next;
  }

  // ---------- oppslag ----------
  byPath(ownerId: string, path: string): FileRow | undefined {
    return this.db.get<FileRow>(`${SEL} WHERE f.owner_id = ? AND f.path = ? AND f.trashed_at IS NULL`, ownerId, path);
  }

  byId(id: string): FileRow | undefined {
    return this.db.get<FileRow>(`${SEL} WHERE f.id = ?`, id);
  }

  children(ownerId: string, parentId: string | null): FileRow[] {
    return parentId
      ? this.db.all<FileRow>(`${SEL} WHERE f.parent_id = ? AND f.trashed_at IS NULL`, parentId)
      : this.db.all<FileRow>(`${SEL} WHERE f.owner_id = ? AND f.parent_id IS NULL AND f.trashed_at IS NULL`, ownerId);
  }

  /** Alt under en mappe (ikke mappa selv). */
  descendants(ownerId: string, path: string): FileRow[] {
    if (path === '/') return this.db.all<FileRow>(`${SEL} WHERE f.owner_id = ? AND f.trashed_at IS NULL ORDER BY f.path`, ownerId);
    return this.db.all<FileRow>(
      // Intervallet (sti/ ≤ path < sti0, «0» kommer rett etter «/») lar SQLite bruke indeksen på (owner_id, path).
      `${SEL} WHERE f.owner_id = ? AND f.trashed_at IS NULL AND f.path >= ? AND f.path < ? AND substr(f.path, 1, ?) = ? ORDER BY f.path`,
      ownerId, path + '/', path + '0', path.length + 1, path + '/',
    );
  }

  /** Den virtuelle rotmappa (finnes ikke i tabellen). */
  rootRow(ownerId: string): FileRow {
    const t = this.db.get<{ m: number | null }>('SELECT max(updated_at) AS m FROM files WHERE owner_id = ?', ownerId)?.m ?? 0;
    return {
      id: ROOT_ID, owner_id: ownerId, parent_id: null, name: '', path: '/', type: 'folder', size: 0, mime: null, mtime: t,
      etag: folderEtag(t, 0), starred: 0, trashed_at: null, trash_root: null, created_at: 0, updated_at: t, share_count: 0, link_count: 0,
    };
  }

  entry(r: FileRow, viewerId?: string): Entry {
    const e: Entry = {
      id: r.id,
      name: r.name,
      path: r.path,
      type: r.type,
      size: r.size,
      mime: r.mime,
      mtime: r.mtime,
      etag: r.etag,
      starred: Boolean(r.starred),
      shared: Boolean(r.share_count),
      has_thumb: r.type === 'file' && canThumb(r.mime) && !r.laas_nokkel,
      parent_id: r.id === ROOT_ID ? null : r.parent_id,
      color: r.type === 'folder' ? r.color ?? null : null,
      labels: parseLabels(r.labels),
      link_shared: Boolean(r.link_count),
      created_at: r.created_at,
      locked: r.type === 'folder' && Boolean(this.laas?.erLaastMappe(r.id)),
      encrypted: Boolean(r.laas_id),
    };
    if (r.trashed_at) e.trashed_at = r.trashed_at;
    if (viewerId && viewerId !== r.owner_id && r.id !== ROOT_ID) {
      const o = this.db.get<{ id: string; username: string; name: string; avatar_url: string | null; skjold_sub: string | null }>(
        'SELECT id, username, name, avatar_url, skjold_sub FROM users WHERE id = ?', r.owner_id);
      if (o) e.owner = { id: o.id, username: o.username, name: o.name || o.username, avatar_url: o.avatar_url, ring: Boolean(o.skjold_sub) };
    }
    return e;
  }

  // ---------- endringslogg ----------
  change(ownerId: string, op: 'upsert' | 'delete' | 'move', path: string, fileId: string | null, fromPath: string | null = null) {
    this.db.run('INSERT INTO changes (user_id, file_id, path, op, from_path, created_at) VALUES (?, ?, ?, ?, ?, ?)', ownerId, fileId, path, op, fromPath, Date.now());
    this.events.emit('change', ownerId);
    // Ny eller endret fil: miniatyren lages i bakgrunnen (app.ts → thumbs.planlegg).
    if (op === 'upsert' && fileId) this.events.emit('fil-endret', fileId);
  }

  cursor(ownerId: string): number {
    return this.db.get<{ s: number | null }>('SELECT max(seq) AS s FROM changes WHERE user_id = ?', ownerId)?.s ?? 0;
  }

  // ---------- skriving ----------
  private insertRow(r: Omit<FileRow, 'starred' | 'trashed_at' | 'trash_root' | 'created_at' | 'updated_at'> & { created_at?: number }): FileRow {
    const now = Date.now();
    this.db.run(
      `INSERT INTO files (id, owner_id, parent_id, name, path, type, size, mime, mtime, etag, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      r.id, r.owner_id, r.parent_id, r.name, r.path, r.type, r.size, r.mime, r.mtime, r.etag, r.created_at ?? now, now,
    );
    const l = this.laas?.mappeFor(r.owner_id, r.path);
    if (l && l.id !== r.id) this.db.run('UPDATE files SET laas_id = ? WHERE id = ?', l.id, r.id);
    return this.byId(r.id)!;
  }

  /** Sørger for at mappa (og alle over den) finnes, på disk og i databasen. Gir mappas id (null for roten). */
  async ensureFolder(ownerId: string, path: string): Promise<string | null> {
    if (path === '/') {
      await this.ensureRoot(ownerId);
      return null;
    }
    const existing = this.byPath(ownerId, path);
    if (existing) {
      if (existing.type !== 'folder') throw new HttpError(409, `«${existing.name}» er en fil, ikke en mappe`);
      return existing.id;
    }
    const parentId = await this.ensureFolder(ownerId, parentPath(path));
    await mkdir(this.abs(ownerId, path), { recursive: true });
    const now = Date.now();
    const row = this.insertRow({ id: randomUUID(), owner_id: ownerId, parent_id: parentId, name: baseName(path), path, type: 'folder', size: 0, mime: null, mtime: now, etag: folderEtag(now, 0) });
    this.change(ownerId, 'upsert', path, row.id);
    return row.id;
  }

  async mkdir(ownerId: string, path: string, conflict: 'error' | 'rename' = 'error'): Promise<FileRow> {
    return this.lock(ownerId, async () => {
      if (path === '/') throw new HttpError(400, 'Roten finnes allerede');
      const existing = this.byPath(ownerId, path);
      if (existing) {
        if (conflict !== 'rename') throw new HttpError(409, `«${existing.name}» finnes allerede`);
        // Velg og opprett under samme lås. Punktum er en del av mappenavnet.
        const dir = parentPath(path);
        const name = freeFolderName(baseName(path), n => Boolean(this.byPath(ownerId, joinPath(dir, n))));
        path = joinPath(dir, name);
      }
      const id = await this.ensureFolder(ownerId, path);
      return this.byId(id!)!;
    });
  }

  private quotaCheck(ownerId: string, extra: number) {
    const q = this.db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE id = ?', ownerId)?.quota_bytes;
    if (q == null || extra <= 0) return;
    const used = this.db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE owner_id = ? AND type = 'file'`, ownerId)!.n;
    if (used + extra > q) throw new HttpError(507, 'Det er ikke nok lagringsplass igjen');
  }

  /** Lagre en eldre versjon (flytter filen på disk) og rydd etter reglene (antall og dager). */
  private async saveVersion(row: FileRow) {
    if (this.config.versionsKeep <= 0 || row.size === 0) {
      await rm(this.abs(row.owner_id, row.path), { force: true });
      return;
    }
    const vid = randomUUID();
    const dest = this.versionFile(row.id, vid);
    await mkdir(dirname(dest), { recursive: true });
    await rename(this.abs(row.owner_id, row.path), dest);
    this.db.run('INSERT INTO versions (id, file_id, size, etag, mtime, created_at, path) VALUES (?, ?, ?, ?, ?, ?, ?)', vid, row.id, row.size, row.etag, row.mtime, Date.now(), row.path);
    await this.pruneVersions(row.id);
  }

  async pruneVersions(fileId: string) {
    const all = this.db.all<{ id: string; created_at: number }>('SELECT id, created_at FROM versions WHERE file_id = ? ORDER BY created_at DESC, rowid DESC', fileId);
    const cutoff = Date.now() - this.config.versionsDays * 86400_000;
    // Vern mot løsepengevirus: den eldste versjonen fra de siste VERN_DAGER dagene beholdes alltid, også når grensen
    // på antall er nådd. Den har innholdet fra før den første endringen i perioden, så mange overskrivinger på rad
    // (f.eks. kryptering gjennom synk) kan ikke presse ut den siste gode versjonen.
    const vernFra = Date.now() - Math.min(VERN_DAGER, this.config.versionsDays) * 86400_000;
    const vern = all.filter((v) => v.created_at >= vernFra).at(-1)?.id;
    for (const [i, v] of all.entries()) {
      if (v.id === vern && v.created_at >= cutoff) continue;
      if (i >= this.config.versionsKeep || v.created_at < cutoff) {
        await rm(this.versionFile(fileId, v.id), { force: true });
        this.db.run('DELETE FROM versions WHERE id = ?', v.id);
      }
    }
  }

  /**
   * Legg en ferdig mottatt fil (tmp) på plass. Den gamle blir en versjon.
   * If-Match som ikke stemmer gir 412, eller en konfliktkopi med `conflict=rename`.
   */
  async commit(ownerId: string, path: string, tmp: string, o: CommitOpts): Promise<FileRow> {
    let kryptTmp: string | undefined;
    try {
      return await this.lock(ownerId, async () => {
        if (path === '/') throw new HttpError(400, 'Mangler filnavn');
        let target = path;
        let existing = this.byPath(ownerId, target);
        if (existing?.type === 'folder') throw new HttpError(409, `«${existing.name}» er en mappe`);
        if (o.ifNoneMatch === '*' && existing) throw new HttpError(412, 'Filen finnes allerede', { entry: this.entry(existing) });
        const want = o.ifMatch?.replace(/^W\//, '').replace(/"/g, '').trim();
        if (want && want !== '*' && (!existing || existing.etag !== want)) {
          if (o.conflict === 'rename' && existing) {
            const dir = parentPath(path);
            target = joinPath(dir, freeName(conflictName(baseName(path), o.device), (n) => Boolean(this.byPath(ownerId, joinPath(dir, n)))));
            existing = undefined;
            this.events.emit('hendelse', { type: 'konflikt', ownerId, navn: baseName(path) } satisfies StoreHendelse);
          } else {
            throw new HttpError(412, 'Filen er endret et annet sted', existing ? { entry: this.entry(existing) } : { entry: null });
          }
        }
        if (want === '*' && !existing) throw new HttpError(412, 'Filen finnes ikke');
        this.quotaCheck(ownerId, o.size - (existing?.size ?? 0));
        const parentId = await this.ensureFolder(ownerId, parentPath(target));
        const abs = this.abs(ownerId, target);
        const mtime = o.mtime && Number.isFinite(o.mtime) && o.mtime > 0 ? Math.round(o.mtime) : Date.now();
        if (existing && existing.etag === o.etag && existing.size === o.size) {
          // Samme innhold: bare ny endringstid, ingen ny versjon.
          await rm(tmp, { force: true });
          await utimes(abs, new Date(mtime), new Date(mtime)).catch(() => undefined);
          this.db.run('UPDATE files SET mtime = ?, updated_at = ? WHERE id = ?', mtime, Date.now(), existing.id);
          this.change(ownerId, 'upsert', target, existing.id);
          return this.byId(existing.id)!;
        }
        // I en låst mappe: krypter før fila legges på plass (samme filnøkkel som før, så de eldre versjonene kan leses).
        const låst = this.laas?.mappeFor(ownerId, target);
        let nøkkel: { laas_id: string | null; laas_nokkel: string | null } = { laas_id: null, laas_nokkel: null };
        let kilde = tmp;
        if (låst && this.laas) {
          let fk: Buffer;
          if (existing?.laas_nokkel && existing.laas_id === låst.id) {
            fk = this.laas.filnokkel(existing);
            nøkkel = { laas_id: låst.id, laas_nokkel: existing.laas_nokkel };
          } else {
            const ny = this.laas.nyFilnokkel(låst.id);
            fk = ny.fk;
            nøkkel = { laas_id: låst.id, laas_nokkel: ny.pakket };
          }
          kryptTmp = this.tmpFile();
          await krypterFil(tmp, kryptTmp, fk);
          fk.fill(0);
          kilde = kryptTmp;
        }
        if (existing && existsSync(abs)) await this.saveVersion(existing);
        if (existing) this.vakt?.tell(ownerId, 1, 'overskrevet');
        await rename(kilde, abs);
        await utimes(abs, new Date(mtime), new Date(mtime)).catch(() => undefined);
        const mime = mimeFor(baseName(target));
        let id: string;
        if (existing) {
          id = existing.id;
          this.db.run('UPDATE files SET size = ?, etag = ?, mtime = ?, mime = ?, updated_at = ? WHERE id = ?', o.size, o.etag, mtime, mime, Date.now(), id);
        } else {
          id = this.insertRow({ id: randomUUID(), owner_id: ownerId, parent_id: parentId, name: baseName(target), path: target, type: 'file', size: o.size, mime, mtime, etag: o.etag }).id;
        }
        this.db.run('UPDATE files SET laas_id = ?, laas_nokkel = ? WHERE id = ?', nøkkel.laas_id, nøkkel.laas_nokkel, id);
        this.change(ownerId, 'upsert', target, id);
        if (o.size > (existing?.size ?? 0)) this.kvoteHendelse(ownerId);
        return this.byId(id)!;
      });
    } finally {
      await rm(tmp, { force: true });
      if (kryptTmp) await rm(kryptTmp, { force: true });
    }
  }

  /**
   * Låste mapper ved flytt og kopi: en låst mappe kan ikke legges i en annen, og flytter noe mellom en låst mappe og
   * resten, må nøklene være i minnet (423 ellers). Gir om filene må krypteres eller dekrypteres etterpå.
   */
  private laasFør(ownerId: string, row: FileRow, from: string, to: string, kopi: boolean): boolean {
    const laas = this.laas;
    if (!laas) return false;
    const liste = laas.mapper(ownerId);
    const fra = laas.mappeFor(row.owner_id, from, row.owner_id === ownerId ? liste : undefined);
    const til = laas.mappeFor(ownerId, to, liste);
    const erLåst = row.type === 'folder' && laas.inneholderLaast(row);
    if (erLåst && kopi) throw new HttpError(409, 'En låst mappe kan ikke kopieres. Kopier filene i den i stedet.');
    if (erLåst && til) throw new HttpError(409, 'En låst mappe kan ikke ligge i en annen låst mappe');
    if (erLåst || (fra?.id ?? null) === (til?.id ?? null)) return false;
    if (fra) laas.mappenokkel(fra.id).fill(0);
    if (til) laas.mappenokkel(til.id).fill(0);
    return true;
  }

  /** Det som ligger på målet: en låst mappe (eller noe i en) kan ikke overskrives av en flytt eller kopi. */
  private ikkeOverLaast(clash: FileRow) {
    if (this.laas && (this.laas.mappeForRad(clash) || this.laas.inneholderLaast(clash))) {
      throw new HttpError(409, `«${clash.name}» er en låst mappe eller ligger i en. Den kan ikke overskrives.`);
    }
  }

  /** Meld fra når brukeren har brukt 90 % eller mer av lagringsgrensen sin. */
  private kvoteHendelse(ownerId: string) {
    const q = this.db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE id = ?', ownerId)?.quota_bytes;
    if (!q) return;
    const brukt = this.db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE owner_id = ? AND type = 'file'`, ownerId)!.n;
    if (brukt >= q * 0.9) this.events.emit('hendelse', { type: 'kvote', ownerId, brukt, grense: q } satisfies StoreHendelse);
  }

  private movePaths(ownerId: string, from: string, to: string) {
    // Alle under mappa får ny sti (samme prefiks byttes).
    this.db.run(
      `UPDATE files SET path = ? || substr(path, ?) WHERE owner_id = ? AND trashed_at IS NULL AND path >= ? AND path < ? AND substr(path, 1, ?) = ?`,
      to, from.length + 1, ownerId, from + '/', from + '0', from.length + 1, from + '/',
    );
  }

  /** Flytt eller gi nytt navn. Med `overwrite` legges det som lå på `to` i papirkurven først. */
  async move(ownerId: string, row: FileRow, to: string, overwrite = false): Promise<FileRow> {
    return this.lock(ownerId, async () => {
      const cur = this.byId(row.id);
      if (!cur || cur.trashed_at) throw new HttpError(404, 'Finnes ikke');
      const from = cur.path;
      if (to === '/' ) throw new HttpError(400, 'Kan ikke flytte til roten som navn');
      if (to === from) return cur;
      if (cur.type === 'folder' && within(to, from)) throw new HttpError(400, 'Kan ikke flytte en mappe inn i seg selv');
      const clash = this.byPath(ownerId, to);
      // Bare store/små bokstaver endret: samme fil, ikke en konflikt.
      if (clash && clash.id !== cur.id) {
        if (!overwrite) throw new HttpError(409, `«${clash.name}» finnes allerede der`);
        this.ikkeOverLaast(clash);
      }
      const omkod = this.laasFør(ownerId, cur, from, to, false);
      if (clash && clash.id !== cur.id) await this.trashLocked(ownerId, clash);
      const parentId = await this.ensureFolder(ownerId, parentPath(to));
      await rename(this.abs(ownerId, from), this.abs(ownerId, to));
      const now = Date.now();
      this.db.tx(() => {
        if (cur.type === 'folder') this.movePaths(ownerId, from, to);
        this.db.run('UPDATE files SET path = ?, name = ?, parent_id = ?, updated_at = ?, mime = CASE WHEN type = ? THEN ? ELSE mime END WHERE id = ?',
          to, baseName(to), parentId, now, 'file', mimeFor(baseName(to)), cur.id);
      });
      this.change(ownerId, 'move', to, cur.id, from);
      if (omkod && this.laas) {
        const flyttet = this.byId(cur.id)!;
        await this.laas.tilpass(ownerId, flyttet.type === 'folder' ? [flyttet, ...this.descendants(ownerId, flyttet.path)] : [flyttet]);
      }
      return this.byId(cur.id)!;
    });
  }

  /** Kopier en fil eller mappe (med alt under) til en ny sti i samme eiers tre. */
  async copy(ownerId: string, row: FileRow, to: string, toOwner = ownerId, overwrite = false): Promise<FileRow> {
    return this.lock(toOwner, async () => {
      const src = this.byId(row.id);
      if (!src || src.trashed_at) throw new HttpError(404, 'Finnes ikke');
      if (src.type === 'folder' && toOwner === src.owner_id && within(to, src.path)) throw new HttpError(400, 'Kan ikke kopiere en mappe inn i seg selv');
      const clash = this.byPath(toOwner, to);
      if (clash && !overwrite) throw new HttpError(409, `«${clash.name}» finnes allerede der`);
      if (clash) this.ikkeOverLaast(clash);
      const omkod = this.laasFør(toOwner, src, src.path, to, true);
      if (clash) await this.trashLocked(toOwner, clash);
      const list = src.type === 'folder' ? [src, ...this.descendants(src.owner_id, src.path)] : [src];
      this.quotaCheck(toOwner, list.reduce((n, r) => n + (r.type === 'file' ? r.size : 0), 0));
      const parentId = await this.ensureFolder(toOwner, parentPath(to));
      const dest = this.abs(toOwner, to);
      if (src.type === 'folder') await cp(this.abs(src.owner_id, src.path), dest, { recursive: true, preserveTimestamps: true });
      else await copyFile(this.abs(src.owner_id, src.path), dest);
      const ids = new Map<string, string>();
      const newPath = (p: string) => (p === src.path ? to : to + p.slice(src.path.length));
      let first: FileRow | undefined;
      this.db.tx(() => {
        for (const r of list) {
          const id = randomUUID();
          ids.set(r.id, id);
          const pid = r.id === src.id ? parentId : ids.get(r.parent_id!) ?? null;
          const np = newPath(r.path);
          const ins = this.insertRow({ id, owner_id: toOwner, parent_id: pid, name: baseName(np), path: np, type: r.type, size: r.size, mime: r.mime, mtime: r.mtime, etag: r.etag });
          if (r.type === 'folder' && r.color) this.db.run('UPDATE files SET color = ? WHERE id = ?', r.color, id);
          // Kopien har det samme (krypterte) innholdet som originalen, så den får samme pakkede nøkkel. Etterpå
          // krypteres eller dekrypteres den etter hvor den havnet (laas.tilpass).
          if (r.laas_nokkel) this.db.run('UPDATE files SET laas_id = ?, laas_nokkel = ? WHERE id = ?', r.laas_id, r.laas_nokkel, id);
          first ??= ins;
        }
      });
      if (omkod && this.laas) await this.laas.tilpass(toOwner, list.map((r) => this.byId(ids.get(r.id)!)!));
      for (const r of list) this.change(toOwner, 'upsert', newPath(r.path), ids.get(r.id)!);
      if (src.type === 'file') await utimes(dest, new Date(src.mtime), new Date(src.mtime)).catch(() => undefined);
      return this.byId(first!.id)!;
    });
  }

  // ---------- papirkurv ----------
  private async trashLocked(ownerId: string, row: FileRow) {
    const dest = this.trashFile(ownerId, row.id);
    await mkdir(dirname(dest), { recursive: true });
    await rm(dest, { recursive: true, force: true });
    const src = this.abs(ownerId, row.path);
    if (existsSync(src)) await rename(src, dest);
    const now = Date.now();
    this.db.tx(() => {
      if (row.type === 'folder') {
        this.db.run(
          `UPDATE files SET trashed_at = ?, trash_root = ? WHERE owner_id = ? AND trashed_at IS NULL AND path >= ? AND path < ? AND substr(path, 1, ?) = ?`,
          now, row.id, ownerId, row.path + '/', row.path + '0', row.path.length + 1, row.path + '/',
        );
      }
      this.db.run('UPDATE files SET trashed_at = ?, trash_root = ?, updated_at = ? WHERE id = ?', now, row.id, now, row.id);
    });
    this.change(ownerId, 'delete', row.path, row.id);
    if (this.vakt) this.vakt.tell(ownerId, this.db.get<{ n: number }>('SELECT count(*) AS n FROM files WHERE trash_root = ?', row.id)?.n ?? 1, 'slettet');
  }

  async trash(ownerId: string, row: FileRow): Promise<void> {
    if (row.id === ROOT_ID) throw new HttpError(400, 'Kan ikke slette roten');
    return this.lock(ownerId, async () => {
      const cur = this.byId(row.id);
      if (!cur || cur.trashed_at) throw new HttpError(404, 'Finnes ikke');
      await this.trashLocked(ownerId, cur);
    });
  }

  trashList(ownerId: string): FileRow[] {
    return this.db.all<FileRow>(`${SEL} WHERE f.owner_id = ? AND f.trashed_at IS NOT NULL AND f.trash_root = f.id ORDER BY f.trashed_at DESC`, ownerId);
  }

  async restore(ownerId: string, ids: string[]): Promise<FileRow[]> {
    return this.lock(ownerId, async () => {
      const out: FileRow[] = [];
      for (const id of ids) {
        const row = this.db.get<FileRow>(`${SEL} WHERE f.id = ? AND f.owner_id = ? AND f.trash_root = f.id`, id, ownerId);
        if (!row) continue;
        const dir = parentPath(row.path);
        const name = freeName(row.name, (n) => Boolean(this.byPath(ownerId, joinPath(dir, n))), 'gjenopprettet');
        const to = joinPath(dir, name);
        const parentId = await this.ensureFolder(ownerId, dir);
        const src = this.trashFile(ownerId, row.id);
        if (existsSync(src)) await rename(src, this.abs(ownerId, to));
        else if (row.type === 'folder') await mkdir(this.abs(ownerId, to), { recursive: true });
        else {
          // Filen er borte fra papirkurven på disk. Da kan den ikke gjenopprettes.
          this.db.run('DELETE FROM files WHERE trash_root = ?', row.id);
          continue;
        }
        const now = Date.now();
        const from = row.path;
        this.db.tx(() => {
          this.db.run('UPDATE files SET trashed_at = NULL, trash_root = NULL, path = ?, name = ?, parent_id = ?, updated_at = ? WHERE id = ?', to, name, parentId, now, row.id);
          if (row.type === 'folder') {
            this.db.run(
              `UPDATE files SET trashed_at = NULL, trash_root = NULL, path = ? || substr(path, ?) WHERE trash_root = ? AND owner_id = ?`,
              to, from.length + 1, row.id, ownerId,
            );
          }
        });
        // Krypter eller dekrypter etter hvor det havnet (den låste mappa kan være flyttet eller fjernet siden).
        if (this.laas) await this.laas.tilpass(ownerId, row.type === 'folder' ? [this.byId(row.id)!, ...this.descendants(ownerId, to)] : [this.byId(row.id)!]);
        const restored = this.byId(row.id)!;
        out.push(restored);
        this.change(ownerId, 'upsert', to, row.id);
        if (row.type === 'folder') for (const d of this.descendants(ownerId, to)) this.change(ownerId, 'upsert', d.path, d.id);
      }
      return out;
    });
  }

  /**
   * Slett for godt fra papirkurven. Uten ids tømmes hele papirkurven. Med `buffer` (brukeren tømmer selv) havner det i
   * sikkerhetsbufferen i SLETTET_DAGER dager først (slettevern.ts); det som er gammelt nok (purgeOld), slettes med en gang.
   */
  async purge(ownerId: string, ids?: string[], o: { buffer?: boolean } = {}): Promise<number> {
    return this.lock(ownerId, async () => {
      const rows = ids ? ids.map((id) => this.db.get<FileRow>(`${SEL} WHERE f.id = ? AND f.owner_id = ? AND f.trash_root = f.id`, id, ownerId)).filter((r): r is FileRow => Boolean(r)) : this.trashList(ownerId);
      let antall = 0;
      for (const r of rows) {
        const all = this.db.all<{ id: string }>('SELECT id FROM files WHERE trash_root = ?', r.id);
        antall += Math.max(1, all.length);
        if (o.buffer && this.config.slettetDager > 0) await this.tilBuffer(ownerId, r);
        await rm(this.trashFile(ownerId, r.id), { recursive: true, force: true });
        for (const f of all) await rm(join(this.skjoldDir, 'versjoner', f.id), { recursive: true, force: true });
        this.db.run('DELETE FROM files WHERE trash_root = ? AND id <> ?', r.id, r.id);
        this.db.run('DELETE FROM files WHERE id = ?', r.id);
        // Miniatyrene ryddes bort (app.ts → thumbs.fjern).
        for (const f of all) this.events.emit('fil-slettet', f.id);
        if (!all.some((f) => f.id === r.id)) this.events.emit('fil-slettet', r.id);
      }
      if (o.buffer) this.vakt?.tell(ownerId, antall, 'slettet for godt');
      return rows.length;
    });
  }

  // ---------- sikkerhetsbufferen (slettevern.ts) ----------
  private bufferDir(id: string) {
    if (!/^[\w-]{1,64}$/.test(id)) throw new HttpError(400, 'Ugyldig id');
    return join(this.skjoldDir, 'slettet', id);
  }

  /** Flytt en ting fra papirkurven (med versjonene) til bufferen, og skriv radene ved siden av. Kalles med låsen. */
  private async tilBuffer(ownerId: string, r: FileRow) {
    const dir = this.bufferDir(r.id);
    await rm(dir, { recursive: true, force: true });
    await mkdir(join(dir, 'versjoner'), { recursive: true });
    const files = this.db.all<Record<string, unknown>>('SELECT * FROM files WHERE trash_root = ? OR id = ? ORDER BY length(path)', r.id, r.id);
    const versions = this.db.all<Record<string, unknown>>(
      'SELECT * FROM versions WHERE file_id IN (SELECT id FROM files WHERE trash_root = ? OR id = ?)', r.id, r.id,
    );
    const src = this.trashFile(ownerId, r.id);
    if (existsSync(src)) await rename(src, join(dir, 'data'));
    for (const id of new Set(versions.map((v) => String(v.file_id)))) {
      const v = join(this.skjoldDir, 'versjoner', id);
      if (existsSync(v)) await rename(v, join(dir, 'versjoner', id));
    }
    const size = files.reduce((n, f) => n + (f.type === 'file' ? Number(f.size) || 0 : 0), 0);
    // Låste mapper: de pakkede mappenøklene må være med, ellers kan filene aldri leses igjen.
    const laast = this.db.all<Record<string, unknown>>('SELECT * FROM laaste_mapper WHERE id IN (SELECT id FROM files WHERE trash_root = ? OR id = ?)', r.id, r.id);
    const b: Buffret = { id: r.id, owner_id: ownerId, name: r.name, path: r.path, type: r.type, size, purged_at: Date.now(), files, versions, laast };
    await writeFile(join(dir, 'rader.json'), JSON.stringify(b));
  }

  private async lesBuffer(id: string): Promise<Buffret | undefined> {
    const dir = this.bufferDir(id);
    try {
      return JSON.parse(await readFile(join(dir, 'rader.json'), 'utf8')) as Buffret;
    } catch {
      return undefined;
    }
  }

  /** Alt i bufferen, nyest først (uten radene). */
  async bufferListe(): Promise<Omit<Buffret, 'files' | 'versions'>[]> {
    const ut: Omit<Buffret, 'files' | 'versions'>[] = [];
    for (const id of await readdir(join(this.skjoldDir, 'slettet')).catch(() => [] as string[])) {
      const b = await this.lesBuffer(id).catch(() => undefined);
      if (b) {
        const { files: _f, versions: _v, ...rest } = b;
        ut.push(rest);
      }
    }
    return ut.sort((a, b) => b.purged_at - a.purged_at);
  }

  /** Legg en ting fra bufferen tilbake i eierens papirkurv (eieren gjenoppretter den derfra som vanlig). */
  async fraBuffer(id: string): Promise<FileRow> {
    const b = await this.lesBuffer(id);
    if (!b || !this.db.get('SELECT 1 AS x FROM users WHERE id = ?', b.owner_id)) throw new HttpError(404, 'Finnes ikke i bufferen');
    return this.lock(b.owner_id, async () => {
      const dir = this.bufferDir(id);
      if (this.byId(b.id)) throw new HttpError(409, 'Den finnes allerede');
      await this.ensureRoot(b.owner_id);
      if (existsSync(join(dir, 'data'))) await rename(join(dir, 'data'), this.trashFile(b.owner_id, b.id));
      for (const v of await readdir(join(dir, 'versjoner')).catch(() => [] as string[])) {
        const mål = join(this.skjoldDir, 'versjoner', v);
        await rm(mål, { recursive: true, force: true });
        await rename(join(dir, 'versjoner', v), mål);
      }
      const kol = (t: string) => new Set(this.db.all<{ name: string }>(`PRAGMA table_info(${t})`).map((c) => c.name));
      const fk = kol('files');
      const vk = kol('versions');
      const nå = Date.now();
      const sett = (t: string, k: Set<string>, rad: Record<string, unknown>) => {
        const navn = Object.keys(rad).filter((x) => k.has(x));
        this.db.run(`INSERT INTO ${t} (${navn.join(', ')}) VALUES (${navn.map(() => '?').join(', ')})`, ...(navn.map((x) => rad[x]) as never[]));
      };
      this.db.tx(() => {
        for (const f of b.files) {
          // Ny tid i papirkurven, så den ikke tømmes med en gang. Mappa over kan være borte; da blir den løs (gjenoppretting lager den).
          const rad: Record<string, unknown> = { ...f, trashed_at: nå, trash_root: b.id };
          if (f.id === b.id && f.parent_id && !this.byId(String(f.parent_id))) rad.parent_id = null;
          sett('files', fk, rad);
        }
        for (const v of b.versions) sett('versions', vk, v);
        const lk = kol('laaste_mapper');
        for (const l of b.laast ?? []) sett('laaste_mapper', lk, l);
      });
      await rm(dir, { recursive: true, force: true });
      return this.byId(b.id)!;
    });
  }

  /** Fjern det som har ligget i bufferen lenger enn SLETTET_DAGER (alt når den er slått av). */
  async ryddBuffer(nå = Date.now()) {
    const grense = nå - this.config.slettetDager * 86400_000;
    for (const id of await readdir(join(this.skjoldDir, 'slettet')).catch(() => [] as string[])) {
      const b = await this.lesBuffer(id).catch(() => undefined);
      const dir = join(this.skjoldDir, 'slettet', id);
      const tid = b?.purged_at ?? (await stat(dir).catch(() => undefined))?.mtimeMs ?? 0;
      if (tid < grense) await rm(dir, { recursive: true, force: true });
    }
  }

  /** Tøm det som har ligget i papirkurven lenger enn TRASH_DAYS. */
  async purgeOld() {
    const cutoff = Date.now() - this.config.trashDays * 86400_000;
    const rows = this.db.all<{ id: string; owner_id: string }>('SELECT id, owner_id FROM files WHERE trash_root = id AND trashed_at < ?', cutoff);
    const by = new Map<string, string[]>();
    for (const r of rows) by.set(r.owner_id, [...(by.get(r.owner_id) ?? []), r.id]);
    for (const [o, ids] of by) await this.purge(o, ids);
    for (const v of this.db.all<{ file_id: string }>('SELECT DISTINCT file_id FROM versions')) await this.pruneVersions(v.file_id);
    await this.ryddBuffer();
  }

  // ---------- versjoner ----------
  async restoreVersion(ownerId: string, versionId: string): Promise<FileRow> {
    return this.lock(ownerId, async () => {
      const v = this.db.get<{ id: string; file_id: string; size: number; etag: string; mtime: number }>(
        'SELECT v.* FROM versions v JOIN files f ON f.id = v.file_id WHERE v.id = ? AND f.owner_id = ?', versionId, ownerId,
      );
      if (!v) throw new HttpError(404, 'Versjonen finnes ikke');
      const row = this.byId(v.file_id)!;
      if (row.trashed_at) throw new HttpError(409, 'Filen ligger i papirkurven. Gjenopprett den først.');
      const tmp = this.tmpFile();
      await copyFile(this.versionFile(row.id, v.id), tmp);
      if (existsSync(this.abs(ownerId, row.path))) await this.saveVersion(row);
      const abs = this.abs(ownerId, row.path);
      await rename(tmp, abs);
      const now = Date.now();
      await utimes(abs, new Date(now), new Date(now)).catch(() => undefined);
      this.db.run('UPDATE files SET size = ?, etag = ?, mtime = ?, updated_at = ? WHERE id = ?', v.size, v.etag, now, now, row.id);
      this.change(ownerId, 'upsert', row.path, row.id);
      return this.byId(row.id)!;
    });
  }

  // ---------- skanning (endringer gjort utenfra, f.eks. over SMB) ----------
  /**
   * Sammenlign en mappe på disk med databasen. Nye filer får en rad, endrede får ny etag, og det som er borte
   * slettes. Med `deep` gås hele treet under igjennom; ellers bare nye undermapper.
   */
  async scan(ownerId: string, dirPath = '/', deep = true): Promise<{ added: number; changed: number; removed: number }> {
    return this.lock(ownerId, async () => {
      await this.ensureRoot(ownerId);
      const res = { added: 0, changed: 0, removed: 0 };
      let start = dirPath;
      // Finnes ikke mappa lenger, skann den nærmeste som finnes.
      while (start !== '/' && !existsSync(this.abs(ownerId, start))) start = parentPath(start);
      const startRow = start === '/' ? null : this.byPath(ownerId, start);
      if (start !== '/' && !startRow) {
        // Ny mappe utenfra: skann fra nærmeste kjente mappe over.
        let p = parentPath(start);
        while (p !== '/' && !this.byPath(ownerId, p)) p = parentPath(p);
        await this.scanDir(ownerId, p, p === '/' ? null : this.byPath(ownerId, p)!.id, true, res);
      } else {
        await this.scanDir(ownerId, start, startRow?.id ?? null, deep, res);
      }
      return res;
    });
  }

  private async scanDir(ownerId: string, dir: string, dirId: string | null, deep: boolean, res: { added: number; changed: number; removed: number }) {
    // Låste mapper skannes ikke: filene der er kryptert på disken, og nye filer utenfra skal ikke inn ukryptert.
    if (this.laas?.mappeFor(ownerId, dir)) return;
    let names: string[];
    try {
      names = await readdir(this.abs(ownerId, dir));
    } catch {
      return;
    }
    const known = new Map(this.children(ownerId, dirId).map((r) => [r.name, r]));
    const seen = new Set<string>();
    for (const raw of names) {
      const name = raw.normalize('NFC');
      if (name.startsWith('.skjold')) continue;
      let p: string;
      try {
        p = joinPath(dir, checkName(name));
      } catch {
        continue;
      }
      const abs = join(this.abs(ownerId, dir), raw);
      let st;
      try {
        st = await lstat(abs);
      } catch {
        // Navnet finnes i mappelisten. Behold raden og eventuelle barn til neste skanning.
        seen.add(name);
        continue;
      }
      if (st.isSymbolicLink() || !(st.isFile() || st.isDirectory())) continue;
      seen.add(name);
      const row = known.get(name);
      const type = st.isDirectory() ? 'folder' : 'file';
      if (row && row.type !== type) {
        this.db.run('DELETE FROM files WHERE id = ?', row.id);
        this.change(ownerId, 'delete', row.path, row.id);
        res.removed++;
      }
      const cur = row && row.type === type ? row : undefined;
      if (type === 'folder') {
        let id = cur?.id;
        if (!id) {
          const m = Math.round(st.mtimeMs);
          id = this.insertRow({ id: randomUUID(), owner_id: ownerId, parent_id: dirId, name, path: p, type: 'folder', size: 0, mime: null, mtime: m, etag: folderEtag(m, 0) }).id;
          this.change(ownerId, 'upsert', p, id);
          res.added++;
        }
        // Nye mapper skannes alltid helt; kjente bare ved full skanning.
        if (deep || !cur) await this.scanDir(ownerId, p, id, true, res);
      } else {
        const m = Math.round(st.mtimeMs);
        if (cur && cur.size === st.size && Math.abs(cur.mtime - m) < 1000) continue;
        const etag = await hashFile(abs).catch(() => null);
        if (!etag) continue;
        if (cur) {
          this.db.run('UPDATE files SET size = ?, etag = ?, mtime = ?, updated_at = ? WHERE id = ?', st.size, etag, m, Date.now(), cur.id);
          if (cur.etag !== etag) {
            this.change(ownerId, 'upsert', p, cur.id);
            res.changed++;
          }
        } else {
          const id = this.insertRow({ id: randomUUID(), owner_id: ownerId, parent_id: dirId, name, path: p, type: 'file', size: st.size, mime: mimeFor(name), mtime: m, etag }).id;
          this.change(ownerId, 'upsert', p, id);
          res.added++;
        }
      }
    }
    for (const [name, row] of known) {
      if (seen.has(name)) continue;
      this.db.run('DELETE FROM files WHERE id = ?', row.id);
      this.change(ownerId, 'delete', row.path, row.id);
      res.removed++;
    }
  }

  /** Disk-størrelse på en fil (for chunked opplasting). */
  async sizeOf(path: string) {
    return (await stat(path).catch(() => null))?.size ?? 0;
  }
}
