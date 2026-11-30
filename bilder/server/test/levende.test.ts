import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exiftool } from '../src/media/exif.js';
import { findEmbeddedVideo, motionName, mp4End, parseMotionXmp, readXmp } from '../src/media/motion.js';
import { fakeMl, makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

/**
 * Levende bilder: Apple Live Photos (bilde + MOV med samme ContentIdentifier), Google Motion Photos (MP4 bakerst i
 * JPEG, XMP med MicroVideoOffset eller Container:Directory) og Samsung Motion Photos (MP4 etter «MotionPhoto_Data»).
 * Testfilene lages med ffmpeg, sharp og exiftool. Ingen ekte bilder.
 */

const ff = (args: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);

let t: TestApp;
let ml: Awaited<ReturnType<typeof fakeMl>>;
let dir = '';
let h264 = Buffer.alloc(0);
let hevc = Buffer.alloc(0);

beforeAll(async () => {
  ml = await fakeMl();
  t = await makeApp({ mlUrl: ml.url });
  await setupAdmin(t);
  dir = join(t.dir, 'kilde');
  mkdirSync(dir, { recursive: true });
  ff(['-f', 'lavfi', '-i', 'testsrc=duration=1.5:size=320x240:rate=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(dir, 'h264.mp4')]);
  ff(['-f', 'lavfi', '-i', 'testsrc=duration=1.5:size=320x240:rate=30', '-c:v', 'libx265', '-x265-params', 'log-level=error', '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1', join(dir, 'hevc.mp4')]);
  h264 = readFileSync(join(dir, 'h264.mp4'));
  hevc = readFileSync(join(dir, 'hevc.mp4'));
});
afterAll(async () => {
  await t.stop();
  await ml.close();
});

/** Sett inn en XMP-pakke (APP1) rett etter SOI i en JPEG. */
function withXmp(jpeg: Buffer, xmp: string): Buffer {
  const ns = Buffer.from('http://ns.adobe.com/xap/1.0/\0');
  const body = Buffer.concat([ns, Buffer.from(xmp)]);
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0xffe1, 0);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), head, body, jpeg.subarray(2)]);
}

const xmpPacket = (inner: string) =>
  `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${inner}</rdf:RDF></x:xmpmeta>`;

/** Google Pixel (nyere): Camera:MotionPhoto og Container:Directory med lengden på videoen. */
const containerXmp = (videoLen: number, padding = 0) =>
  xmpPacket(`<rdf:Description rdf:about="" xmlns:Camera="http://ns.google.com/photos/1.0/camera/"
      xmlns:Container="http://ns.google.com/photos/1.0/container/" xmlns:Item="http://ns.google.com/photos/1.0/container/item/"
      Camera:MotionPhoto="1" Camera:MotionPhotoVersion="1" Camera:MotionPhotoPresentationTimestampUs="500000">
    <Container:Directory><rdf:Seq>
      <rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="image/jpeg" Item:Semantic="Primary" Item:Length="0" Item:Padding="${padding}"/></rdf:li>
      <rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="video/mp4" Item:Semantic="MotionPhoto" Item:Length="${videoLen}"/></rdf:li>
    </rdf:Seq></Container:Directory></rdf:Description>`);

/** Apple MakerNote med ContentIdentifier (tag 0x0011), slik iPhone skriver den. */
function appleMakerNote(cid: string): Buffer {
  const text = Buffer.from(`${cid}\0`);
  const hdr = Buffer.concat([Buffer.from('Apple iOS\0'), Buffer.from([0, 1]), Buffer.from('MM')]);
  const ifd = Buffer.alloc(18);
  ifd.writeUInt16BE(1, 0);
  ifd.writeUInt16BE(0x0011, 2);
  ifd.writeUInt16BE(2, 4);
  ifd.writeUInt32BE(text.length, 6);
  ifd.writeUInt32BE(hdr.length + ifd.length, 10);
  return Buffer.concat([hdr, ifd, text]);
}

async function googleMicroVideo(name: string, video: Buffer, seed: number): Promise<Buffer> {
  const p = await makeImage(dir, name, { seed, date: '2023:05:17 10:00:00' });
  // Eldre Pixel (MVIMG): GCamera:MicroVideo og MicroVideoOffset (byte fra slutten), skrevet med exiftool.
  await exiftool().write(p, { 'XMP-GCamera:MicroVideo': 1, 'XMP-GCamera:MicroVideoVersion': 1, 'XMP-GCamera:MicroVideoOffset': video.length } as any, {
    writeArgs: ['-overwrite_original'],
  });
  return Buffer.concat([readFileSync(p), video]);
}

