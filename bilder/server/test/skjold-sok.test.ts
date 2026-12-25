import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { antall, datotekst, periode } from '../src/skjoldSok.js';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/** Søk i hele Skjold: GET /api/skjold/search. Uten ML. */
let t: TestApp;
let kari: string;
const id: Record<string, string> = {};
let albumAdmin: string, albumKari: string, albumDelt: string, person: string;

async function bilde(eier: string, navn: string, o: { desc?: string; city?: string; country?: string; date?: string; flagg?: string } = {}) {
  const [r] = await t.ctx.sql.query<{ id: string }>(
    `INSERT INTO assets (owner_id, type, original_path, original_name, description, city, country, checksum, taken_at, local_taken_at)
     VALUES ($1, 'image', $2, $3, $4, $5, $6, $7, $8::timestamptz, $8::timestamp) RETURNING id`,
    [eier, '/bilder/' + navn, navn, o.desc ?? null, o.city ?? null, o.country ?? null, 'sjekk-' + eier + navn, o.date ?? '2024-07-01'],
  );
  if (o.flagg) await t.ctx.sql.query(`UPDATE assets SET ${o.flagg} = true WHERE id = $1`, [r!.id]);
  id[navn] = r!.id;
  return r!.id;
}
const sok = (q: string, ekstra = '', token?: string) => t.api('GET', '/api/skjold/search?q=' + encodeURIComponent(q) + ekstra, undefined, token);
const titler = (r: { json: { items: { title: string }[] } }) => r.json.items.map((i) => i.title);

