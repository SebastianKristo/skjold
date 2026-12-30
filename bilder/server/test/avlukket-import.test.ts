import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Sql } from '../src/db.js';
import { openDatabase } from '../src/db.js';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

/**
 * Import fra en Immich-bruker (Trond) til en annen bruker i Bilder (Oskar): til en avlukket mappe og til et album.
 * Immich sin database er falsk (PGlite med tabellene slik Immich 2.x har dem); filene ligger der Immich har dem (/data).
 */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TROND = id(1);

const SCHEMA = `
CREATE TABLE "user" (id uuid PRIMARY KEY, email text NOT NULL, name text NOT NULL DEFAULT '', "isAdmin" boolean NOT NULL DEFAULT false,
  "profileImagePath" text NOT NULL DEFAULT '', "deletedAt" timestamptz, "createdAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE asset (id uuid PRIMARY KEY, "ownerId" uuid NOT NULL, type varchar NOT NULL, "originalPath" text NOT NULL, "originalFileName" text NOT NULL,
  "fileCreatedAt" timestamptz NOT NULL, "localDateTime" timestamptz NOT NULL, checksum bytea NOT NULL, "isFavorite" boolean NOT NULL DEFAULT false,
  visibility varchar NOT NULL DEFAULT 'timeline', "deletedAt" timestamptz, "livePhotoVideoId" uuid, duration varchar, thumbhash bytea,
  "encodedVideoPath" text, status varchar NOT NULL DEFAULT 'active');
CREATE TABLE asset_exif ("assetId" uuid PRIMARY KEY, "dateTimeOriginal" timestamptz, "timeZone" text, latitude real, longitude real, city text, country text,
  make text, model text, "lensModel" text, iso int, "fNumber" real, "exposureTime" text, "focalLength" real, description text,
  "exifImageWidth" int, "exifImageHeight" int);
CREATE TABLE asset_file (id serial PRIMARY KEY, "assetId" uuid NOT NULL, type varchar NOT NULL, path text NOT NULL);
CREATE TABLE album (id uuid PRIMARY KEY, "ownerId" uuid NOT NULL, "albumName" text NOT NULL, description text NOT NULL DEFAULT '',
  "albumThumbnailAssetId" uuid, "deletedAt" timestamptz);
CREATE TABLE album_asset ("albumsId" uuid NOT NULL, "assetsId" uuid NOT NULL);
CREATE TABLE album_user ("albumsId" uuid NOT NULL, "usersId" uuid NOT NULL, role varchar NOT NULL DEFAULT 'editor');
CREATE TABLE person (id uuid PRIMARY KEY, "ownerId" uuid NOT NULL, name text NOT NULL DEFAULT '', "birthDate" date, "isHidden" boolean NOT NULL DEFAULT false);
CREATE TABLE asset_face (id uuid PRIMARY KEY, "assetId" uuid NOT NULL, "personId" uuid, "imageWidth" int NOT NULL, "imageHeight" int NOT NULL,
  "boundingBoxX1" int NOT NULL, "boundingBoxY1" int NOT NULL, "boundingBoxX2" int NOT NULL, "boundingBoxY2" int NOT NULL, "deletedAt" timestamptz, "isVisible" boolean NOT NULL DEFAULT true);
CREATE TABLE tag (id uuid PRIMARY KEY, "userId" uuid NOT NULL, value text NOT NULL);
CREATE TABLE tag_asset ("assetsId" uuid NOT NULL, "tagsId" uuid NOT NULL);
CREATE TABLE partner ("sharedById" uuid NOT NULL, "sharedWithId" uuid NOT NULL, "inTimeline" boolean NOT NULL DEFAULT false);
`;

let t: TestApp;
let db: Sql;
let root = '';
const files: Record<number, string> = {};
let osk = '';
let sebToken = '';

