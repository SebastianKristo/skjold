import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Sql } from '../src/db.js';
import { openDatabase } from '../src/db.js';
import { createSession } from '../src/auth.js';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

/**
 * Import av alle Immich-brukerne fra en falsk Immich-database (PGlite med tabellene slik Immich 2.x har dem).
 * To brukere (Kari og Per), et delt album, en kort video, et Live Photo med videodelen i encoded-video/ (slik Immich
 * lagrer «motion photos»), personer, stikkord, papirkurv og partnerdeling. Miniatyrene ligger der Immich legger dem
 * (thumbs/<bruker>/xx/yy/<id>-thumbnail.webp og -preview.jpeg), og har en annen farge enn originalen, så testen ser
 * at de er brukt.
 */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const KARI = id(1);
const PER = id(2);
const LISE = id(3);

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

async function video(path: string, seconds: number) {
  mkdirSync(dirname(path), { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=duration=${seconds}:size=160x120:rate=10`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path]);
  return path;
}

/** Den falske Immich: filene under `root` (det Immich har som /data), og databasen. */
async function fakeImmichDb(root: string, ext: string) {
  const db = await openDatabase('');
  for (const stmt of SCHEMA.split(';').map((x) => x.trim()).filter(Boolean)) await db.query(stmt);
  const sha = (p: string) => createHash('sha1').update(readFileSync(p)).digest();
  const files: Record<string, string> = {};

  const lib = (user: string, name: string) => {
    mkdirSync(join(root, 'library', user, '2023'), { recursive: true });
    return join(root, 'library', user, '2023', name);
  };
  const thumbs = async (owner: string, aid: string) => {
    const dir = join(root, 'thumbs', owner, aid.slice(0, 2), aid.slice(2, 4));
    mkdirSync(dir, { recursive: true });
    const green = { r: 20, g: 200, b: 20 };
    await sharp({ create: { width: 320, height: 240, channels: 3, background: green } }).webp().toFile(join(dir, `${aid}-thumbnail.webp`));
    await sharp({ create: { width: 640, height: 480, channels: 3, background: green } }).jpeg().toFile(join(dir, `${aid}-preview.jpeg`));
    await db.query(`INSERT INTO asset_file ("assetId", type, path) VALUES ($1, 'thumbnail', $2), ($1, 'preview', $3)`, [
      aid, `/data/thumbs/${owner}/${aid.slice(0, 2)}/${aid.slice(2, 4)}/${aid}-thumbnail.webp`, `/data/thumbs/${owner}/${aid.slice(0, 2)}/${aid.slice(2, 4)}/${aid}-preview.jpeg`,
    ]);
  };
  const dataPath = (p: string) => p.replace(root, '/data');

  async function asset(o: { id: string; owner: string; file: string; type?: string; day: number; fav?: boolean; visibility?: string; deleted?: boolean; live?: string; thumbs?: boolean; duration?: string }) {
    files[o.id] = o.file;
    const when = `2023-08-${String(o.day).padStart(2, '0')}T10:00:00.000Z`;
    await db.query(
      `INSERT INTO asset (id, "ownerId", type, "originalPath", "originalFileName", "fileCreatedAt", "localDateTime", checksum, "isFavorite", visibility,
                          "deletedAt", "livePhotoVideoId", duration)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [o.id, o.owner, o.type ?? 'IMAGE', dataPath(o.file), o.file.split('/').pop(), when, when.replace('T10', 'T12'), sha(o.file), Boolean(o.fav),
        o.visibility ?? 'timeline', o.deleted ? new Date() : null, o.live ?? null, o.duration ?? null],
    );
    await db.query(`INSERT INTO asset_exif ("assetId", "dateTimeOriginal", "timeZone", latitude, longitude, make, model) VALUES ($1, $2, 'Europe/Oslo', 59.91, 10.75, 'Apple', 'iPhone 15')`, [o.id, when]);
    if (o.thumbs !== false) await thumbs(o.owner, o.id);
  }

  await db.query(`INSERT INTO "user" (id, email, name, "isAdmin", "profileImagePath") VALUES ($1, 'kari@eksempel.no', 'Kari Nordmann', true, ''), ($2, 'per@eksempel.no', 'Per Hansen', false, '')`, [KARI, PER]);
  const red = { r: 200, g: 40, b: 40 };
  // Kari: et favorittbilde med stikkord og ansikt, et arkivert bilde, en kort video, et Live Photo (videodelen i encoded-video/).
  await asset({ id: id(101), owner: KARI, file: await makeImage(dirname(lib(KARI, 'x')), 'IMG_0101.jpg', { color: red, seed: 101 }), day: 1, fav: true });
  await asset({ id: id(102), owner: KARI, file: await makeImage(dirname(lib(KARI, 'x')), 'IMG_0102.jpg', { color: red, seed: 102 }), day: 2, visibility: 'archive' });
  await asset({ id: id(103), owner: KARI, file: await video(lib(KARI, 'IMG_0103.mov'), 0.5), type: 'VIDEO', day: 3, duration: '0:00:00.500000' });
  const mp = join(root, 'encoded-video', KARI, '01', '05', `${id(105)}-MP.mp4`);
  await asset({ id: id(105), owner: KARI, file: await video(mp, 1), type: 'VIDEO', day: 4, visibility: 'hidden', thumbs: false });
  await asset({ id: id(104), owner: KARI, file: await makeImage(dirname(lib(KARI, 'x')), 'PXL_0104.MP.jpg', { color: red, seed: 104 }), day: 4, live: id(105) });
  // Per: ett bilde med ansikt, ett i papirkurven.
  await asset({ id: id(201), owner: PER, file: await makeImage(dirname(lib(PER, 'x')), 'IMG_0201.jpg', { color: { r: 40, g: 40, b: 200 }, seed: 201 }), day: 5 });
  await asset({ id: id(202), owner: PER, file: await makeImage(dirname(lib(PER, 'x')), 'IMG_0202.jpg', { seed: 202 }), day: 6, deleted: true });

  // Lise: ett bilde i library/<uuid>/ og ett i et eksternt bibliotek (i Immich: /mnt/media/TrondImmich, hos oss montert som en annen mappe).
  await db.query(`INSERT INTO "user" (id, email, name) VALUES ($1, 'lise@eksempel.no', 'Lise Berg')`, [LISE]);
  await asset({ id: id(701), owner: LISE, file: await makeImage(dirname(lib(LISE, 'x')), 'IMG_0701.jpg', { seed: 701 }), day: 9 });
  mkdirSync(join(ext, '2022'), { recursive: true });
  const ef = await makeImage(join(ext, '2022'), 'IMG_9001.jpg', { seed: 9001 });
  files[id(702)] = ef;
  await db.query(
    `INSERT INTO asset (id, "ownerId", type, "originalPath", "originalFileName", "fileCreatedAt", "localDateTime", checksum)
     VALUES ($1, $2, 'IMAGE', '/mnt/media/TrondImmich/2022/IMG_9001.jpg', 'IMG_9001.jpg', '2022-05-01T10:00:00Z', '2022-05-01T12:00:00Z', $3)`,
    [id(702), LISE, sha(ef)],
  );
  await db.query(`INSERT INTO person (id, "ownerId", name, "birthDate") VALUES ($1, $2, 'Ola', '1985-02-01'), ($3, $4, 'Mari', NULL)`, [id(301), KARI, id(302), PER]);
  await db.query(
    `INSERT INTO asset_face (id, "assetId", "personId", "imageWidth", "imageHeight", "boundingBoxX1", "boundingBoxY1", "boundingBoxX2", "boundingBoxY2")
     VALUES ($1, $2, $3, 640, 480, 192, 96, 384, 336), ($4, $5, $6, 640, 480, 0, 0, 320, 240)`,
    [id(401), id(101), id(301), id(402), id(201), id(302)],
  );
  await db.query(`INSERT INTO tag (id, "userId", value) VALUES ($1, $2, 'Ferie/Hytta')`, [id(501), KARI]);
  await db.query(`INSERT INTO tag_asset ("assetsId", "tagsId") VALUES ($1, $2)`, [id(101), id(501)]);
  // Delt album: Kari eier, Per kan se. Begge har lagt inn et bilde. Og et album bare for Kari.
  await db.query(`INSERT INTO album (id, "ownerId", "albumName", description, "albumThumbnailAssetId") VALUES ($1, $2, 'Hytta', 'Sommer', $3), ($4, $2, 'Bare Kari', '', NULL)`, [id(601), KARI, id(201), id(602)]);
  await db.query(`INSERT INTO album_asset ("albumsId", "assetsId") VALUES ($1, $2), ($1, $3), ($4, $5)`, [id(601), id(101), id(201), id(602), id(102)]);
  await db.query(`INSERT INTO album_user ("albumsId", "usersId", role) VALUES ($1, $2, 'viewer')`, [id(601), PER]);
  await db.query(`INSERT INTO partner ("sharedById", "sharedWithId") VALUES ($1, $2)`, [KARI, PER]);

  // Lukkes ikke av importen (den lukker sin forbindelse etter hver kjøring).
  const shared: Sql = { kind: db.kind, query: db.query.bind(db), tx: db.tx.bind(db), close: async () => {} };
  return { db, shared, files, asset, lib };
}

