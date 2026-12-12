import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

let t: TestApp;
let src: string;
beforeAll(async () => {
  t = await makeApp();
  await setupAdmin(t);
  src = join(t.dir, 'kilde');
  mkdirSync(src, { recursive: true });
});
afterAll(async () => t.stop());

describe('opplasting, metadata og tidslinje', () => {
  let osloId = '';

  it('laster opp og finner duplikater', async () => {
    const file = await makeImage(src, 'oslo.jpg', { date: '2024:07:14 12:30:00', gps: { lat: 59.9139, lon: 10.7522 }, make: 'Skjold', model: 'Testkamera', seed: 1 });
    const buf = readFileSync(file);
    const r = await t.upload(buf, 'oslo.jpg', { device_asset_id: 'telefon-1', device_id: 'iphone' });
    expect(r.status).toBe(200);
    expect(r.json.duplicate).toBe(false);
    osloId = r.json.id;
    const again = await t.upload(buf, 'oslo-kopi.jpg');
    expect(again.json).toEqual({ id: osloId, duplicate: true });
    // Filen ligger i <bruker>/<år>/<måned>/ (datoen fra EXIF).
    const me = (await t.api('GET', '/api/me')).json;
    const a = await t.ctx.sql.query('SELECT original_path FROM assets WHERE id = $1', [osloId]);
    expect(relative(t.ctx.storage.root, a[0].original_path)).toBe(join(me.id, '2024', '07', 'oslo.jpg'));
    expect((await t.upload(Buffer.from('hei'), 'notat.txt')).status).toBe(415);
  });

  it('sjekker sjekksummer for backup (hex og base64)', async () => {
    const row = (await t.ctx.sql.query('SELECT checksum FROM assets WHERE id = $1', [osloId]))[0];
    const b64 = Buffer.from(row.checksum, 'hex').toString('base64');
    const r = await t.api('POST', '/api/assets/check', { checksums: [b64, 'a'.repeat(40)] });
    expect(r.json.existing).toEqual([{ checksum: b64, id: osloId, is_trashed: false }]);
    expect(r.json.missing).toEqual(['a'.repeat(40)]);
  });

  it('kjenner igjen bilder fra telefonen uten sjekksum', async () => {
    const r = await t.api('POST', '/api/assets/exist', { assets: [{ id: 'telefon-1', name: 'oslo.jpg' }, { id: 'telefon-2', name: 'ny.jpg', taken: Date.now() }] });
    expect(r.status).toBe(200);
    expect(r.json.existing).toEqual(['telefon-1']);
    expect((await t.api('POST', '/api/assets/exist', {})).status).toBe(400);
  });

  it('leser EXIF og GPS og finner byen uten nett', async () => {
    await t.ctx.jobs.drain();
    const r = await t.api('GET', `/api/assets/${osloId}`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ city: 'Oslo', country: 'Norge', width: 640, height: 480, local_taken_at: '2024-07-14T12:30:00' });
    expect(r.json.lat).toBeCloseTo(59.9139, 3);
    expect(r.json.lon).toBeCloseTo(10.7522, 3);
    expect(r.json.exif).toMatchObject({ camera_make: 'Skjold', camera_model: 'Testkamera' });
    expect(r.json.thumbhash).toBeTruthy();
    expect(r.json.files.sort()).toEqual(['preview', 'thumb']);
    expect(r.json.original_path).toBeUndefined();
  });

  it('gir miniatyr, forhåndsvisning og original', async () => {
    const thumb = await t.f.inject({ method: 'GET', url: `/api/assets/${osloId}/thumb?t=${t.token}` });
    expect(thumb.statusCode).toBe(200);
    expect(thumb.headers['content-type']).toBe('image/webp');
    // ETag: samme fil igjen gir 304 uten innhold.
    expect(thumb.headers.etag).toMatch(/^W\/"/);
    const igjen = await t.f.inject({ method: 'GET', url: `/api/assets/${osloId}/thumb?t=${t.token}`, headers: { 'if-none-match': String(thumb.headers.etag) } });
    expect(igjen.statusCode).toBe(304);
    expect(igjen.body).toBe('');
    const sharp = (await import('sharp')).default;
    const tm = await sharp(thumb.rawPayload).metadata();
    expect(Math.min(tm.width!, tm.height!)).toBe(250);
    const prev = await t.f.inject({ method: 'GET', url: `/api/assets/${osloId}/preview`, headers: { authorization: `Bearer ${t.token}` } });
    const pm = await sharp(prev.rawPayload).metadata();
    expect(pm.width).toBe(640); // mindre enn 1440, forstørres ikke
    const range = await t.f.inject({ method: 'GET', url: `/api/assets/${osloId}/original`, headers: { authorization: `Bearer ${t.token}`, range: 'bytes=0-9' } });
    expect(range.statusCode).toBe(206);
    expect(range.rawPayload.length).toBe(10);
    expect((await t.api('GET', `/api/assets/${osloId}/thumb`, undefined, '')).status).toBe(401);
  });

  it('lager tidslinjen per måned og dag', async () => {
    for (const [i, d] of ['2024:07:20 09:00:00', '2023:12:24 18:00:00', '2023:12:01 08:00:00'].entries()) {
      const f = await makeImage(src, `b${i}.jpg`, { date: d, color: { r: 20, g: 30, b: 200 }, seed: 10 + i });
      expect((await t.upload(readFileSync(f), `b${i}.jpg`)).json.duplicate).toBe(false);
    }
    await t.ctx.jobs.drain();
    const b = await t.api('GET', '/api/timeline/buckets?size=month');
    expect(b.json).toEqual([{ bucket: '2024-07', count: 2 }, { bucket: '2023-12', count: 2 }]);
    const days = await t.api('GET', '/api/timeline/buckets?size=day');
    expect(days.json[0]).toEqual({ bucket: '2024-07-20', count: 1 });
    const july = await t.api('GET', '/api/timeline/bucket?bucket=2024-07');
    expect(july.json.map((a: any) => a.original_name)).toEqual(['b0.jpg', 'oslo.jpg']);
    expect((await t.api('GET', '/api/timeline/bucket?bucket=juli')).status).toBe(400);
  });

  it('favoritt, arkiv og papirkurv', async () => {
    expect((await t.api('PATCH', `/api/assets/${osloId}`, { is_favorite: true, description: 'Sommer i Oslo' })).json).toMatchObject({ is_favorite: true, description: 'Sommer i Oslo' });
    expect((await t.api('GET', '/api/favorites')).json.map((a: any) => a.id)).toEqual([osloId]);
    await t.api('PATCH', `/api/assets/${osloId}`, { is_archived: true });
    expect((await t.api('GET', '/api/archive')).json.map((a: any) => a.id)).toEqual([osloId]);
    expect((await t.api('GET', '/api/timeline/buckets')).json[0]).toEqual({ bucket: '2024-07', count: 1 });
    await t.api('PATCH', `/api/assets/${osloId}`, { is_archived: false });

    const list = (await t.api('GET', '/api/timeline/bucket?bucket=2023-12')).json;
    const victim = list[0].id;
    const path = (await t.ctx.sql.query('SELECT original_path FROM assets WHERE id = $1', [victim]))[0].original_path;
    expect((await t.api('DELETE', `/api/assets/${victim}`)).status).toBe(200);
    expect((await t.api('GET', '/api/trash')).json.map((a: any) => a.id)).toEqual([victim]);
    expect((await t.api('GET', '/api/timeline/buckets')).json.find((b: any) => b.bucket === '2023-12').count).toBe(1);
    await t.api('POST', '/api/trash/restore', { ids: [victim] });
    expect((await t.api('GET', '/api/trash')).json).toEqual([]);
    await t.api('DELETE', `/api/assets/${victim}`);
    expect((await t.api('POST', '/api/trash/empty')).json).toEqual({ deleted: 1 });
    expect(existsSync(path)).toBe(false);
    expect((await t.api('GET', `/api/assets/${victim}`)).status).toBe(404);
  });

  it('endrer dato og sted', async () => {
    const r = await t.api('PATCH', `/api/assets/${osloId}`, { taken_at: '2020-05-17T10:00:00+02:00', lat: 60.3913, lon: 5.3221 });
    expect(r.json).toMatchObject({ city: 'Bergen', country: 'Norge', local_taken_at: '2020-05-17T10:00:00' });
    expect(new Date(r.json.taken_at).toISOString()).toBe('2020-05-17T08:00:00.000Z');
  });

  it('andre brukere ser ikke bildene', async () => {
    await t.api('POST', '/api/admin/users', { email: 'per@eksempel.no', password: 'per-passord-1' });
    const per = (await t.api('POST', '/api/auth/login', { email: 'per@eksempel.no', password: 'per-passord-1' }, '')).json.token;
    expect((await t.api('GET', `/api/assets/${osloId}`, undefined, per)).status).toBe(404);
    expect((await t.api('GET', '/api/timeline/buckets', undefined, per)).json).toEqual([]);
    // Samme fil hos en annen bruker er ikke et duplikat.
    const f = await makeImage(src, 'per.jpg', { seed: 99 });
    const buf = readFileSync(f);
    expect((await t.upload(buf, 'per.jpg')).json.duplicate).toBe(false);
    expect((await t.upload(buf, 'per.jpg', {}, per)).json.duplicate).toBe(false);
  });
});

