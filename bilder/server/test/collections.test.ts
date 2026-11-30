import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/** Nylig sett/redigert/delt/lagt til, høydepunkter, mapper og kamerafilteret. Uten ML, rader rett i databasen. */
let t: TestApp;
let owner: string;
const ids: Record<string, string> = {};

const rows = [
  { key: 'hytta1', path: '/data/bilder/2024/Hytta/IMG_1.jpg', local: '2024-07-01 19:10:00', model: 'iPhone 16 Pro', make: 'Apple', fav: false },
  { key: 'hytta2', path: '/data/bilder/2024/Hytta/IMG_2.jpg', local: '2024-07-02 12:00:00', model: 'iPhone 16 Pro', make: 'Apple', fav: false },
  { key: 'gyllen1', path: '/data/bilder/2025/Tur/IMG_3.jpg', local: '2025-08-03 06:30:00', model: 'X100V', make: 'FUJIFILM', fav: true },
  { key: 'gyllen2', path: '/data/bilder/2025/Tur/IMG_4.jpg', local: '2025-08-03 20:15:00', model: 'X100V', make: 'FUJIFILM', fav: false },
  { key: 'gyllen3', path: '/data/bilder/2025/IMG_5.jpg', local: '2025-09-04 18:40:00', model: null, make: null, fav: false },
  { key: 'okt1', path: '/data/bilder/2026/Okt/IMG_6.jpg', local: '2026-10-05 12:00:00', model: null, make: null, fav: false },
  { key: 'okt2', path: '/data/bilder/2026/Okt/IMG_7.jpg', local: '2026-10-06 13:00:00', model: null, make: null, fav: true },
  { key: 'okt3', path: '/data/bilder/2026/Okt/IMG_8.jpg', local: '2026-10-07 14:00:00', model: null, make: null, fav: false },
  { key: 'okt4', path: '/data/bilder/2026/Okt/IMG_9.jpg', local: '2026-10-08 15:00:00', model: null, make: null, fav: false },
];

beforeAll(async () => {
  t = await makeApp();
  owner = (await setupAdmin(t)).user.id;
  for (const [i, r] of rows.entries()) {
    const [a] = await t.ctx.sql.query<{ id: string }>(
      `INSERT INTO assets (owner_id, type, original_path, original_name, checksum, taken_at, local_taken_at, camera_make, camera_model, is_favorite, created_at)
       VALUES ($1, 'image', $2, $3, $4, $5::timestamptz, $5::timestamp, $6, $7, $8, now() - make_interval(mins => $9)) RETURNING id`,
      [owner, r.path, r.path.split('/').pop(), `sjekk-${i}`, r.local, r.make, r.model, r.fav, 100 - i],
    );
    ids[r.key] = a.id;
  }
});
afterAll(async () => t.stop());

describe('nylig', () => {
  it('lagt til: nyeste opplasting først', async () => {
    const r = await t.api('GET', '/api/recent?kind=added&limit=2');
    expect(r.status).toBe(200);
    expect(r.json.map((a: { id: string }) => a.id)).toEqual([ids.okt4, ids.okt3]);
  });

  it('sett: åpnede bilder, sist åpnet først', async () => {
    expect((await t.api('GET', '/api/recent?kind=viewed')).json).toEqual([]);
    expect((await t.api('POST', `/api/assets/${ids.hytta1}/viewed`)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 5));
    await t.api('POST', `/api/assets/${ids.gyllen1}/viewed`);
    expect((await t.api('GET', '/api/recent?kind=viewed')).json.map((a: { id: string }) => a.id)).toEqual([ids.gyllen1, ids.hytta1]);
    expect((await t.api('POST', '/api/assets/00000000-0000-4000-8000-000000000000/viewed')).status).toBe(404);
  });

  it('redigert: beskrivelse og stikkord teller, favoritt gjør ikke', async () => {
    await t.api('PATCH', `/api/assets/${ids.hytta2}`, { is_favorite: true });
    expect((await t.api('GET', '/api/recent?kind=edited')).json).toEqual([]);
    await t.api('PATCH', `/api/assets/${ids.hytta2}`, { description: 'Bålpanne' });
    await new Promise((r) => setTimeout(r, 5));
    await t.api('PUT', `/api/assets/${ids.okt1}/tags`, { names: ['høst'] });
    expect((await t.api('GET', '/api/recent?kind=edited')).json.map((a: { id: string }) => a.id)).toEqual([ids.okt1, ids.hytta2]);
  });

  it('delt: bilder i delte lenker og delte album', async () => {
    await t.api('POST', '/api/shared-links', { asset_ids: [ids.okt2] });
    const al = (await t.api('POST', '/api/albums', { name: 'Tur', asset_ids: [ids.gyllen2] })).json.id;
    await t.api('POST', '/api/shared-links', { album_id: al });
    const shared = (await t.api('GET', '/api/recent?kind=shared')).json.map((a: { id: string }) => a.id);
    expect(shared.sort()).toEqual([ids.okt2, ids.gyllen2].sort());
  });

  it('uten kind: alle fire, og ukjent kind gir 400', async () => {
    const r = await t.api('GET', '/api/recent?limit=1');
    expect(Object.keys(r.json).sort()).toEqual(['added', 'edited', 'shared', 'viewed']);
    expect(r.json.added).toHaveLength(1);
    expect((await t.api('GET', '/api/recent?kind=likt')).status).toBe(400);
  });
});