async function samsung(name: string, video: Buffer, seed: number): Promise<Buffer> {
  const jpeg = readFileSync(await makeImage(dir, name, { seed, date: '2022:08:01 18:30:00', make: 'samsung', model: 'Galaxy-test' }));
  // Samsung-trailer: markør, MP4, og en oversikt (SEFT) som også nevner markøren.
  const seft = Buffer.concat([Buffer.from('\0\0\x30\x0a'), Buffer.from('MotionPhoto_Data'), Buffer.alloc(8), Buffer.from('SEFT')]);
  return Buffer.concat([jpeg, Buffer.from('\0\0\x30\x0aMotionPhoto_Data'), video, seft]);
}

describe('oppdagelse av innebygd video (rene funksjoner)', () => {
  it('vanlige bilder og videoer gir null', async () => {
    const jpeg = readFileSync(await makeImage(dir, 'vanlig.jpg', { seed: 1 }));
    expect(findEmbeddedVideo(jpeg, 'vanlig.jpg')).toBeNull();
    // En MP4 i seg selv er ikke et bilde med video inni (ftyp i starten telles ikke).
    expect(findEmbeddedVideo(h264, 'h264.mp4')).toBeNull();
    // Et JPEG med «MVIMG»-navn men uten video gir heller ingenting.
    expect(findEmbeddedVideo(jpeg, 'MVIMG_20190101_120000.jpg')).toBeNull();
  });

  it('kjenner igjen Google-filnavn', () => {
    expect(motionName('MVIMG_20190101_120000.jpg')).toBe(true);
    expect(motionName('PXL_20240101_120000000.MP.jpg')).toBe(true);
    expect(motionName('PXL_20240101_120000000.MP~2.jpg')).toBe(true);
    expect(motionName('IMG_0001.jpg')).toBe(false);
  });

  it('Google MicroVideoOffset (exiftool)', async () => {
    const buf = await googleMicroVideo('mvimg.jpg', h264, 2);
    const xmp = parseMotionXmp(readXmp(buf)!);
    expect(xmp).toMatchObject({ flagged: true, microVideoOffset: h264.length });
    const f = findEmbeddedVideo(buf)!;
    expect(f).toMatchObject({ kind: 'google', offset: buf.length - h264.length, length: h264.length });
    expect(buf.subarray(f.offset, f.offset + f.length).equals(h264)).toBe(true);
  });

  it('Google Container:Directory med Item:Length og Padding', async () => {
    const jpeg = readFileSync(await makeImage(dir, 'pxl.jpg', { seed: 3 }));
    const buf = Buffer.concat([withXmp(jpeg, containerXmp(hevc.length, 0)), hevc]);
    const xmp = parseMotionXmp(readXmp(buf)!);
    expect(xmp.items.map((i) => i.semantic)).toEqual(['Primary', 'MotionPhoto']);
    expect(xmp.presentationUs).toBe(500000);
    expect(findEmbeddedVideo(buf)).toMatchObject({ kind: 'google', offset: buf.length - hevc.length, length: hevc.length });
  });

  it('feil forskyvning i XMP: leter etter ftyp bakfra', async () => {
    const jpeg = readFileSync(await makeImage(dir, 'feil.jpg', { seed: 4 }));
    const buf = Buffer.concat([withXmp(jpeg, containerXmp(h264.length + 1234)), h264]);
    expect(findEmbeddedVideo(buf)).toMatchObject({ kind: 'scan', offset: buf.length - h264.length, length: h264.length });
    // Bare filnavnet som hint (ingen XMP).
    const bare = Buffer.concat([jpeg, h264]);
    expect(findEmbeddedVideo(bare, 'IMG_1.jpg')).toBeNull();
    expect(findEmbeddedVideo(bare, 'PXL_20240101_120000000.MP.jpg')).toMatchObject({ kind: 'scan', length: h264.length });
  });

  it('Samsung: MP4 etter MotionPhoto_Data, med mer trailer etter videoen', async () => {
    const buf = await samsung('sam.jpg', h264, 5);
    const f = findEmbeddedVideo(buf)!;
    expect(f.kind).toBe('samsung');
    expect(buf.subarray(f.offset, f.offset + f.length).equals(h264)).toBe(true);
  });

  it('mp4End godtar ikke HEIC-ftyp eller avkuttet video', () => {
    const heic = Buffer.alloc(32);
    heic.writeUInt32BE(24, 0);
    heic.write('ftypheic', 4, 'latin1');
    expect(mp4End(heic, 0)).toBeNull();
    expect(mp4End(h264, 0)).toBe(h264.length);
    expect(mp4End(h264.subarray(0, h264.length - 10), 0)).toBeNull();
  });
});