describe('video', () => {
  it('lager stillbilde, miniatyr og h264-proxy', async () => {
    const mov = join(src, 'klipp.mov');
    // Et lite klipp i mpeg4 (ikke h264), så serveren må lage en h264-versjon.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=duration=3:size=320x240:rate=10', '-c:v', 'mpeg4', mov]);
    const r = await t.upload(readFileSync(mov), 'klipp.mov');
    expect(r.status).toBe(200);
    await t.ctx.jobs.drain();
    const a = (await t.api('GET', `/api/assets/${r.json.id}`)).json;
    expect(a).toMatchObject({ type: 'video', width: 320, height: 240 });
    expect(a.duration_ms).toBeGreaterThan(2500);
    expect(a.files.sort()).toEqual(['preview', 'still', 'thumb', 'video_web']);
    const v = await t.f.inject({ method: 'GET', url: `/api/assets/${r.json.id}/video`, headers: { authorization: `Bearer ${t.token}`, range: 'bytes=0-' } });
    expect(v.statusCode).toBe(206);
    expect(v.headers['content-type']).toBe('video/mp4');
    const tmp = join(t.dir, 'ut.mp4');
    (await import('node:fs')).writeFileSync(tmp, v.rawPayload);
    const codec = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', tmp]).toString().trim();
    expect(codec).toBe('h264');
  });
});

