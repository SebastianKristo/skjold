import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSession } from '../src/auth.js';
import { probe, videoStill } from '../src/media/images.js';
import { fakeMl, makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

const ff = (args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);

let t: TestApp;
let ml: Awaited<ReturnType<typeof fakeMl>>;
let dir = '';
beforeAll(async () => {
  ml = await fakeMl();
  t = await makeApp({ mlUrl: ml.url });
  await setupAdmin(t);
  dir = join(t.dir, 'kilde');
  mkdirSync(dir, { recursive: true });
});
afterAll(async () => {
  await t.stop();
  await ml.close();
});

describe('stillbilde og miniatyr av video', () => {
  it('under ett sekund', async () => {
    const v = join(dir, 'kort.mp4');
    ff(['-f', 'lavfi', '-i', 'testsrc=duration=0.5:size=320x240:rate=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', v]);
    const out = join(dir, 'kort.jpg');
    await videoStill(v, out, (await probe(v)).duration_ms, await probe(v));
    const st = await sharp(out).stats();
    expect(st.channels[0].mean).toBeGreaterThan(30);
  });

  it('videosporet er kortere enn filen (lyden varer lenger): -ss forbi slutten gir ikke lenger en tom fil', async () => {
    const v = join(dir, 'lyd.mp4');
    ff(['-f', 'lavfi', '-i', 'testsrc=duration=0.4:size=320x240:rate=30', '-f', 'lavfi', '-i', 'sine=duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', v]);
    const p = await probe(v);
    expect(p.duration_ms).toBeGreaterThan(2000);
    expect(p.videoDurationMs).toBeLessThan(1000);
    // Slik det var før: -ss forbi slutten av videosporet gir ikke noe bilde. Hva ffmpeg gjør da, varierer med
    // versjonen: noen avslutter med 0 uten å skrive filen (eller skriver en tom fil), andre feiler
    // («ff_frame_thread_encoder_init failed»). Alle tre er den gamle feilen, og videoStill må tåle dem.
    const before = join(dir, 'lyd-gammel.jpg');
    let feilet = false;
    try {
      ff(['-ss', '1', '-i', v, '-frames:v', '1', '-q:v', '2', before]);
    } catch {
      feilet = true;
    }
    expect(feilet || !existsSync(before) || statSync(before).size === 0).toBe(true);
    // Uten kjennskap til videosporet (bare filens lengde) prøves det på nytt fra starten.
    const out = join(dir, 'lyd.jpg');
    await videoStill(v, out, p.duration_ms);
    expect(statSync(out).size).toBeGreaterThan(0);
    expect((await sharp(out).stats()).channels[0].mean).toBeGreaterThan(30);
  });

  it('HEVC 10 bit HDR (HLG) som fra iPhone', async () => {
    const v = join(dir, 'hdr.mov');
    // Fargeinformasjonen settes både på bildene (setparams), som tagger i filen og i HEVC-strømmen (x265-params).
    // Med ffmpeg i CI (Ubuntu 26.04) ble filen ikke merket som HDR med -color_trc alene.
    ff(['-f', 'lavfi', '-i', 'testsrc=duration=3:size=320x240:rate=30',
      '-vf', 'format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc:range=tv',
      '-c:v', 'libx265', '-x265-params', 'log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc', '-pix_fmt', 'yuv420p10le',
      '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', '-tag:v', 'hvc1', v]);
    const p = await probe(v);
    expect(p).toMatchObject({ hdr: true, videoCodec: 'hevc' });
    const out = join(dir, 'hdr.jpg');
    await videoStill(v, out, p.duration_ms, p);
    const st = await sharp(out).stats();
    expect(st.channels.slice(0, 3).reduce((s, c) => s + c.mean, 0) / 3).toBeGreaterThan(30);
  });

  it('hele flyten: korte videoer og HDR får miniatyr og spillbar mp4, uten feilede jobber', async () => {
    const ids: string[] = [];
    for (const name of ['kort.mp4', 'lyd.mp4', 'hdr.mov']) ids.push((await t.upload(readFileSync(join(dir, name)), name)).json.id);
    await t.ctx.jobs.drain();
    expect(await t.ctx.sql.query(`SELECT type, error FROM jobs WHERE status = 'failed'`)).toEqual([]);
    for (const id of ids) {
      expect((await t.api('GET', `/api/assets/${id}/thumb`)).status).toBe(200);
      expect((await t.api('GET', `/api/assets/${id}/video`)).status).toBe(200);
    }
    // HEVC er omkodet til h264 (spilles i alle nettlesere).
    const f = await t.ctx.sql.query<{ path: string }>(`SELECT path FROM asset_files WHERE asset_id = $1 AND kind = 'video_web'`, [ids[2]]);
    expect((await probe(f[0].path)).videoCodec).toBe('h264');
  });
});

describe('flere brukere: ingenting lekker mellom dem', () => {
  let kari = '';
  let kariId = '';
  let adminImg = '';
  let kariImg = '';

  beforeAll(async () => {
    kariId = (await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord' })).json.id;
    kari = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord' }, '')).json.token;
    // Admin: rødt bilde i Oslo for to år siden i dag. Kari: blått bilde i Bergen samme dag.
    const d = new Date();
    const date = `${d.getFullYear() - 2}:${String(d.getMonth() + 1).padStart(2, '0')}:${String(d.getDate()).padStart(2, '0')} 12:00:00`;
    const a = await makeImage(dir, 'admin.jpg', { color: { r: 220, g: 30, b: 30 }, date, gps: { lat: 59.91, lon: 10.75 }, make: 'Apple', model: 'iPhone 15', seed: 1 });
    const k = await makeImage(dir, 'kari.jpg', { color: { r: 30, g: 30, b: 220 }, date, gps: { lat: 60.39, lon: 5.32 }, make: 'Google', model: 'Pixel 9', seed: 2 });
    adminImg = (await t.upload(readFileSync(a), 'admin.jpg')).json.id;
    kariImg = (await t.upload(readFileSync(k), 'kari.jpg', {}, kari)).json.id;
    // Tre like ansikter per bruker, så det blir en person hos hver.
    for (let i = 0; i < 2; i++) {
      await t.upload(readFileSync(await makeImage(dir, `a${i}.jpg`, { color: { r: 220 - i * 9, g: 30, b: 30 }, seed: 10 + i })), `a${i}.jpg`);
      await t.upload(readFileSync(await makeImage(dir, `k${i}.jpg`, { color: { r: 30, g: 30, b: 220 - i * 9 }, seed: 20 + i })), `k${i}.jpg`, {}, kari);
    }
    await t.ctx.jobs.drain();
  });

  const names = (rows: any[]) => rows.map((r) => r.original_name).sort();

  it('tidslinje, søk, kart, steder, ting, minner og utforsk viser bare egne bilder', async () => {
    const buckets = async (tok?: string) => (await t.api('GET', '/api/timeline/buckets', undefined, tok)).json.reduce((s: number, b: any) => s + b.count, 0);
    expect(await buckets(kari)).toBe(3);
    const search = (await t.api('GET', '/api/search?q=jpg', undefined, kari)).json;
    expect(names(search)).toEqual(['k0.jpg', 'k1.jpg', 'kari.jpg']);
    // Smart søk etter «rød» (admin sine bilder) gir ingenting hos Kari.
    expect((await t.api('GET', '/api/search?q=r%C3%B8d', undefined, kari)).json.every((a: any) => a.owner_id === kariId)).toBe(true);
    const markers = (await t.api('GET', '/api/map/markers', undefined, kari)).json;
    expect(markers.map((m: any) => m.id)).toEqual([kariImg]);
    expect((await t.api('GET', '/api/places/Oslo/assets', undefined, kari)).json).toEqual([]);
    expect((await t.api('GET', `/api/things/${encodeURIComponent('hund')}/assets`, undefined, kari)).json).toEqual([]);
    const mem = (await t.api('GET', '/api/memories', undefined, kari)).json;
    expect(mem.flatMap((m: any) => m.assets.map((a: any) => a.id))).toEqual([kariImg]);
    const ex = (await t.api('GET', '/api/explore', undefined, kari)).json;
    expect(ex.places.map((p: any) => p.city)).toEqual(['Bergen']);
    expect(ex.things.map((p: any) => p.label)).toEqual(['båt']);
    if (ex.cameras) expect(ex.cameras.map((c: any) => c.model)).toEqual(['Pixel 9']);
    expect((await t.api('GET', `/api/assets/${adminImg}`, undefined, kari)).status).toBe(404);
    expect((await t.api('GET', `/api/assets/${adminImg}/preview`, undefined, kari)).status).toBe(404);
  });

  it('personene er hver sine, og en annens person gir ingen treff', async () => {
    const mine = (await t.api('GET', '/api/people', undefined, kari)).json;
    const admins = (await t.api('GET', '/api/people')).json;
    expect(mine).toHaveLength(1);
    expect(admins).toHaveLength(1);
    expect(mine[0].id).not.toBe(admins[0].id);
    expect((await t.api('GET', `/api/people/${admins[0].id}`, undefined, kari)).status).toBe(404);
    expect((await t.api('GET', `/api/search?person=${admins[0].id}`, undefined, kari)).json).toEqual([]);
    expect((await t.api('POST', `/api/people/${mine[0].id}/merge`, { ids: [admins[0].id] }, kari)).status).toBe(200);
    expect((await t.api('GET', '/api/people')).json).toHaveLength(1);
    const faces = await t.ctx.sql.query('SELECT DISTINCT f.owner_id FROM faces f JOIN people p ON p.id = f.person_id WHERE p.owner_id <> f.owner_id');
    expect(faces).toEqual([]);
  });

  it('admin ser alle brukerne', async () => {
    const users = (await t.api('GET', '/api/admin/users')).json;
    expect(users.map((u: any) => [u.email, u.asset_count]).sort()).toEqual([['admin@eksempel.no', 6], ['kari@eksempel.no', 3]]);
    expect((await t.api('GET', '/api/admin/users', undefined, kari)).status).toBe(403);
  });

  it('medlemmer som synkes fra Skjold Cloud blir egne brukere med eget innhold', async () => {
    const cloud = t.cloud as any;
    cloud.load = async () => ({ url: 'https://sky.eksempel.no', server_id: 'srv', server_secret: 'hemmelig' });
    cloud.members = async () => [
      { sub: 'sub-ola', email: 'ola@eksempel.no', name: 'Ola', role: 'member' },
      { sub: 'sub-kari', email: 'kari@eksempel.no', name: 'Kari', role: 'member' },
    ];
    expect(await t.cloud.syncMembers()).toMatchObject({ created: 1, updated: 1 });
    const ola = (await t.ctx.sql.query<{ id: string; skjold_sub: string }>(`SELECT id, skjold_sub FROM users WHERE email = 'ola@eksempel.no'`))[0];
    expect(ola.skjold_sub).toBe('sub-ola');
    // Kari ble koblet til Skjold-kontoen sin, og beholder bildene sine.
    expect((await t.ctx.sql.query(`SELECT skjold_sub FROM users WHERE id = $1`, [kariId]))[0].skjold_sub).toBe('sub-kari');
    const tok = await createSession(t.ctx.sql, ola.id, 'test', true);
    expect((await t.api('GET', '/api/timeline/buckets', undefined, tok)).json).toEqual([]);
    expect((await t.api('GET', '/api/people', undefined, tok)).json).toEqual([]);
    expect((await t.api('GET', '/api/albums', undefined, tok)).json).toEqual([]);
    const own = await t.upload(readFileSync(join(dir, 'kari.jpg')), 'ola.jpg', {}, tok);
    // Samme fil hos en annen bruker er ikke et duplikat.
    expect(own.json.duplicate).toBe(false);
    expect((await t.api('GET', '/api/timeline/buckets', undefined, kari)).json.reduce((s: number, b: any) => s + b.count, 0)).toBe(3);
  });
});
