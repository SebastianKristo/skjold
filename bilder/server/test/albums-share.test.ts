import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

let t: TestApp;
const ids: string[] = [];
let kari = '';
let kariId = '';

beforeAll(async () => {
  t = await makeApp();
  await setupAdmin(t);
  const src = join(t.dir, 'kilde');
  mkdirSync(src, { recursive: true });
  for (let i = 0; i < 3; i++) {
    const f = await makeImage(src, `bilde${i}.jpg`, { date: `2024:0${i + 1}:10 12:00:00`, seed: 300 + i });
    ids.push((await t.upload(readFileSync(f), `bilde${i}.jpg`)).json.id);
  }
  await t.ctx.jobs.drain();
  kariId = (await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord' })).json.id;
  kari = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord' }, '')).json.token;
});
afterAll(async () => t.stop());

describe('album', () => {
  let album = '';

  it('lager album, legger til og tar ut bilder', async () => {
    expect((await t.api('POST', '/api/albums', { name: '  ' })).status).toBe(400);
    const r = await t.api('POST', '/api/albums', { name: 'Hytta', description: 'Påske', asset_ids: [ids[0], ids[1]] });
    expect(r.status).toBe(200);
    album = r.json.id;
    expect(r.json).toMatchObject({ name: 'Hytta', description: 'Påske', asset_count: 2, role: 'owner', cover_asset_id: ids[1] });
    expect((await t.api('PUT', `/api/albums/${album}/assets`, { ids: [ids[2], ids[0]] })).json).toEqual({ added: 1 });
    const list = (await t.api('GET', '/api/albums')).json;
    expect(list).toHaveLength(1);
    expect(list[0].asset_count).toBe(3);
    expect((await t.api('DELETE', `/api/albums/${album}/assets`, { ids: [ids[2]] })).json).toEqual({ removed: 1 });
    const one = (await t.api('GET', `/api/albums/${album}`)).json;
    expect(one.assets.map((a: any) => a.id)).toEqual([ids[1], ids[0]]);
    expect((await t.api('PATCH', `/api/albums/${album}`, { name: 'Hytta 2024', cover_asset_id: ids[0] })).json).toMatchObject({ name: 'Hytta 2024', cover_asset_id: ids[0] });
    expect((await t.api('PATCH', `/api/albums/${album}`, { cover_asset_id: ids[2] })).status).toBe(400);
    // Detaljvisningen av et bilde viser albumet.
    expect((await t.api('GET', `/api/assets/${ids[0]}`)).json.albums).toEqual([{ id: album, name: 'Hytta 2024' }]);
  });

  it('deler albumet med en annen bruker', async () => {
    expect((await t.api('GET', `/api/albums/${album}`, undefined, kari)).status).toBe(404);
    const r = await t.api('PUT', `/api/albums/${album}/members`, { members: [{ email: 'kari@eksempel.no', role: 'viewer' }] });
    expect(r.json.members).toMatchObject([{ user_id: kariId, role: 'viewer' }]);
    const seen = await t.api('GET', '/api/albums', undefined, kari);
    expect(seen.json[0]).toMatchObject({ id: album, role: 'viewer', shared: true, owner_name: 'Admin' });
    // Kari kan se bildene i albumet, men ikke endre albumet.
    expect((await t.api('GET', `/api/assets/${ids[0]}`, undefined, kari)).status).toBe(200);
    expect((await t.api('GET', `/api/assets/${ids[2]}`, undefined, kari)).status).toBe(404);
    expect((await t.api('PATCH', `/api/albums/${album}`, { name: 'Mitt' }, kari)).status).toBe(403);
    expect((await t.api('DELETE', `/api/albums/${album}`, undefined, kari)).status).toBe(403);
    expect((await t.api('PATCH', `/api/assets/${ids[0]}`, { is_favorite: true }, kari)).status).toBe(404);
  });

  it('sletter album uten å slette bildene', async () => {
    const r = await t.api('POST', '/api/albums', { name: 'Kast' });
    await t.api('PUT', `/api/albums/${r.json.id}/assets`, { ids });
    expect((await t.api('DELETE', `/api/albums/${r.json.id}`)).status).toBe(200);
    expect((await t.api('GET', `/api/albums/${r.json.id}`)).status).toBe(404);
    expect((await t.api('GET', `/api/assets/${ids[2]}`)).status).toBe(200);
  });
});

describe('delte lenker', () => {
  it('deler utvalgte bilder uten passord', async () => {
    const r = await t.api('POST', '/api/shared-links', { asset_ids: [ids[0], ids[2]], description: 'Til mormor', allow_download: false });
    expect(r.status).toBe(200);
    expect(r.json.url).toMatch(new RegExp(`/s/${r.json.key}$`));
    const pub = await t.api('GET', `/api/shared/${r.json.key}`, undefined, '');
    expect(pub.status).toBe(200);
    expect(pub.json.assets.map((a: any) => a.id).sort()).toEqual([ids[0], ids[2]].sort());
    expect(pub.json.assets[0].owner_id).toBeUndefined();
    const thumb = await t.f.inject({ method: 'GET', url: `/api/shared/${r.json.key}/assets/${ids[0]}/thumb` });
    expect(thumb.statusCode).toBe(200);
    // Bilder utenfor lenken og nedlasting er stengt.
    expect((await t.f.inject({ method: 'GET', url: `/api/shared/${r.json.key}/assets/${ids[1]}/thumb` })).statusCode).toBe(404);
    expect((await t.f.inject({ method: 'GET', url: `/api/shared/${r.json.key}/assets/${ids[0]}/original` })).statusCode).toBe(403);
    // Websiden for lenken finnes også uten web-appen.
    const page = await t.f.inject({ method: 'GET', url: `/s/${r.json.key}` });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(r.json.key);
  });

  it('deler et album med passord og utløpstid', async () => {
    const album = (await t.api('GET', '/api/albums')).json[0].id;
    const r = await t.api('POST', '/api/shared-links', { album_id: album, password: 'hemmelig', expires_at: new Date(Date.now() + 3600_000).toISOString() });
    expect(r.json.has_password).toBe(true);
    const key = r.json.key;
    const no = await t.api('GET', `/api/shared/${key}`, undefined, '');
    expect(no.status).toBe(401);
    expect(no.json.password_required).toBe(true);
    expect((await t.api('GET', `/api/shared/${key}?password=feil`, undefined, '')).status).toBe(401);
    const ok = await t.api('GET', `/api/shared/${key}?password=hemmelig`, undefined, '');
    expect(ok.status).toBe(200);
    expect(ok.json.album.name).toBe('Hytta 2024');
    expect(ok.json.assets).toHaveLength(2);
    const fileUrl = `/api/shared/${key}/assets/${ok.json.assets[0].id}/original`;
    expect((await t.f.inject({ method: 'GET', url: fileUrl })).statusCode).toBe(401);
    const dl = await t.f.inject({ method: 'GET', url: `${fileUrl}?access=${ok.json.access}` });
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-disposition']).toContain('attachment');
    // access virker som passord på selve lenken også.
    expect((await t.api('GET', `/api/shared/${key}?access=${ok.json.access}`, undefined, '')).status).toBe(200);
  });

  it('utløpte og slettede lenker virker ikke', async () => {
    const r = await t.api('POST', '/api/shared-links', { asset_ids: [ids[1]], expires_at: new Date(Date.now() - 1000).toISOString() });
    expect((await t.api('GET', `/api/shared/${r.json.key}`, undefined, '')).status).toBe(410);
    const list = (await t.api('GET', '/api/shared-links')).json;
    expect(list).toHaveLength(3);
    for (const l of list) await t.api('DELETE', `/api/shared-links/${l.id}`);
    expect((await t.api('GET', '/api/shared-links')).json).toEqual([]);
    expect((await t.api('GET', `/api/shared/${list[0].key}`, undefined, '')).status).toBe(404);
    // Man kan bare dele egne bilder.
    expect((await t.api('POST', '/api/shared-links', { asset_ids: [ids[0]] }, kari)).status).toBe(404);
  });
});

describe('papirkurven stenger delingen', () => {
  it('et bilde i papirkurven vises ikke for albummedlemmer eller via lenke', async () => {
    const al = (await t.api('POST', '/api/albums', { name: 'Kastes', asset_ids: [ids[2]] })).json.id;
    await t.api('PUT', `/api/albums/${al}/members`, { members: [{ email: 'kari@eksempel.no', role: 'viewer' }] });
    const lenke = (await t.api('POST', '/api/shared-links', { asset_ids: [ids[2]] })).json.key;
    expect((await t.api('GET', `/api/assets/${ids[2]}/thumb`, undefined, kari)).status).toBe(200);
    expect((await t.f.inject({ method: 'GET', url: `/api/shared/${lenke}/assets/${ids[2]}/thumb` })).statusCode).toBe(200);

    expect((await t.api('DELETE', `/api/assets/${ids[2]}`)).status).toBe(200);
    // Eieren ser det fortsatt (i papirkurven), Kari og lenken gjør ikke det.
    expect((await t.api('GET', `/api/assets/${ids[2]}`)).status).toBe(200);
    expect((await t.api('GET', `/api/assets/${ids[2]}`, undefined, kari)).status).toBe(404);
    expect((await t.api('GET', `/api/assets/${ids[2]}/original`, undefined, kari)).status).toBe(404);
    expect((await t.f.inject({ method: 'GET', url: `/api/shared/${lenke}/assets/${ids[2]}/thumb` })).statusCode).toBe(404);
    expect((await t.api('GET', `/api/albums/${al}`, undefined, kari)).json.cover_asset_id).toBeNull();

    // Tilbake fra papirkurven: delingen virker igjen.
    await t.api('POST', '/api/trash/restore', { ids: [ids[2]] });
    expect((await t.api('GET', `/api/assets/${ids[2]}/thumb`, undefined, kari)).status).toBe(200);
  });
});