let t: TestApp;
let im: Awaited<ReturnType<typeof fakeImmichDb>>;
let root = '';
let per = '';
let perId = '';

beforeAll(async () => {
  t = await makeApp();
  // Bilder-admin har samme e-post som Kari i Immich (forslag etter e-post).
  await setupAdmin(t, 'kari@eksempel.no');
  root = join(t.dir, 'immich-mnt');
  t.ctx.config.immichRoots = [join(t.dir, 'external'), root, join(t.dir, 'trond')];
  im = await fakeImmichDb(root, join(t.dir, 'trond'));
  t.immich.openDb = async () => im.shared;
  // Per er medlem i Skjold Cloud, men finnes ikke i Bilder ennå.
  t.cloud.members = async () => [
    { sub: 'sub-per', email: 'per@eksempel.no', name: 'Per Hansen', role: 'member' },
    { sub: 'sub-lise', email: 'lise@eksempel.no', name: 'Lise Berg', role: 'member' },
  ];
});
afterAll(async () => {
  await t.stop();
  await im?.db.close();
});

const kariToken = () => t.token;
const ourId = async (immich: number) => (await t.ctx.sql.query<{ id: string }>('SELECT id FROM assets WHERE immich_id = $1', [id(immich)]))[0]?.id;

describe('Immich-import for alle brukerne (fra databasen)', () => {
  it('kobler til databasen og viser koblingstabellen med forslag', async () => {
    expect((await t.api('POST', '/api/admin/immich', { db_url: 'mysql://feil' })).status).toBe(400);
    const r = await t.api('POST', '/api/admin/immich', { db_url: 'postgres://immich:passord@immich-db:5432/immich' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, users: 3, source: 'db' });
    expect((await t.api('GET', '/api/admin/immich')).json).toMatchObject({ configured: true, db: true, source: 'db' });

    const tab = (await t.api('GET', '/api/admin/immich/users')).json;
    expect(tab.source).toBe('db');
    const me = (await t.api('GET', '/api/me')).json;
    const kari = tab.users.find((u: any) => u.immich_id === KARI);
    const p = tab.users.find((u: any) => u.immich_id === PER);
    expect(kari).toMatchObject({ name: 'Kari Nordmann', asset_count: 5, readable: true, suggestion: { user_id: me.id, reason: 'email' } });
    expect(p).toMatchObject({ email: 'per@eksempel.no', asset_count: 2, suggestion: { reason: 'cloud', create: { skjold_sub: 'sub-per' } } });
    expect(tab.cloud_members.map((m: any) => m.sub)).toEqual(['sub-per', 'sub-lise']);
  });

  it('lagrer koblingene og lager Per fra Skjold Cloud', async () => {
    const me = (await t.api('GET', '/api/me')).json;
    expect((await t.api('POST', '/api/admin/immich/import', { all: true })).status).toBe(400);
    const r = await t.api('PUT', '/api/admin/immich/users', { links: [{ immich_id: KARI, user_id: me.id }, { immich_id: PER, create: { skjold_sub: 'sub-per' } }] });
    expect(r.status).toBe(200);
    expect(r.json.created).toHaveLength(1);
    perId = r.json.created[0];
    const u = (await t.ctx.sql.query('SELECT email, name, skjold_sub, password_hash, role FROM users WHERE id = $1', [perId]))[0];
    expect(u).toEqual({ email: 'per@eksempel.no', name: 'Per Hansen', skjold_sub: 'sub-per', password_hash: null, role: 'user' });
    // Per logger inn med Skjold (her: en Skjold-økt rett i databasen).
    per = await createSession(t.ctx.sql, perId, 'test', true);
    const tab = (await t.api('GET', '/api/admin/immich/users')).json;
    expect(tab.users.find((x: any) => x.immich_id === PER)).toMatchObject({ user_id: perId, skip: false });
  });

  it('importerer hver bruker for seg, med delte album, personer, stikkord og miniatyrene fra Immich', async () => {
    const r = await t.api('POST', '/api/admin/immich/import', { all: true, mode: 'link' });
    expect(r.status).toBe(202);
    await t.immich.wait();
    const p = (await t.api('GET', '/api/admin/immich/import')).json;
    expect(p.errors).toEqual([]);
    expect(p.notes).toEqual([`Fant Immich-filene: /data → ${root}`]);
    expect(p).toMatchObject({ state: 'done', source: 'db', partners: 1, albums: 2, shared_albums: 1 });
    expect(p.users).toHaveLength(2);
    const pk = p.users.find((u: any) => u.immich_id === KARI);
    const pp = p.users.find((u: any) => u.immich_id === PER);
    // Kari: 4 synlige (inkl. arkivert) + Live Photo-videoen sammen med bildet; den skjulte videodelen hoppes over i listen.
    expect(pk).toMatchObject({ state: 'done', total: 5, done: 5, linked: 5, skipped: 1, failed: 0, people: 1, faces: 1, thumbs: 4 });
    expect(pp).toMatchObject({ state: 'done', total: 2, done: 2, linked: 1, skipped: 1, people: 1, faces: 1, thumbs: 1 });

    // Hver bruker ser bare sine egne bilder.
    const kb = (await t.api('GET', '/api/timeline/bucket?bucket=2023-08', undefined, kariToken())).json;
    expect(kb.map((a: any) => a.original_name).sort()).toEqual(['IMG_0101.jpg', 'IMG_0103.mov', 'PXL_0104.MP.jpg']);
    const pb = (await t.api('GET', '/api/timeline/bucket?bucket=2023-08', undefined, per)).json;
    expect(pb.map((a: any) => a.original_name)).toEqual(['IMG_0201.jpg']);
    expect((await t.api('GET', '/api/archive', undefined, kariToken())).json.map((a: any) => a.original_name)).toEqual(['IMG_0102.jpg']);
    expect((await t.api('GET', '/api/favorites', undefined, kariToken())).json.map((a: any) => a.original_name)).toEqual(['IMG_0101.jpg']);
    expect((await t.api('GET', '/api/favorites', undefined, per)).json).toEqual([]);

    // Live Photo: videodelen (encoded-video/…-MP.mp4) er koblet til bildet, ikke en egen video i tidslinjen.
    const live = (await t.ctx.sql.query(`SELECT a.live_photo_video_id, v.original_path FROM assets a JOIN assets v ON v.id = a.live_photo_video_id WHERE a.immich_id = $1`, [id(104)]))[0];
    expect(live.original_path).toBe(im.files[id(105)].replace(root, root));

    // Personer og stikkord per bruker.
    expect((await t.api('GET', '/api/people', undefined, kariToken())).json.map((x: any) => x.name)).toEqual(['Ola']);
    expect((await t.api('GET', '/api/people', undefined, per)).json.map((x: any) => x.name)).toEqual(['Mari']);
    expect((await t.api('GET', '/api/tags', undefined, kariToken())).json).toMatchObject([{ name: 'Ferie/Hytta', count: 1 }]);
    expect((await t.api('GET', '/api/tags', undefined, per)).json).toEqual([]);

    // Det delte albumet: Kari eier, Per ser det med begges bilder. «Bare Kari» ser bare Kari.
    const ka = (await t.api('GET', '/api/albums', undefined, kariToken())).json;
    expect(ka.map((a: any) => a.name).sort()).toEqual(['Bare Kari', 'Hytta']);
    const pa = (await t.api('GET', '/api/albums', undefined, per)).json;
    expect(pa).toHaveLength(1);
    expect(pa[0]).toMatchObject({ name: 'Hytta', role: 'viewer', shared: true, asset_count: 2, owner_name: 'Admin' });
    const detail = (await t.api('GET', `/api/albums/${pa[0].id}`, undefined, per)).json;
    expect(detail.assets.map((a: any) => a.original_name).sort()).toEqual(['IMG_0101.jpg', 'IMG_0201.jpg']);
    expect(detail.cover_asset_id).toBe(await ourId(201));
    const perAsset = detail.assets.find((a: any) => a.original_name === 'IMG_0201.jpg');
    expect(perAsset.owner_id).toBe(perId);

    // Miniatyrene er der før jobbkøen har kjørt, også for videoen, og de er fra Immich (grønne, ikke røde).
    const vid = await ourId(103);
    const vd = (await t.api('GET', `/api/assets/${vid}`, undefined, kariToken())).json;
    expect(vd.files.sort()).toEqual(['preview', 'still', 'thumb']);
    const th = await t.api('GET', `/api/assets/${vid}/thumb`, undefined, kariToken());
    expect(th.status).toBe(200);
    const k1 = await ourId(101);
    const prev = await t.ctx.sql.query<{ path: string }>(`SELECT path FROM asset_files WHERE asset_id = $1 AND kind = 'preview'`, [k1]);
    const st = await sharp(prev[0].path).stats();
    expect(st.channels[1].mean).toBeGreaterThan(st.channels[0].mean);
    // Andre kan ikke hente filene.
    expect((await t.api('GET', `/api/assets/${vid}/thumb`, undefined, per)).status).toBe(404);
  });

  it('køen lager ikke miniatyrene på nytt, og videoen blir spillbar', async () => {
    await t.ctx.jobs.drain();
    const failed = await t.ctx.sql.query(`SELECT type, error FROM jobs WHERE status = 'failed'`);
    expect(failed).toEqual([]);
    const k1 = await ourId(101);
    const prev = await t.ctx.sql.query<{ path: string }>(`SELECT path FROM asset_files WHERE asset_id = $1 AND kind = 'preview'`, [k1]);
    const st = await sharp(prev[0].path).stats();
    // Fortsatt Immich sin (grønn): thumbnail-jobben kjørte ikke.
    expect(st.channels[1].mean).toBeGreaterThan(st.channels[0].mean);
    const vid = await ourId(103);
    const v = await t.api('GET', `/api/assets/${vid}/video`, undefined, kariToken());
    expect(v.status).toBe(200);
    // Bildet uten miniatyr i Immich (Live Photo-videoen) fikk sin av køen.
    const live = (await t.ctx.sql.query(`SELECT live_photo_video_id AS v FROM assets WHERE immich_id = $1`, [id(104)]))[0].v;
    expect((await t.ctx.sql.query(`SELECT kind FROM asset_files WHERE asset_id = $1 ORDER BY kind`, [live])).map((r) => r.kind)).toContain('thumb');
  });

  it('en ny import lager ingen duplikater, og nye bilder i Immich kommer med', async () => {
    const before = (await t.ctx.sql.query('SELECT count(*)::int AS n FROM assets'))[0].n;
    await im.asset({ id: id(203), owner: PER, file: await makeImage(dirname(im.lib(PER, 'x')), 'IMG_0203.jpg', { seed: 203 }), day: 7 });
    await t.api('POST', '/api/admin/immich/import', { all: true });
    await t.immich.wait();
    const p = t.immich.progress;
    expect(p.errors).toEqual([]);
    expect(p.users.find((u) => u.immich_id === KARI)).toMatchObject({ imported: 0, existing: 4 });
    expect(p.users.find((u) => u.immich_id === PER)).toMatchObject({ imported: 1, existing: 1 });
    expect(p.albums).toBe(0);
    expect((await t.ctx.sql.query('SELECT count(*)::int AS n FROM assets'))[0].n).toBe(before + 1);
    expect((await t.ctx.sql.query('SELECT count(*)::int AS n FROM album_members'))[0].n).toBe(1);
    expect((await t.ctx.sql.query('SELECT count(*)::int AS n FROM people'))[0].n).toBe(2);
  });

  it('levende bilde importert før uten videodelen: en ny import kobler den (encoded-video/…-MP.mp4)', async () => {
    const [img] = await t.ctx.sql.query<{ id: string; v: string }>(`SELECT id, live_photo_video_id AS v FROM assets WHERE immich_id = $1`, [id(104)]);
    await t.ctx.sql.query('UPDATE assets SET live_photo_video_id = NULL WHERE id = $1', [img.id]);
    expect((await t.api('GET', `/api/assets/${img.id}`, undefined, kariToken())).json.live).toBe(false);
    await t.api('POST', '/api/admin/immich/import', { all: true });
    await t.immich.wait();
    expect(t.immich.progress.errors).toEqual([]);
    const a = (await t.api('GET', `/api/assets/${img.id}`, undefined, kariToken())).json;
    expect(a).toMatchObject({ live: true, live_photo_video_id: img.v });
    // Fortsatt ingen egen video i tidslinjen for videodelen.
    const kb = (await t.api('GET', '/api/timeline/bucket?bucket=2023-08', undefined, kariToken())).json;
    expect(kb.map((x: any) => x.id)).not.toContain(img.v);
  });

  it('«hopp over» tar ikke med brukeren', async () => {
    await t.api('PUT', '/api/admin/immich/users', { links: [{ immich_id: PER, skip: true }] });
    await t.api('POST', '/api/admin/immich/import', { all: true });
    await t.immich.wait();
    expect(t.immich.progress.users.map((u) => u.immich_id)).toEqual([KARI]);
    await t.api('PUT', '/api/admin/immich/users', { links: [{ immich_id: PER, user_id: perId }] });
  });
});

