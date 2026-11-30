import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { translatePath } from '../src/immich.js';
import { fakeMl, makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

/**
 * En falsk Immich-server med de endepunktene importen bruker (formene er fra Immichs OpenAPI-beskrivelse).
 * Albumet «Hytta» har assets i svaret (eldre Immich); «Bursdag» har det ikke (nyere Immich), så klienten
 * må søke dem opp med albumIds.
 */
async function fakeImmich(root: string) {
  const KEY = 'test-nokkel';
  const lib = join(root, 'immich-upload', 'library', 'admin', '2023');
  mkdirSync(lib, { recursive: true });
  const files: Record<string, string> = {
    a1: await makeImage(lib, 'IMG_0001.jpg', { color: { r: 200, g: 50, b: 50 }, seed: 7001, date: '2023:08:01 12:00:00' }),
    a2: await makeImage(lib, 'IMG_0002.jpg', { color: { r: 50, g: 50, b: 200 }, seed: 7002, date: '2023:08:02 12:00:00' }),
    a3: await makeImage(lib, 'IMG_0003.jpg', { color: { r: 50, g: 200, b: 50 }, seed: 7003, date: '2023:08:03 12:00:00' }),
    t1: await makeImage(lib, 'IMG_0004.jpg', { seed: 7004 }),
  };
  files.v1 = join(lib, 'IMG_0003.MOV');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=160x120:rate=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', files.v1]);
  const b64 = (p: string) => createHash('sha1').update(readFileSync(p)).digest('base64');
  const path = (k: string) => files[k].replace(join(root, 'immich-upload'), '/usr/src/app/upload');
  const base = (id: string, extra: Record<string, unknown>) => ({
    id, type: 'IMAGE', originalPath: path(id), originalFileName: files[id].split('/').pop(), fileCreatedAt: '2023-08-01T10:00:00.000Z',
    localDateTime: '2023-08-01T12:00:00.000Z', checksum: b64(files[id]), isFavorite: false, isArchived: false, isTrashed: false,
    visibility: 'timeline', livePhotoVideoId: null, duration: '0:00:00.00000', thumbhash: null, width: 640, height: 480,
    exifInfo: { dateTimeOriginal: '2023-08-01T10:00:00.000Z', timeZone: 'Europe/Oslo', latitude: 59.9139, longitude: 10.7522, city: 'Oslo', country: 'Norway', make: 'Apple', model: 'iPhone 15' },
    tags: [],
    ...extra,
  });
  const assets: Record<string, any> = {
    a1: base('a1', { isFavorite: true, tags: [{ id: 'tg1', name: 'Hytta', value: 'Ferie/Hytta' }] }),
    a2: base('a2', { isArchived: true, visibility: 'archive', fileCreatedAt: '2023-08-02T10:00:00.000Z', localDateTime: '2023-08-02T12:00:00.000Z', exifInfo: { dateTimeOriginal: '2023-08-02T10:00:00.000Z' } }),
    a3: base('a3', { livePhotoVideoId: 'v1', localDateTime: '2023-08-03T12:00:00.000Z' }),
    v1: base('v1', { type: 'VIDEO', visibility: 'hidden', duration: '0:00:01.000000' }),
    t1: base('t1', { isTrashed: true }),
  };
  const faces: Record<string, unknown[]> = {
    a1: [{ id: 'f1', boundingBoxX1: 192, boundingBoxY1: 96, boundingBoxX2: 384, boundingBoxY2: 336, imageWidth: 640, imageHeight: 480, person: { id: 'p1', name: 'Ola' } }],
    a2: [{ id: 'f2', boundingBoxX1: 0, boundingBoxY1: 0, boundingBoxX2: 320, boundingBoxY2: 240, imageWidth: 640, imageHeight: 480, person: { id: 'p1', name: 'Ola' } }],
  };
  const calls: string[] = [];
  const f: FastifyInstance = Fastify();
  f.addHook('onRequest', async (req, reply) => {
    calls.push(`${req.method} ${req.url.split('?')[0]}`);
    if (req.headers['x-api-key'] !== KEY) return reply.code(401).send({ message: 'Invalid API key' });
  });
  f.get('/api/users/me', async () => ({ id: 'u1', email: 'admin@immich.eksempel.no', name: 'Immich-admin' }));
  f.get('/api/server/about', async () => ({ version: 'v2.3.1' }));
  f.get('/api/assets/statistics', async () => ({ images: 4, videos: 1, total: 5 }));
  f.post('/api/search/metadata', async (req) => {
    const b = req.body as { page?: number; size?: number; albumIds?: string[] };
    let list = Object.values(assets);
    if (b.albumIds) list = b.albumIds.includes('al2') ? [assets.a3] : [];
    // To per side, så sidevisningen blir testet.
    const page = Number(b.page ?? 1);
    const items = list.slice((page - 1) * 2, page * 2);
    return { albums: { items: [], nextPage: null }, assets: { items, count: items.length, total: list.length, facets: [], nextPage: page * 2 < list.length ? String(page + 1) : null } };
  });
  f.get('/api/assets/:id', async (req, reply) => assets[(req.params as any).id] ?? reply.code(404).send({}));
  f.get('/api/assets/:id/original', async (req, reply) => {
    const id = (req.params as any).id;
    return files[id] ? reply.type('application/octet-stream').send(readFileSync(files[id])) : reply.code(404).send({});
  });
  f.get('/api/faces', async (req) => faces[(req.query as any).id] ?? []);
  f.get('/api/people', async () => ({ total: 2, hidden: 1, hasNextPage: false, people: [{ id: 'p1', name: 'Ola', birthDate: '1985-02-01', isHidden: false }, { id: 'p2', name: '', isHidden: true }] }));
  f.get('/api/albums', async (req) => ((req.query as any).shared ? [] : [
    { id: 'al1', albumName: 'Hytta', description: 'Sommer', albumThumbnailAssetId: 'a2', assetCount: 2 },
    { id: 'al2', albumName: 'Bursdag', description: null, albumThumbnailAssetId: null, assetCount: 1 },
  ]));
  f.get('/api/albums/:id', async (req) => {
    const id = (req.params as any).id;
    return id === 'al1' ? { id, albumName: 'Hytta', assets: [assets.a1, assets.a2] } : { id, albumName: 'Bursdag' };
  });
  await f.listen({ port: 0, host: '127.0.0.1' });
  return { url: `http://127.0.0.1:${(f.server.address() as any).port}`, key: KEY, files, calls, close: () => f.close() };
}

let im: Awaited<ReturnType<typeof fakeImmich>>;
let t: TestApp;
beforeAll(async () => {
  t = await makeApp();
  await setupAdmin(t);
  im = await fakeImmich(t.dir);
});
afterAll(async () => {
  await t.stop();
  await im.close();
});

describe('stioversettelse', () => {
  it('bytter det lengste prefikset', () => {
    const maps = [{ from: '/usr/src/app/upload', to: '/immich' }, { from: '/usr/src/app/upload/library/admin', to: '/admin' }];
    expect(translatePath('/usr/src/app/upload/library/admin/a.jpg', maps)).toBe('/admin/a.jpg');
    expect(translatePath('/usr/src/app/upload/upload/x/b.jpg', maps)).toBe('/immich/upload/x/b.jpg');
    expect(translatePath('/usr/src/app/uploads/c.jpg', maps)).toBe('/usr/src/app/uploads/c.jpg');
  });
});

describe('Immich-import', () => {
  it('tester tilkoblingen og avviser feil nøkkel', async () => {
    expect((await t.api('POST', '/api/admin/immich', { url: im.url, api_key: 'feil' })).status).toBe(400);
    const r = await t.api('POST', '/api/admin/immich', { url: `${im.url}/api`, api_key: im.key });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, version: 'v2.3.1', assets: 5, user: { email: 'admin@immich.eksempel.no' } });
  });

  it('API uten admin-nøkkel: koblingstabellen viser eieren av nøkkelen, med forslag etter e-post', async () => {
    const r = (await t.api('GET', '/api/admin/immich/users')).json;
    expect(r.source).toBe('api');
    expect(r.users).toMatchObject([{ immich_id: 'u1', email: 'admin@immich.eksempel.no', asset_count: 5, readable: true, suggestion: null }]);
  });

  it('link: bruker de samme originalfilene og tar med album, personer, ansikter, favoritter, arkiv og stikkord', async () => {
    const r = await t.api('POST', '/api/admin/immich/import', { mode: 'link', path_map: `/usr/src/app/upload=${join(t.dir, 'immich-upload')}` });
    expect(r.status).toBe(202);
    expect((await t.api('POST', '/api/admin/immich/import', { mode: 'link' })).status).toBe(409);
    await t.immich.wait();
    const p = (await t.api('GET', '/api/admin/immich/import')).json;
    expect(p.errors).toEqual([]);
    // Den skjulte Live Photo-videoen telles som hoppet over i listen, men importeres sammen med bildet.
    expect(p).toMatchObject({ state: 'done', imported: 4, linked: 4, copied: 0, skipped: 2, failed: 0, albums: 2, people: 2, faces: 2 });

    const rows = await t.ctx.sql.query('SELECT immich_id, original_path, is_favorite, is_archived, source, live_photo_video_id FROM assets ORDER BY immich_id');
    expect(rows.map((x) => x.immich_id)).toEqual(['a1', 'a2', 'a3', 'v1']);
    for (const x of rows) expect(x.original_path).toBe(im.files[x.immich_id]);
    const by = Object.fromEntries(rows.map((x) => [x.immich_id, x]));
    expect(by.a1.is_favorite).toBe(true);
    expect(by.a2.is_archived).toBe(true);
    expect(by.a3.live_photo_video_id).toBeTruthy();

    // Album med riktig innhold (begge Immich-varianter).
    const albums = (await t.api('GET', '/api/albums')).json;
    const hytta = albums.find((a: any) => a.name === 'Hytta');
    expect(hytta).toMatchObject({ description: 'Sommer', asset_count: 2 });
    expect(albums.find((a: any) => a.name === 'Bursdag').asset_count).toBe(1);
    // Personer med navn og ansiktsbokser (0–1).
    const people = (await t.api('GET', '/api/people?with_hidden=true')).json;
    const ola = people.find((x: any) => x.name === 'Ola');
    expect(ola).toMatchObject({ birth_date: '1985-02-01', face_count: 2 });
    const [ours] = await t.ctx.sql.query(`SELECT id FROM assets WHERE immich_id = 'a1'`);
    const d = (await t.api('GET', `/api/assets/${ours.id}`)).json;
    expect(d.faces[0]).toMatchObject({ box: [0.3, 0.2, 0.6, 0.7], source: 'immich', person: { name: 'Ola' } });
    expect(d.tags).toMatchObject([{ name: 'Ferie/Hytta', source: 'immich' }]);
    expect(d).toMatchObject({ city: 'Oslo', country: 'Norge', camera_make: 'Apple', local_taken_at: '2023-08-01T12:00:00' });

    // Jobbene lager miniatyrer av originalene; datoen fra Immich beholdes.
    await t.ctx.jobs.drain();
    const after = (await t.api('GET', `/api/assets/${ours.id}`)).json;
    expect(after.files).toContain('thumb');
    expect(after.local_taken_at).toBe('2023-08-01T12:00:00');
    // Live Photo-videoen vises ikke for seg i tidslinjen.
    const bucket = (await t.api('GET', '/api/timeline/bucket?bucket=2023-08')).json;
    expect(bucket.map((x: any) => x.original_name).sort()).toEqual(['IMG_0001.jpg', 'IMG_0003.jpg']);
  });

  it('en ny import hopper over det som alt er importert', async () => {
    t.immich.start({ owner_id: (await t.api('GET', '/api/me')).json.id, mode: 'link', albums: true, people: true, favorites: true, tags: true, archived: true, path_map: [{ from: '/usr/src/app/upload', to: join(t.dir, 'immich-upload') }], copy_missing: false });
    await t.immich.wait();
    expect(t.immich.progress).toMatchObject({ state: 'done', imported: 0, existing: 3, albums: 0, people: 0 });
    expect((await t.ctx.sql.query('SELECT count(*)::int AS n FROM assets'))[0].n).toBe(4);
  });

  it('link uten riktig stioversettelse feiler per fil og forteller hvorfor', async () => {
    const t2 = await makeApp();
    try {
      await setupAdmin(t2);
      await t2.api('POST', '/api/admin/immich', { url: im.url, api_key: im.key });
      await t2.api('POST', '/api/admin/immich/import', { mode: 'link', path_map: [] });
      await t2.immich.wait();
      expect(t2.immich.progress.failed).toBe(3);
      expect(t2.immich.progress.errors[0]).toContain('Finner ikke /usr/src/app/upload');
    } finally {
      await t2.stop();
    }
  });

  it('copy: laster ned originalene til UPLOAD_DIR/<bruker>/<år>/<måned>/', async () => {
    const t2 = await makeApp();
    try {
      const me = (await setupAdmin(t2)).user;
      await t2.api('POST', '/api/admin/immich', { url: im.url, api_key: im.key });
      await t2.api('POST', '/api/admin/immich/import', { mode: 'copy', archived: false, tags: false });
      await t2.immich.wait();
      expect(t2.immich.progress).toMatchObject({ state: 'done', copied: 3, linked: 0, failed: 0, skipped: 3 });
      const rows = await t2.ctx.sql.query('SELECT immich_id, original_path, checksum FROM assets ORDER BY immich_id');
      expect(rows.map((x) => x.immich_id)).toEqual(['a1', 'a3', 'v1']);
      for (const x of rows) {
        expect(x.original_path.startsWith(join(t2.ctx.storage.root, me.id, '2023', '08'))).toBe(true);
        expect(existsSync(x.original_path)).toBe(true);
        expect(createHash('sha1').update(readFileSync(x.original_path)).digest('hex')).toBe(x.checksum);
      }
      expect((await t2.ctx.sql.query('SELECT count(*)::int AS n FROM asset_tags'))[0].n).toBe(0);
    } finally {
      await t2.stop();
    }
  });

  it('ansikts-jobben gir Immich-ansiktene innebygging i stedet for å lage nye', async () => {
    const ml = await fakeMl();
    const t2 = await makeApp({ mlUrl: ml.url });
    try {
      await setupAdmin(t2);
      await t2.api('POST', '/api/admin/immich', { url: im.url, api_key: im.key });
      await t2.api('POST', '/api/admin/immich/import', { mode: 'link', path_map: `/usr/src/app/upload=${join(t.dir, 'immich-upload')}` });
      await t2.immich.wait();
      await t2.ctx.jobs.drain();
      const faces = await t2.ctx.sql.query(
        `SELECT f.source, f.embedding IS NOT NULL AS has, p.name FROM faces f JOIN assets a ON a.id = f.asset_id LEFT JOIN people p ON p.id = f.person_id WHERE a.immich_id = 'a1'`,
      );
      expect(faces).toEqual([{ source: 'immich', has: true, name: 'Ola' }]);
    } finally {
      await t2.stop();
      await ml.close();
    }
  });
});
