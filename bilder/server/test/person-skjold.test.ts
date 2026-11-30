import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setSetting } from '../src/context.js';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/**
 * Personer koblet til Skjold-kontoer: kandidatene (Skjold Cloud + brukerne her), kobling, «Deg»,
 * «Del bildene av <navn> med <navn>» (automatisk album), søk og personvern.
 */
let t: TestApp;
let adminId = '';
let kari = '';
let kariId = '';
let ola = '';
const members = [
  { sub: 'sub-admin', email: 'admin@eksempel.no', name: 'Admin', role: 'owner' },
  { sub: 'sub-kari', email: 'kari@eksempel.no', name: 'Kari Nordmann', picture: 'https://sky.eksempel.no/oauth/bilde/sub-kari', role: 'member' },
  { sub: 'sub-per', email: 'per@eksempel.no', name: 'Per Uten Bruker', role: 'member' },
];

const fakeFetch = (async (input: string | URL | Request) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.includes('/members')) return new Response(JSON.stringify(members), { status: 200, headers: { 'content-type': 'application/json' } });
  return new Response('{}', { status: 404 });
}) as typeof fetch;

/** En person med `n` bilder for eieren (ansiktene rett i databasen). */
async function personWith(ownerId: string, n: number, name: string | null = null) {
  const [p] = await t.ctx.sql.query<{ id: string }>('INSERT INTO people (owner_id, name) VALUES ($1, $2) RETURNING id', [ownerId, name]);
  const assets: string[] = [];
  for (let i = 0; i < n; i++) {
    const [a] = await t.ctx.sql.query<{ id: string }>(
      `INSERT INTO assets (owner_id, type, original_path, original_name, checksum, taken_at, local_taken_at)
       VALUES ($1, 'image', $2, $3, $4, now(), now()) RETURNING id`,
      [ownerId, `/ingen/${p.id}-${i}.jpg`, `${i}.jpg`, `falsk-${Math.random()}`],
    );
    await t.ctx.sql.query(`INSERT INTO faces (asset_id, owner_id, person_id, x1, y1, x2, y2, score) VALUES ($1, $2, $3, 0.1, 0.1, 0.5, 0.5, 0.9)`, [a.id, ownerId, p.id]);
    assets.push(a.id);
  }
  return { id: p.id, assets };
}

