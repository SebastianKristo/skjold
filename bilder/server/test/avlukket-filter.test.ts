import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeMl, makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

/**
 * Avlukkede mapper: bildene i en mappe skal ikke vises i noen av listene over biblioteket. Testen lager et bibliotek og
 * en mappe med bilder som ville passet i hver liste (favoritt, GPS, stikkord, minner, høydepunkter, «nylig», ansikter,
 * ting, smart søk, album, delt lenke), og går så gjennom alle listene og ser at ingen av mappe-ID-ene er med.
 */
let t: TestApp;
let ml: Awaited<ReturnType<typeof fakeMl>>;
let src: string;
const red = { r: 210, g: 30, b: 30 };

const lib: string[] = [];
const hidden: string[] = [];
let folderId = '';
let albumId = '';
let linkKey = '';

beforeAll(async () => {
  ml = await fakeMl();
  t = await makeApp({ mlUrl: ml.url });
  await setupAdmin(t);
  src = join(t.dir, 'kilde');
  mkdirSync(src, { recursive: true });
});
afterAll(async () => {
  await t.stop();
  await ml.close();
});

async function up(name: string, seed: number) {
  const p = await makeImage(src, name, { color: red, seed, date: '2025:07:14 12:00:00', gps: { lat: 59.91, lon: 10.75 }, make: 'Apple', model: 'iPhone 15' });
  const r = await t.upload(readFileSync(p), name);
  expect(r.status).toBe(200);
  return r.json.id as string;
}

