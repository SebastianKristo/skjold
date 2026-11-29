import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import type { PathMap } from './config.js';
import type { Ctx } from './context.js';
import { getSetting } from './context.js';
import { one } from './db.js';
import { insertAsset, processNew, sha1File } from './assets.js';
import { refreshCover } from './faces.js';
import { mediaType } from './media/images.js';
import { randomKey } from './auth.js';

/**
 * Import fra Immich via Immichs offentlige API (https://api.immich.app), med URL og API-nøkkel
 * (header `x-api-key`). Virker med Immich 1.1xx, 2.x og 3.x: listen over assets hentes med
 * `POST /api/search/metadata` (side for side med `page`/`nextPage`, eller `cursor`/`nextCursor` i nyere versjoner).
 *
 * To moduser:
 * - `link`: Immichs bibliotek er montert skrivebeskyttet hos oss. Vi bruker de samme originalfilene og
 *   finner dem via `originalPath` med stioversettelsen (f.eks. /usr/src/app/upload → /immich).
 * - `copy`: originalene lastes ned (`GET /api/assets/:id/original`) til UPLOAD_DIR/<bruker>/<år>/<måned>/.
 *
 * Ansiktsboksene og personene tas med. Immich gir ikke ut innebyggingene, så de lages av bilder/ml når
 * ansikts-jobben kjører: ML-ansiktene kobles til Immich-boksene etter overlapp.
 */

// ---------- typer fra Immichs API (bare feltene vi bruker) ----------
export interface ImmichExif {
  dateTimeOriginal?: string | null;
  timeZone?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  city?: string | null;
  country?: string | null;
  make?: string | null;
  model?: string | null;
  lensModel?: string | null;
  iso?: number | null;
  fNumber?: number | null;
  exposureTime?: string | null;
  focalLength?: number | null;
  orientation?: string | null;
  description?: string | null;
  exifImageWidth?: number | null;
  exifImageHeight?: number | null;
  fileSizeInByte?: number | null;
}
export interface ImmichAsset {
  id: string;
  type: 'IMAGE' | 'VIDEO' | 'AUDIO' | 'OTHER';
  originalPath: string;
  originalFileName: string;
  fileCreatedAt: string;
  localDateTime?: string;
  checksum?: string;
  isFavorite?: boolean;
  isArchived?: boolean;
  isTrashed?: boolean;
  visibility?: 'archive' | 'timeline' | 'hidden' | 'locked';
  livePhotoVideoId?: string | null;
  duration?: string | null;
  thumbhash?: string | null;
  width?: number | null;
  height?: number | null;
  exifInfo?: ImmichExif;
  tags?: { id: string; name: string; value: string }[];
}
export interface ImmichFace {
  id: string;
  boundingBoxX1: number;
  boundingBoxY1: number;
  boundingBoxX2: number;
  boundingBoxY2: number;
  imageWidth: number;
  imageHeight: number;
  person?: { id: string; name?: string } | null;
}
export interface ImmichPerson {
  id: string;
  name?: string | null;
  birthDate?: string | null;
  isHidden?: boolean;
}
export interface ImmichAlbum {
  id: string;
  albumName: string;
  description?: string | null;
  albumThumbnailAssetId?: string | null;
  assetCount?: number;
  assets?: ImmichAsset[];
}

export class ImmichError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export class ImmichClient {
  readonly base: string;
  constructor(url: string, private apiKey: string, private fetcher: typeof fetch = fetch) {
    this.base = url.replace(/\/+$/, '').replace(/\/api$/, '');
  }

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    const r = await this.fetcher(`${this.base}/api${path}`, {
      ...init,
      headers: { 'x-api-key': this.apiKey, accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(60_000),
    });
    if (r.status === 401 || r.status === 403) throw new ImmichError('Immich godtok ikke API-nøkkelen', r.status);
    if (!r.ok) throw new ImmichError(`Immich svarte ${r.status} på ${path}`, r.status);
    return (await r.json()) as T;
  }