async function immichAsset(n: number, day: number) {
  const dir = join(root, 'library', TROND, '2024');
  mkdirSync(dir, { recursive: true });
  const file = await makeImage(dir, `TROND_${n}.jpg`, { seed: 300 + n });
  files[n] = file;
  const when = `2024-03-${String(day).padStart(2, '0')}T10:00:00.000Z`;
  await db.query(
    `INSERT INTO asset (id, "ownerId", type, "originalPath", "originalFileName", "fileCreatedAt", "localDateTime", checksum)
     VALUES ($1, $2, 'IMAGE', $3, $4, $5, $5, $6)`,
    [id(n), TROND, file.replace(root, '/data'), `TROND_${n}.jpg`, when, createHash('sha1').update(readFileSync(file)).digest()],
  );
}

const counts = (u: any) => Object.fromEntries(['imported', 'linked', 'existing', 'moved', 'kept', 'people', 'faces'].map((k) => [k, u[k]]));
const run = async (path: string, body?: unknown) => {
  const r = await t.api('POST', path, body);
  expect(r.status, JSON.stringify(r.json)).toBe(202);
  await t.immich.wait();
  const p = (await t.api('GET', '/api/admin/immich/import')).json;
  expect(p.errors).toEqual([]);
  return { r, p, u: p.users[0] };
};
// Alt i biblioteket (uten datofilter: bilder uten EXIF-dato får opplastingstiden).
const timeline = async () => (await t.api('GET', '/api/search?limit=500', undefined, sebToken)).json.map((a: any) => a.original_name).sort();

beforeAll(async () => {
  t = await makeApp();
  await setupAdmin(t);
  root = join(t.dir, 'immich');
  t.ctx.config.immichRoots = [root];
  db = await openDatabase('');
  for (const stmt of SCHEMA.split(';').map((x) => x.trim()).filter(Boolean)) await db.query(stmt);
  await db.query(`INSERT INTO "user" (id, email, name) VALUES ($1, 'trond@eksempel.no', 'Trond')`, [TROND]);
  for (const n of [1, 2, 3]) await immichAsset(n, n);
  await db.query(`INSERT INTO person (id, "ownerId", name) VALUES ($1, $2, 'Trond')`, [id(50), TROND]);
  await db.query(
    `INSERT INTO asset_face (id, "assetId", "personId", "imageWidth", "imageHeight", "boundingBoxX1", "boundingBoxY1", "boundingBoxX2", "boundingBoxY2")
     VALUES ($1, $2, $3, 640, 480, 100, 100, 300, 300)`,
    [id(60), id(1), id(50)],
  );
  t.immich.openDb = async () => ({ kind: db.kind, query: db.query.bind(db), tx: db.tx.bind(db), close: async () => {} });
  expect((await t.api('POST', '/api/admin/immich', { db_url: 'postgres://immich:passord@immich-db:5432/immich' })).status).toBe(200);
  await t.api('GET', '/api/admin/immich/users');

  osk = (await t.api('POST', '/api/admin/users', { email: 'osk@eksempel.no', password: 'osk-passord-123' })).json.id;
  sebToken = (await t.api('POST', '/api/auth/login', { email: 'osk@eksempel.no', password: 'osk-passord-123' })).json.token;
  // Oskar har allerede TROND_2.jpg i biblioteket sitt (samme fil, lastet opp fra telefonen).
  expect((await t.upload(readFileSync(files[2]), 'TROND_2.jpg', {}, sebToken)).json.duplicate).toBe(false);
});
afterAll(async () => {
  await t.stop();
  await db?.close();
});

