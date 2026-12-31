import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import sharp from 'sharp';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { App } from './app.js';
import { sha256, type UserRow } from './auth.js';
import { HttpError, baseUrl, contentDisposition, requireUser, sendFile, str, trygInlineType } from './http.js';
import { mimeFor } from './mime.js';
import { baseName, freeFolderName, joinPath, parentPath, checkName, isHidden, normPath, receive, type Entry } from './store.js';
import { rawBody, sortRows } from './routes/files.js';
import { resolveTarget } from './access.js';
import { fraHeader, lagSjekker } from './tjenestetoken.js';
import type { CloudSetting } from './cloud.js';

/*
 * Eksterne disker (Skjold Drive Lager).
 *
 * En bruker kobler en mappe på en annen maskin (f.eks. et datasett på TrueNAS hjemme hos seg) til sin egen Drive.
 * Lager-appen åpner ingen porter. Den spør Drive om oppgaver (lang spørring, POST /api/lager/poll), gjør dem på
 * disken og sender svaret tilbake (POST /api/lager/jobs/:id). Drive er altså mellomleddet for alt: web-appen,
 * mobilappen og Skjold Backup snakker bare med Drive.
 *
 * Tilgang
 * - Koblingen: brukeren lager en kode i Drive (gyldig i 10 minutter, brukes én gang) og skriver den inn i Lager.
 *   Lager får en egen nøkkel (bare sha256 lagres) som bare virker på /api/lager/* for den ene disken.
 * - Disken tilhører brukeren som laget koden. Bare den brukeren ser den i Drive (ikke administratoren heller).
 * - Skjold Backup (på eierens Skjold-konto) kan lese disker der brukeren har slått på «Ta med i backup», med
 *   tjenestetoken (scope backup.les) fra Skjold Cloud. Bare lesing, og bare så lenge bryteren er på.
 */

type Q = Record<string, unknown>;

export interface DiskRow {
  id: string;
  user_id: string;
  name: string;
  token_hash: string;
  host: string | null;
  version: string | null;
  read_only: number;
  total_bytes: number | null;
  free_bytes: number | null;
  backup: number;
  backup_at: number | null;
  created_at: number;
  last_seen_at: number | null;
}

/** En oppgave til Lager. */
export interface Jobb {
  id: string;
  op: 'stat' | 'list' | 'read' | 'write' | 'mkdir' | 'move' | 'delete' | 'search' | 'info' | 'tree';
  path?: string;
  to?: string;
  offset?: number;
  length?: number;
  total?: number;
  mtime?: number;
  conflict?: string;
  overwrite?: boolean;
  q?: string;
  after?: string;
  limit?: number;
}

/** Svaret fra Lager: JSON, eller en strøm (lesing). */
export interface Svar {
  status: number;
  json?: any;
  stream?: Readable;
  headers: Record<string, string>;
}

interface Venter {
  diskId: string;
  jobb: Jobb;
  body?: Readable;
  hentet: boolean;
  timer: NodeJS.Timeout;
  resolve: (s: Svar) => void;
  reject: (e: Error) => void;
}

export const DISK_ID_PREFIX = 'disk:';
/** `disk:<disk-id>:<sti>` er id-en til filer på en ekstern disk (virker i /api/files/info, /download og /api/thumb). */
export const diskEntryId = (diskId: string, path: string) => `${DISK_ID_PREFIX}${diskId}:${path}`;
export function parseDiskId(id: unknown): { diskId: string; path: string } | null {
  if (typeof id !== 'string' || !id.startsWith(DISK_ID_PREFIX)) return null;
  const rest = id.slice(DISK_ID_PREFIX.length);
  const i = rest.indexOf(':');
  if (i <= 0) return null;
  return { diskId: rest.slice(0, i), path: normPath(rest.slice(i + 1) || '/') };
}

