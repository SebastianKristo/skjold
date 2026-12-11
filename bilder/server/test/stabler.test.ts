import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  GRENSER, burstFraNavn, cosinus, dHash, grupper, hamming, horerSammen, kameraNokkel, lesVektor, liknerHverandre, skarphet, velgForside,
  type StabelKandidat,
} from '../src/stablerLogikk.js';
import { fakeMl, makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

const T0 = Date.UTC(2024, 6, 14, 12, 0, 0);
const k = (id: string, sek: number, o: Partial<StabelKandidat> = {}): StabelKandidat => ({
  id, tid: T0 + sek * 1000, kamera: 'apple iphone 16', hash: '0000000000000000', forhold: 4 / 3, ...o,
});

describe('stabler: rene funksjoner', () => {
  it('cosinus og Hamming', () => {
    expect(cosinus([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosinus([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosinus([2, 0], [1, 0])).toBeCloseTo(1);
    expect(cosinus([], [])).toBe(0);
    expect(hamming('00', '00')).toBe(0);
    expect(hamming('0f', '00')).toBe(4);
    expect(hamming('ff', 'f')).toBe(Infinity);
  });

  it('dHash: samme bilde gir samme hash, speilvendt gir en helt annen', () => {
    const rampe = Array.from({ length: 72 }, (_, i) => 255 - (i % 9) * 20);
    const speil = rampe.map((_, i) => rampe[Math.floor(i / 9) * 9 + (8 - (i % 9))]);
    expect(dHash(rampe)).toBe('ffffffffffffffff');
    expect(dHash(speil)).toBe('0000000000000000');
    expect(dHash(rampe)).toHaveLength(16);
    expect(() => dHash([1, 2, 3])).toThrow();
  });

  it('skarphet: kanter gir høyere verdi enn en jevn flate', () => {
    const flat = new Array(100).fill(128);
    const ruter = Array.from({ length: 100 }, (_, i) => ((i % 10) + Math.floor(i / 10)) % 2 ? 255 : 0);
    expect(skarphet(flat, 10, 10)).toBe(0);
    expect(skarphet(ruter, 10, 10)).toBeGreaterThan(1000);
  });

  it('serie-ID fra filnavnet og kameranøkkel', () => {
    expect(burstFraNavn('00000IMG_00000_BURST20240714120000123_COVER.jpg')).toBe('navn:20240714120000123');
    expect(burstFraNavn('IMG_1234.HEIC')).toBeNull();
    expect(kameraNokkel('Apple', 'iPhone 16', null)).toBe('|apple iphone 16');
    expect(kameraNokkel(null, '  ', null)).toBeNull();
    expect(kameraNokkel('Apple', 'iPhone 16', 'mappe')).not.toBe(kameraNokkel('Apple', 'iPhone 16', null));
    expect(lesVektor('[0.5,-1,2]')).toEqual([0.5, -1, 2]);
    expect(lesVektor(null)).toBeNull();
  });

  it('likhet: CLIP går foran hash, og ulik form er aldri likt', () => {
    const a = k('a', 0, { clip: [1, 0, 0] });
    expect(liknerHverandre(a, k('b', 1, { clip: [0.99, 0.1, 0] }))).toBe(true);
    expect(liknerHverandre(a, k('b', 1, { clip: [0.5, 0.86, 0] }))).toBe(false);
    // Bare den ene har CLIP: hashen avgjør.
    expect(liknerHverandre(a, k('b', 1, { hash: '000000000000000f' }))).toBe(true);
    expect(liknerHverandre(k('a', 0), k('b', 1, { hash: 'ffffffffffff0000' }))).toBe(false);
    expect(liknerHverandre(k('a', 0), k('b', 1, { forhold: 3 / 4 }))).toBe(false);
    expect(liknerHverandre(k('a', 0, { hash: null }), k('b', 1, { hash: null }))).toBe(false);
  });

  it('nabobilder: tid, kamera og serie-ID', () => {
    expect(horerSammen(k('a', 0), k('b', GRENSER.maksGapMs / 1000))).toBe(true);
    expect(horerSammen(k('a', 0), k('b', GRENSER.maksGapMs / 1000 + 1))).toBe(false);
    expect(horerSammen(k('a', 0), k('b', 1, { kamera: 'samsung s24' }))).toBe(false);
    expect(horerSammen(k('a', 0, { kamera: null }), k('b', 1, { kamera: null }))).toBe(false);
    // Samme serie: med også når tiden og bildet er ulikt.
    expect(horerSammen(k('a', 0, { burst: 'x', hash: null }), k('b', 30, { burst: 'x', hash: null }))).toBe(true);
  });

  it('gruppebilde tatt 14 ganger blir én stabel; bildet etter pausen blir alene', () => {
    const serie = Array.from({ length: 14 }, (_, i) => k(`g${i}`, i * 2));
    const etter = k('etter', 14 * 2 + 30);
    const g = grupper([etter, ...serie.reverse()]);
    expect(g).toHaveLength(1);
    expect(g[0]).toHaveLength(14);
    expect(g[0][0]).toBe('g0');
    expect(g[0]).not.toContain('etter');
  });

  it('to telefoner om hverandre gir hver sin stabel; et annet motiv bryter serien', () => {
    const g = grupper([
      k('a1', 0), k('b1', 0.5, { kamera: 'samsung s24' }), k('a2', 1), k('b2', 1.5, { kamera: 'samsung s24' }),
      k('a3', 2, { hash: 'ffffffffffffffff' }), k('a4', 3, { hash: 'ffffffffffffffff' }),
    ]);
    expect(g).toEqual([['a1', 'a2'], ['b1', 'b2'], ['a3', 'a4']]);
  });

  it('enkeltbilder og ukjent tid blir ikke stabler', () => {
    expect(grupper([k('a', 0)])).toEqual([]);
    expect(grupper([k('a', NaN), k('b', NaN)])).toEqual([]);
    expect(grupper([k('a', 0), k('b', 1)], { ...GRENSER, maksStorrelse: 1 })).toEqual([]);
  });

  it('forsidebildet: favoritt, så skarpest, ellers det første', () => {
    expect(velgForside([])).toBeNull();
    expect(velgForside([k('b', 1), k('a', 0)])).toBe('a');
    expect(velgForside([k('a', 0, { skarphet: 10 }), k('b', 1, { skarphet: 90 }), k('c', 2, { skarphet: 50 })])).toBe('b');
    expect(velgForside([k('a', 0, { skarphet: 10 }), k('b', 1, { skarphet: 90 }), k('c', 2, { skarphet: 50, favoritt: true })])).toBe('c');
    // Skarpheten mangler for ett av dem: det første.
    expect(velgForside([k('a', 0, { skarphet: 10 }), k('b', 1)])).toBe('a');
  });
});

describe('stabler: jobben og API-et', () => {
  let t: TestApp;
  let ml: Awaited<ReturnType<typeof fakeMl>>;
  let src: string;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    ml = await fakeMl();
    t = await makeApp({ mlUrl: ml.url });
    await setupAdmin(t);
    src = join(t.dir, 'kilde');
    mkdirSync(src, { recursive: true });
    const rod = { r: 200, g: 40, b: 40 };
    const bla = { r: 30, g: 40, b: 210 };
    const bilder: [string, string, typeof rod][] = [
      ['r1', '2024:07:14 12:00:00', rod], ['r2', '2024:07:14 12:00:02', rod], ['r3', '2024:07:14 12:00:04', rod],
      // Annet motiv rett etter: CLIP sier nei.
      ['b1', '2024:07:14 12:00:05', bla],
      // Samme motiv, men etter en lang pause.
      ['r4', '2024:07:14 12:01:00', rod],
    ];
    for (const [navn, date, color] of bilder) {
      const f = await makeImage(src, `${navn}.jpg`, { date, color, make: 'Skjold', model: 'Testkamera' });
      ids[navn] = (await t.upload(readFileSync(f), `${navn}.jpg`)).json.id;
    }
    await t.ctx.jobs.drain();
  });
  afterAll(async () => {
    await t.stop();
    await ml.close();
  });

  const stabelAv = async (id: string) => (await t.api('GET', `/api/assets/${id}`)).json.stack;

  it('samler serien i én stabel og regner hash og skarphet', async () => {
    const s = await stabelAv(ids.r1);
    expect(s).toMatchObject({ source: 'auto', count: 3 });
    expect((await stabelAv(ids.r3)).id).toBe(s.id);
    expect(await stabelAv(ids.b1)).toBeNull();
    expect(await stabelAv(ids.r4)).toBeNull();
    const rad = (await t.ctx.sql.query('SELECT stack_hash, sharpness FROM assets WHERE id = $1', [ids.r1]))[0];
    expect(rad.stack_hash).toMatch(/^[0-9a-f]{16}$/);
    expect(typeof rad.sharpness).toBe('number');
    const jobber = (await t.api('GET', '/api/admin/jobs')).json;
    expect(JSON.stringify(jobber)).toContain('stack');
  });

  it('tidslinjen med stacks=true viser bare forsidebildet med antall', async () => {
    const vanlig = (await t.api('GET', '/api/timeline/bucket?bucket=2024-07')).json;
    expect(vanlig).toHaveLength(5);
    const stablet = (await t.api('GET', '/api/timeline/bucket?bucket=2024-07&stacks=true')).json;
    expect(stablet).toHaveLength(3);
    const forside = stablet.find((a: any) => a.stack_id);
    expect(forside.stack_count).toBe(3);
    const buckets = (await t.api('GET', '/api/timeline/buckets?stacks=true')).json;
    expect(buckets).toEqual([{ bucket: '2024-07', count: 3 }]);
  });

  it('velg forsidebilde, ta ut av stabel, og jobben legger det ikke inn igjen', async () => {
    const s = await stabelAv(ids.r1);
    const r = await t.api('PATCH', `/api/stacks/${s.id}`, { cover_asset_id: ids.r3 });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ cover_asset_id: ids.r3, cover_chosen: true, count: 3 });
    expect(r.json.assets.map((a: any) => a.id)).toEqual([ids.r1, ids.r2, ids.r3]);
    expect((await t.api('PATCH', `/api/stacks/${s.id}`, { cover_asset_id: ids.b1 })).status).toBe(400);

    const ut = await t.api('DELETE', `/api/stacks/${s.id}/assets`, { ids: [ids.r1] });
    expect(ut.json.count).toBe(2);
    expect(await stabelAv(ids.r1)).toBeNull();
    expect(await t.ctx.jobs.runType('stack', 'all')).toBe(5);
    await t.ctx.jobs.drain();
    expect(await stabelAv(ids.r1)).toBeNull();
    expect((await stabelAv(ids.r2)).cover_asset_id).toBe(ids.r3);
  });

  it('papirkurven: forsidebildet byttes, og gjenoppretting gir det tilbake i stabelen', async () => {
    const s = await stabelAv(ids.r2);
    await t.api('DELETE', `/api/assets/${ids.r3}`);
    const etter = (await t.api('GET', `/api/stacks/${s.id}`)).json;
    expect(etter.cover_asset_id).toBe(ids.r2);
    expect(etter.count).toBe(1);
    await t.api('POST', '/api/trash/restore', { ids: [ids.r3] });
    expect((await t.api('GET', `/api/stacks/${s.id}`)).json.count).toBe(2);
  });

  it('slå sammen for hånd, behold bare dette, og løs opp', async () => {
    // r4 og b1 er ikke like, men brukeren bestemmer. r2 tar med hele stabelen sin (r2 og r3).
    const ny = await t.api('POST', '/api/stacks', { ids: [ids.r4, ids.b1, ids.r2], cover_asset_id: ids.b1 });
    expect(ny.status).toBe(200);
    expect(ny.json).toMatchObject({ source: 'user', count: 4, cover_asset_id: ids.b1 });
    expect((await t.api('POST', '/api/stacks', { ids: [ids.r4] })).status).toBe(400);

    // Jobben rører ikke en stabel brukeren har laget.
    await t.ctx.jobs.runType('stack', 'all');
    await t.ctx.jobs.drain();
    expect((await t.api('GET', `/api/stacks/${ny.json.id}`)).json.count).toBe(4);

    const keep = await t.api('POST', `/api/stacks/${ny.json.id}/keep`, { asset_id: ids.r4 });
    expect(keep.json).toEqual({ ok: true, trashed: 3 });
    const trash = (await t.api('GET', '/api/trash')).json.map((a: any) => a.id).sort();
    expect(trash).toEqual([ids.b1, ids.r2, ids.r3].sort());
    expect((await t.api('GET', `/api/stacks/${ny.json.id}`)).json).toMatchObject({ cover_asset_id: ids.r4, count: 1 });

    expect((await t.api('DELETE', `/api/stacks/${ny.json.id}`)).json).toEqual({ ok: true });
    expect(await stabelAv(ids.r4)).toBeNull();
    expect((await t.api('GET', `/api/stacks/${ny.json.id}`)).status).toBe(404);
  });

  it('andre brukere ser ikke stabelen', async () => {
    await t.api('POST', '/api/trash/restore', {});
    const ny = await t.api('POST', '/api/stacks', { ids: [ids.r1, ids.r2] });
    await t.api('POST', '/api/admin/users', { email: 'per@eksempel.no', name: 'Per', password: 'hemmelig-passord' });
    const login = await t.api('POST', '/api/auth/login', { email: 'per@eksempel.no', password: 'hemmelig-passord' });
    expect(login.status).toBe(200);
    expect((await t.api('GET', `/api/stacks/${ny.json.id}`, undefined, login.json.token)).status).toBe(404);
    expect((await t.api('DELETE', `/api/stacks/${ny.json.id}`, undefined, login.json.token)).status).toBe(404);
  });
});