describe('høydepunkter', () => {
  it('forrige måned og den gylne timen', async () => {
    const r = await t.api('GET', '/api/memories/highlights?date=2026-11-30');
    expect(r.status).toBe(200);
    const month = r.json.find((h: { kind: string }) => h.kind === 'month');
    expect(month.title).toBe('Høydepunkter fra oktober');
    expect(month.assets[0].id).toBe(ids.okt2); // favoritten først
    expect(month.assets).toHaveLength(4);
    const golden = r.json.find((h: { kind: string }) => h.kind === 'golden');
    expect(golden.title).toBe('Den gylne timen');
    expect(golden.assets.map((a: { id: string }) => a.id).sort()).toEqual([ids.hytta1, ids.gyllen1, ids.gyllen2, ids.gyllen3].sort());
  });

  it('ingenting når det er for få bilder', async () => {
    expect((await t.api('GET', '/api/memories/highlights?date=2024-03-10')).json).toEqual([]);
  });
});

describe('mapper', () => {
  it('hopper over felles start og viser undermapper', async () => {
    const r = await t.api('GET', '/api/folders');
    expect(r.status).toBe(200);
    expect(r.json.root).toBe('/data/bilder');
    expect(r.json.parent).toBeNull();
    expect(r.json.folders.map((x: { name: string; count: number }) => [x.name, x.count])).toEqual([['2024', 2], ['2025', 3], ['2026', 4]]);
    expect(r.json.assets).toEqual([]);
  });

  it('en mappe med både undermapper og bilder', async () => {
    const r = await t.api('GET', `/api/folders?path=${encodeURIComponent('/data/bilder/2025')}`);
    expect(r.json.parent).toBe('/data/bilder');
    expect(r.json.folders.map((x: { path: string }) => x.path)).toEqual(['/data/bilder/2025/Tur']);
    expect(r.json.assets.map((a: { id: string }) => a.id)).toEqual([ids.gyllen3]);
    expect(r.json.assets[0].original_path).toBeUndefined();
  });

  it('avviser stier utenfor og ugyldige stier', async () => {
    expect((await t.api('GET', '/api/folders?path=/etc')).status).toBe(404);
    expect((await t.api('GET', '/api/folders?path=relativ')).status).toBe(400);
    expect((await t.api('GET', `/api/folders?path=${encodeURIComponent('/data/bilder/../x')}`)).status).toBe(400);
  });
});

describe('kamera', () => {
  it('utforsk har kameraene, og søket filtrerer på modell', async () => {
    const ex = (await t.api('GET', '/api/explore')).json;
    expect(ex.cameras.map((c: { model: string; count: number }) => [c.model, c.count]).sort()).toEqual([['X100V', 2], ['iPhone 16 Pro', 2]]);
    const r = await t.api('GET', `/api/search?camera=${encodeURIComponent('Apple iPhone 16 Pro')}`);
    expect(r.json.map((a: { id: string }) => a.id).sort()).toEqual([ids.hytta1, ids.hytta2].sort());
    expect((await t.api('GET', '/api/search?camera=x100v')).json).toHaveLength(2);
  });
});