const KODE_TEGN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const KODE_MS = 10 * 60_000;
const vaskKode = (k: unknown) => String(k ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const THUMB_MAKS = 40 * 1024 * 1024;
const THUMB_TYPER = /^image\/(jpeg|png|gif|webp|avif|tiff|bmp)$/;

export class DiskHub {
  private venter = new Map<string, Set<(j: Jobb[]) => void>>();
  private kø = new Map<string, Jobb[]>();
  private jobber = new Map<string, Venter>();
  private sett = new Map<string, number>();
  private feilKoder = new Map<string, { n: number; at: number }>();
  /** Skjold Backup: tjenestetoken med backup.les. */
  readonly sjekker;

  constructor(private app: App) {
    const cloud = () => app.ctx.db.getSetting<CloudSetting>('cloud') ?? null;
    this.sjekker = lagSjekker({
      issuer: () => cloud()?.oidc?.issuer ?? cloud()?.url ?? null,
      serverId: () => cloud()?.server_id ?? null,
      konto: () => cloud()?.account?.sub ?? null,
      fetch: (...a) => app.ctx.fetch(...a),
    });
  }

  get db() {
    return this.app.ctx.db;
  }

  // ---------- disker og koder ----------

  disk(id: string): DiskRow | undefined {
    return this.db.get<DiskRow>('SELECT * FROM disks WHERE id = ?', id);
  }

  /** Disken til brukeren, ellers 404 (også når den finnes hos en annen bruker). */
  mine(u: UserRow, id: string): DiskRow {
    const d = this.disk(id);
    if (!d || d.user_id !== u.id) throw new HttpError(404, 'Fant ikke disken');
    return d;
  }

  online(id: string) {
    if ((this.venter.get(id)?.size ?? 0) > 0) return true;
    // Mellom to spørringer er Lager borte et øyeblikk. Litt slingringsmonn, men ikke mer enn noen sekunder.
    return Date.now() - (this.sett.get(id) ?? 0) < Math.round(this.app.ctx.config.lagerPollMs * 1.5) + 5_000;
  }

  view(d: DiskRow) {
    return {
      id: d.id,
      name: d.name,
      online: this.online(d.id),
      host: d.host,
      version: d.version,
      read_only: Boolean(d.read_only),
      total_bytes: d.total_bytes,
      free_bytes: d.free_bytes,
      backup: Boolean(d.backup),
      backup_at: d.backup_at,
      created_at: d.created_at,
      last_seen_at: this.sett.get(d.id) ?? d.last_seen_at,
      root_id: diskEntryId(d.id, '/'),
    };
  }

  lagKode(u: UserRow, name: string) {
    const b = randomBytes(8);
    const kode = [...b].map((x) => KODE_TEGN[x % KODE_TEGN.length]).join('');
    const now = Date.now();
    this.db.run('DELETE FROM disk_codes WHERE expires_at < ?', now);
    this.db.run('INSERT INTO disk_codes (code_hash, user_id, name, expires_at) VALUES (?, ?, ?, ?)', sha256(kode), u.id, name, now + KODE_MS);
    return { code: `${kode.slice(0, 4)}-${kode.slice(4)}`, expires_at: now + KODE_MS };
  }

  /** Lager bytter koden mot en egen nøkkel. Koden virker én gang. Mange feil fra samme adresse stoppes en stund. */
  koble(ip: string, b: Q) {
    const f = this.feilKoder.get(ip);
    // Per adresse, og for alle til sammen (X-Forwarded-For kan forfalskes bak en proxy).
    const alle = this.feilKoder.get('*');
    if ((f && Date.now() - f.at < 10 * 60_000 && f.n >= 20) || (alle && Date.now() - alle.at < 10 * 60_000 && alle.n >= 200)) {
      throw new HttpError(429, 'For mange forsøk. Vent ti minutter.');
    }
    const kode = vaskKode(b.code);
    const rad = kode.length === 8 ? this.db.get<{ code_hash: string; user_id: string; name: string; expires_at: number }>('SELECT * FROM disk_codes WHERE code_hash = ?', sha256(kode)) : undefined;
    if (!rad || rad.expires_at < Date.now()) {
      for (const k of [ip, '*']) {
        const g = this.feilKoder.get(k);
        const n = g && Date.now() - g.at < 10 * 60_000 ? g.n + 1 : 1;
        this.feilKoder.set(k, { n, at: g && n > 1 ? g.at : Date.now() });
      }
      if (this.feilKoder.size > 10_000) this.feilKoder.clear();
      if (rad) this.db.run('DELETE FROM disk_codes WHERE code_hash = ?', rad.code_hash);
      throw new HttpError(404, 'Koden er ugyldig eller utløpt. Lag en ny i Drive.');
    }
    this.db.run('DELETE FROM disk_codes WHERE code_hash = ?', rad.code_hash);
    const token = `lgr_${randomBytes(32).toString('base64url')}`;
    const id = randomUUID();
    const navn = (str(b.name)?.trim() || rad.name).slice(0, 60);
    this.db.run(
      'INSERT INTO disks (id, user_id, name, token_hash, host, version, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id, rad.user_id, navn, sha256(token), str(b.host)?.slice(0, 100) ?? null, str(b.version)?.slice(0, 20) ?? null, Date.now(), Date.now(),
    );
    const u = this.db.get<{ name: string; username: string }>('SELECT name, username FROM users WHERE id = ?', rad.user_id);
    this.app.ctx.log.info(`Ekstern disk «${navn}» koblet til for ${u?.username ?? rad.user_id}`);
    return { disk_id: id, token, name: navn, user: { name: u?.name || u?.username } };
  }

  /** Disken som hører til Lager-nøkkelen i forespørselen. */
  fraLager(req: FastifyRequest): DiskRow {
    const h = req.headers.authorization;
    const t = h?.startsWith('Bearer ') ? h.slice(7).trim() : '';
    const d = t.startsWith('lgr_') ? this.db.get<DiskRow>('SELECT * FROM disks WHERE token_hash = ?', sha256(t)) : undefined;
    if (!d) throw new HttpError(401, 'Ukjent disk');
    return d;
  }

  fjern(d: DiskRow) {
    this.db.run('DELETE FROM disks WHERE id = ?', d.id);
    // Lager som venter, får 401 neste gang den spør.
    for (const v of this.venter.get(d.id) ?? []) v([]);
    this.venter.delete(d.id);
    this.sett.delete(d.id);
    for (const [id, j] of this.jobber) if (j.diskId === d.id) this.avslutt(id, new HttpError(503, 'Disken er koblet fra'));
  }

  // ---------- oppgavene ----------

  /** Lager spør etter oppgaver. Svarer straks hvis noe venter, ellers når noe kommer (eller etter lagerPollMs). */
  async poll(d: DiskRow, req: FastifyRequest, reply: FastifyReply): Promise<Jobb[]> {
    const b = (req.body ?? {}) as Q;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    this.db.run('UPDATE disks SET host = ?, version = ?, read_only = ?, total_bytes = ?, free_bytes = ?, last_seen_at = ? WHERE id = ?',
      str(b.host)?.slice(0, 100) ?? d.host, str(b.version)?.slice(0, 20) ?? d.version, b.read_only === true ? 1 : 0, num(b.total_bytes), num(b.free_bytes), Date.now(), d.id);
    this.sett.set(d.id, Date.now());
    const ventende = this.kø.get(d.id);
    if (ventende?.length) {
      this.kø.delete(d.id);
      return ventende;
    }
    return new Promise<Jobb[]>((resolve) => {
      const set = this.venter.get(d.id) ?? new Set();
      this.venter.set(d.id, set);
      let ferdig = false;
      const svar = (j: Jobb[]) => {
        if (ferdig) return;
        ferdig = true;
        clearTimeout(t);
        set.delete(svar);
        this.sett.set(d.id, Date.now());
        resolve(j);
      };
      const t = setTimeout(() => svar([]), this.app.ctx.config.lagerPollMs);
      set.add(svar);
      // Lager ga opp (forbindelsen brutt): ikke send oppgaver til en spørring ingen leser.
      reply.raw.once('close', () => svar([]));
    });
  }

  /** Send en oppgave til disken og vent på svaret. 503 når disken ikke er tilkoblet. */
  call(diskId: string, jobb: Omit<Jobb, 'id'>, body?: Readable): Promise<Svar> {
    if (!this.online(diskId)) {
      body?.resume();
      return Promise.reject(new HttpError(503, 'Disken er ikke tilkoblet', { offline: true }));
    }
    const id = randomUUID();
    const full: Jobb = { id, ...jobb };
    return new Promise<Svar>((resolve, reject) => {
      // 30 s til Lager har hentet oppgaven (og svart, for alt annet enn opplasting).
      const timer = setTimeout(() => this.avslutt(id, new HttpError(504, 'Disken svarer ikke')), 30_000);
      this.jobber.set(id, { diskId, jobb: full, body, hentet: false, timer, resolve, reject });
      const set = this.venter.get(diskId);
      const neste = set && [...set][0];
      if (neste) neste([full]);
      else this.kø.set(diskId, [...(this.kø.get(diskId) ?? []), full]);
    });
  }

  private avslutt(id: string, e: Error) {
    const j = this.jobber.get(id);
    if (!j) return;
    clearTimeout(j.timer);
    this.jobber.delete(id);
    const kø = this.kø.get(j.diskId);
    if (kø) this.kø.set(j.diskId, kø.filter((x) => x.id !== id));
    j.body?.destroy();
    j.reject(e);
  }

  /** Lager henter innholdet til en opplasting. */
  body(d: DiskRow, id: string): Readable {
    const j = this.jobber.get(id);
    if (!j || j.diskId !== d.id || !j.body || j.hentet) throw new HttpError(410, 'Oppgaven finnes ikke lenger');
    j.hentet = true;
    // Opplastingen kan ta tid: vent opptil seks timer på svaret.
    clearTimeout(j.timer);
    j.timer = setTimeout(() => this.avslutt(id, new HttpError(504, 'Disken svarer ikke')), 6 * 3600_000);
    return j.body;
  }

  /** Lager sender svaret på en oppgave. */
  async resultat(d: DiskRow, id: string, req: FastifyRequest) {
    const j = this.jobber.get(id);
    const strøm = req.body as Readable;
    if (!j || j.diskId !== d.id) {
      strøm.resume();
      throw new HttpError(410, 'Oppgaven finnes ikke lenger');
    }
    clearTimeout(j.timer);
    this.jobber.delete(id);
    const status = Number(req.headers['x-lager-status']) || 500;
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) if (k.startsWith('x-lager-') && typeof v === 'string') headers[k] = v;
    if (String(req.headers['content-type'] ?? '').startsWith('application/json')) {
      const deler: Buffer[] = [];
      let n = 0;
      for await (const c of strøm) {
        n += c.length;
        if (n > 8 * 1024 * 1024) throw new HttpError(413, 'For stort svar');
        deler.push(c);
      }
      let json: any;
      try {
        json = JSON.parse(Buffer.concat(deler).toString('utf8') || 'null');
      } catch {
        json = { error: 'Ugyldig svar fra disken' };
      }
      j.resolve({ status, json, headers });
      return;
    }
    j.resolve({ status, stream: strøm, headers });
    // Svar Lager først når den som ba om filen, har lest alt (eller gitt opp).
    await finished(strøm).catch(() => undefined);
  }

  /** JSON-oppgave; feil fra disken blir HttpError med samme status. */
  async json<T = any>(diskId: string, jobb: Omit<Jobb, 'id'>, body?: Readable): Promise<T> {
    const r = await this.call(diskId, jobb, body);
    if (r.stream) {
      r.stream.resume();
      throw new HttpError(502, 'Uventet svar fra disken');
    }
    if (r.status >= 400) {
      const { error, ...rest } = r.json ?? {};
      throw new HttpError(r.status, String(error ?? 'Feil på disken'), rest);
    }
    return r.json as T;
  }

  /** Les en del av en fil, i biter på høyst lagerBit (under Cloudflare-grensen). */
  les(diskId: string, path: string, start: number, end: number): Readable {
    const bit = this.app.ctx.config.lagerBit;
    const hub = this;
    async function* biter() {
      for (let off = start; off <= end; off += bit) {
        const r = await hub.call(diskId, { op: 'read', path, offset: off, length: Math.min(bit, end - off + 1) });
        if (r.status >= 400 || !r.stream) {
          r.stream?.resume();
          throw new HttpError(r.status >= 400 ? r.status : 502, String(r.json?.error ?? 'Kunne ikke lese fra disken'));
        }
        for await (const c of r.stream) yield c as Buffer;
      }
    }
    return Readable.from(biter());
  }

  async lesAlt(diskId: string, path: string, size: number): Promise<Buffer> {
    const deler: Buffer[] = [];
    if (size > 0) for await (const c of this.les(diskId, path, 0, size - 1)) deler.push(c as Buffer);
    return Buffer.concat(deler);
  }

  // ---------- oppføringer ----------

  entry(d: DiskRow, e: { name: string; path: string; type: 'file' | 'folder'; size: number; mtime: number; etag: string }): Entry & { disk_id: string } {
    const mime = e.type === 'folder' ? 'inode/directory' : mimeFor(e.name);
    const parent = e.path === '/' ? null : e.path.slice(0, e.path.lastIndexOf('/')) || '/';
    return {
      id: diskEntryId(d.id, e.path),
      name: e.path === '/' ? d.name : e.name,
      path: e.path,
      type: e.type,
      size: e.size,
      mime,
      mtime: e.mtime,
      etag: e.etag,
      starred: false,
      shared: false,
      has_thumb: e.type === 'file' && THUMB_TYPER.test(mime) && e.size <= THUMB_MAKS,
      parent_id: parent === null ? null : diskEntryId(d.id, parent),
      color: null,
      labels: [],
      link_shared: false,
      created_at: e.mtime,
      locked: false,
      encrypted: false,
      disk_id: d.id,
    } as Entry & { disk_id: string };
  }

  async stat(d: DiskRow, path: string) {
    return this.entry(d, await this.json(d.id, { op: 'stat', path }));
  }

  /** Miniatyr av et bilde på disken (webp i /data/cache/disker). Hele bildet leses én gang, så ligger miniatyren der. */
  async thumb(d: DiskRow, path: string, size: number): Promise<{ file: string; etag: string } | null> {
    const e = await this.stat(d, path);
    if (!e.has_thumb) return null;
    const key = createHash('sha256').update(`${d.id}\0${path}\0${e.etag}`).digest('hex');
    const dir = join(this.app.ctx.config.dataDir, 'cache', 'disker', d.id);
    const file = join(dir, `${key}-${size}.webp`);
    if (existsSync(file)) return { file, etag: `${key.slice(0, 16)}-${size}` };
    if (existsSync(`${file}.feil`)) return null;
    await mkdir(dir, { recursive: true });
    try {
      const buf = await this.lesAlt(d.id, path, e.size);
      const out = await sharp(buf, { failOn: 'none', limitInputPixels: 268_402_689 }).rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality: size > 300 ? 82 : 72 }).toBuffer();
      await writeFile(file, out);
      return { file, etag: `${key.slice(0, 16)}-${size}` };
    } catch (err) {
      if (err instanceof HttpError && err.status >= 500) throw err;
      await writeFile(`${file}.feil`, '').catch(() => undefined);
      return null;
    }
  }

  /** Send en fil fra disken, med Range. */
  async send(req: FastifyRequest, reply: FastifyReply, d: DiskRow, path: string, inline: boolean) {
    const e = await this.stat(d, path);
    if (e.type === 'folder') throw new HttpError(400, 'Mapper kan ikke lastes ned fra en ekstern disk ennå');
    const size = e.size;
    const mime = e.mime ?? 'application/octet-stream';
    reply.header('content-type', inline ? trygInlineType(mime) : mime);
    reply.header('accept-ranges', 'bytes');
    reply.header('x-content-type-options', 'nosniff');
    reply.header('cache-control', 'private, no-cache');
    reply.header('etag', `"${e.etag}"`);
    reply.header('last-modified', new Date(e.mtime).toUTCString());
    reply.header('content-disposition', contentDisposition(e.name, inline));
    if (String(req.headers['if-none-match'] ?? '').replace(/"/g, '') === e.etag) return reply.code(304).send();
    let start = 0;
    let end = size - 1;
    const m = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
    if (m && (m[1] || m[2])) {
      start = m[1] ? Number(m[1]) : size - Number(m[2]);
      end = m[1] && m[2] ? Number(m[2]) : size - 1;
      start = Math.max(0, start);
      end = Math.min(size - 1, end);
      if (start > end || start >= size) return reply.code(416).header('content-range', `bytes */${size}`).send();
      reply.code(206).header('content-range', `bytes ${start}-${end}/${size}`);
    }
    reply.header('content-length', size ? end - start + 1 : 0);
    if (req.method === 'HEAD' || size === 0) return reply.send();
    return reply.send(this.les(d.id, path, start, end));
  }
}

/** Kunne `id` være en fil på en ekstern disk? Brukes av /api/files/info, /download og /api/thumb. */
export async function diskDelegat(app: App, req: FastifyRequest, reply: FastifyReply, hva: 'info' | 'download' | 'thumb') {
  const q = req.query as Q;
  const p = parseDiskId(q.id);
  if (!p) return false;
  const u = requireUser(req);
  const hub = app.disker;
  const d = hub.mine(u, p.diskId);
  if (hva === 'info') {
    const e = await hub.stat(d, p.path);
    const ancestors: { id: string; name: string; path: string }[] = [];
    const deler = p.path.split('/').filter(Boolean);
    if (deler.length) ancestors.push({ id: diskEntryId(d.id, '/'), name: d.name, path: '/' });
    for (let i = 1; i < deler.length; i++) {
      const sti = '/' + deler.slice(0, i).join('/');
      ancestors.push({ id: diskEntryId(d.id, sti), name: deler[i - 1]!, path: sti });
    }
    return { ...e, versions: 0, shares: [], role: d.read_only ? 'viewer' : 'owner', ancestors, projects: [], pinned: false, disk: hub.view(d) };
  }
  if (hva === 'download') return hub.send(req, reply, d, p.path, q.inline === '1' || q.inline === 'true');
  const t = await hub.thumb(d, p.path, Number(q.size) > 300 ? 1024 : 256);
  if (!t) throw new HttpError(404, 'Ingen miniatyr');
  return sendFile(req, reply, t.file, 'image/webp', { cache: 'private, max-age=604800', etag: t.etag });
}

export function diskRoutes(f: FastifyInstance, app: App) {
  const hub = app.disker;
  const { config } = app.ctx;
  const på = () => {
    if (!config.disker) throw new HttpError(404, 'Eksterne disker er slått av på denne serveren');
  };
  const sti = (v: unknown) => normPath(v ?? '/');

  // ---------- for brukeren ----------

  f.get('/api/disks', async (req) => {
    const u = requireUser(req);
    if (!config.disker) return { enabled: false, disks: [] };
    const disks = app.ctx.db.all<DiskRow>('SELECT * FROM disks WHERE user_id = ? ORDER BY name COLLATE NOCASE', u.id).map((d) => hub.view(d));
    return { enabled: true, disks };
  });

  f.post('/api/disks/pair', async (req) => {
    const u = requireUser(req);
    på();
    const b = (req.body ?? {}) as Q;
    const name = (str(b.name)?.trim() || 'PC-disk (TrueNAS)').slice(0, 60);
    checkName(name);
    return { ...hub.lagKode(u, name), drive_url: app.cloud.publicUrl() ?? baseUrl(req, config.publicUrl) };
  });

  f.patch('/api/disks/:id', async (req) => {
    const u = requireUser(req);
    const d = hub.mine(u, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as Q;
    if (b.name !== undefined) {
      const n = checkName(String(b.name).trim()).slice(0, 60);
      app.ctx.db.run('UPDATE disks SET name = ? WHERE id = ?', n, d.id);
    }
    if (b.backup !== undefined) {
      if (typeof b.backup !== 'boolean') throw new HttpError(400, 'backup må være true eller false');
      app.ctx.db.run('UPDATE disks SET backup = ?, backup_at = ? WHERE id = ?', b.backup ? 1 : 0, b.backup ? Date.now() : null, d.id);
      app.ctx.log.info(`Ekstern disk «${d.name}»: backup ${b.backup ? 'slått på' : 'slått av'}`);
    }
    return hub.view(hub.disk(d.id)!);
  });

  f.delete('/api/disks/:id', async (req) => {
    const u = requireUser(req);
    hub.fjern(hub.mine(u, (req.params as { id: string }).id));
    return { ok: true };
  });

  const disk = (req: FastifyRequest) => {
    const u = requireUser(req);
    på();
    return hub.mine(u, (req.params as { id: string }).id);
  };

  f.get('/api/disks/:id/files', async (req) => {
    const d = disk(req);
    const q = req.query as Q;
    const r = await hub.json<{ folder: any; entries: any[] }>(d.id, { op: 'list', path: sti(q.path) });
    const entries = r.entries.filter((e) => !isHidden(e.name)).map((e) => hub.entry(d, e));
    return { disk: hub.view(d), folder: hub.entry(d, r.folder), entries: sortRows(entries as any, str(q.sort), str(q.order)) };
  });

  f.get('/api/disks/:id/info', async (req) => hub.stat(disk(req), sti((req.query as Q).path)));

  f.get('/api/disks/:id/download', async (req, reply) => {
    const d = disk(req);
    const q = req.query as Q;
    return hub.send(req, reply, d, sti(q.path), q.inline === '1');
  });

  f.get('/api/disks/:id/thumb', async (req, reply) => {
    const d = disk(req);
    const q = req.query as Q;
    const t = await hub.thumb(d, sti(q.path), Number(q.size) > 300 ? 1024 : 256);
    if (!t) throw new HttpError(404, 'Ingen miniatyr');
    return sendFile(req, reply, t.file, 'image/webp', { cache: 'private, max-age=604800', etag: t.etag });
  });

  f.post('/api/disks/:id/folder', async (req) => {
    const d = disk(req);
    const b = (req.body ?? {}) as Q;
    const path = sti(b.path);
    const create = async (path: string) => hub.entry(d, await hub.json(d.id, { op: 'mkdir', path }));
    try {
      return await create(path);
    } catch (e) {
      if (b.conflict !== 'rename' || !(e instanceof HttpError && e.status === 409) || path === '/') throw e;
      const dir = parentPath(path);
      const list = await hub.json<{ entries: { name: string }[] }>(d.id, { op: 'list', path: dir });
      const taken = new Set(list.entries.map(row => row.name));
      if (!taken.has(baseName(path))) throw e;
      return create(joinPath(dir, freeFolderName(baseName(path), n => taken.has(n))));
    }
  });

  f.post('/api/disks/:id/move', async (req) => {
    const d = disk(req);
    const b = (req.body ?? {}) as Q;
    const from = sti(b.from);
    const to = b.name !== undefined ? `${from.slice(0, from.lastIndexOf('/')) || ''}/${checkName(String(b.name))}` : sti(b.to);
    return hub.entry(d, await hub.json(d.id, { op: 'move', path: from, to: normPath(to), overwrite: b.overwrite === true }));
  });

  f.delete('/api/disks/:id/files', async (req) => {
    const d = disk(req);
    const q = req.query as Q;
    const paths = Array.isArray(q.path) ? q.path : [q.path];
    for (const p of paths) {
      const s = sti(p);
      if (s === '/') throw new HttpError(400, 'Roten kan ikke slettes');
      await hub.json(d.id, { op: 'delete', path: s });
    }
    return { ok: true };
  });

  f.get('/api/disks/:id/search', async (req) => {
    const d = disk(req);
    const q = req.query as Q;
    const r = await hub.json<{ entries: any[]; truncated: boolean }>(d.id, { op: 'search', q: String(q.q ?? '').slice(0, 200), path: sti(q.path) });
    return { entries: r.entries.map((e) => hub.entry(d, e)), truncated: r.truncated };
  });

  /** Kopier en fil fra disken til Min Drive (for å dele den, eller ha den med når disken er av). Teller i kvoten. */
  f.post('/api/disks/:id/copy-to-drive', async (req) => {
    const d = disk(req);
    const u = requireUser(req);
    const b = (req.body ?? {}) as Q;
    const e = await hub.stat(d, sti(b.path));
    if (e.type !== 'file') throw new HttpError(400, 'Bare filer kan kopieres til Drive ennå');
    // Navnet kommer fra Lager (en annen maskin): sjekkes som alle andre navn, så det aldri blir en sti ut av mappa.
    const navn = checkName(String(e.name ?? ''));
    const target = b.parent_id ? resolveTarget(app.ctx.store, u, { parent_id: b.parent_id, name: navn }) : { ownerId: u.id, path: `/${navn}` };
    const { db, store } = app.ctx;
    const quota = db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE id = ?', target.ownerId)?.quota_bytes;
    let max = Infinity;
    if (quota != null) {
      const used = db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE owner_id = ? AND type = 'file'`, target.ownerId)!.n;
      max = Math.max(0, quota - used);
    }
    const got = await receive(store, hub.les(d.id, e.path, 0, Math.max(0, e.size - 1)), max);
    const row = await store.commit(target.ownerId, target.path, got.tmp, { size: got.size, etag: got.etag, mtime: e.mtime, conflict: 'rename', device: d.name });
    return store.entry(row, u.id);
  });

  void f.register(async (s) => {
    rawBody(s);
    s.put('/api/disks/:id/upload', async (req) => {
      const d = disk(req);
      const q = req.query as Q;
      const num = (v: unknown) => (v === undefined || v === '' ? undefined : Number(v));
      const r = await hub.json<{ done: boolean; entry?: any; offset?: number; size?: number }>(d.id, {
        op: 'write', path: sti(q.path), offset: num(q.offset) ?? 0, total: num(q.total), mtime: num(q.mtime), conflict: str(q.conflict),
      }, req.body as Readable);
      return r.done ? hub.entry(d, r.entry) : { offset: r.offset, size: r.size, done: false };
    });
  });

  // ---------- for Lager (nøkkelen fra koblingen) ----------

  f.post('/api/lager/pair', async (req) => {
    på();
    return hub.koble(req.ip, (req.body ?? {}) as Q);
  });

  f.post('/api/lager/poll', async (req, reply) => {
    på();
    const d = hub.fraLager(req);
    return { jobs: await hub.poll(d, req, reply) };
  });

  f.get('/api/lager/jobs/:job/body', async (req, reply) => {
    const d = hub.fraLager(req);
    reply.header('content-type', 'application/octet-stream');
    return reply.send(hub.body(d, (req.params as { job: string }).job));
  });

  void f.register(async (s) => {
    rawBody(s);
    s.post('/api/lager/jobs/:job', async (req) => {
      const d = hub.fraLager(req);
      await hub.resultat(d, (req.params as { job: string }).job, req);
      return { ok: true };
    });
  });

  // ---------- for Skjold Backup (tjenestetoken med backup.les) ----------

  const backup = async (req: FastifyRequest) => {
    på();
    const r = await hub.sjekker.sjekk(fraHeader(req.headers), { scope: ['backup.les'] });
    if (!r.ok) throw new HttpError(401, `Ugyldig tjenestetoken: ${r.feil}`);
    if (r.kind && r.kind !== 'skjold-backup') throw new HttpError(403, 'Bare Skjold Backup kan lese diskene');
    return r;
  };
  const backupDisk = (req: FastifyRequest) => {
    const d = hub.disk((req.params as { id: string }).id);
    // Bryteren av (eller disken borte): som om den ikke finnes.
    if (!d || !d.backup) throw new HttpError(404, 'Disken er ikke med i backup');
    return d;
  };

  f.get('/api/skjold/lager', async (req) => {
    await backup(req);
    const rows = app.ctx.db.all<DiskRow & { username: string; uname: string }>(
      'SELECT d.*, u.username, u.name AS uname FROM disks d JOIN users u ON u.id = d.user_id WHERE d.backup = 1 ORDER BY d.name COLLATE NOCASE');
    return {
      disks: rows.map((d) => ({ id: d.id, name: d.name, owner: { username: d.username, name: d.uname || d.username }, online: hub.online(d.id), total_bytes: d.total_bytes, free_bytes: d.free_bytes, backup_at: d.backup_at, version: d.version })),
    };
  });

  /** Hele treet, i sider (`etter` = siste sti fra forrige side). */
  f.get('/api/skjold/lager/:id/tre', async (req) => {
    await backup(req);
    const d = backupDisk(req);
    const q = req.query as Q;
    return hub.json(d.id, { op: 'tree', after: str(q.etter) ?? '', limit: Math.min(20_000, Math.max(1, Number(q.grense) || 20_000)) });
  });

  f.get('/api/skjold/lager/:id/fil', async (req, reply) => {
    await backup(req);
    const d = backupDisk(req);
    return hub.send(req, reply, d, sti((req.query as Q).path), false);
  });
}