  async test(): Promise<{ version: string | null; user: { id: string; email: string; name: string } }> {
    const user = await this.req<{ id: string; email: string; name: string }>('/users/me');
    const about = await this.req<{ version?: string }>('/server/about').catch(() => ({ version: undefined }));
    return { version: about.version ?? null, user: { id: user.id, email: user.email, name: user.name } };
  }

  async count(): Promise<number | null> {
    const s = await this.req<{ images?: number; videos?: number; total?: number }>('/assets/statistics').catch(() => null);
    return s ? s.total ?? (s.images ?? 0) + (s.videos ?? 0) : null;
  }

  /** Alle assets til brukeren som eier API-nøkkelen, side for side. */
  async *assets(extra: Record<string, unknown> = {}): AsyncGenerator<ImmichAsset> {
    let page: number | string | undefined = 1;
    let cursor: string | undefined;
    for (let guard = 0; guard < 100_000; guard++) {
      const body: Record<string, unknown> = { size: 250, withExif: true, ...extra };
      if (cursor) body.cursor = cursor;
      else body.page = Number(page);
      const r = await this.req<{ assets: { items: ImmichAsset[]; nextPage?: string | null; nextCursor?: string | null } }>('/search/metadata', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      for (const a of r.assets.items) yield a;
      if (r.assets.nextCursor) cursor = r.assets.nextCursor;
      else if (r.assets.nextPage) page = r.assets.nextPage;
      else return;
    }
  }

  asset(id: string) {
    return this.req<ImmichAsset>(`/assets/${encodeURIComponent(id)}`);
  }

  faces(assetId: string) {
    return this.req<ImmichFace[]>(`/faces?id=${encodeURIComponent(assetId)}`);
  }

  async people(): Promise<ImmichPerson[]> {
    const out: ImmichPerson[] = [];
    for (let page = 1; page < 1000; page++) {
      const r = await this.req<{ people: ImmichPerson[]; hasNextPage?: boolean }>(`/people?withHidden=true&page=${page}&size=500`);
      out.push(...r.people);
      if (!r.hasNextPage || !r.people.length) break;
    }
    return out;
  }

  async albums(): Promise<ImmichAlbum[]> {
    const own = await this.req<ImmichAlbum[]>('/albums');
    const shared = await this.req<ImmichAlbum[]>('/albums?shared=true').catch(() => []);
    const seen = new Set<string>();
    return [...own, ...shared].filter((a) => !seen.has(a.id) && seen.add(a.id));
  }

  /** Asset-ID-ene i et album. Eldre Immich gir dem i albumet; nyere må søkes opp. */
  async albumAssetIds(id: string): Promise<string[]> {
    const a = await this.req<ImmichAlbum>(`/albums/${encodeURIComponent(id)}`);
    if (Array.isArray(a.assets)) return a.assets.map((x) => x.id);
    const ids: string[] = [];
    for await (const x of this.assets({ albumIds: [id], withExif: false })) ids.push(x.id);
    return ids;
  }

  async download(id: string, dest: string): Promise<void> {
    const r = await this.fetcher(`${this.base}/api/assets/${encodeURIComponent(id)}/original`, {
      headers: { 'x-api-key': this.apiKey },
      signal: AbortSignal.timeout(60 * 60_000),
    });
    if (!r.ok || !r.body) throw new ImmichError(`Kunne ikke laste ned ${id} (${r.status})`, r.status);
    await pipeline(Readable.fromWeb(r.body as unknown as WebReadableStream), createWriteStream(dest));
  }
}

/** Bytt ut det lengste prefikset som passer. «/usr/src/app/upload/library/x.jpg» → «/immich/library/x.jpg». */
export function translatePath(p: string, maps: PathMap[]): string {
  let best: PathMap | null = null;
  for (const m of maps) {
    const from = m.from.replace(/\/+$/, '');
    if ((p === from || p.startsWith(`${from}/`)) && (!best || from.length > best.from.replace(/\/+$/, '').length)) best = m;
  }
  if (!best) return p;
  const from = best.from.replace(/\/+$/, '');
  return best.to.replace(/\/+$/, '') + p.slice(from.length);
}

/** Kjente steder Immich har filene inne i sin container: /data (nyere) og /usr/src/app/upload (eldre). */
const IMMICH_PREFIKS = ['/data', '/usr/src/app/upload'];

/**
 * Finn filen lokalt. Først med stioversettelsen. Finnes den ikke, prøves Immich sine vanlige stier mot mappen der
 * Immich-biblioteket er montert (`root`, standard /immich), også når brukeren har montert en undermappe (f.eks.
 * library/). Treffet huskes som en ny oversettelse, så resten av importen går rett på.
 */
export function findLocal(p: string, maps: PathMap[], root: string, finnes: (f: string) => boolean = existsSync): { path: string; learned?: PathMap } {
  const direkte = translatePath(p, maps);
  if (finnes(direkte)) return { path: direkte };
  const prefikser = [...new Set([...maps.map((m) => m.from.replace(/\/+$/, '')), ...IMMICH_PREFIKS])];
  for (const pre of prefikser) {
    if (!p.startsWith(`${pre}/`)) continue;
    const deler = p.slice(pre.length + 1).split('/').filter(Boolean);
    for (let drop = 0; drop <= Math.min(3, deler.length - 1); drop++) {
      const kandidat = [root.replace(/\/+$/, ''), ...deler.slice(drop)].join('/');
      if (finnes(kandidat)) return { path: kandidat, learned: { from: [pre, ...deler.slice(0, drop)].join('/'), to: root.replace(/\/+$/, '') } };
    }
  }
  return { path: direkte };
}

export interface ImportOptions {
  owner_id: string;
  mode: 'link' | 'copy';
  albums: boolean;
  people: boolean;
  favorites: boolean;
  tags: boolean;
  archived: boolean;
  path_map: PathMap[];
  /** I link-modus: last ned filen hvis den ikke finnes på stien. */
  copy_missing: boolean;
}

export interface ImportProgress {
  state: 'idle' | 'running' | 'done' | 'failed';
  phase?: string;
  total: number | null;
  done: number;
  imported: number;
  linked: number;
  copied: number;
  existing: number;
  skipped: number;
  failed: number;
  /** Filer som ikke fantes på stien (link-modus). */
  missing: number;
  albums: number;
  people: number;
  faces: number;
  errors: string[];
  started_at?: string;
  finished_at?: string;
}

const emptyProgress = (): ImportProgress => ({
  state: 'idle', total: null, done: 0, imported: 0, linked: 0, copied: 0, existing: 0, skipped: 0, failed: 0, missing: 0, albums: 0, people: 0, faces: 0, errors: [],
});

/** «2023-06-01T12:00:00.000Z» (Immichs localDateTime er lokal tid skrevet som UTC) → «2023-06-01 12:00:00». */
const localFrom = (s?: string | null) => (s ? s.slice(0, 19).replace('T', ' ') : null);
const hexChecksum = (b64?: string) => {
  if (!b64) return null;
  const buf = Buffer.from(b64, 'base64');
  return buf.length === 20 ? buf.toString('hex') : null;
};
const durationMs = (d?: string | null) => {
  const m = d?.match(/^(\d+):(\d+):(\d+(?:\.\d+)?)$/);
  return m ? Math.round((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000) : null;
};

export class ImmichImporter {
  progress: ImportProgress = emptyProgress();
  private running: Promise<void> | null = null;

  constructor(private ctx: Ctx) {}

  async client(): Promise<ImmichClient> {
    const s = await getSetting<{ url: string; api_key: string }>(this.ctx.sql, 'immich');
    if (!s) throw new ImmichError('Legg inn adressen og API-nøkkelen til Immich først');
    return new ImmichClient(s.url, s.api_key, this.ctx.fetch);
  }

  start(opts: ImportOptions): boolean {
    if (this.running) return false;
    this.progress = { ...emptyProgress(), state: 'running', phase: 'starter', started_at: new Date().toISOString() };
    this.running = this.run(opts)
      .then(() => {
        this.progress.state = 'done';
      })
      .catch((e) => {
        this.progress.state = 'failed';
        this.note(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        this.progress.finished_at = new Date().toISOString();
        this.progress.phase = undefined;
        this.running = null;
      });
    return true;
  }

  /** Vent til importen er ferdig (brukes i tester). */
  async wait() {
    await this.running;
  }

  private note(msg: string) {
    this.progress.errors.push(msg);
    if (this.progress.errors.length > 50) this.progress.errors.shift();
    this.ctx.log.warn(`Immich-import: ${msg}`);
  }

  private async run(o: ImportOptions) {
    const { sql } = this.ctx;
    const im = await this.client();
    const p = this.progress;
    p.total = await im.count();

    // 1. Personer (med navn) først, så ansiktene kan kobles til dem.
    const personMap = new Map<string, string>();
    if (o.people) {
      p.phase = 'personer';
      for (const ip of await im.people()) {
        const name = ip.name?.trim() || null;
        const existing = await one<{ id: string }>(sql, 'SELECT id FROM people WHERE owner_id = $1 AND immich_id = $2', [o.owner_id, ip.id]);
        if (existing) {
          await sql.query('UPDATE people SET name = COALESCE(name, $2), birth_date = COALESCE(birth_date, $3), updated_at = now() WHERE id = $1', [existing.id, name, ip.birthDate || null]);
          personMap.set(ip.id, existing.id);
        } else {
          const [row] = await sql.query<{ id: string }>(
            'INSERT INTO people (owner_id, name, birth_date, is_hidden, immich_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
            [o.owner_id, name, ip.birthDate || null, Boolean(ip.isHidden), ip.id],
          );
          personMap.set(ip.id, row.id);
          p.people++;
        }
      }
    }

    // 2. Assets.
    p.phase = 'bilder og videoer';
    const assetMap = new Map<string, string>();
    for await (const a of im.assets()) {
      try {
        const id = await this.importAsset(im, a, o, personMap);
        if (id) assetMap.set(a.id, id);
      } catch (e) {
        p.failed++;
        this.note(`${a.originalFileName}: ${e instanceof Error ? e.message : String(e)}`);
      }
      p.done++;
      // Finnes ingen av de første filene, er Immich-mappen ikke montert riktig. Stopp med en forklaring i stedet for
      // å la tusenvis av bilder feile.
      if (o.mode === 'link' && !o.copy_missing && p.linked === 0 && p.missing >= 25 && p.missing === p.failed) {
        throw new Error(`Fant ingen av Immich-filene under ${this.ctx.config.immichRoot}. Velg mappen Immich lagrer bildene i ` +
          '(den Immich har som /data, «UPLOAD_LOCATION») som «Immich-biblioteket» på skjold-bilder-containeren og start på nytt, ' +
          'eller velg «Kopier via API-et», så lastes filene ned fra Immich.');
      }
    }

    // 3. Album.
    if (o.albums) {
      p.phase = 'album';
      for (const al of await im.albums()) {
        try {
          let albumId = (await one<{ id: string }>(sql, 'SELECT id FROM albums WHERE owner_id = $1 AND immich_id = $2', [o.owner_id, al.id]))?.id;
          if (!albumId) {
            const [row] = await sql.query<{ id: string }>(
              'INSERT INTO albums (owner_id, name, description, immich_id) VALUES ($1, $2, $3, $4) RETURNING id',
              [o.owner_id, al.albumName || 'Uten navn', al.description ?? '', al.id],
            );
            albumId = row.id;
            p.albums++;
          }
          const ids = (await im.albumAssetIds(al.id)).map((x) => assetMap.get(x)).filter((x): x is string => Boolean(x));
          if (ids.length) {
            await sql.query(
              `INSERT INTO album_assets (album_id, asset_id, added_by) SELECT $1, unnest($2::uuid[]), $3 ON CONFLICT DO NOTHING`,
              [albumId, ids, o.owner_id],
            );
          }
          const cover = al.albumThumbnailAssetId ? assetMap.get(al.albumThumbnailAssetId) : undefined;
          if (cover) await sql.query('UPDATE albums SET cover_asset_id = $2 WHERE id = $1 AND cover_asset_id IS NULL', [albumId, cover]);
        } catch (e) {
          this.note(`Albumet «${al.albumName}»: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }

    if (o.people) for (const id of personMap.values()) await refreshCover(sql, id);
  }

  /** Importerer én asset. Gir vår ID, eller null hvis den ble hoppet over. */
  private async importAsset(im: ImmichClient, a: ImmichAsset, o: ImportOptions, personMap: Map<string, string>, isLivePart = false): Promise<string | null> {
    const { sql, storage, geocoder } = this.ctx;
    const p = this.progress;
    const archived = a.isArchived || a.visibility === 'archive';
    if (a.isTrashed || a.visibility === 'locked' || (a.visibility === 'hidden' && !isLivePart) || (archived && !o.archived) || (a.type !== 'IMAGE' && a.type !== 'VIDEO')) {
      p.skipped++;
      return null;
    }
    // Allerede importert (eller samme fil finnes fra før)?
    let ours = (await one<{ id: string }>(sql, 'SELECT id FROM assets WHERE owner_id = $1 AND immich_id = $2', [o.owner_id, a.id]))?.id;
    const hex = hexChecksum(a.checksum);
    if (!ours && hex) {
      ours = (await one<{ id: string }>(sql, 'SELECT id FROM assets WHERE owner_id = $1 AND checksum = $2', [o.owner_id, hex]))?.id;
      if (ours) await sql.query('UPDATE assets SET immich_id = COALESCE(immich_id, $2) WHERE id = $1', [ours, a.id]);
    }
    const ex = a.exifInfo ?? {};
    const takenAt = ex.dateTimeOriginal ?? a.fileCreatedAt;
    if (ours) {
      p.existing++;
      await this.applyFlags(ours, a, o);
      return ours;
    }

    const type = a.type === 'VIDEO' ? 'video' : 'image';
    let path: string;
    const source = 'immich' as const;
    const funnet = findLocal(a.originalPath, o.path_map, this.ctx.config.immichRoot);
    if (funnet.learned) {
      o.path_map.unshift(funnet.learned);
      this.note(`Fant Immich-filene: ${funnet.learned.from} → ${funnet.learned.to}`);
    }
    const local = funnet.path;
    if (o.mode === 'link' && existsSync(local)) {
      path = local;
      p.linked++;
    } else if (o.mode === 'link' && !o.copy_missing) {
      p.missing++;
      throw new Error(`Finner ikke ${local}. Sjekk stioversettelsen, eller velg «copy».`);
    } else {
      const dest = await storage.uploadPath(o.owner_id, new Date(takenAt), a.originalFileName || `${a.id}${type === 'video' ? '.mp4' : '.jpg'}`);
      const tmp = join(storage.tmpDir, `immich-${randomKey(8)}`);
      await mkdir(storage.tmpDir, { recursive: true });
      try {
        await im.download(a.id, tmp);
        await rename(tmp, dest);
      } catch (e) {
        await rm(tmp, { force: true });
        throw e;
      }
      path = dest;
      p.copied++;
    }
    if (!mediaType(path) && !mediaType(a.originalFileName)) throw new Error('Ukjent filtype');
    const st = await stat(path);
    const checksum = await sha1File(path);
    const r = await insertAsset(sql, {
      owner_id: o.owner_id, type, original_path: path, original_name: a.originalFileName, checksum, file_size: st.size,
      file_mtime: st.mtime, source, taken_at: new Date(takenAt), local_taken_at: localFrom(a.localDateTime ?? takenAt), immich_id: a.id,
    });
    if (r.duplicate) {
      // Samme fil fantes fra før med en annen sti. Kopien vår trengs ikke.
      if (storage.owns(path)) await rm(path, { force: true });
      await sql.query('UPDATE assets SET immich_id = COALESCE(immich_id, $2) WHERE id = $1', [r.id, a.id]);
      p.existing++;
      await this.applyFlags(r.id, a, o);
      return r.id;
    }
    const lat = ex.latitude ?? null;
    const lon = ex.longitude ?? null;
    const place = lat !== null && lon !== null ? geocoder.lookup(lat, lon) : { city: null, country: null };
    await sql.query(
      `UPDATE assets SET timezone = $2, lat = $3, lon = $4, city = $5, country = $6, camera_make = $7, camera_model = $8, lens = $9,
              iso = $10, aperture = $11, shutter = $12, focal_length = $13, description = $14, width = $15, height = $16,
              duration_ms = $17, thumbhash = $18
        WHERE id = $1`,
      [
        r.id, ex.timeZone ?? null, lat, lon, place.city ?? ex.city ?? null, place.country ?? ex.country ?? null,
        ex.make ?? null, ex.model ?? null, ex.lensModel ?? null, ex.iso ?? null, ex.fNumber ?? null, ex.exposureTime ?? null,
        ex.focalLength ?? null, ex.description || null, a.width ?? ex.exifImageWidth ?? null, a.height ?? ex.exifImageHeight ?? null,
        durationMs(a.duration), a.thumbhash ?? null,
      ],
    );
    await this.applyFlags(r.id, a, o);

    // Detaljene: stikkord og Live Photo-videoen.
    const detail = o.tags || a.livePhotoVideoId ? await im.asset(a.id).catch(() => a) : a;
    if (o.tags) {
      for (const t of detail.tags ?? []) {
        const name = (t.value || t.name || '').trim();
        if (!name) continue;
        const [tag] = await sql.query<{ id: string }>(
          `INSERT INTO tags (owner_id, name) VALUES ($1, $2) ON CONFLICT (owner_id, lower(name)) DO UPDATE SET name = tags.name RETURNING id`,
          [o.owner_id, name],
        );
        await sql.query(`INSERT INTO asset_tags (asset_id, tag_id, source) VALUES ($1, $2, 'immich') ON CONFLICT DO NOTHING`, [r.id, tag.id]);
      }
    }
    if (o.people) {
      for (const f of await im.faces(a.id).catch(() => [] as ImmichFace[])) {
        if (!f.imageWidth || !f.imageHeight) continue;
        const person = f.person?.id ? personMap.get(f.person.id) ?? null : null;
        const c = (v: number, d: number) => Math.min(1, Math.max(0, v / d));
        await sql.query(
          `INSERT INTO faces (asset_id, owner_id, person_id, x1, y1, x2, y2, score, source, immich_id) VALUES ($1, $2, $3, $4, $5, $6, $7, 1, 'immich', $8)`,
          [r.id, o.owner_id, person, c(f.boundingBoxX1, f.imageWidth), c(f.boundingBoxY1, f.imageHeight), c(f.boundingBoxX2, f.imageWidth), c(f.boundingBoxY2, f.imageHeight), f.id],
        );
        p.faces++;
      }
    }
    if (detail.livePhotoVideoId && !isLivePart) {
      const v = await im.asset(detail.livePhotoVideoId).catch(() => null);
      const vid = v ? await this.importAsset(im, v, o, personMap, true).catch(() => null) : null;
      if (vid) await sql.query('UPDATE assets SET live_photo_video_id = $2 WHERE id = $1', [r.id, vid]);
    }
    p.imported++;
    await processNew(this.ctx, r.id);
    return r.id;
  }

  private async applyFlags(id: string, a: ImmichAsset, o: ImportOptions) {
    const archived = Boolean(a.isArchived || a.visibility === 'archive');
    await this.ctx.sql.query(
      `UPDATE assets SET is_favorite = CASE WHEN $2 THEN true ELSE is_favorite END, is_archived = CASE WHEN $3 THEN true ELSE is_archived END WHERE id = $1`,
      [id, o.favorites && Boolean(a.isFavorite), o.archived && archived],
    );
  }
}