describe('eksterne biblioteker', () => {
  it('skanner, ser endringer og filer som er borte', async () => {
    const lib = join(t.dir, 'bibliotek');
    mkdirSync(join(lib, 'ferie', '@eaDir'), { recursive: true });
    await makeImage(join(lib, 'ferie'), 'a.jpg', { date: '2022:06:01 10:00:00', seed: 501 });
    await makeImage(join(lib, 'ferie'), 'b.JPG', { date: '2022:06:02 10:00:00', seed: 502 });
    await makeImage(join(lib, 'ferie', '@eaDir'), 'skjult.jpg', { seed: 503 });
    expect((await t.api('POST', '/api/admin/libraries', { path: '/finnes/ikke' })).status).toBe(400);
    const l = await t.api('POST', '/api/admin/libraries', { path: lib, scan_cron: '0 3 * * *' });
    expect(l.status).toBe(200);
    await t.ctx.jobs.drain();
    const libs = (await t.api('GET', '/api/admin/libraries')).json;
    expect(libs[0]).toMatchObject({ asset_count: 2, offline_count: 0 });
    renameSync(join(lib, 'ferie', 'b.JPG'), join(t.dir, 'b.JPG'));
    const scan = await t.api('POST', `/api/admin/libraries/${l.json.id}/scan?wait=true`);
    expect(scan.json).toMatchObject({ added: 0, offline: 1 });
    expect((await t.api('GET', '/api/timeline/buckets')).json.find((b: any) => b.bucket === '2022-06').count).toBe(1);
    // Biblioteksfiler slettes aldri fra disken, heller ikke når papirkurven tømmes.
    const a = (await t.api('GET', '/api/timeline/bucket?bucket=2022-06')).json[0];
    await t.api('DELETE', `/api/assets/${a.id}`);
    await t.api('POST', '/api/trash/empty');
    expect(existsSync(join(lib, 'ferie', 'a.jpg'))).toBe(true);
  });
});

describe('jobber', () => {
  it('viser køstatus og legger inn manglende jobber', async () => {
    const r = await t.api('GET', '/api/admin/jobs');
    expect(r.json.queues.metadata).toEqual({ pending: 0, running: 0, failed: 0 });
    expect(r.json.ml).toBeNull(); // ML er av i denne testen
    expect((await t.api('POST', '/api/admin/jobs/metadata', { run: 'missing' })).json.queued).toBe(0);
    const all = (await t.api('POST', '/api/admin/jobs/thumbnail', { run: 'all' })).json.queued;
    expect(all).toBeGreaterThan(3);
    expect((await t.api('GET', '/api/admin/jobs')).json.queues.thumbnail.pending).toBe(all);
    await t.ctx.jobs.drain();
    expect((await t.api('POST', '/api/admin/jobs/tull', {})).status).toBe(404);
  });
});
