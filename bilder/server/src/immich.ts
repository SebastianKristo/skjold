import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import sharp from 'sharp';
import type { PathMap } from './config.js';
import type { Ctx } from './context.js';
import { getSetting } from './context.js';
import { one, type Sql } from './db.js';
import { insertAsset, processNew, sha1File } from './assets.js';
import { moveAssets } from './folders.js';
import { refreshCover } from './faces.js';
import { makeThumbs, mediaType } from './media/images.js';
import { randomKey } from './auth.js';
import { learnedMaps, rememberMap } from './relocate.js';
import { koblImmichStabel } from './stabler.js';

/**
 * Import fra Immich, for alle Immich-brukerne. Hver Immich-bruker kobles til en Bilder-bruker (tabellen
 * `immich_users`), og får sine egne bilder, album, favoritter, arkiv, personer, ansikter og stikkord. Delte album i
 * Immich blir delte album her (album_members) mellom de samme brukerne.
 *
 * Kilden er en av to:
 * - **API-et** (https://api.immich.app, header `x-api-key`). Med en admin-nøkkel ser vi alle brukerne
 *   (`GET /api/admin/users`), men Immich gir bare ut innholdet til brukeren som eier nøkkelen. Andre brukere trenger
 *   derfor sin egen API-nøkkel i koblingstabellen.
 * - **Databasen** til Immich (`IMMICH_DB_URL`, bare lesing). Da leses alle brukerne og alt innholdet direkte, uten
 *   nøkler. Filene må være montert (link-modus), eller lastes ned via API-et for brukere som har nøkkel.
 *
 * To moduser for filene:
 * - `link`: Immichs bibliotek er montert skrivebeskyttet hos oss. Vi bruker de samme originalfilene og finner dem via
 *   `originalPath` med stioversettelsen (se `findLocal`). Immich sin opprinnelige sti lagres i `assets.immich_path`,
 *   så filen kan finnes igjen hvis monteringen endres (se relocate.ts).
 * - `copy`: originalene lastes ned (`GET /api/assets/:id/original`) til UPLOAD_DIR/<bruker>/<år>/<måned>/.
 *
 * Miniatyrene og forhåndsvisningene Immich allerede har laget (thumbs/…-thumbnail.webp og -preview.jpeg, også
 * stillbildet av videoer) tas med, så bildene og videoene vises med en gang. Køen lager dem da ikke på nytt.
 *
 * Ansiktsboksene og personene tas med. Immich gir ikke ut innebyggingene, så de lages av bilder/ml når
 * ansikts-jobben kjører: ML-ansiktene kobles til Immich-boksene etter overlapp.
 *
 * Partnerdeling i Immich (en bruker ser en annens tidslinje) har ikke noe tilsvarende i Bilder ennå. Den telles i
 * fremdriften (`partners`) og står i dokumentasjonen, men importeres ikke.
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
  ownerId?: string;
  type: 'IMAGE' | 'VIDEO' | 'AUDIO' | 'OTHER';
  originalPath: string;
  originalFileName: string;
  fileCreatedAt: string;
  localDateTime?: string;
  checksum?: string;
  /** Id-en bildet har på telefonen som lastet det opp (iOS: PHAsset-id). Skjold Bilder-appen bruker samme id. */
  deviceAssetId?: string | null;
  isFavorite?: boolean;
  isArchived?: boolean;
  isTrashed?: boolean;
  /** Eldre Immich: false for den skjulte videodelen av et Live Photo. */
  isVisible?: boolean;
  visibility?: 'archive' | 'timeline' | 'hidden' | 'locked';
  livePhotoVideoId?: string | null;
  duration?: string | null;
  thumbhash?: string | null;
  width?: number | null;
  height?: number | null;
  exifInfo?: ImmichExif;
  tags?: { id: string; name: string; value: string }[];
  /** Fra databasen: stiene til miniatyren og forhåndsvisningen Immich har laget. */
  files?: { thumbnail?: string | null; preview?: string | null };
  /** Stabelen i Immich (serieopptak og bilder brukeren har stablet). Fra databasen bare `id`. */
  stack?: { id: string; primaryAssetId?: string | null } | null;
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
  ownerId?: string;
  owner?: { id: string };
  /** Immich 1.1xx og nyere. */
  albumUsers?: { user: { id: string }; role?: 'editor' | 'viewer' }[];
  /** Eldre Immich. */
  sharedUsers?: { id: string }[];
}
export interface ImmichUser {
  id: string;
  email: string;
  name: string;
  /** Har Immich et profilbilde for brukeren? (hentes med `avatar()`). */
  has_avatar: boolean;
  /** Stien til profilbildet (bare fra databasen). */
  avatar_path?: string | null;
  is_admin?: boolean;
}
/** Et album med eier og medlemmer, felles for API og database. */
export interface AlbumInfo {
  id: string;
  name: string;
  description: string;
  cover: string | null;
  ownerId: string;
  members: { userId: string; role: 'editor' | 'viewer' }[];
}

export class ImmichError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

/** Det importen trenger av én Immich-bruker (API-klienten med brukerens nøkkel, eller databasen). */
export interface UserSource {
  count(): Promise<number | null>;
  assets(): AsyncGenerator<ImmichAsset>;
  asset(id: string): Promise<ImmichAsset | null>;
  faces(assetId: string): Promise<ImmichFace[]>;
  people(): Promise<ImmichPerson[]>;
  albumAssetIds(albumId: string): Promise<string[]>;
  /** Last ned originalen. Kaster hvis det ikke går (f.eks. database uten API-nøkkel). */
  download(id: string, dest: string): Promise<void>;
  /** Lagre miniatyren eller forhåndsvisningen Immich har laget. false hvis den ikke finnes. */
  thumbnail(a: ImmichAsset, size: 'thumbnail' | 'preview', dest: string): Promise<boolean>;
}