describe('avlukket mappe: filteret i alle listene', () => {
  it('lager biblioteket og mappa, og ansiktene i mappa blir egne personer', async () => {
    for (let i = 0; i < 3; i++) lib.push(await up(`BIB_${i}.jpg`, 10 + i));
    await t.ctx.jobs.drain();
    // Et album med et bilde som senere flyttes inn i mappa, og en delt lenke til albumet.
    for (let i = 0; i < 3; i++) hidden.push(await up(`SKJULT_${i}.jpg`, 20 + i));
    albumId = (await t.api('POST', '/api/albums', { name: 'Sommer', asset_ids: [lib[0], hidden[0]] })).json.id;
    linkKey = (await t.api('POST', '/api/shared-links', { album_id: albumId })).json.key;
    await t.api('PATCH', `/api/albums/${albumId}`, { cover_asset_id: hidden[0] });

    const fo = await t.api('POST', '/api/private-folders', { name: 'Tronds bilder', asset_ids: hidden });
    expect(fo.status).toBe(200);
    expect(fo.json).toMatchObject({ name: 'Tronds bilder', asset_count: 3, require_unlock: false });
    folderId = fo.json.id;
    await t.ctx.jobs.drain();

    // Ting som ellers ville fått bildene med i listene.
    for (const id of hidden) {
      await t.api('PATCH', `/api/assets/${id}`, { is_favorite: true, description: 'hytta' });
      await t.api('PUT', `/api/assets/${id}/tags`, { names: ['Hemmelig'] });
      await t.api('POST', `/api/assets/${id}/viewed`);
    }

    const people = (await t.api('GET', '/api/people')).json;
    expect(people).toHaveLength(1);
    expect(people[0].folder_id).toBeNull();
    const inFolder = (await t.api('GET', `/api/private-folders/${folderId}`)).json;
    expect(inFolder.assets.map((a: any) => a.id).sort()).toEqual([...hidden].sort());
    expect(inFolder.people).toHaveLength(1);
    expect(inFolder.people[0]).toMatchObject({ folder_id: folderId, face_count: 3 });
    expect(inFolder.people[0].id).not.toBe(people[0].id);
    // Personen i mappa viser bildene i mappa; den vanlige bare bildene i biblioteket.
    const pa = (await t.api('GET', `/api/people/${inFolder.people[0].id}/assets`)).json;
    expect(pa.map((a: any) => a.id).sort()).toEqual([...hidden].sort());
    // Detaljvisningen vet hvilken mappe bildet ligger i.
    expect((await t.api('GET', `/api/assets/${hidden[1]}`)).json.folder).toMatchObject({ id: folderId, name: 'Tronds bilder' });
  });

  it('ingen av listene over biblioteket har bildene eller personene fra mappa', async () => {
    const folderPerson = (await t.api('GET', `/api/private-folders/${folderId}`)).json.people[0].id;
    const libPerson = (await t.api('GET', '/api/people')).json[0].id;
    const lists = [
      '/api/timeline/bucket?bucket=2025-07',
      '/api/timeline/bucket?bucket=2025-07-14',
      '/api/search',
      '/api/search?q=rød',
      '/api/search?q=hytta',
      '/api/search?q=SKJULT&search_type=filename',
      '/api/search?q=hytta&search_type=description',
      '/api/search?favorite=true',
      '/api/search?tag=Hemmelig',
      '/api/skjold/search?q=hytta&limit=20',
      '/api/skjold/search?q=SKJULT&limit=20',
      '/api/skjold/search?q=Hemmelig&limit=20',
      '/api/skjold/search?q=2025&limit=20',
      `/api/search?person=${folderPerson}`,
      '/api/explore',
      '/api/people',
      '/api/people?with_hidden=true',
      `/api/people/${libPerson}/assets`,
      '/api/map/markers',
      '/api/things/hund/assets',
      '/api/memories?date=2026-07-14',
      '/api/memories/highlights?date=2025-08-10',
      '/api/recent',
      '/api/recent?kind=added',
      '/api/recent?kind=viewed',
      '/api/recent?kind=edited',
      '/api/recent?kind=shared',
      '/api/favorites',
      '/api/archive',
      '/api/trash',
      '/api/tags',
      '/api/folders',
      '/api/albums',
      `/api/albums/${albumId}`,
      `/api/shared/${linkKey}`,
    ];
    for (const url of lists) {
      const r = await t.api('GET', url);
      expect(r.status, url).toBe(200);
      for (const id of [...hidden, folderPerson]) expect(r.body.includes(id), `${url} viser ${id}`).toBe(false);
      expect(r.body.includes('Hemmelig'), `${url} viser stikkordet fra mappa`).toBe(false);
    }
    // Tellingene: tidslinjen og albumet teller bare biblioteket.
    const buckets = (await t.api('GET', '/api/timeline/buckets')).json;
    expect(buckets).toEqual([{ bucket: '2025-07', count: 3 }]);
    const al = (await t.api('GET', '/api/albums')).json.find((a: any) => a.id === albumId);
    expect(al).toMatchObject({ asset_count: 1, cover_asset_id: lib[0] });
    // Biblioteket er fortsatt med (testen virker).
    const tl = (await t.api('GET', '/api/timeline/bucket?bucket=2025-07')).json;
    expect(tl.map((a: any) => a.id).sort()).toEqual([...lib].sort());
    expect((await t.api('GET', '/api/memories?date=2026-07-14')).json[0].assets).toHaveLength(3);
  });

  it('mappe-bilder kan ikke deles eller legges i album, og andre ser dem ikke', async () => {
    expect((await t.api('POST', '/api/shared-links', { asset_ids: [hidden[1]] })).status).toBe(400);
    expect((await t.api('PUT', `/api/albums/${albumId}/assets`, { ids: [hidden[1]] })).json).toEqual({ added: 0 });
    // Albumet er delt med en annen bruker, som ikke kommer til bildet fra mappa (som fortsatt står i albumet).
    const other = (await t.api('POST', '/api/admin/users', { email: 'gjest@eksempel.no', password: 'gjest-passord-1' })).json;
    const login = (await t.api('POST', '/api/auth/login', { email: 'gjest@eksempel.no', password: 'gjest-passord-1' })).json.token;
    await t.api('PUT', `/api/albums/${albumId}/members`, { members: [{ user_id: other.id }] });
    expect((await t.api('GET', `/api/assets/${hidden[0]}/thumb`, undefined, login)).status).toBe(404);
    expect((await t.api('GET', `/api/assets/${lib[0]}/thumb`, undefined, login)).status).toBe(200);
    expect((await t.api('GET', `/api/private-folders/${folderId}`, undefined, login)).status).toBe(404);
  });

  it('flytter bilder ut og inn, ett og mange, og ansiktene følger med', async () => {
    // Ett ut.
    let r = await t.api('DELETE', `/api/private-folders/${folderId}/assets`, { ids: [hidden[2]] });
    expect(r.json).toEqual({ moved: 1 });
    await t.ctx.jobs.drain();
    let tl = (await t.api('GET', '/api/timeline/bucket?bucket=2025-07')).json.map((a: any) => a.id);
    expect(tl).toContain(hidden[2]);
    // Ansiktet havnet hos den vanlige personen, og mappa har fortsatt sin.
    const libPerson = (await t.api('GET', '/api/people')).json[0];
    expect(libPerson.face_count).toBe(4);
    expect((await t.api('GET', `/api/private-folders/${folderId}`)).json.assets).toHaveLength(2);

    // Mange inn (også et fra biblioteket som aldri har vært i mappa).
    r = await t.api('PUT', `/api/private-folders/${folderId}/assets`, { ids: [hidden[2], lib[1], lib[2]] });
    expect(r.json).toEqual({ moved: 3 });
    await t.ctx.jobs.drain();
    tl = (await t.api('GET', '/api/timeline/bucket?bucket=2025-07')).json.map((a: any) => a.id);
    expect(tl).toEqual([lib[0]]);
    const f = (await t.api('GET', `/api/private-folders/${folderId}`)).json;
    expect(f.asset_count).toBe(5);
    expect(f.people.map((p: any) => p.face_count)).toEqual([5]);
    // Den vanlige personen har bare ansiktet i biblioteket igjen.
    const people = (await t.api('GET', '/api/people?min_faces=1')).json;
    expect(people.map((p: any) => p.face_count)).toEqual([1]);

    // Mange ut.
    r = await t.api('DELETE', `/api/private-folders/${folderId}/assets`, { ids: [lib[1], lib[2]] });
    expect(r.json).toEqual({ moved: 2 });
    // Et bilde som ikke er i mappa, flyttes ikke av DELETE.
    expect((await t.api('DELETE', `/api/private-folders/${folderId}/assets`, { ids: [lib[0]] })).json).toEqual({ moved: 0 });
  });

  it('lås: PIN-kode og passord på web', async () => {
    let r = await t.api('PATCH', `/api/private-folders/${folderId}`, { require_unlock: true, pin: '12' });
    expect(r.status).toBe(400);
    r = await t.api('PATCH', `/api/private-folders/${folderId}`, { require_unlock: true, pin: '4321' });
    expect(r.json).toMatchObject({ require_unlock: true, has_pin: true, cover_asset_id: null });
    expect((await t.api('POST', `/api/private-folders/${folderId}/unlock`, { pin: '0000' })).status).toBe(401);
    expect((await t.api('POST', `/api/private-folders/${folderId}/unlock`, { pin: '4321' })).json).toMatchObject({ ok: true, key: expect.any(String) });
    expect((await t.api('POST', `/api/private-folders/${folderId}/unlock`, { password: 'feil' })).status).toBe(401);
    expect((await t.api('POST', `/api/private-folders/${folderId}/unlock`, { password: 'hemmelig-passord' })).json).toMatchObject({ ok: true, key: expect.any(String) });
    const list = (await t.api('GET', '/api/private-folders')).json;
    expect(list).toEqual([expect.objectContaining({ id: folderId, name: 'Tronds bilder', require_unlock: true, cover_asset_id: null })]);
  });

  it('sletter mappa: bildene og personene går tilbake til biblioteket', async () => {
    // Mappa er låst (testen over): å slette den krever nøkkelen.
    expect((await t.api('DELETE', `/api/private-folders/${folderId}`, { assets: 'library' })).status).toBe(403);
    const mk = (await t.api('POST', `/api/private-folders/${folderId}/unlock`, { pin: '4321' })).json.key;
    const before = (await t.api('GET', `/api/private-folders/${folderId}?mk=${mk}`)).json;
    expect((await t.api('DELETE', `/api/private-folders/${folderId}?mk=${mk}`, { assets: 'library' })).json).toEqual({ ok: true });
    const tl = (await t.api('GET', '/api/timeline/bucket?bucket=2025-07')).json.map((a: any) => a.id);
    for (const a of before.assets) expect(tl).toContain(a.id);
    const people = (await t.api('GET', '/api/people')).json.map((p: any) => p.id);
    expect(people).toContain(before.people[0].id);
    expect((await t.api('GET', '/api/private-folders')).json).toEqual([]);
  });
});