describe('import fra en Immich-bruker til en avlukket mappe hos en annen bruker', () => {
  let folderId = '';
  let skipRule = '';
  // Mappa er låst: innholdet krever en opplåsingsnøkkel (passordet til kontoen gir den).
  const mk = async () => (await t.api('POST', `/api/private-folders/${folderId}/unlock`, { password: 'osk-passord-123' }, sebToken)).json.key as string;

  it('importerer til mappa, lenker til Immich-filene, og hopper over det som finnes i biblioteket', async () => {
    const { r, u } = await run('/api/admin/immich/imports', {
      immich_id: TROND, user_id: osk, dest: { kind: 'folder', folder_name: 'Tronds bilder', require_unlock: true }, on_duplicate: 'skip',
    });
    skipRule = r.json.id;
    folderId = r.json.folder_id;
    expect(r.json).toMatchObject({ kind: 'folder', dest_name: 'Tronds bilder', immich_name: 'Trond', user_email: 'osk@eksempel.no', require_unlock: true });
    expect(u).toMatchObject({ state: 'done', user_id: osk, dest: { kind: 'folder', folder_id: folderId, name: 'Tronds bilder' } });
    expect(counts(u)).toEqual({ imported: 2, linked: 2, existing: 0, moved: 0, kept: 1, people: 1, faces: 1 });

    // Mappa er Oskars, låst, og har de to nye bildene. Originalene er Immich sine (ikke kopiert).
    const låst = await t.api('GET', `/api/private-folders/${folderId}`, undefined, sebToken);
    expect(låst.status).toBe(403);
    expect(låst.json).toMatchObject({ locked: true, folder_id: folderId });
    const f = (await t.api('GET', `/api/private-folders/${folderId}?mk=${await mk()}`, undefined, sebToken)).json;
    expect(f).toMatchObject({ name: 'Tronds bilder', require_unlock: true, asset_count: 2 });
    expect(f.assets.map((a: any) => a.original_name).sort()).toEqual(['TROND_1.jpg', 'TROND_3.jpg']);
    const paths = await t.ctx.sql.query<{ original_path: string }>('SELECT original_path FROM assets WHERE folder_id = $1', [folderId]);
    for (const p of paths) expect(p.original_path.startsWith(root)).toBe(true);
    // Personen fra Immich hører til mappa, ikke til de vanlige personene.
    expect(f.people.map((p: any) => p.name)).toEqual(['Trond']);
    expect((await t.api('GET', '/api/people', undefined, sebToken)).json).toEqual([]);
    // Tidslinjen har bare bildet som lå i biblioteket fra før.
    expect(await timeline()).toEqual(['TROND_2.jpg']);
    // Admin sitt bibliotek er urørt.
    expect((await t.api('GET', '/api/timeline/buckets')).json).toEqual([]);
  });

  it('«flytt til mappa»: samme fil i biblioteket flyttes inn, ingenting importeres to ganger', async () => {
    const { r, u } = await run('/api/admin/immich/imports', {
      immich_id: TROND, user_id: osk, dest: { kind: 'folder', folder_id: folderId }, on_duplicate: 'move',
    });
    expect(r.json.folder_id).toBe(folderId);
    expect(counts(u)).toEqual({ imported: 0, linked: 0, existing: 2, moved: 1, kept: 0, people: 0, faces: 0 });
    expect(await timeline()).toEqual([]);
    const n = await t.ctx.sql.query<{ n: number }>(`SELECT count(*)::int AS n FROM assets WHERE owner_id = $1`, [osk]);
    expect(n[0].n).toBe(3);
  });

  it('kan kjøres igjen: nye bilder fra Immich havner i samme mappe', async () => {
    await immichAsset(4, 4);
    const { u } = await run(`/api/admin/immich/imports/${skipRule}/run`);
    expect(counts(u)).toMatchObject({ imported: 1, existing: 3 });
    const f = (await t.api('GET', `/api/private-folders/${folderId}?mk=${await mk()}`, undefined, sebToken)).json;
    expect(f.assets.map((a: any) => a.original_name).sort()).toEqual(['TROND_1.jpg', 'TROND_2.jpg', 'TROND_3.jpg', 'TROND_4.jpg']);
    const rules = (await t.api('GET', '/api/admin/immich/imports')).json;
    expect(rules).toHaveLength(2);
    expect(rules.every((x: any) => x.last_run_at)).toBe(true);
  });

  it('et bilde brukeren selv har flyttet ut, flyttes ikke tilbake', async () => {
    const r4 = (await t.ctx.sql.query<{ id: string }>('SELECT id FROM assets WHERE immich_id = $1 AND owner_id = $2', [id(4), osk]))[0].id;
    expect((await t.api('DELETE', `/api/private-folders/${folderId}/assets`, { ids: [r4] }, sebToken)).status).toBe(403);
    expect((await t.api('DELETE', `/api/private-folders/${folderId}/assets?mk=${await mk()}`, { ids: [r4] }, sebToken)).json).toEqual({ moved: 1 });
    const moveRule = (await t.api('GET', '/api/admin/immich/imports')).json.find((x: any) => x.on_duplicate === 'move').id;
    const { u } = await run(`/api/admin/immich/imports/${moveRule}/run`);
    expect(counts(u)).toMatchObject({ imported: 0, moved: 0, kept: 1, existing: 3 });
    expect(await timeline()).toEqual(['TROND_4.jpg']);
  });

  it('backup fra telefonen havner aldri i mappa, og samme fil lastes ikke opp to ganger', async () => {
    const p = await makeImage(t.dir, 'NY.jpg', { seed: 999, date: '2024:03:05 12:00:00' });
    const up = await t.upload(readFileSync(p), 'NY.jpg', {}, sebToken);
    expect(up.json.duplicate).toBe(false);
    const row = (await t.ctx.sql.query('SELECT folder_id FROM assets WHERE id = $1', [up.json.id]))[0];
    expect(row.folder_id).toBeNull();
    // TROND_1.jpg ligger i mappa: telefonen får vite at den finnes, og en opplasting blir et duplikat (i mappa).
    const sha = createHash('sha1').update(readFileSync(files[1])).digest('hex');
    const chk = (await t.api('POST', '/api/assets/check', { checksums: [sha] }, sebToken)).json;
    expect(chk.missing).toEqual([]);
    const again = await t.upload(readFileSync(files[1]), 'TROND_1.jpg', {}, sebToken);
    expect(again.json.duplicate).toBe(true);
    expect(await timeline()).toEqual(['NY.jpg', 'TROND_4.jpg']);
  });
});