/** Hele Immich: brukerne, albumene (med deling), partnerdeling og innholdet per bruker. */
export interface ImmichSource {
  readonly kind: 'api' | 'db';
  users(): Promise<ImmichUser[]>;
  /** Brukeren som importeres når ingen kobling er valgt (eieren av API-nøkkelen, eller den første admin). */
  defaultUserId(): Promise<string>;
  /** null: vi har ikke tilgang til innholdet (API uten nøkkel for brukeren). */
  forUser(immichUserId: string): Promise<UserSource | null>;
  albums(): Promise<AlbumInfo[]>;
  partners(): Promise<{ from: string; to: string }[]>;
  /** Profilbildet til en Immich-bruker (til koblingstabellen). */
  avatar(immichUserId: string): Promise<{ type: string; body: Buffer } | null>;
  close?(): Promise<void>;
}

export class ImmichClient implements UserSource {
  readonly base: string;
  constructor(url: string, private apiKey: string, private fetcher: typeof fetch = fetch) {
    this.base = url.replace(/\/+$/, '').replace(/\/api$/, '');
  }

  private async raw(path: string, timeout = 60_000) {
    const r = await this.fetcher(`${this.base}/api${path}`, { headers: { 'x-api-key': this.apiKey }, signal: AbortSignal.timeout(timeout) });
    if (r.status === 401 || r.status === 403) throw new ImmichError('Immich godtok ikke API-nøkkelen', r.status);
    return r;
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

  async test(): Promise<{ version: string | null; user: { id: string; email: string; name: string; isAdmin?: boolean } }> {
    const user = await this.req<{ id: string; email: string; name: string; isAdmin?: boolean }>('/users/me');
    const about = await this.req<{ version?: string }>('/server/about').catch(() => ({ version: undefined }));
    return { version: about.version ?? null, user: { id: user.id, email: user.email, name: user.name, isAdmin: user.isAdmin } };
  }

  /** Alle brukerne (krever en nøkkel fra en Immich-admin). */
  adminUsers() {
    return this.req<{ id: string; email: string; name: string; profileImagePath?: string; isAdmin?: boolean; deletedAt?: string | null }[]>('/admin/users');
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

  /** Brukerne denne brukeren deler tidslinjen sin med (partnerdeling). */
  async partners(): Promise<{ id: string }[]> {
    return this.req<{ id: string }[]>('/partners?direction=shared-by').catch(() => []);
  }

  /** Asset-ID-ene i et album. Eldre Immich gir dem i albumet; nyere må søkes opp. */
  async albumAssetIds(id: string): Promise<string[]> {
    const a = await this.req<ImmichAlbum>(`/albums/${encodeURIComponent(id)}`);
    if (Array.isArray(a.assets)) return a.assets.map((x) => x.id);
    const ids: string[] = [];
    for await (const x of this.assets({ albumIds: [id], withExif: false })) ids.push(x.id);
    return ids;
  }

  private async save(path: string, dest: string, timeout: number): Promise<boolean> {
    const r = await this.raw(path, timeout);
    if (r.status === 404) return false;
    if (!r.ok || !r.body) throw new ImmichError(`Immich svarte ${r.status} på ${path}`, r.status);
    await pipeline(Readable.fromWeb(r.body as unknown as WebReadableStream), createWriteStream(dest));
    return true;
  }

  async download(id: string, dest: string): Promise<void> {
    if (!(await this.save(`/assets/${encodeURIComponent(id)}/original`, dest, 60 * 60_000))) throw new ImmichError(`Kunne ikke laste ned ${id} (404)`, 404);
  }

  thumbnail(a: ImmichAsset, size: 'thumbnail' | 'preview', dest: string): Promise<boolean> {
    return this.save(`/assets/${encodeURIComponent(a.id)}/thumbnail?size=${size}`, dest, 120_000);
  }

  async avatar(userId: string): Promise<{ type: string; body: Buffer } | null> {
    const r = await this.raw(`/users/${encodeURIComponent(userId)}/profile-image`, 30_000).catch(() => null);
    if (!r?.ok) return null;
    return { type: r.headers.get('content-type') ?? 'image/jpeg', body: Buffer.from(await r.arrayBuffer()) };
  }
}

/** Kilden via API-et: admin-nøkkelen, og nøklene per bruker fra koblingstabellen. */
export class ApiSource implements ImmichSource {
  readonly kind = 'api' as const;
  private meId: string | null = null;
  constructor(private admin: ImmichClient, private keys: Map<string, string>, private fetcher: typeof fetch) {}

  private async me() {
    this.meId ??= (await this.admin.test()).user.id;
    return this.meId;
  }

  async users(): Promise<ImmichUser[]> {
    try {
      const list = await this.admin.adminUsers();
      return list.filter((u) => !u.deletedAt).map((u) => ({ id: u.id, email: u.email, name: u.name, has_avatar: Boolean(u.profileImagePath), is_admin: u.isAdmin }));
    } catch {
      // Ikke en admin-nøkkel: bare eieren av nøkkelen.
      const { user } = await this.admin.test();
      return [{ id: user.id, email: user.email, name: user.name, has_avatar: false }];
    }
  }

  defaultUserId() {
    return this.me();
  }

  async forUser(id: string): Promise<ImmichClient | null> {
    if (id === (await this.me())) return this.admin;
    const key = this.keys.get(id);
    return key ? new ImmichClient(this.admin.base, key, this.fetcher) : null;
  }

  /** Klientene vi har tilgang til, med brukerens Immich-ID. */
  private async clients(): Promise<[string, ImmichClient][]> {
    const out: [string, ImmichClient][] = [[await this.me(), this.admin]];
    for (const [id, key] of this.keys) if (id !== out[0][0]) out.push([id, new ImmichClient(this.admin.base, key, this.fetcher)]);
    return out;
  }

  async albums(): Promise<AlbumInfo[]> {
    const seen = new Map<string, AlbumInfo>();
    for (const [userId, c] of await this.clients()) {
      for (const al of await c.albums().catch(() => [] as ImmichAlbum[])) {
        if (seen.has(al.id)) continue;
        const members = al.albumUsers
          ? al.albumUsers.map((m) => ({ userId: m.user.id, role: m.role === 'editor' ? ('editor' as const) : ('viewer' as const) }))
          : (al.sharedUsers ?? []).map((m) => ({ userId: m.id, role: 'editor' as const }));
        seen.set(al.id, {
          id: al.id, name: al.albumName || 'Uten navn', description: al.description ?? '', cover: al.albumThumbnailAssetId ?? null,
          ownerId: al.ownerId ?? al.owner?.id ?? userId, members,
        });
      }
    }
    return [...seen.values()];
  }

  async partners() {
    const out: { from: string; to: string }[] = [];
    for (const [userId, c] of await this.clients()) for (const p of await c.partners()) out.push({ from: userId, to: p.id });
    return out;
  }

  avatar(id: string) {
    return this.admin.avatar(id);
  }

  /** API-klienten for albumets innhold: eieren, ellers et medlem vi har nøkkel for. */
  async clientFor(al: AlbumInfo): Promise<ImmichClient | null> {
    for (const id of [al.ownerId, ...al.members.map((m) => m.userId)]) {
      const c = await this.forUser(id);
      if (c) return c;
    }
    return null;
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

/** Mapper som kan ligge mellom monteringen og resten av stien (Immich sin UPLOAD_LOCATION har library/ og upload/). */
const MELLOM = ['', 'library', 'upload', 'upload/library', 'data'];

/**
 * Finn filen lokalt. Først med stioversettelsen. Finnes den ikke, prøves stien mot hver mappe i `roots` (der
 * Immich-biblioteket kan være montert: /immich, /external, /bibliotek): de første delene av stien tas bort én etter
 * én (Immich sin /data, /usr/src/app/upload, eller mappen et eksternt bibliotek har i Immich), med og uten library/
 * og upload/ imellom. Minst mappen og filnavnet må stemme. Treffet gis tilbake som en ny oversettelse, så resten
 * av importen (og jobbene) går rett på.
 */
export function findLocal(p: string, maps: PathMap[], roots: string | string[], finnes: (f: string) => boolean = existsSync): { path: string; learned?: PathMap } {
  const direkte = translatePath(p, maps);
  if (finnes(direkte)) return { path: direkte };
  const rots = (Array.isArray(roots) ? roots : [roots]).map((r) => r.replace(/\/+$/, '')).filter(Boolean);
  const deler = p.split('/').filter(Boolean);
  for (let drop = 0; drop <= deler.length - 2; drop++) {
    const rest = deler.slice(drop).join('/');
    for (const root of rots) {
      for (const mellom of MELLOM) {
        const til = mellom ? `${root}/${mellom}` : root;
        const kandidat = `${til}/${rest}`;
        if (kandidat === p) continue;
        if (finnes(kandidat)) return { path: kandidat, learned: { from: `/${deler.slice(0, drop).join('/')}`, to: til } };
      }
    }
  }
  return { path: direkte };
}

/**
 * Hvor bildene skal: biblioteket (som før), et album, eller en avlukket mappe hos brukeren. Albumet eller mappa er
 * laget før importen starter (admin-rutene), så her er det alltid en ID.
 */
export interface ImportDest {
  kind: 'library' | 'album' | 'folder';
  album_id?: string | null;
  folder_id?: string | null;
  /** Navnet på albumet eller mappa (til fremdriften). */
  name?: string;
  /**
   * Samme fil finnes allerede i biblioteket til brukeren (bare for mappe): «move» flytter den inn i mappa, «skip» lar
   * den ligge. Bilder brukeren selv har flyttet ut av en mappe, flyttes aldri tilbake.
   */
  on_duplicate?: 'move' | 'skip';
}

export interface ImportTarget {
  immich_id: string;
  user_id: string;
  dest?: ImportDest;
  /** Lagret import (`immich_imports`), så den kan kjøres igjen til samme sted. */
  rule_id?: string;
}

export interface ImportOptions {
  /** Én bruker (som før): Immich-brukeren til nøkkelen importeres til denne Bilder-brukeren. */
  owner_id?: string;
  /** Flere brukere: hver Immich-bruker til sin Bilder-bruker (og eventuelt et album eller en mappe). */
  users?: ImportTarget[];
  mode: 'link' | 'copy';
  albums: boolean;
  people: boolean;
  favorites: boolean;
  tags: boolean;
  archived: boolean;
  /** Ta med miniatyrene og forhåndsvisningene Immich har laget. */
  thumbs?: boolean;
  path_map: PathMap[];
  /** I link-modus: last ned filen hvis den ikke finnes på stien. */
  copy_missing: boolean;
}

const COUNTERS = ['imported', 'linked', 'copied', 'existing', 'skipped', 'failed', 'missing', 'people', 'faces', 'thumbs', 'relocated', 'moved', 'kept'] as const;
type Counter = (typeof COUNTERS)[number];

export interface UserProgress extends Record<Counter, number> {
  immich_id: string;
  name: string;
  email: string;
  user_id: string;
  /** Album eller avlukket mappe (mangler: biblioteket). */
  dest?: ImportDest;
  rule_id?: string;
  state: 'waiting' | 'running' | 'done' | 'failed';
  phase?: string;
  total: number | null;
  done: number;
  error?: string;
}

export interface ImportProgress extends Record<Counter, number> {
  state: 'idle' | 'running' | 'done' | 'failed';
  source?: 'api' | 'db';
  phase?: string;
  total: number | null;
  done: number;
  albums: number;
  shared_albums: number;
  /** Partnerdelinger i Immich (importeres ikke; Bilder har ikke partnerdeling). */
  partners: number;
  errors: string[];
  /** Opplysninger som ikke er feil, f.eks. «Fant Immich-filene: /data → /immich». */
  notes: string[];
  users: UserProgress[];
  started_at?: string;
  finished_at?: string;
}

const zero = () => Object.fromEntries(COUNTERS.map((k) => [k, 0])) as Record<Counter, number>;
const emptyProgress = (): ImportProgress => ({
  state: 'idle', total: null, done: 0, ...zero(), albums: 0, shared_albums: 0, partners: 0, errors: [], notes: [], users: [],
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
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Innstillingene for Immich: API (adresse og nøkkel) og/eller databasen. */
export interface ImmichSettings {
  url?: string;
  api_key?: string;
  db_url?: string;
}

export class ImmichImporter {
  progress: ImportProgress = emptyProgress();
  private running: Promise<void> | null = null;
  /** Åpner Immich sin database (byttes ut i tester med en PGlite-fixtur). */
  openDb: (url: string) => Promise<Sql> = async (url) => (await import('./db.js')).openDatabase(url);

  constructor(private ctx: Ctx) {}

  async settings(): Promise<ImmichSettings> {
    const s = (await getSetting<ImmichSettings>(this.ctx.sql, 'immich')) ?? {};
    const db_url = s.db_url || this.ctx.config.immichDbUrl;
    return { ...s, db_url };
  }

  /** API-klienten med admin-nøkkelen (som før). */
  async client(): Promise<ImmichClient> {
    const s = await this.settings();
    if (!s.url || !s.api_key) throw new ImmichError('Legg inn adressen og API-nøkkelen til Immich først');
    return new ImmichClient(s.url, s.api_key, this.ctx.fetch);
  }

  /** Kilden: databasen hvis den er satt opp, ellers API-et. */
  async source(): Promise<ImmichSource> {
    const s = await this.settings();
    const keys = new Map(
      (await this.ctx.sql.query<{ immich_id: string; api_key: string }>('SELECT immich_id, api_key FROM immich_users WHERE api_key IS NOT NULL')).map((r) => [r.immich_id, r.api_key]),
    );
    const api = s.url && s.api_key ? new ImmichClient(s.url, s.api_key, this.ctx.fetch) : null;
    if (s.db_url) {
      const { DbSource } = await import('./immich-db.js');
      const roots = this.ctx.config.immichRoots;
      return new DbSource(await this.openDb(s.db_url), {
        api: api ? new ApiSource(api, keys, this.ctx.fetch) : null,
        resolve: async (p) => findLocal(p, [...(await learnedMaps(this.ctx.sql)), ...this.ctx.config.immichPathMap], roots).path,
      });
    }
    if (!api) throw new ImmichError('Legg inn adressen og API-nøkkelen til Immich (eller Immich sin database) først');
    return new ApiSource(api, keys, this.ctx.fetch);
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
        this.note(msg(e));
      })
      .finally(() => {
        this.progress.finished_at = new Date().toISOString();
        this.progress.phase = undefined;
        this.running = null;
        const next = this.queue.shift();
        if (next) this.start(next);
      });
    return true;
  }

  /** Importer som venter på at den som går nå, blir ferdig (f.eks. en ny bruker koblet til en Immich-bruker). */
  queue: ImportOptions[] = [];

  /** Start nå, eller legg i kø hvis en import pågår. */
  startOrQueue(opts: ImportOptions): 'started' | 'queued' {
    if (this.start(opts)) return 'started';
    this.queue.push(opts);
    return 'queued';
  }

  get busy() {
    return Boolean(this.running);
  }

  /** Vent til importen er ferdig (brukes i tester). */
  async wait() {
    while (this.running) await this.running;
  }

  private note(m: string, u?: UserProgress) {
    const text = u && this.progress.users.length > 1 ? `${u.name || u.email}: ${m}` : m;
    this.progress.errors.push(text);
    if (this.progress.errors.length > 50) this.progress.errors.shift();
    this.ctx.log.warn(`Immich-import: ${text}`);
  }

  /** Noe som er verdt å vite, men ikke en feil (f.eks. hvor filene ble funnet). */
  private info(m: string) {
    if (!this.progress.notes.includes(m)) this.progress.notes.push(m);
    this.ctx.log.info(`Immich-import: ${m}`);
  }

  private bump(u: UserProgress, k: Counter, n = 1) {
    u[k] += n;
    this.progress[k] += n;
  }

  private async run(o: ImportOptions) {
    const { sql } = this.ctx;
    const src = await this.source();
    const p = this.progress;
    p.source = src.kind;
    // Oversettelser som har virket før (her eller i jobbene), så filene finnes med en gang.
    for (const m of await learnedMaps(sql)) if (!o.path_map.some((x) => x.from === m.from && x.to === m.to)) o.path_map.push(m);
    try {
      const users = await src.users();
      const targets = o.users?.length ? o.users : [{ immich_id: await src.defaultUserId(), user_id: o.owner_id! }];
      if (!targets[0].user_id) throw new Error('Velg hvem bildene skal høre til');
      p.users = targets.map((t) => {
        const iu = users.find((x) => x.id === t.immich_id);
        const dest = 'dest' in t && t.dest && t.dest.kind !== 'library' ? t.dest : undefined;
        const rule = 'rule_id' in t ? t.rule_id : undefined;
        return {
          immich_id: t.immich_id, name: iu?.name ?? '', email: iu?.email ?? '', user_id: t.user_id, ...(dest ? { dest } : {}), ...(rule ? { rule_id: rule } : {}),
          state: 'waiting' as const, total: null, done: 0, ...zero(),
        };
      });
      // Allerede importert fra før (en tidligere kjøring), så album kan peke på bilder fra alle brukerne.
      const assetMap = new Map<string, { id: string; owner: string }>();

      for (const u of p.users) {
        u.state = 'running';
        try {
          const us = await src.forUser(u.immich_id);
          if (!us) throw new Error('Mangler API-nøkkel for denne brukeren. Legg inn brukerens egen nøkkel, eller koble til Immich sin database.');
          u.total = await us.count();
          p.total = p.users.reduce<number | null>((sum, x) => (x.total === null ? sum : (sum ?? 0) + x.total), null);
          await this.importUser(us, u, o, assetMap);
          u.state = 'done';
          if (u.rule_id) await sql.query('UPDATE immich_imports SET last_run_at = now() WHERE id = $1', [u.rule_id]);
          else await sql.query('UPDATE immich_users SET last_import_at = now() WHERE immich_id = $1', [u.immich_id]);
        } catch (e) {
          u.state = 'failed';
          u.error = msg(e);
          this.note(u.error, u);
          if (p.users.length === 1) throw e;
        } finally {
          u.phase = undefined;
        }
      }

      if (o.albums) {
        p.phase = 'album';
        await this.importAlbums(src, o, assetMap);
      }
      p.partners = (await src.partners().catch(() => [])).length;
    } finally {
      await src.close?.();
    }
  }

  private async importUser(us: UserSource, u: UserProgress, o: ImportOptions, assetMap: Map<string, { id: string; owner: string }>) {
    const { sql } = this.ctx;
    const p = this.progress;
    // 1. Personer (med navn) først, så ansiktene kan kobles til dem.
    const personMap = new Map<string, string>();
    // Til en avlukket mappe: personene hører til mappa, så de ikke blandes med brukerens vanlige personer.
    const folderId = u.dest?.kind === 'folder' ? u.dest.folder_id ?? null : null;
    if (o.people) {
      u.phase = p.phase = 'personer';
      for (const ip of await us.people()) {
        const name = ip.name?.trim() || null;
        const existing = await one<{ id: string }>(
          sql,
          'SELECT id FROM people WHERE owner_id = $1 AND immich_id = $2 AND folder_id IS NOT DISTINCT FROM $3::uuid',
          [u.user_id, ip.id, folderId],
        );
        if (existing) {
          await sql.query('UPDATE people SET name = COALESCE(name, $2), birth_date = COALESCE(birth_date, $3), updated_at = now() WHERE id = $1', [existing.id, name, ip.birthDate || null]);
          personMap.set(ip.id, existing.id);
        } else {
          const [row] = await sql.query<{ id: string }>(
            'INSERT INTO people (owner_id, name, birth_date, is_hidden, immich_id, folder_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
            [u.user_id, name, ip.birthDate || null, Boolean(ip.isHidden), ip.id, folderId],
          );
          personMap.set(ip.id, row.id);
          this.bump(u, 'people');
        }
      }
    }

    // 2. Assets.
    u.phase = p.phase = 'bilder og videoer';
    for await (const a of us.assets()) {
      try {
        const id = await this.importAsset(us, a, o, u, personMap);
        if (id) assetMap.set(a.id, { id, owner: u.user_id });
      } catch (e) {
        this.bump(u, 'failed');
        this.note(`${a.originalFileName}: ${msg(e)}`, u);
      }
      u.done++;
      p.done++;
      // Finnes ingen av de første filene, er Immich-mappen ikke montert riktig. Stopp med en forklaring i stedet for
      // å la tusenvis av bilder feile.
      if (o.mode === 'link' && !o.copy_missing && u.linked === 0 && u.existing === 0 && u.missing >= 25 && u.missing === u.failed) {
        throw new Error(`Fant ingen av Immich-filene under ${this.ctx.config.immichRoots.join(', ')}. Velg mappen Immich lagrer bildene i ` +
          '(den Immich har som /data, «UPLOAD_LOCATION») som «Immich-biblioteket» på skjold-bilder-containeren og start på nytt, ' +
          'eller velg «Kopier via API-et», så lastes filene ned fra Immich.');
      }
    }
    if (o.people) for (const id of personMap.values()) await refreshCover(sql, id);
  }

  /** Album for alle brukerne: eieren får albumet, medlemmene som også importeres, får det delt. */
  private async importAlbums(src: ImmichSource, o: ImportOptions, assetMap: Map<string, { id: string; owner: string }>) {
    const { sql } = this.ctx;
    const p = this.progress;
    // Album fra Immich tas bare med for brukere som importeres til biblioteket (ikke til et album eller en mappe).
    const target = new Map(p.users.filter((u) => u.state === 'done' && !u.dest).map((u) => [u.immich_id, u.user_id]));
    const ourUsers = [...new Set(target.values())];
    for (const al of await src.albums()) {
      try {
        // Eieren importeres ikke? Da får det første medlemmet som importeres, albumet.
        const ownerImmich = target.has(al.ownerId) ? al.ownerId : al.members.find((m) => target.has(m.userId))?.userId;
        if (!ownerImmich) continue;
        const owner = target.get(ownerImmich)!;
        let albumId = (await one<{ id: string }>(sql, 'SELECT id FROM albums WHERE owner_id = $1 AND immich_id = $2', [owner, al.id]))?.id;
        if (!albumId) {
          const [row] = await sql.query<{ id: string }>(
            'INSERT INTO albums (owner_id, name, description, immich_id) VALUES ($1, $2, $3, $4) RETURNING id',
            [owner, al.name, al.description, al.id],
          );
          albumId = row.id;
          p.albums++;
        }
        const us = src instanceof ApiSource ? await src.clientFor(al) : await src.forUser(ownerImmich);
        const immichIds = us ? await us.albumAssetIds(al.id) : [];
        const missing = immichIds.filter((x) => !assetMap.has(x));
        if (missing.length) {
          const rows = await sql.query<{ id: string; owner_id: string; immich_id: string }>(
            'SELECT id, owner_id, immich_id FROM assets WHERE immich_id = ANY($1::text[]) AND owner_id = ANY($2::uuid[])',
            [missing, ourUsers],
          );
          for (const r of rows) assetMap.set(r.immich_id, { id: r.id, owner: r.owner_id });
        }
        const ours = immichIds.map((x) => assetMap.get(x)).filter((x): x is { id: string; owner: string } => Boolean(x));
        if (ours.length) {
          await sql.query(
            `INSERT INTO album_assets (album_id, asset_id, added_by) SELECT $1, unnest($2::uuid[]), unnest($3::uuid[]) ON CONFLICT DO NOTHING`,
            [albumId, ours.map((x) => x.id), ours.map((x) => x.owner)],
          );
        }
        const cover = al.cover ? assetMap.get(al.cover)?.id : undefined;
        if (cover) await sql.query('UPDATE albums SET cover_asset_id = $2 WHERE id = $1 AND cover_asset_id IS NULL', [albumId, cover]);
        // Delt album: medlemmene som også er importert. Den som har albumet fra før, beholder sin rolle.
        const members = [...al.members, { userId: al.ownerId, role: 'editor' as const }].filter((m) => target.has(m.userId) && target.get(m.userId) !== owner);
        for (const m of members) {
          await sql.query('INSERT INTO album_members (album_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [albumId, target.get(m.userId), m.role]);
        }
        if (members.length) p.shared_albums++;
      } catch (e) {
        this.note(`Albumet «${al.name}»: ${msg(e)}`);
      }
    }
  }

  /** Importerer én asset. Gir vår ID, eller null hvis den ble hoppet over. */
  private async importAsset(us: UserSource, a: ImmichAsset, o: ImportOptions, u: UserProgress, personMap: Map<string, string>, isLivePart = false): Promise<string | null> {
    const { sql, storage, geocoder } = this.ctx;
    const owner = u.user_id;
    const archived = a.isArchived || a.visibility === 'archive';
    const hidden = a.visibility === 'hidden' || a.isVisible === false;
    // Videodelen av et Live Photo (også en som Immich har hentet ut av bildet, encoded-video/…-MP.mp4) importeres bare
    // sammen med bildet, aldri som en egen video.
    const derived = /\/encoded-video\//.test(a.originalPath);
    if (a.isTrashed || a.visibility === 'locked' || ((hidden || derived) && !isLivePart) || (archived && !o.archived) || (a.type !== 'IMAGE' && a.type !== 'VIDEO')) {
      this.bump(u, 'skipped');
      return null;
    }
    // Allerede importert (eller samme fil finnes fra før, i biblioteket eller en mappe)? Samme fil importeres aldri to
    // ganger til samme bruker.
    let ours = (await one<{ id: string }>(sql, 'SELECT id FROM assets WHERE owner_id = $1 AND immich_id = $2', [owner, a.id]))?.id;
    const hex = hexChecksum(a.checksum);
    if (!ours && hex) {
      ours = (await one<{ id: string }>(sql, 'SELECT id FROM assets WHERE owner_id = $1 AND checksum = $2', [owner, hex]))?.id;
      if (ours) await sql.query('UPDATE assets SET immich_id = COALESCE(immich_id, $2) WHERE id = $1', [ours, a.id]);
    }
    // Id-en fra telefonen, så backup i appen kjenner igjen bildet uten å lese filen (POST /api/assets/exist).
    if (ours && a.deviceAssetId) await sql.query('UPDATE assets SET device_asset_id = COALESCE(device_asset_id, $2) WHERE id = $1', [ours, a.deviceAssetId]);
    const ex = a.exifInfo ?? {};
    const takenAt = ex.dateTimeOriginal ?? a.fileCreatedAt;
    if (ours) {
      if (isLivePart) this.bump(u, 'existing');
      else if (!(await this.place(ours, u))) return null;
      await this.applyFlags(ours, a, o);
      await this.refreshExisting(ours, a, o, u, us);
      // Importert før uten videodelen (eller Immich har hentet den ut siden): koble den nå.
      if (!isLivePart && a.type === 'IMAGE' && a.livePhotoVideoId) {
        const has = await one<{ v: string | null }>(sql, 'SELECT live_photo_video_id AS v FROM assets WHERE id = $1', [ours]);
        if (!has?.v) await this.importLivePart(us, a.livePhotoVideoId, ours, a, o, u, personMap);
      }
      return ours;
    }

    const type = a.type === 'VIDEO' ? 'video' : 'image';
    let path: string;
    const source = 'immich' as const;
    const funnet = findLocal(a.originalPath, o.path_map, this.ctx.config.immichRoots);
    if (funnet.learned) {
      o.path_map.unshift(funnet.learned);
      await rememberMap(sql, funnet.learned);
      this.info(`Fant Immich-filene: ${funnet.learned.from} → ${funnet.learned.to}`);
    }
    const local = funnet.path;
    if (o.mode === 'link' && existsSync(local)) {
      path = local;
      this.bump(u, 'linked');
    } else if (o.mode === 'link' && !o.copy_missing) {
      this.bump(u, 'missing');
      throw new Error(`Finner ikke ${local}. Sjekk stioversettelsen, eller velg «copy».`);
    } else {
      const dest = await storage.uploadPath(owner, new Date(takenAt), a.originalFileName || `${a.id}${type === 'video' ? '.mp4' : '.jpg'}`);
      const tmp = join(storage.tmpDir, `immich-${randomKey(8)}`);
      await mkdir(storage.tmpDir, { recursive: true });
      try {
        await us.download(a.id, tmp);
        await rename(tmp, dest);
      } catch (e) {
        await rm(tmp, { force: true });
        throw e;
      }
      path = dest;
      this.bump(u, 'copied');
    }
    if (!mediaType(path) && !mediaType(a.originalFileName)) throw new Error('Ukjent filtype');
    const st = await stat(path);
    const checksum = await sha1File(path);
    const r = await insertAsset(sql, {
      owner_id: owner, type, original_path: path, original_name: a.originalFileName, checksum, file_size: st.size,
      file_mtime: st.mtime, source, taken_at: new Date(takenAt), local_taken_at: localFrom(a.localDateTime ?? takenAt), immich_id: a.id,
      device_asset_id: a.deviceAssetId ?? null,
      folder_id: u.dest?.kind === 'folder' ? u.dest.folder_id ?? null : null,
    });
    if (r.duplicate) {
      // Samme fil fantes fra før med en annen sti. Kopien vår trengs ikke.
      if (storage.owns(path)) await rm(path, { force: true });
      await sql.query('UPDATE assets SET immich_id = COALESCE(immich_id, $2), immich_path = COALESCE(immich_path, $3), device_asset_id = COALESCE(device_asset_id, $4) WHERE id = $1', [r.id, a.id, a.originalPath, a.deviceAssetId ?? null]);
      if (isLivePart) this.bump(u, 'existing');
      else if (!(await this.place(r.id, u))) return null;
      await this.applyFlags(r.id, a, o);
      return r.id;
    }
    const lat = ex.latitude ?? null;
    const lon = ex.longitude ?? null;
    const place = lat !== null && lon !== null ? geocoder.lookup(lat, lon) : { city: null, country: null };
    await sql.query(
      `UPDATE assets SET timezone = $2, lat = $3, lon = $4, city = $5, country = $6, camera_make = $7, camera_model = $8, lens = $9,
              iso = $10, aperture = $11, shutter = $12, focal_length = $13, description = $14, width = $15, height = $16,
              duration_ms = $17, thumbhash = $18, immich_path = $19
        WHERE id = $1`,
      [
        r.id, ex.timeZone ?? null, lat, lon, place.city ?? ex.city ?? null, place.country ?? ex.country ?? null,
        ex.make ?? null, ex.model ?? null, ex.lensModel ?? null, ex.iso ?? null, ex.fNumber ?? null, ex.exposureTime ?? null,
        ex.focalLength ?? null, ex.description || null, a.width ?? ex.exifImageWidth ?? null, a.height ?? ex.exifImageHeight ?? null,
        durationMs(a.duration), a.thumbhash ?? null, a.originalPath,
      ],
    );
    await this.applyFlags(r.id, a, o);

    // Detaljene: stikkord og Live Photo-videoen.
    const detail = o.tags || a.livePhotoVideoId ? (await us.asset(a.id).catch(() => null)) ?? a : a;
    if (o.tags) {
      for (const t of detail.tags ?? a.tags ?? []) {
        const name = (t.value || t.name || '').trim();
        if (!name) continue;
        const [tag] = await sql.query<{ id: string }>(
          `INSERT INTO tags (owner_id, name) VALUES ($1, $2) ON CONFLICT (owner_id, lower(name)) DO UPDATE SET name = tags.name RETURNING id`,
          [owner, name],
        );
        await sql.query(`INSERT INTO asset_tags (asset_id, tag_id, source) VALUES ($1, $2, 'immich') ON CONFLICT DO NOTHING`, [r.id, tag.id]);
      }
    }
    if (o.people) {
      for (const f of await us.faces(a.id).catch(() => [] as ImmichFace[])) {
        if (!f.imageWidth || !f.imageHeight) continue;
        const person = f.person?.id ? personMap.get(f.person.id) ?? null : null;
        const c = (v: number, d: number) => Math.min(1, Math.max(0, v / d));
        await sql.query(
          `INSERT INTO faces (asset_id, owner_id, person_id, x1, y1, x2, y2, score, source, immich_id) VALUES ($1, $2, $3, $4, $5, $6, $7, 1, 'immich', $8)`,
          [r.id, owner, person, c(f.boundingBoxX1, f.imageWidth), c(f.boundingBoxY1, f.imageHeight), c(f.boundingBoxX2, f.imageWidth), c(f.boundingBoxY2, f.imageHeight), f.id],
        );
        this.bump(u, 'faces');
      }
    }
    const liveId = detail.livePhotoVideoId ?? a.livePhotoVideoId;
    if (liveId && !isLivePart) await this.importLivePart(us, liveId, r.id, a, o, u, personMap);
    if (!isLivePart && u.dest?.kind === 'album' && u.dest.album_id) await this.addToAlbum(u.dest.album_id, [r.id], owner);
    this.bump(u, 'imported');
    if (await this.importThumbs(us, a, r.id, owner, type, o)) this.bump(u, 'thumbs');
    await processNew(this.ctx, r.id);
    return r.id;
  }

  /**
   * Videodelen av et levende bilde (Apple Live Photo, eller Google/Samsung-videoen Immich har hentet ut som
   * encoded-video/…-MP.mp4). Den er en bonus: mangler den, beholdes bildet. Videoen følger bildet i arkivet.
   */
  private async importLivePart(us: UserSource, liveId: string, imageId: string, a: ImmichAsset, o: ImportOptions, u: UserProgress, personMap: Map<string, string>) {
    const { sql } = this.ctx;
    const v = await us.asset(liveId).catch(() => null);
    const vid = v ? await this.importAsset(us, v, o, u, personMap, true).catch((e) => (this.note(`Levende bilde, videoen til ${a.originalFileName}: ${msg(e)}`, u), null)) : null;
    if (!vid || vid === imageId) return;
    await sql.query('UPDATE assets SET live_photo_video_id = $2 WHERE id = $1', [imageId, vid]);
    await sql.query('UPDATE assets v SET is_archived = i.is_archived FROM assets i WHERE i.id = $1 AND v.id = $2', [imageId, vid]);
  }

  /**
   * En asset som er importert før: fyll inn Immich-stien, og finn originalen igjen hvis den er borte (f.eks. etter
   * at monteringen er endret). Mangler miniatyren, hentes den fra Immich.
   */
  private async refreshExisting(id: string, a: ImmichAsset, o: ImportOptions, u: UserProgress, us: UserSource) {
    const { sql } = this.ctx;
    const row = await one<{ original_path: string; is_offline: boolean; type: 'image' | 'video'; owner_id: string; has_thumb: boolean }>(
      sql,
      `SELECT original_path, is_offline, type, owner_id, EXISTS (SELECT 1 FROM asset_files f WHERE f.asset_id = a.id AND f.kind = 'thumb') AS has_thumb
         FROM assets a WHERE id = $1`,
      [id],
    );
    if (!row) return;
    await sql.query('UPDATE assets SET immich_path = COALESCE(immich_path, $2) WHERE id = $1', [id, a.originalPath]);
    if (row.is_offline || !existsSync(row.original_path)) {
      const funnet = findLocal(a.originalPath, o.path_map, this.ctx.config.immichRoots);
      if (existsSync(funnet.path)) {
        if (funnet.learned) {
          o.path_map.unshift(funnet.learned);
          await rememberMap(sql, funnet.learned);
        }
        await sql.query('UPDATE assets SET original_path = $2, is_offline = false, offline_reason = NULL WHERE id = $1', [id, funnet.path]);
        this.bump(u, 'relocated');
        await processNew(this.ctx, id);
      }
    }
    if (!row.has_thumb && (await this.importThumbs(us, a, id, row.owner_id, row.type, o))) this.bump(u, 'thumbs');
  }

  /**
   * Lagre miniatyren og forhåndsvisningen fra Immich som våre (250 px og 1440 px webp, thumbhash). For videoer blir
   * forhåndsvisningen også stillbildet. Gir true når det gikk, så køen ikke trenger å lage dem.
   */
  private async importThumbs(us: UserSource | null, a: ImmichAsset, id: string, owner: string, type: 'image' | 'video', o: ImportOptions): Promise<boolean> {
    if (o.thumbs === false || !us) return false;
    const { sql, storage } = this.ctx;
    await mkdir(storage.tmpDir, { recursive: true });
    const tmp = join(storage.tmpDir, `immich-forh-${randomKey(8)}`);
    try {
      const ok = (await us.thumbnail(a, 'preview', tmp).catch(() => false)) || (await us.thumbnail(a, 'thumbnail', tmp).catch(() => false));
      if (!ok) return false;
      const t = await makeThumbs(tmp, storage.thumbPath(owner, id), storage.previewPath(owner, id), null);
      const files: [string, string][] = [['thumb', t.thumb], ['preview', t.preview]];
      if (type === 'video') {
        const still = storage.stillPath(owner, id);
        await sharp(tmp).jpeg({ quality: 90 }).toFile(still);
        files.push(['still', still]);
      }
      for (const [kind, path] of files) {
        await sql.query(
          `INSERT INTO asset_files (asset_id, kind, path) VALUES ($1, $2, $3) ON CONFLICT (asset_id, kind) DO UPDATE SET path = EXCLUDED.path`,
          [id, kind, path],
        );
      }
      await sql.query('UPDATE assets SET thumbhash = COALESCE(thumbhash, $2) WHERE id = $1', [id, t.thumbhash]);
      await sql.query(
        `INSERT INTO asset_job_status (asset_id, thumbnail_at) VALUES ($1, now()) ON CONFLICT (asset_id) DO UPDATE SET thumbnail_at = now()`,
        [id],
      );
      return true;
    } catch (e) {
      this.ctx.log.warn(`Immich-import: miniatyren til ${a.originalFileName} kunne ikke brukes: ${msg(e)}`);
      return false;
    } finally {
      await rm(tmp, { force: true });
    }
  }

  /**
   * En asset som fantes fra før hos brukeren: legg den der importen skal (album eller mappe). Gir false hvis den skal
   * hoppes over (finnes i biblioteket, og valget er «hopp over»).
   *
   * - Biblioteket: som før («fantes fra før»).
   * - Album: legges i albumet, hvis den ikke er i en avlukket mappe.
   * - Mappe: er den allerede i mappa, er den «fra før». Ligger den i biblioteket, flyttes den inn («flytt til mappa»)
   *   eller får ligge («hopp over»). Har brukeren selv flyttet den ut av en mappe, eller ligger den i en annen mappe,
   *   får den ligge.
   */
  private async place(id: string, u: UserProgress): Promise<boolean> {
    const d = u.dest;
    if (!d || d.kind === 'library') {
      this.bump(u, 'existing');
      return true;
    }
    const row = await one<{ folder_id: string | null; left: boolean }>(this.ctx.sql, 'SELECT folder_id, left_folder_at IS NOT NULL AS left FROM assets WHERE id = $1', [id]);
    if (d.kind === 'album') {
      if (!row?.folder_id && d.album_id) await this.addToAlbum(d.album_id, [id], u.user_id);
      this.bump(u, 'existing');
      return true;
    }
    if (row?.folder_id === d.folder_id) {
      this.bump(u, 'existing');
      return true;
    }
    if (!row?.folder_id && d.on_duplicate === 'move' && !row?.left && d.folder_id) {
      await moveAssets(this.ctx, u.user_id, [id], d.folder_id, false);
      this.bump(u, 'moved');
      return true;
    }
    this.bump(u, 'kept');
    return false;
  }

  private async addToAlbum(albumId: string, ids: string[], owner: string) {
    await this.ctx.sql.query(
      `INSERT INTO album_assets (album_id, asset_id, added_by) SELECT $1, unnest($2::uuid[]), $3 ON CONFLICT DO NOTHING`,
      [albumId, ids, owner],
    );
    await this.ctx.sql.query('UPDATE albums SET updated_at = now() WHERE id = $1', [albumId]);
  }

  private async applyFlags(id: string, a: ImmichAsset, o: ImportOptions) {
    const archived = Boolean(a.isArchived || a.visibility === 'archive');
    await this.ctx.sql.query(
      `UPDATE assets SET is_favorite = CASE WHEN $2 THEN true ELSE is_favorite END, is_archived = CASE WHEN $3 THEN true ELSE is_archived END WHERE id = $1`,
      [id, o.favorites && Boolean(a.isFavorite), o.archived && archived],
    );
    // Stabler fra Immich følger med (bare bilder). En feil her skal ikke stoppe importen.
    if (a.stack?.id && a.type === 'IMAGE') {
      await koblImmichStabel(this.ctx.sql, id, a.stack.id, a.stack.primaryAssetId, a.id).catch((e) => this.ctx.log.warn(`Stabel fra Immich: ${msg(e)}`));
    }
  }
}

