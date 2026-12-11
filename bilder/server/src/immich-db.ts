import { existsSync } from 'node:fs';
import { copyFile, readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import type { Sql } from './db.js';
import type { AlbumInfo, ApiSource, ImmichAsset, ImmichFace, ImmichPerson, ImmichSource, ImmichUser, UserSource } from './immich.js';
import { ImmichError } from './immich.js';

/**
 * Import rett fra Immich sin Postgres (bare lesing). Da leses alle brukerne og alt innholdet uten API-nøkler.
 *
 * Tabellene har byttet navn mellom versjoner (Immich 1.1xx: `users`, `assets`, `exif`, `albums_assets_assets` …;
 * Immich 2.x: `user`, `asset`, `asset_exif`, `album_asset` …), og noen kolonner har kommet og gått (`isArchived` →
 * `visibility`, `isVisible`, `deletedAt`, `albumsId` → `albumId`). Derfor slås navnene opp i information_schema først,
 * og spørringene bygges av det som finnes.
 */

type Cols = Map<string, Set<string>>;

const q = (id: string) => `"${id.replace(/"/g, '""')}"`;

class Schema {
  constructor(private cols: Cols) {}

  static async load(sql: Sql): Promise<Schema> {
    const rows = await sql.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()`,
    );
    const cols: Cols = new Map();
    for (const r of rows) {
      if (!cols.has(r.table_name)) cols.set(r.table_name, new Set());
      cols.get(r.table_name)!.add(r.column_name);
    }
    return new Schema(cols);
  }

  table(...names: string[]): string | null {
    return names.find((n) => this.cols.has(n)) ?? null;
  }

  need(...names: string[]): string {
    const t = this.table(...names);
    if (!t) throw new ImmichError(`Fant ikke tabellen ${names.join(' / ')} i Immich sin database. Er det riktig database?`);
    return t;
  }

  col(table: string | null, ...names: string[]): string | null {
    if (!table) return null;
    const c = this.cols.get(table);
    return names.find((n) => c?.has(n)) ?? null;
  }

  /** «t."kolonne"», eller en standardverdi når kolonnen ikke finnes. */
  expr(alias: string, table: string | null, fallback: string, ...names: string[]): string {
    const c = this.col(table, ...names);
    return c ? `${alias}.${q(c)}` : fallback;
  }
}

const iso = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
};
const b64 = (v: unknown): string | undefined => {
  if (!v) return undefined;
  if (Buffer.isBuffer(v)) return v.toString('base64');
  if (v instanceof Uint8Array) return Buffer.from(v).toString('base64');
  const s = String(v);
  // bytea som tekst: «\x0a1b…»
  return s.startsWith('\\x') ? Buffer.from(s.slice(2), 'hex').toString('base64') : s;
};
const dateOnly = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v).slice(0, 10) : null);

export interface DbSourceOptions {
  /** API-et, hvis det også er satt opp: brukes til nedlasting (copy) for brukere vi har nøkkel til. */
  api: ApiSource | null;
  /** Oversett en sti fra Immich-containeren til en lokal sti (findLocal med de kjente monteringene). */
  resolve: (p: string) => Promise<string>;
}

export class DbSource implements ImmichSource {
  readonly kind = 'db' as const;
  private schema: Promise<Schema>;

  constructor(private sql: Sql, private opts: DbSourceOptions) {
    this.schema = Schema.load(sql);
  }

  async close() {
    await this.sql.close();
  }

  /** Tabellnavnene vi bruker, slått opp én gang. */
  private async t() {
    const s = await this.schema;
    const assets = s.need('asset', 'assets');
    const albums = s.need('album', 'albums');
    const albumAssets = s.need('album_asset', 'albums_assets_assets');
    const albumUsers = s.table('album_user', 'albums_shared_users_users');
    return {
      s,
      users: s.need('user', 'users'),
      assets,
      exif: s.table('asset_exif', 'exif'),
      files: s.table('asset_file', 'asset_files'),
      albums,
      albumAssets,
      aaAlbum: s.col(albumAssets, 'albumsId', 'albumId')!,
      aaAsset: s.col(albumAssets, 'assetsId', 'assetId')!,
      albumUsers,
      auAlbum: s.col(albumUsers, 'albumsId', 'albumId'),
      auUser: s.col(albumUsers, 'usersId', 'userId'),
      person: s.table('person'),
      faces: s.table('asset_face', 'asset_faces'),
      // Nyere Immich (2.x): personene har ikke egen id, men (ownerId, personGroupId), og ansiktene peker på personGroupId.
      personId: s.col(s.table('person'), 'id', 'personGroupId') ?? 'id',
      facePerson: s.col(s.table('asset_face', 'asset_faces'), 'personId', 'personGroupId') ?? 'personId',
      personByOwner: !s.col(s.table('person'), 'id') && !!s.col(s.table('person'), 'personGroupId'),
      tags: s.table('tag', 'tags'),
      tagAssets: s.table('tag_asset', 'tags_assets'),
      partners: s.table('partner', 'partners'),
    };
  }

  async users(): Promise<ImmichUser[]> {
    const t = await this.t();
    const deleted = t.s.col(t.users, 'deletedAt');
    const rows = await this.sql.query<{ id: string; email: string; name: string; avatar: string | null; admin: boolean }>(
      `SELECT u.id::text AS id, u.email, ${t.s.expr('u', t.users, "''", 'name')} AS name,
              ${t.s.expr('u', t.users, 'NULL', 'profileImagePath')} AS avatar, ${t.s.expr('u', t.users, 'false', 'isAdmin')} AS admin
         FROM ${q(t.users)} u ${deleted ? `WHERE u.${q(deleted)} IS NULL` : ''} ORDER BY u.${q(t.s.col(t.users, 'createdAt') ?? 'email')}`,
    );
    return rows.map((r) => ({ id: r.id, email: r.email, name: r.name ?? '', has_avatar: Boolean(r.avatar), avatar_path: r.avatar || null, is_admin: Boolean(r.admin) }));
  }

  async defaultUserId(): Promise<string> {
    const users = await this.users();
    const u = users.find((x) => x.is_admin) ?? users[0];
    if (!u) throw new ImmichError('Fant ingen brukere i Immich sin database');
    return u.id;
  }

  async forUser(id: string): Promise<UserSource | null> {
    return new DbUserSource(this.sql, await this.t(), id, this.opts);
  }

  async albums(): Promise<AlbumInfo[]> {
    const t = await this.t();
    const s = t.s;
    const deleted = s.col(t.albums, 'deletedAt');
    const rows = await this.sql.query<{ id: string; name: string; description: string | null; cover: string | null; owner: string }>(
      `SELECT al.id::text AS id, al.${q(s.col(t.albums, 'albumName', 'name')!)} AS name, ${s.expr('al', t.albums, 'NULL', 'description')} AS description,
              ${s.expr('al', t.albums, 'NULL', 'albumThumbnailAssetId')}::text AS cover, al.${q(s.col(t.albums, 'ownerId')!)}::text AS owner
         FROM ${q(t.albums)} al ${deleted ? `WHERE al.${q(deleted)} IS NULL` : ''} ORDER BY al.id`,
    );
    const members = new Map<string, AlbumInfo['members']>();
    if (t.albumUsers && t.auAlbum && t.auUser) {
      const role = s.col(t.albumUsers, 'role');
      const mr = await this.sql.query<{ album: string; user: string; role: string | null }>(
        `SELECT ${q(t.auAlbum)}::text AS album, ${q(t.auUser)}::text AS user, ${role ? q(role) : "'editor'"}::text AS role FROM ${q(t.albumUsers)}`,
      );
      for (const m of mr) {
        const list = members.get(m.album) ?? [];
        list.push({ userId: m.user, role: m.role === 'viewer' ? 'viewer' : 'editor' });
        members.set(m.album, list);
      }
    }
    return rows.map((r) => ({ id: r.id, name: r.name || 'Uten navn', description: r.description ?? '', cover: r.cover, ownerId: r.owner, members: members.get(r.id) ?? [] }));
  }

  async partners() {
    const t = await this.t();
    if (!t.partners) return [];
    return this.sql.query<{ from: string; to: string }>(`SELECT "sharedById"::text AS "from", "sharedWithId"::text AS "to" FROM ${q(t.partners)}`);
  }

  async avatar(id: string) {
    const u = (await this.users()).find((x) => x.id === id);
    if (!u?.avatar_path) return null;
    const path = await this.opts.resolve(u.avatar_path);
    if (!existsSync(path)) return null;
    const ext = extname(path).toLowerCase();
    return { type: ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg', body: await readFile(path) };
  }
}

type Tables = Awaited<ReturnType<DbSource['t']>>;

class DbUserSource implements UserSource {
  constructor(private sql: Sql, private t: Tables, private userId: string, private opts: DbSourceOptions) {}

  /** Felles betingelse: brukerens assets som ikke er slettet for godt. */
  private where(alias = 'a') {
    const s = this.t.s;
    const owner = s.col(this.t.assets, 'ownerId')!;
    const status = s.col(this.t.assets, 'status');
    return `${alias}.${q(owner)} = $1::uuid${status ? ` AND ${alias}.${q(status)}::text <> 'deleted'` : ''}`;
  }

  async count() {
    const r = await this.sql.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${q(this.t.assets)} a WHERE ${this.where()}`, [this.userId]);
    return r[0]?.n ?? null;
  }

  private select(where: string) {
    const { s, assets, exif, files } = this.t;
    const e = (c: string, ...names: string[]) => (exif ? s.expr('e', exif, 'NULL', ...names) : 'NULL') + ` AS ${q(c)}`;
    const a = (c: string, fallback: string, ...names: string[]) => `${s.expr('a', assets, fallback, ...names)} AS ${q(c)}`;
    const deleted = s.col(assets, 'deletedAt');
    const fileSel = (kind: string, legacy: string) =>
      files
        ? `(SELECT f.path FROM ${q(files)} f WHERE f.${q(s.col(files, 'assetId')!)} = a.id AND f.type::text = '${kind}' LIMIT 1)`
        : s.expr('a', assets, 'NULL', legacy);
    return `SELECT a.id::text AS id, a.${q(s.col(assets, 'ownerId')!)}::text AS "ownerId", a.type::text AS type,
        ${a('originalPath', 'NULL', 'originalPath')}, ${a('originalFileName', 'NULL', 'originalFileName')},
        ${a('fileCreatedAt', 'NULL', 'fileCreatedAt')}, ${a('localDateTime', 'NULL', 'localDateTime')}, ${a('checksum', 'NULL', 'checksum')},
        ${s.expr('a', assets, 'NULL', 'deviceAssetId')}::text AS "deviceAssetId",
        ${a('isFavorite', 'false', 'isFavorite')}, ${a('isArchived', 'false', 'isArchived')}, ${a('isVisible', 'true', 'isVisible')},
        ${s.expr('a', assets, 'NULL', 'visibility')}::text AS visibility,
        ${deleted ? `a.${q(deleted)} IS NOT NULL` : 'false'} AS "isTrashed",
        ${s.expr('a', assets, 'NULL', 'livePhotoVideoId')}::text AS "livePhotoVideoId",
        ${s.expr('a', assets, 'NULL', 'stackId')}::text AS "stackId",
        ${a('duration', 'NULL', 'duration')}, ${a('thumbhash', 'NULL', 'thumbhash')},
        ${fileSel('thumbnail', 'thumbnailPath')} AS thumb_path, ${fileSel('preview', 'previewPath')} AS preview_path,
        ${e('dateTimeOriginal', 'dateTimeOriginal')}, ${e('timeZone', 'timeZone')}, ${e('latitude', 'latitude')}, ${e('longitude', 'longitude')},
        ${e('city', 'city')}, ${e('country', 'country')}, ${e('make', 'make')}, ${e('model', 'model')}, ${e('lensModel', 'lensModel')},
        ${e('iso', 'iso')}, ${e('fNumber', 'fNumber')}, ${e('exposureTime', 'exposureTime')}, ${e('focalLength', 'focalLength')},
        ${e('description', 'description')}, ${e('exifImageWidth', 'exifImageWidth')}, ${e('exifImageHeight', 'exifImageHeight')}
      FROM ${q(assets)} a ${exif ? `LEFT JOIN ${q(exif)} e ON e.${q(s.col(exif, 'assetId')!)} = a.id` : ''}
      WHERE ${where}`;
  }

  private map(r: Record<string, any>, tags: ImmichAsset['tags'] = []): ImmichAsset {
    return {
      id: r.id, ownerId: r.ownerId, type: r.type, originalPath: r.originalPath, originalFileName: r.originalFileName,
      fileCreatedAt: iso(r.fileCreatedAt) ?? new Date().toISOString(), localDateTime: iso(r.localDateTime) ?? undefined,
      checksum: b64(r.checksum), deviceAssetId: r.deviceAssetId ?? null, isFavorite: Boolean(r.isFavorite), isArchived: Boolean(r.isArchived), isTrashed: Boolean(r.isTrashed),
      isVisible: r.isVisible !== false, visibility: r.visibility ?? undefined, livePhotoVideoId: r.livePhotoVideoId ?? null, stack: r.stackId ? { id: r.stackId } : null,
      duration: r.duration ?? null, thumbhash: b64(r.thumbhash) ?? null,
      exifInfo: {
        dateTimeOriginal: iso(r.dateTimeOriginal), timeZone: r.timeZone, latitude: r.latitude, longitude: r.longitude, city: r.city,
        country: r.country, make: r.make, model: r.model, lensModel: r.lensModel, iso: r.iso, fNumber: r.fNumber,
        exposureTime: r.exposureTime, focalLength: r.focalLength, description: r.description,
        exifImageWidth: r.exifImageWidth, exifImageHeight: r.exifImageHeight,
      },
      tags,
      files: { thumbnail: r.thumb_path ?? null, preview: r.preview_path ?? null },
    };
  }

  private async tagsFor(ids: string[]): Promise<Map<string, NonNullable<ImmichAsset['tags']>>> {
    const out = new Map<string, NonNullable<ImmichAsset['tags']>>();
    const { s, tags, tagAssets } = this.t;
    if (!tags || !tagAssets || !ids.length) return out;
    const ta = s.col(tagAssets, 'assetsId', 'assetId')!;
    const tt = s.col(tagAssets, 'tagsId', 'tagId')!;
    const value = s.col(tags, 'value', 'name')!;
    const rows = await this.sql.query<{ asset: string; id: string; value: string }>(
      `SELECT x.${q(ta)}::text AS asset, t.id::text AS id, t.${q(value)} AS value FROM ${q(tagAssets)} x JOIN ${q(tags)} t ON t.id = x.${q(tt)}
        WHERE x.${q(ta)}::text = ANY($1::text[])`,
      [ids],
    );
    for (const r of rows) {
      const list = out.get(r.asset) ?? [];
      list.push({ id: r.id, name: r.value, value: r.value });
      out.set(r.asset, list);
    }
    return out;
  }

  async *assets(): AsyncGenerator<ImmichAsset> {
    let after = '';
    for (;;) {
      const rows = await this.sql.query<Record<string, any>>(`${this.select(`${this.where()} AND a.id::text > $2`)} ORDER BY a.id::text LIMIT 250`, [this.userId, after]);
      if (!rows.length) return;
      const tags = await this.tagsFor(rows.map((r) => r.id));
      for (const r of rows) yield this.map(r, tags.get(r.id) ?? []);
      after = rows[rows.length - 1].id;
    }
  }

  async asset(id: string): Promise<ImmichAsset | null> {
    const rows = await this.sql.query<Record<string, any>>(this.select(`a.id::text = $1`), [id]);
    if (!rows[0]) return null;
    return this.map(rows[0], (await this.tagsFor([id])).get(id) ?? []);
  }

  async faces(assetId: string): Promise<ImmichFace[]> {
    const { s, faces } = this.t;
    if (!faces) return [];
    const deleted = s.col(faces, 'deletedAt');
    const visible = s.col(faces, 'isVisible');
    const { person, personId, facePerson, personByOwner } = this.t;
    // personGroupId deles mellom brukere i nyere Immich; navnet hentes fra personen til brukeren som importeres.
    const join = person
      ? `LEFT JOIN ${q(person)} p ON p.${q(personId)} = f.${q(facePerson)}${personByOwner ? ` AND p."ownerId" = $2::uuid` : ''}`
      : '';
    const rows = await this.sql.query<Record<string, any>>(
      `SELECT f.id::text AS id, f."boundingBoxX1", f."boundingBoxY1", f."boundingBoxX2", f."boundingBoxY2", f."imageWidth", f."imageHeight",
              f.${q(facePerson)}::text AS person_id, ${person ? 'p.name' : 'NULL'} AS person_name
         FROM ${q(faces)} f ${join}
        WHERE f."assetId"::text = $1 ${deleted ? `AND f.${q(deleted)} IS NULL` : ''} ${visible ? `AND f.${q(visible)}` : ''}`,
      personByOwner && person ? [assetId, this.userId] : [assetId],
    );
    return rows.map((r) => ({
      id: r.id, boundingBoxX1: Number(r.boundingBoxX1), boundingBoxY1: Number(r.boundingBoxY1), boundingBoxX2: Number(r.boundingBoxX2),
      boundingBoxY2: Number(r.boundingBoxY2), imageWidth: Number(r.imageWidth), imageHeight: Number(r.imageHeight),
      person: r.person_id ? { id: r.person_id, name: r.person_name ?? undefined } : null,
    }));
  }

  async people(): Promise<ImmichPerson[]> {
    const { s, person, personId } = this.t;
    if (!person) return [];
    const rows = await this.sql.query<Record<string, any>>(
      `SELECT p.${q(personId)}::text AS id, p.name, ${s.expr('p', person, 'NULL', 'birthDate')} AS "birthDate", ${s.expr('p', person, 'false', 'isHidden')} AS "isHidden"
         FROM ${q(person)} p WHERE p."ownerId" = $1::uuid ORDER BY p.${q(personId)}`,
      [this.userId],
    );
    return rows.map((r) => ({ id: r.id, name: r.name, birthDate: dateOnly(r.birthDate), isHidden: Boolean(r.isHidden) }));
  }

  async albumAssetIds(albumId: string): Promise<string[]> {
    const rows = await this.sql.query<{ id: string }>(
      `SELECT ${q(this.t.aaAsset)}::text AS id FROM ${q(this.t.albumAssets)} WHERE ${q(this.t.aaAlbum)}::text = $1`,
      [albumId],
    );
    return rows.map((r) => r.id);
  }

  async download(id: string, dest: string): Promise<void> {
    // Finnes filen lokalt (link-modus feilet bare på oversettelsen), kopier den. Ellers via API-et.
    const a = await this.asset(id);
    const local = a ? await this.opts.resolve(a.originalPath) : null;
    if (local && existsSync(local)) {
      await copyFile(local, dest);
      return;
    }
    const api = await this.opts.api?.forUser(this.userId);
    if (!api) throw new ImmichError('Filen finnes ikke lokalt, og det er ingen API-nøkkel for denne brukeren å laste den ned med');
    await api.download(id, dest);
  }

  async thumbnail(a: ImmichAsset, size: 'thumbnail' | 'preview', dest: string): Promise<boolean> {
    const p = size === 'preview' ? a.files?.preview : a.files?.thumbnail;
    if (p) {
      const local = await this.opts.resolve(p);
      if (existsSync(local)) {
        await copyFile(local, dest);
        return true;
      }
    }
    const api = await this.opts.api?.forUser(this.userId);
    return api ? api.thumbnail(a, size, dest) : false;
  }
}