beforeAll(async () => {
  t = await makeApp();
  const admin = (await setupAdmin(t)).user.id as string;
  const kariId = (await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord' })).json.id as string;
  kari = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord' }, '')).json.token;

  await bilde(admin, 'hytta-kake.jpg', { date: '2024-12-24', city: 'Geilo', country: 'Norge' });
  await bilde(admin, 'IMG_0001.jpg', { desc: 'Middag på hytta', date: '2024-07-01', city: 'Bergen', country: 'Norge' });
  await bilde(admin, 'IMG_0002.jpg', { date: '2023-05-17', city: 'Bergen', country: 'Norge' });
  await bilde(admin, 'kvittering.jpg', { date: '2022-01-05' });
  await bilde(admin, 'hytta-slettet.jpg', { flagg: 'is_trashed' });
  await bilde(admin, 'hytta-arkiv.jpg', { flagg: 'is_archived' });
  const avlukket = await bilde(admin, 'hytta-avlukket.jpg');
  await t.api('POST', '/api/private-folders', { name: 'Avlukket', asset_ids: [avlukket] });
  await bilde(kariId, 'hytta-kari.jpg', { desc: 'Karis hyttetur', city: 'Bergen', country: 'Norge', date: '2024-12-24' });

  await t.ctx.sql.query(`INSERT INTO asset_ocr (asset_id, tekst, ord) VALUES ($1, 'Rema 1000\nSum 249,00', '[]')`, [id['kvittering.jpg']]);
  const [tag] = await t.ctx.sql.query<{ id: string }>(`INSERT INTO tags (owner_id, name) VALUES ($1, 'Påskeferie') RETURNING id`, [admin]);
  await t.ctx.sql.query('INSERT INTO asset_tags (asset_id, tag_id) VALUES ($1, $2)', [id['IMG_0002.jpg'], tag!.id]);

  const [p] = await t.ctx.sql.query<{ id: string }>(`INSERT INTO people (owner_id, name) VALUES ($1, 'Mormor Astrid') RETURNING id`, [admin]);
  person = p!.id;
  for (const navn of ['IMG_0001.jpg', 'IMG_0002.jpg', 'hytta-slettet.jpg'])
    await t.ctx.sql.query('INSERT INTO faces (asset_id, owner_id, person_id, x1, y1, x2, y2) VALUES ($1, $2, $3, 0, 0, 1, 1)', [id[navn], admin, person]);
  const [kp] = await t.ctx.sql.query<{ id: string }>(`INSERT INTO people (owner_id, name) VALUES ($1, 'Mormor Kari') RETURNING id`, [kariId]);
  await t.ctx.sql.query('INSERT INTO faces (asset_id, owner_id, person_id, x1, y1, x2, y2) VALUES ($1, $2, $3, 0, 0, 1, 1)', [id['hytta-kari.jpg'], kariId, kp!.id]);

  albumAdmin = (await t.api('POST', '/api/albums', { name: 'Sommerferie 2024', asset_ids: [id['IMG_0001.jpg']] })).json.id;
  albumKari = (await t.api('POST', '/api/albums', { name: 'Sommerferie hos Kari' }, kari)).json.id;
  albumDelt = (await t.api('POST', '/api/albums', { name: 'Sommerferie delt' }, kari)).json.id;
  await t.ctx.sql.query('INSERT INTO album_members (album_id, user_id) VALUES ($1, $2)', [albumDelt, admin]);
});
afterAll(async () => t.stop());

describe('GET /api/skjold/search', () => {
  it('svarer i det felles formatet', async () => {
    const r = await sok('kake');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ items: [{ title: 'hytta-kake.jpg', sub: '24. des. 2024 · Geilo', why: 'navn', url: '/bilde/' + id['hytta-kake.jpg'] }] });
  });

  it('avviser en forespørsel uten gyldig nøkkel', async () => {
    expect((await sok('hytta', '', '')).status).toBe(401);
    expect((await sok('hytta', '', 'skm_' + '0'.repeat(64))).status).toBe(401);
    expect((await sok('', '', '')).status).toBe(401);
  });

  it('tom q gir tom liste', async () => {
    expect((await sok('')).json).toEqual({ items: [] });
    expect((await sok('   ')).json).toEqual({ items: [] });
    expect((await t.api('GET', '/api/skjold/search')).json).toEqual({ items: [] });
  });

  it('gir ikke en annen brukers innhold', async () => {
    expect(titler(await sok('hytta'))).toEqual(['hytta-kake.jpg', 'IMG_0001.jpg']);
    expect(titler(await sok('hytta', '', kari))).toEqual(['hytta-kari.jpg']);
    expect(titler(await sok('Karis'))).toEqual([]);
    // Personer og steder telles bare i egne bilder.
    expect(titler(await sok('mormor'))).toEqual(['Mormor Astrid']);
    expect((await sok('bergen', '', kari)).json.items[0]).toMatchObject({ title: 'Bergen', sub: 'Norge · 1 bilde' });
  });

  it('gir ikke bilder i papirkurven, arkivet eller en avlukket mappe', async () => {
    const alle = titler(await sok('hytta', '&limit=20'));
    expect(alle).not.toContain('hytta-slettet.jpg');
    expect(alle).not.toContain('hytta-arkiv.jpg');
    expect(alle).not.toContain('hytta-avlukket.jpg');
  });

  it('limit: standard 6, høyst 20', async () => {
    const admin = (await t.api('GET', '/api/auth/me')).json.id ?? (await t.ctx.sql.query<{ id: string }>(`SELECT id FROM users WHERE role = 'admin'`))[0]!.id;
    for (let i = 0; i < 25; i++) await bilde(admin, `serie-${String(i).padStart(2, '0')}.jpg`, { date: '2021-03-0' + (1 + (i % 9)) });
    expect((await sok('serie')).json.items).toHaveLength(6);
    expect((await sok('serie', '&limit=3')).json.items).toHaveLength(3);
    expect((await sok('serie', '&limit=500')).json.items).toHaveLength(20);
    expect((await sok('serie', '&limit=0')).json.items).toHaveLength(6);
    expect((await sok('serie', '&limit=abc')).json.items).toHaveLength(6);
  });

  it('finner beskrivelse, stikkord og tekst som alt er lest ut av bildet', async () => {
    expect((await sok('middag')).json.items).toEqual([{ title: 'IMG_0001.jpg', sub: '1. juli 2024 · Bergen', why: 'tekst', url: '/bilde/' + id['IMG_0001.jpg'] }]);
    expect((await sok('rema 1000')).json.items[0]).toMatchObject({ title: 'kvittering.jpg', why: 'tekst', sub: '5. jan. 2022' });
    expect((await sok('påskeferie')).json.items[0]).toMatchObject({ title: 'IMG_0002.jpg', why: 'navn' });
  });

  it('finner person, album og sted, med adresse til hver', async () => {
    expect((await sok('astrid')).json.items).toEqual([{ title: 'Mormor Astrid', sub: 'Person · 2 bilder', why: 'person', url: '/personer/' + person }]);
    const album = (await sok('sommerferie')).json.items;
    expect(album.map((a: { url: string }) => a.url).sort()).toEqual(['/album/' + albumAdmin, '/album/' + albumDelt].sort());
    expect(album.map((a: { url: string }) => a.url)).not.toContain('/album/' + albumKari);
    expect(album.find((a: { url: string }) => a.url === '/album/' + albumAdmin)).toEqual({ title: 'Sommerferie 2024', sub: 'Album · 1 bilde', why: 'navn', url: '/album/' + albumAdmin });
    expect((await sok('berg')).json.items[0]).toEqual({ title: 'Bergen', sub: 'Norge · 2 bilder', why: 'sted', url: '/sted/Bergen' });
  });

  it('finner dato', async () => {
    expect((await sok('24. desember 2024')).json.items).toEqual([{ title: 'hytta-kake.jpg', sub: '24. des. 2024 · Geilo', why: 'dato', url: '/bilde/' + id['hytta-kake.jpg'] }]);
    expect(titler(await sok('2023-05'))).toEqual(['IMG_0002.jpg']);
    expect(titler(await sok('2022'))).toEqual(['kvittering.jpg']);
  });

  it('tegn med betydning i søk tas bokstavelig, og for langt søk avvises', async () => {
    expect((await sok('%')).json).toEqual({ items: [] });
    expect((await sok('_')).json.items.every((i: { title: string }) => i.title.includes('_'))).toBe(true);
    expect((await sok('a'.repeat(201))).status).toBe(400);
  });
});

describe('ren logikk', () => {
  it('antall', () => {
    expect([undefined, '', '0', '-3', 'x', '1', '6.9', '20', '21'].map(antall)).toEqual([6, 6, 6, 6, 6, 1, 6, 20, 20]);
  });
  it('periode', () => {
    expect(periode('2024')).toEqual({ fra: '2024-01-01', til: '2025-01-01' });
    expect(periode('2024-12')).toEqual({ fra: '2024-12-01', til: '2025-01-01' });
    expect(periode('2024-02-28')).toEqual({ fra: '2024-02-28', til: '2024-02-29' });
    expect(periode('31.12.2024')).toEqual({ fra: '2024-12-31', til: '2025-01-01' });
    expect(periode('Desember 2024')).toEqual({ fra: '2024-12-01', til: '2025-01-01' });
    expect(periode('17. mai 2023')).toEqual({ fra: '2023-05-17', til: '2023-05-18' });
    for (const q of ['hytta', '1000', '31.02.2024', '2024-13', '2024-00', 'smai 2024', '12345', '0.1.2024']) expect(periode(q), q).toBeNull();
  });
  it('datotekst', () => {
    expect(datotekst('2024-12-24 18:00:00')).toBe('24. des. 2024');
    expect(datotekst(null)).toBe('');
  });
});