const timeline = async () => {
  const buckets = (await t.api('GET', '/api/timeline/buckets')).json as { bucket: string }[];
  const all: any[] = [];
  for (const b of buckets) all.push(...(await t.api('GET', `/api/timeline/bucket?bucket=${b.bucket}`)).json);
  return all;
};

describe('levende bilder på serveren', () => {
  const ids: Record<string, string> = {};

  it('Google og Samsung: henter ut videoen ved opplasting, skjult fra tidslinjen og koblet', async () => {
    const google = await googleMicroVideo('MVIMG_20230517_100000.jpg', h264, 10);
    const sam = await samsung('20220801_183000.jpg', hevc, 11);
    const pxl = Buffer.concat([withXmp(readFileSync(await makeImage(dir, 'pxl2.jpg', { seed: 12, date: '2024:01:02 03:04:05' })), containerXmp(h264.length)), h264]);
    ids.google = (await t.upload(google, 'MVIMG_20230517_100000.jpg')).json.id;
    ids.samsung = (await t.upload(sam, '20220801_183000.jpg')).json.id;
    ids.pxl = (await t.upload(pxl, 'PXL_20240102_030405000.MP.jpg')).json.id;
    ids.vanlig = (await t.upload(readFileSync(await makeImage(dir, 'vanlig2.jpg', { seed: 13, date: '2024:01:03 10:00:00' })), 'vanlig2.jpg')).json.id;
    await t.ctx.jobs.drain();

    for (const k of ['google', 'samsung', 'pxl']) {
      const a = (await t.api('GET', `/api/assets/${ids[k]}`)).json;
      expect(a.live, k).toBe(true);
      expect(a.live_photo_video_id).toBeTruthy();
      expect(a.live_video).toMatchObject({ id: a.live_photo_video_id, ready: true });
      expect(a.live_video.duration_ms).toBeGreaterThan(1000);
      // Originalen er uendret, videoen ligger som egen fil under lagringen.
      const v = (await t.ctx.sql.query('SELECT original_path, type FROM assets WHERE id = $1', [a.live_photo_video_id]))[0];
      expect(v.type).toBe('video');
      expect(t.ctx.storage.owns(v.original_path)).toBe(true);
      expect(v.original_path).toMatch(/encoded-video\/.+-live\.mp4$/);
    }
    // Den uthentede videoen er nøyaktig MP4-en som lå i bildet.
    const gv = (await t.ctx.sql.query('SELECT v.original_path FROM assets a JOIN assets v ON v.id = a.live_photo_video_id WHERE a.id = $1', [ids.google]))[0];
    expect(readFileSync(gv.original_path).equals(h264)).toBe(true);
    // Samsung-videoen er HEVC og blir omkodet til h264 for nettleseren.
    const sv = (await t.ctx.sql.query(`SELECT f.path, v.original_path FROM assets a JOIN assets v ON v.id = a.live_photo_video_id JOIN asset_files f ON f.asset_id = v.id AND f.kind = 'video_web' WHERE a.id = $1`, [ids.samsung]))[0];
    expect(sv.path).not.toBe(sv.original_path);
    const vanlig = (await t.api('GET', `/api/assets/${ids.vanlig}`)).json;
    expect(vanlig.live).toBe(false);
    expect(vanlig.live_video).toBeNull();

    const tl = await timeline();
    expect(tl.map((a) => a.type)).not.toContain('video');
    expect(tl.filter((a) => a.live).map((a) => a.id).sort()).toEqual([ids.google, ids.samsung, ids.pxl].sort());
    expect(tl.find((a) => a.id === ids.vanlig).live).toBe(false);

    // /video på bildet gir den korte videoen.
    const vid = await t.api('GET', `/api/assets/${ids.google}/video`);
    expect(vid.status).toBe(200);
    expect(vid.headers['content-type']).toContain('video/mp4');
  });

  it('videodelen får ikke ML-jobber (ingen dobbelte ansikter)', async () => {
    const parts = await t.ctx.sql.query<{ id: string }>('SELECT live_photo_video_id AS id FROM assets WHERE live_photo_video_id IS NOT NULL');
    const faces = await t.ctx.sql.query('SELECT count(*)::int AS n FROM faces WHERE asset_id = ANY($1::uuid[])', [parts.map((p) => p.id)]);
    expect(faces[0].n).toBe(0);
    const clip = await t.ctx.sql.query('SELECT count(*)::int AS n FROM clip_embeddings WHERE asset_id = ANY($1::uuid[])', [parts.map((p) => p.id)]);
    expect(clip[0].n).toBe(0);
  });

  it('Apple Live Photo: bilde og MOV kobles uansett rekkefølge', async () => {
    const mn = join(dir, 'mn.bin');
    const pair = async (n: number, cid: string) => {
      writeFileSync(mn, appleMakerNote(cid));
      const img = await makeImage(dir, `IMG_000${n}.JPG`, { seed: 20 + n, date: '2025:06:0' + n + ' 12:00:00', make: 'Apple', model: 'iPhone 15' });
      await exiftool().write(img, {} as any, { writeArgs: ['-overwrite_original', `-MakerNotes<=${mn}`] });
      const mov = join(dir, `IMG_000${n}.MOV`);
      ff(['-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x240:rate=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-metadata', `title=t${n}`, mov]);
      await exiftool().write(mov, { 'Keys:ContentIdentifier': cid } as any, { writeArgs: ['-overwrite_original'] });
      return { img: readFileSync(img), mov: readFileSync(mov) };
    };
    // Bildet først.
    const a = await pair(1, 'AAAAAAAA-1111-4111-8111-000000000001');
    ids.apple1 = (await t.upload(a.img, 'IMG_0001.JPG')).json.id;
    await t.ctx.jobs.drain();
    const mov1 = (await t.upload(a.mov, 'IMG_0001.MOV')).json.id;
    // Videoen først.
    const b = await pair(2, 'AAAAAAAA-1111-4111-8111-000000000002');
    const mov2 = (await t.upload(b.mov, 'IMG_0002.MOV')).json.id;
    await t.ctx.jobs.drain();
    ids.apple2 = (await t.upload(b.img, 'IMG_0002.JPG')).json.id;
    await t.ctx.jobs.drain();

    expect((await t.api('GET', `/api/assets/${ids.apple1}`)).json).toMatchObject({ live: true, live_photo_video_id: mov1 });
    expect((await t.api('GET', `/api/assets/${ids.apple2}`)).json).toMatchObject({ live: true, live_photo_video_id: mov2 });
    const tl = await timeline();
    expect(tl.map((x) => x.id)).not.toContain(mov1);
    expect(tl.map((x) => x.id)).not.toContain(mov2);
  });

  it('videodelen telles ikke som video: tidslinje, søk, antall, utforsk', async () => {
    const videos = (await t.api('GET', '/api/search?type=video')).json;
    expect(videos).toEqual([]);
    const buckets = (await t.api('GET', '/api/timeline/buckets?type=video')).json;
    expect(buckets).toEqual([]);
    const live = (await t.api('GET', '/api/search?live=true')).json.map((a: any) => a.id).sort();
    expect(live).toEqual([ids.google, ids.samsung, ids.pxl, ids.apple1, ids.apple2].sort());
    expect((await t.api('GET', '/api/search?type=live')).json.length).toBe(5);
    const all = (await t.api('GET', '/api/timeline/buckets')).json.reduce((s: number, b: any) => s + b.count, 0);
    expect(all).toBe(6);
  });

  it('album og delte lenker: bildet følger videoen', async () => {
    const al = (await t.api('POST', '/api/albums', { name: 'Levende', asset_ids: [ids.google, ids.vanlig] })).json;
    const got = (await t.api('GET', `/api/albums/${al.id}`)).json;
    expect(got.asset_count ?? got.assets.length).toBe(2);
    const link = (await t.api('POST', '/api/shared-links', { asset_ids: [ids.google] })).json;
    const shared = (await t.api('GET', `/api/shared/${link.key}`, undefined, '')).json;
    expect(shared.assets.map((a: any) => [a.id, a.live])).toEqual([[ids.google, true]]);
    const v = await t.api('GET', `/api/shared/${link.key}/assets/${ids.google}/video?access=${shared.access}`, undefined, '');
    expect(v.status).toBe(200);
  });

  it('arkiv: videoen følger bildet', async () => {
    await t.api('PATCH', `/api/assets/${ids.pxl}`, { is_archived: true });
    const v = (await t.ctx.sql.query('SELECT v.is_archived FROM assets a JOIN assets v ON v.id = a.live_photo_video_id WHERE a.id = $1', [ids.pxl]))[0];
    expect(v.is_archived).toBe(true);
    expect((await t.api('GET', '/api/archive')).json.map((a: any) => a.id)).toEqual([ids.pxl]);
    await t.api('PATCH', '/api/assets', { ids: [ids.pxl], is_archived: false });
    const v2 = (await t.ctx.sql.query('SELECT v.is_archived FROM assets a JOIN assets v ON v.id = a.live_photo_video_id WHERE a.id = $1', [ids.pxl]))[0];
    expect(v2.is_archived).toBe(false);
  });

  it('sletting: papirkurv, gjenoppretting og sletting for godt tar med videoen', async () => {
    const vid = (await t.ctx.sql.query('SELECT live_photo_video_id AS v FROM assets WHERE id = $1', [ids.samsung]))[0].v;
    const files = (await t.ctx.sql.query<{ path: string }>('SELECT path FROM asset_files WHERE asset_id = $1', [vid])).map((f) => f.path);
    const orig = (await t.ctx.sql.query('SELECT original_path FROM assets WHERE id = $1', [vid]))[0].original_path;
    await t.api('DELETE', `/api/assets/${ids.samsung}`);
    expect((await t.ctx.sql.query('SELECT is_trashed FROM assets WHERE id = $1', [vid]))[0].is_trashed).toBe(true);
    // I papirkurven vises bare bildet.
    expect((await t.api('GET', '/api/trash')).json.map((a: any) => a.id)).toEqual([ids.samsung]);
    await t.api('POST', '/api/trash/restore', { ids: [ids.samsung] });
    expect((await t.ctx.sql.query('SELECT is_trashed FROM assets WHERE id = $1', [vid]))[0].is_trashed).toBe(false);
    // Slett for godt: videoen og filene den har, forsvinner også. Den gamle videodelen blir ikke synlig.
    await t.api('DELETE', '/api/assets', { ids: [ids.samsung], force: true });
    expect(await t.ctx.sql.query('SELECT 1 FROM assets WHERE id = ANY($1::uuid[])', [[ids.samsung, vid]])).toEqual([]);
    expect(existsSync(orig)).toBe(false);
    for (const f of files) expect(existsSync(f)).toBe(false);
    expect((await timeline()).map((a) => a.type)).not.toContain('video');
  });

  it('jobben «live» henter ut videoen for bilder som er lagt inn før', async () => {
    // Som et bilde fra før funksjonen fantes: koble fra og slett videoen.
    const vid = (await t.ctx.sql.query('SELECT live_photo_video_id AS v FROM assets WHERE id = $1', [ids.google]))[0].v;
    await t.ctx.sql.query('UPDATE assets SET live_photo_video_id = NULL WHERE id = $1', [ids.google]);
    await t.ctx.sql.query('DELETE FROM assets WHERE id = $1', [vid]);
    await t.ctx.sql.query('UPDATE asset_job_status SET live_at = NULL WHERE asset_id = $1', [ids.google]);
    expect((await t.api('GET', `/api/assets/${ids.google}`)).json.live).toBe(false);
    const r = await t.api('POST', '/api/admin/jobs/live', { run: 'missing' });
    expect(r.status).toBe(200);
    expect(r.json.queued).toBe(1);
    expect((await t.api('GET', '/api/admin/jobs')).json.queues.live.pending).toBe(1);
    await t.ctx.jobs.drain();
    const a = (await t.api('GET', `/api/assets/${ids.google}`)).json;
    expect(a.live).toBe(true);
    expect(a.live_video.ready).toBe(true);
    // «Alle» kjører på alle bildene, men lager ikke nye videoer for dem som har.
    const before = (await t.ctx.sql.query(`SELECT count(*)::int AS n FROM assets WHERE type = 'video'`))[0].n;
    await t.api('POST', '/api/admin/jobs/live', { run: 'all' });
    await t.ctx.jobs.drain();
    expect((await t.ctx.sql.query(`SELECT count(*)::int AS n FROM assets WHERE type = 'video'`))[0].n).toBe(before);
  });
});