describe('Ny bruker med Skjold Cloud-konto og Immich-bruker', () => {
  let lise = '';
  it('viser medlemmene i Skjold Cloud og hvem som har bruker', async () => {
    const r = (await t.api('GET', '/api/admin/cloud/members')).json;
    expect(r.paired).toBe(true);
    expect(r.members.find((m: any) => m.sub === 'sub-per')).toMatchObject({ user_id: perId, linked: true });
    expect(r.members.find((m: any) => m.sub === 'sub-lise')).toMatchObject({ user_id: null, linked: false });
  });

  it('lager brukeren koblet til Skjold-kontoen og importerer Immich-brukeren hennes (også det eksterne biblioteket)', async () => {
    const r = await t.api('POST', '/api/admin/users', { skjold_sub: 'sub-lise', immich_id: LISE });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ email: 'lise@eksempel.no', name: 'Lise Berg', skjold: true, has_password: false, immich: { immich_id: LISE } });
    expect(['started', 'queued']).toContain(r.json.immich_import);
    lise = r.json.id;
    await t.immich.wait();
    expect(t.immich.progress.users).toMatchObject([{ immich_id: LISE, user_id: lise, state: 'done', linked: 2, failed: 0 }]);
    const token = await createSession(t.ctx.sql, lise, 'test', true);
    const all = (await t.api('GET', '/api/search?q=IMG', undefined, token)).json.map((a: any) => a.original_name).sort();
    expect(all).toEqual(['IMG_0701.jpg', 'IMG_9001.jpg']);
    expect((await t.ctx.sql.query(`SELECT original_path FROM assets WHERE immich_id = $1`, [id(702)]))[0].original_path).toBe(join(t.dir, 'trond', '2022', 'IMG_9001.jpg'));
    // Brukerlisten viser koblingen, og den samme Immich-brukeren kan ikke kobles to ganger.
    const users = (await t.api('GET', '/api/admin/users')).json;
    expect(users.find((u: any) => u.id === lise).immich).toMatchObject({ immich_id: LISE, name: 'Lise Berg' });
    expect((await t.api('PATCH', `/api/admin/users/${perId}`, { immich_id: LISE })).status).toBe(409);
    expect((await t.api('POST', '/api/admin/users', { skjold_sub: 'sub-lise' })).status).toBe(409);
    const tab = (await t.api('GET', '/api/admin/immich/users')).json;
    expect(tab.users.find((u: any) => u.immich_id === LISE).user_id).toBe(lise);
  });

  it('en bruker som finnes, kan kobles til en Skjold Cloud-konto og en Immich-bruker', async () => {
    const u = (await t.api('POST', '/api/admin/users', { email: 'ny@eksempel.no', name: 'Ny', password: 'et-langt-passord' })).json;
    const r = await t.api('PATCH', `/api/admin/users/${u.id}`, { skjold_sub: 'sub-lise' });
    expect(r.status).toBe(409);
    // Ta Lise sin Immich-kobling bort og gi den til den nye brukeren: bildene importeres dit (Lise beholder sine).
    expect((await t.api('PATCH', `/api/admin/users/${lise}`, { immich_id: null })).json.immich).toBeNull();
    const r2 = await t.api('PATCH', `/api/admin/users/${u.id}`, { immich_id: LISE });
    expect(r2.status).toBe(200);
    await t.immich.wait();
    expect((await t.ctx.sql.query('SELECT count(*)::int AS n FROM assets WHERE owner_id = $1', [u.id]))[0].n).toBe(2);
    expect((await t.ctx.sql.query('SELECT count(*)::int AS n FROM assets WHERE owner_id = $1', [lise]))[0].n).toBe(2);
  });
});