describe('import fra en Immich-bruker til et album hos en annen bruker', () => {
  it('lager albumet, og bildene er i biblioteket og i albumet', async () => {
    const kari = (await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', password: 'kari-passord-123' })).json.id;
    const tok = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord-123' })).json.token;
    const { r, u } = await run('/api/admin/immich/imports', { immich_id: TROND, user_id: kari, dest: { kind: 'album', album_name: 'Fra Trond' } });
    expect(r.json).toMatchObject({ kind: 'album', dest_name: 'Fra Trond' });
    expect(counts(u)).toMatchObject({ imported: 4, people: 1 });
    const al = (await t.api('GET', `/api/albums/${r.json.album_id}`, undefined, tok)).json;
    expect(al.assets.map((a: any) => a.original_name).sort()).toEqual(['TROND_1.jpg', 'TROND_2.jpg', 'TROND_3.jpg', 'TROND_4.jpg']);
    const tl = (await t.api('GET', '/api/timeline/bucket?bucket=2024-03', undefined, tok)).json;
    expect(tl).toHaveLength(4);
    // Personene fra Immich er vanlige personer hos Kari.
    expect((await t.api('GET', '/api/people', undefined, tok)).json.map((p: any) => p.name)).toEqual(['Trond']);
    // Målene for en bruker (til valget i appen).
    const d = (await t.api('GET', `/api/admin/users/${kari}/destinations`)).json;
    expect(d.albums.map((a: any) => a.name)).toEqual(['Fra Trond']);
    expect((await t.api('GET', `/api/admin/users/${osk}/destinations`)).json.folders.map((f: any) => f.name)).toEqual(['Tronds bilder']);
  });

  it('avviser et album eller en mappe som tilhører en annen bruker', async () => {
    const folder = (await t.api('GET', `/api/admin/users/${osk}/destinations`)).json.folders[0].id;
    const me = (await t.api('GET', '/api/me')).json.id;
    const r = await t.api('POST', '/api/admin/immich/imports', { immich_id: TROND, user_id: me, dest: { kind: 'folder', folder_id: folder } });
    expect(r.status).toBe(400);
    expect((await t.api('POST', '/api/admin/immich/imports', { immich_id: TROND, user_id: me, dest: { kind: 'folder' } })).status).toBe(400);
  });
});