beforeAll(async () => {
  t = await makeApp({ fetch: fakeFetch });
  adminId = (await setupAdmin(t)).user?.id ?? (await t.api('GET', '/api/me')).json.id;
  await setSetting(t.ctx.sql, 'cloud', { url: 'https://sky.eksempel.no', server_id: 'srv-1', server_secret: 'hemmelig', oidc: null, paired_at: new Date().toISOString() });
  kariId = (await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord' })).json.id;
  await t.ctx.sql.query(`UPDATE users SET skjold_sub = 'sub-kari' WHERE id = $1`, [kariId]);
  await t.ctx.sql.query(`UPDATE users SET skjold_sub = 'sub-admin' WHERE id = $1`, [adminId]);
  kari = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord' }, '')).json.token;
  await t.api('POST', '/api/admin/users', { email: 'ola@eksempel.no', name: 'Ola', password: 'ola-passordet' });
  ola = (await t.api('POST', '/api/auth/login', { email: 'ola@eksempel.no', password: 'ola-passordet' }, '')).json.token;
});
afterAll(async () => t.stop());

describe('personer og Skjold-kontoer', () => {
  it('lister kandidatene fra Skjold Cloud og brukerne her', async () => {
    const p = await personWith(adminId, 1);
    const r = await t.api('GET', `/api/people/${p.id}/kandidater`);
    expect(r.status).toBe(200);
    expect(r.json.cloud).toBe(true);
    const c = r.json.candidates;
    // Eieren selv først.
    expect(c[0]).toMatchObject({ sub: 'sub-admin', user_id: adminId, is_me: true, has_user: true });
    expect(c.find((x: any) => x.sub === 'sub-kari')).toMatchObject({ user_id: kariId, has_user: true, source: 'cloud', email: 'kari@eksempel.no', picture: members[1].picture });
    expect(c.find((x: any) => x.sub === 'sub-per')).toMatchObject({ user_id: null, has_user: false });
    expect(c.find((x: any) => x.email === 'ola@eksempel.no')).toMatchObject({ sub: null, has_user: true, source: 'server' });
    // Søk på navn og e-post.
    expect((await t.api('GET', `/api/people/${p.id}/kandidater?q=nordmann`)).json.candidates.map((x: any) => x.sub)).toEqual(['sub-kari']);
    expect((await t.api('GET', `/api/people/${p.id}/kandidater?q=per@`)).json.candidates).toHaveLength(1);
    // Bare eieren av personen.
    expect((await t.api('GET', `/api/people/${p.id}/kandidater`, undefined, kari)).status).toBe(404);
  });

  it('kobler, gir navn, gjør eieren til «Deg» og holder kontoen unik per bibliotek', async () => {
    const meg = await personWith(adminId, 2);
    const r = await t.api('PUT', `/api/people/${meg.id}/skjold`, { sub: 'sub-admin' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ name: 'Admin', skjold_sub: 'sub-admin', is_me: true, linked_user_id: adminId, share_photos: false });
    // Deg står først i lista.
    expect((await t.api('GET', '/api/people')).json[0].id).toBe(meg.id);
    // Kan ikke dele med seg selv.
    expect((await t.api('PUT', `/api/people/${meg.id}/skjold`, { share_photos: true })).status).toBe(400);
    // Samme konto på en annen person gir 409.
    const annen = await personWith(adminId, 1);
    const c = await t.api('PUT', `/api/people/${annen.id}/skjold`, { sub: 'sub-admin' });
    expect(c.status).toBe(409);
    expect(c.json.error ?? c.json.message).toMatch(/allerede koblet/);
    // Ukjent konto.
    expect((await t.api('PUT', `/api/people/${annen.id}/skjold`, { sub: 'finnes-ikke' })).status).toBe(400);
    // Navnet personen har fra før beholdes.
    const navngitt = await personWith(adminId, 1, 'Pelle');
    expect((await t.api('PUT', `/api/people/${navngitt.id}/skjold`, { sub: 'sub-per' })).json).toMatchObject({ name: 'Pelle', skjold_name: 'Per Uten Bruker', is_me: false, linked_user_id: null });
    // Per har ingen bruker her, så bildene kan ikke deles ennå.
    const del = await t.api('PUT', `/api/people/${navngitt.id}/skjold`, { share_photos: true });
    expect(del.status).toBe(400);
    expect(del.json.error ?? del.json.message).toMatch(/ingen bruker/);
  });

  it('deler bildene av personen med personen, og holder albumet likt', async () => {
    const p = await personWith(adminId, 3);
    const annet = await personWith(adminId, 1);
    // Koblingen alene deler ingenting.
    expect((await t.api('PUT', `/api/people/${p.id}/skjold`, { sub: 'sub-kari' })).json).toMatchObject({ name: 'Kari Nordmann', share_photos: false });
    expect((await t.api('GET', '/api/albums', undefined, kari)).json).toHaveLength(0);
    expect((await t.api('GET', `/api/assets/${p.assets[0]}`, undefined, kari)).status).toBe(404);

    const on = await t.api('PUT', `/api/people/${p.id}/skjold`, { share_photos: true });
    expect(on.json.share_photos).toBe(true);
    const seen = (await t.api('GET', '/api/albums', undefined, kari)).json;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ name: 'Bilder av deg', role: 'viewer', person_share: true, asset_count: 3 });
    expect((await t.api('GET', `/api/assets/${p.assets[0]}`, undefined, kari)).status).toBe(200);
    expect((await t.api('GET', `/api/assets/${annet.assets[0]}`, undefined, kari)).status).toBe(404);
    // Eieren ser «Bilder av Kari Nordmann».
    const mine = (await t.api('GET', '/api/albums')).json.find((a: any) => a.person_share);
    expect(mine).toMatchObject({ name: 'Bilder av Kari Nordmann', shared: true, role: 'owner' });
    // Albumet kan ikke endres for hånd.
    expect((await t.api('PUT', `/api/albums/${mine.id}/assets`, { ids: annet.assets })).status).toBe(400);
    // Andre brukere ser ingenting.
    expect((await t.api('GET', '/api/albums', undefined, ola)).json).toHaveLength(0);

    // Et ansikt flyttes til personen: bildet kommer med.
    const [face] = await t.ctx.sql.query<{ id: string }>('SELECT id FROM faces WHERE asset_id = $1', [annet.assets[0]]);
    await t.api('PATCH', `/api/faces/${face.id}`, { person_id: p.id });
    expect((await t.api('GET', `/api/albums/${seen[0].id}`, undefined, kari)).json.assets).toHaveLength(4);
    // Et bilde i papirkurven forsvinner fra delingen.
    await t.ctx.sql.query('UPDATE assets SET is_trashed = true WHERE id = $1', [p.assets[1]]);
    expect((await t.api('GET', '/api/albums', undefined, kari)).json[0].asset_count).toBe(3);

    // Av igjen: albumet slettes, bildene beholdes.
    await t.api('PUT', `/api/people/${p.id}/skjold`, { share_photos: false });
    expect((await t.api('GET', '/api/albums', undefined, kari)).json).toHaveLength(0);
    expect((await t.api('GET', `/api/assets/${p.assets[0]}`)).status).toBe(200);

    // Fjern kobling: også delingen og albumet.
    await t.api('PUT', `/api/people/${p.id}/skjold`, { share_photos: true });
    const off = await t.api('DELETE', `/api/people/${p.id}/skjold`);
    expect(off.json).toMatchObject({ skjold_sub: null, skjold_linked: false, share_photos: false, name: 'Kari Nordmann' });
    expect((await t.api('GET', '/api/albums', undefined, kari)).json).toHaveLength(0);
  });

  it('søk finner personen på navnet og på Skjold-navnet og e-posten', async () => {
    const p = await personWith(adminId, 1, 'Mormor');
    await t.api('PUT', `/api/people/${p.id}/skjold`, { sub: 'sub-kari' });
    for (const q of ['mormor', 'Kari Nordmann', 'kari@eksempel']) {
      const people = (await t.api('GET', `/api/people?q=${encodeURIComponent(q)}`)).json;
      expect(people.map((x: any) => x.id)).toContain(p.id);
      const assets = (await t.api('GET', `/api/search?q=${encodeURIComponent(q)}`)).json;
      expect(assets.map((x: any) => x.id)).toContain(p.assets[0]);
    }
    expect((await t.api('GET', '/api/people?q=ingen-slik')).json).toHaveLength(0);
  });

  it('Skjold-profilbildet kan brukes som omslag', async () => {
    const p = (await t.api('GET', '/api/people?q=mormor')).json[0];
    const r = await t.api('PUT', `/api/people/${p.id}/skjold`, { use_avatar: true });
    expect(r.json.use_avatar).toBe(true);
    const thumb = await t.api('GET', `/api/people/${p.id}/thumb`);
    expect(thumb.status).toBe(302);
    expect(thumb.headers.location).toBe(members[1].picture);
  });

  it('sammenslåing beholder koblingen', async () => {
    const a = await personWith(adminId, 1);
    const b = await personWith(adminId, 1);
    const mormor = (await t.api('GET', '/api/people?q=mormor')).json[0];
    await t.api('DELETE', `/api/people/${mormor.id}/skjold`);
    await t.api('PUT', `/api/people/${b.id}/skjold`, { sub: 'sub-kari', share_photos: true });
    const r = await t.api('POST', `/api/people/${a.id}/merge`, { ids: [b.id] });
    expect(r.json).toMatchObject({ skjold_sub: 'sub-kari', share_photos: true, name: 'Kari Nordmann' });
    expect((await t.api('GET', '/api/albums', undefined, kari)).json[0]).toMatchObject({ name: 'Bilder av deg', asset_count: 2 });
  });
});