describe('filer som ikke finnes', () => {
  it('jobben finner filen igjen når Immich-mappa er montert et annet sted', async () => {
    const k1 = await ourId(101);
    // Monteringen er flyttet: filene ligger nå under /external (her: t.dir/external), ikke der vi lagret stien.
    renameSync(root, join(t.dir, 'external'));
    await t.ctx.jobs.enqueue('metadata', k1);
    await t.ctx.jobs.drain();
    const a = (await t.ctx.sql.query('SELECT original_path, is_offline FROM assets WHERE id = $1', [k1]))[0];
    expect(a).toEqual({ original_path: join(t.dir, 'external', 'library', KARI, '2023', 'IMG_0101.jpg'), is_offline: false });
    expect((await t.ctx.sql.query(`SELECT count(*)::int AS n FROM jobs WHERE status = 'failed'`))[0].n).toBe(0);
  });

  it('er filen borte, merkes den offline med grunn (ikke en feilet jobb), og «Søk etter filene igjen» finner den', async () => {
    const k2 = await ourId(102);
    const ext = join(t.dir, 'external');
    renameSync(ext, join(t.dir, 'borte'));
    await t.ctx.jobs.enqueue('metadata', k2);
    await t.ctx.jobs.drain();
    expect((await t.ctx.sql.query(`SELECT count(*)::int AS n FROM jobs WHERE status = 'failed'`))[0].n).toBe(0);
    const off = (await t.api('GET', '/api/admin/offline')).json;
    expect(off.count).toBe(1);
    expect(off.examples[0]).toMatchObject({ id: k2, source: 'immich', owner_email: 'kari@eksempel.no' });
    expect(off.examples[0].reason).toContain('Sjekk monteringen av Immich-mappa');
    // «Mangler» i Jobber tar med offline-assets og feilede jobber.
    await t.ctx.sql.query(`INSERT INTO jobs (type, asset_id, status, attempts, error) VALUES ('thumbnail', $1, 'failed', 5, 'Finner ikke originalfilen')`, [k2]);
    const q = await t.api('POST', '/api/admin/jobs/thumbnail', { run: 'missing' });
    expect(q.json.queued).toBeGreaterThanOrEqual(1);
    expect((await t.ctx.sql.query(`SELECT status FROM jobs WHERE type = 'thumbnail' AND asset_id = $1`, [k2]))[0].status).toBe('pending');
    await t.ctx.jobs.drain();

    renameSync(join(t.dir, 'borte'), ext);
    const r = await t.api('POST', '/api/admin/offline/rescan?wait=true');
    expect(r.json).toMatchObject({ state: 'done', total: 1, found: 1, missing: 0 });
    await t.ctx.jobs.drain();
    expect((await t.api('GET', '/api/admin/offline')).json.count).toBe(0);
    expect(existsSync((await t.ctx.sql.query('SELECT original_path FROM assets WHERE id = $1', [k2]))[0].original_path)).toBe(true);
  });
});
