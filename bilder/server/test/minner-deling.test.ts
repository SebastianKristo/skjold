import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { one } from '../src/db.js';
import { passer } from '../src/deling.js';
import { bildetekst, tidsrom } from '../src/fotobok.js';
import { skjermsparerTekst } from '../src/skjermsparer.js';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

// «På denne dagen» som skjermsparer, ansiktsbasert automatisk deling og fotobok som PDF.
let t: TestApp;
let dir = '';
let admin = '';
let kari = '';
let kariId = '';
const id: Record<string, string> = {};

async function last(navn: string, date: string, seed: number) {
  const f = await makeImage(dir, `${navn}.jpg`, { date, seed, width: 320, height: 240 });
  id[navn] = (await t.upload(readFileSync(f), `${navn}.jpg`)).json.id;
}

async function person(navn: string, owner = admin) {
  return (await one<{ id: string }>(t.ctx.sql, 'INSERT INTO people (owner_id, name) VALUES ($1, $2) RETURNING id', [owner, navn]))!.id;
}

async function ansikt(assetId: string, personId: string) {
  await t.ctx.sql.query(`INSERT INTO faces (asset_id, owner_id, person_id, x1, y1, x2, y2, source) SELECT id, owner_id, $2, 0.3, 0.2, 0.6, 0.7, 'user' FROM assets WHERE id = $1`, [assetId, personId]);
}

beforeAll(async () => {
  t = await makeApp();
  await setupAdmin(t);
  dir = join(t.dir, 'kilde');
  mkdirSync(dir, { recursive: true });
  admin = (await one<{ id: string }>(t.ctx.sql, `SELECT id FROM users WHERE email = 'admin@eksempel.no'`))!.id;
  kariId = (await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord-1' })).json.id;
  kari = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord-1' }, '')).json.token;
  // 10. desember: tre år siden (på hytta), ett år siden (dagen før), og et bilde fra sommeren.
  await last('hytte', '2023:12:10 12:00:00', 1);
  await last('ifjor', '2025:12:09 18:00:00', 2);
  await last('sommer', '2024:07:14 12:00:00', 3);
  await last('privat', '2022:12:10 09:00:00', 4);
  await t.ctx.jobs.drain();
});
afterAll(async () => t.stop());

describe('tekstene', () => {
  it('skjermspareren', () => {
    expect(skjermsparerTekst({ kilde: 'dagen', years_ago: 3, taken_at: '2023-12-10T12:00:00', sted: 'Hytta' })).toBe('For 3 år siden · Hytta');
    expect(skjermsparerTekst({ kilde: 'dagen', years_ago: 1, taken_at: '2025-12-10T12:00:00', sted: null })).toBe('For ett år siden');
    expect(skjermsparerTekst({ kilde: 'favoritt', years_ago: null, taken_at: '2024-07-14T12:00:00', sted: 'Oslo' })).toBe('Juli 2024 · Oslo');
  });

  it('fotoboka', () => {
    expect(bildetekst({ taken_at: '2024-07-14T12:00:00', sted: 'Oslo' })).toBe('14. juli 2024 · Oslo');
    expect(tidsrom('2024-07-01', '2024-07-31')).toBe('Juli 2024');
    expect(tidsrom('2024-06-01', '2024-08-31')).toBe('Juni – august 2024');
    expect(tidsrom('2023-12-20', '2024-01-02')).toBe('Desember 2023 – januar 2024');
  });
});

describe('skjermsparer «På denne dagen»', () => {
  let enhet = '';
  let token = '';

  it('lager en skjermsparer med nøkkel', async () => {
    const hytta = (await t.api('POST', '/api/albums', { name: 'Hytta', asset_ids: [id.hytte] })).json.id;
    expect(hytta).toBeTruthy();
    const r = await t.api('POST', '/api/skjermsparere', { name: 'Stua' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ name: 'Stua', skjul_private: true, intervall_s: 15 });
    enhet = r.json.id;
    token = r.json.token;
    expect(r.json.side).toBe(`/skjermsparer?enhet=${enhet}&token=${encodeURIComponent(token)}`);
    // Lista over enhetene viser aldri nøkkelen.
    const liste = (await t.api('GET', '/api/skjermsparere')).json;
    expect(liste).toHaveLength(1);
    expect(liste[0].token).toBeUndefined();
    expect((await t.api('GET', '/api/skjermsparere', undefined, kari)).json).toEqual([]);
  });

  it('enheten må ha riktig nøkkel', async () => {
    expect((await t.api('GET', `/api/skjermsparer?enhet=${enhet}`, undefined, '')).status).toBe(401);
    expect((await t.api('GET', `/api/skjermsparer?enhet=${enhet}&token=feil`, undefined, '')).status).toBe(401);
    // En innlogget bruker uten nøkkel kommer heller ikke inn.
    expect((await t.api('GET', `/api/skjermsparer?enhet=${enhet}`)).status).toBe(401);
  });

  it('gir bildene fra samme dag tidligere år, med tekst', async () => {
    const r = await t.api('GET', `/api/skjermsparer?enhet=${enhet}&token=${encodeURIComponent(token)}&dato=2026-12-10`, undefined, '');
    expect(r.status).toBe(200);
    expect(r.json.tittel).toBe('På denne dagen');
    const dagen = r.json.bilder.filter((b: any) => b.kilde === 'dagen');
    expect(dagen.map((b: any) => b.id)).toEqual([id.ifjor, id.hytte, id.privat]);
    expect(dagen[1].tekst).toBe('For 3 år siden · Hytta');
    expect(dagen[0].tekst).toBe('For ett år siden');
    // Få bilder fra dagen: lista fylles opp med nylige bilder.
    expect(r.json.bilder.find((b: any) => b.id === id.sommer)?.kilde).toBe('nylig');
    expect(r.json.bilder[0].url).toBe(`/api/skjermsparer/bilde/${id.ifjor}?enhet=${enhet}&token=${encodeURIComponent(token)}`);
  });

  it('sender bildet, også som JPEG i en gitt bredde', async () => {
    const url = `/api/skjermsparer/bilde/${id.hytte}?enhet=${enhet}&token=${encodeURIComponent(token)}`;
    const webp = await t.f.inject({ method: 'GET', url });
    expect(webp.statusCode).toBe(200);
    expect(webp.headers['content-type']).toBe('image/webp');
    const jpg = await t.f.inject({ method: 'GET', url: `${url}&w=160` });
    expect(jpg.statusCode).toBe(200);
    expect(jpg.headers['content-type']).toBe('image/jpeg');
    expect(jpg.rawPayload.subarray(0, 2).toString('hex')).toBe('ffd8');
    expect((await t.f.inject({ method: 'GET', url: url.replace('token=', 'token=x') })).statusCode).toBe(401);
  });

  it('skjuler private album og arkiverte bilder', async () => {
    const al = (await t.api('POST', '/api/albums', { name: 'Hemmelig', asset_ids: [id.privat] })).json.id;
    expect((await t.api('PATCH', `/api/albums/${al}`, { is_private: true })).json.is_private).toBe(true);
    await t.api('PATCH', `/api/assets/${id.ifjor}`, { is_archived: true });
    const r = await t.api('GET', `/api/skjermsparer?enhet=${enhet}&token=${encodeURIComponent(token)}&dato=2026-12-10`, undefined, '');
    const ids = r.json.bilder.map((b: any) => b.id);
    expect(ids).not.toContain(id.privat);
    expect(ids).not.toContain(id.ifjor);
    expect((await t.f.inject({ method: 'GET', url: `/api/skjermsparer/bilde/${id.privat}?enhet=${enhet}&token=${encodeURIComponent(token)}` })).statusCode).toBe(404);
    // Slås valget av, kommer det private albumet med (men navnet vises ikke som sted).
    await t.api('PATCH', `/api/skjermsparere/${enhet}`, { skjul_private: false });
    const r2 = await t.api('GET', `/api/skjermsparer?enhet=${enhet}&token=${encodeURIComponent(token)}&dato=2026-12-10`, undefined, '');
    const p = r2.json.bilder.find((b: any) => b.id === id.privat);
    expect(p.tekst).toBe('For 4 år siden');
    await t.api('PATCH', `/api/skjermsparere/${enhet}`, { skjul_private: true });
    await t.api('PATCH', `/api/assets/${id.ifjor}`, { is_archived: false });
  });

  it('begrenser til valgte personer, og faller tilbake på favoritter', async () => {
    const ola = await person('Ola');
    await ansikt(id.sommer, ola);
    await t.api('PATCH', `/api/assets/${id.sommer}`, { is_favorite: true });
    const r = await t.api('PATCH', `/api/skjermsparere/${enhet}`, { person_ids: [ola], intervall_s: 30 });
    expect(r.json).toMatchObject({ person_ids: [ola], intervall_s: 30 });
    const liste = (await t.api('GET', `/api/skjermsparer?enhet=${enhet}&token=${encodeURIComponent(token)}&dato=2026-12-10`, undefined, '')).json;
    expect(liste.tittel).toBe('Minner');
    expect(liste.bilder).toMatchObject([{ id: id.sommer, kilde: 'favoritt', tekst: 'Juli 2024' }]);
    // Bare egne personer og album kan velges.
    const kariPerson = await person('Kari sin', kariId);
    expect((await t.api('PATCH', `/api/skjermsparere/${enhet}`, { person_ids: [kariPerson] })).status).toBe(404);
    expect((await t.api('PATCH', `/api/skjermsparere/${enhet}`, { intervall_s: 1 })).status).toBe(400);
    expect((await t.api('PATCH', `/api/skjermsparere/${enhet}`, { name: 'Kari sin' }, kari)).status).toBe(404);
    // Forhåndsvisningen i appen gir samme liste.
    expect((await t.api('GET', `/api/skjermsparere/${enhet}/bilder?dato=2026-12-10`)).json.bilder[0].id).toBe(id.sommer);
    await t.api('PATCH', `/api/skjermsparere/${enhet}`, { person_ids: [] });
  });

  it('ny nøkkel stenger den gamle, og siden finnes', async () => {
    const r = await t.api('POST', `/api/skjermsparere/${enhet}/nokkel`);
    expect(r.json.token).not.toBe(token);
    expect((await t.api('GET', `/api/skjermsparer?enhet=${enhet}&token=${encodeURIComponent(token)}`, undefined, '')).status).toBe(401);
    expect((await t.api('GET', `/api/skjermsparer?enhet=${enhet}&token=${encodeURIComponent(r.json.token)}`, undefined, '')).status).toBe(200);
    const side = await t.f.inject({ method: 'GET', url: '/skjermsparer' });
    expect(side.statusCode).toBe(200);
    expect(side.headers['content-type']).toMatch(/text\/html/);
    expect(side.body).toContain('/api/skjermsparer?enhet=');
    expect((await t.api('DELETE', `/api/skjermsparere/${enhet}`)).status).toBe(200);
    expect((await t.api('GET', `/api/skjermsparer?enhet=${enhet}&token=${encodeURIComponent(r.json.token)}`, undefined, '')).status).toBe(401);
  });
});

describe('regelmotoren', () => {
  it('noen eller alle av personene', () => {
    expect(passer(['a', 'b'], { person_ids: ['a'], krav: 'noen' })).toBe(true);
    expect(passer(['b'], { person_ids: ['a', 'c'], krav: 'noen' })).toBe(false);
    expect(passer(['a', 'b', 'c'], { person_ids: ['a', 'b'], krav: 'alle' })).toBe(true);
    expect(passer(['a'], { person_ids: ['a', 'b'], krav: 'alle' })).toBe(false);
    expect(passer(['a'], { person_ids: [], krav: 'noen' })).toBe(false);
  });
});

describe('automatisk deling', () => {
  let emma = '';
  let noah = '';
  let regel = '';
  let album = '';

  it('deler bildene av barna med besteforeldrene i et nytt album', async () => {
    emma = await person('Emma');
    noah = await person('Noah');
    await ansikt(id.hytte, emma);
    await ansikt(id.sommer, noah);
    await ansikt(id.ifjor, emma);
    await ansikt(id.ifjor, noah);
    expect((await t.api('POST', '/api/delingsregler', { person_ids: [] })).status).toBe(400);
    const r = await t.api('POST', '/api/delingsregler', { person_ids: [emma, noah], mottakere: ['kari@eksempel.no'] });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ name: 'Bilder av Emma, Noah', krav: 'noen', pauset: false, delt: 3, lagt_til: 3 });
    expect(r.json.album.name).toBe('Bilder av Emma og Noah');
    expect(r.json.mottakere).toMatchObject([{ user_id: kariId, role: 'viewer' }]);
    regel = r.json.id;
    album = r.json.album.id;
    // Kari ser albumet og bildene.
    const hos = (await t.api('GET', `/api/albums/${album}`, undefined, kari)).json;
    expect(hos.assets.map((a: any) => a.id).sort()).toEqual([id.hytte, id.ifjor, id.sommer].sort());
    // Andre ser ikke regelen.
    expect((await t.api('GET', '/api/delingsregler', undefined, kari)).json).toEqual([]);
    expect((await t.api('POST', `/api/delingsregler/${regel}/angre`, undefined, kari)).status).toBe(404);
  });

  it('nye bilder som passer legges inn av jobben i bakgrunnen', async () => {
    await last('ny', '2026:12:01 10:00:00', 10);
    await t.ctx.jobs.drain();
    await ansikt(id.ny, emma);
    // Ansiktsjobbene legger «auto-deling» i køen; her gjøres det samme som etter grupperingen av personer.
    await t.ctx.jobs.enqueue('face-cluster', null, { owner_id: admin });
    await t.ctx.jobs.drain();
    const r = (await t.api('GET', '/api/delingsregler')).json[0];
    expect(r.delt).toBe(4);
    expect(r.sist_kjort).toBeTruthy();
    expect((await t.api('GET', `/api/albums/${album}`, undefined, kari)).json.assets.map((a: any) => a.id)).toContain(id.ny);
  });

  it('et bilde tatt ut for hånd kommer ikke tilbake', async () => {
    await t.api('DELETE', `/api/albums/${album}/assets`, { ids: [id.sommer] });
    expect((await t.api('POST', `/api/delingsregler/${regel}/kjor`)).json).toEqual({ lagt_til: 0 });
    expect((await t.api('GET', '/api/delingsregler')).json[0].delt).toBe(3);
  });

  it('kan pauses', async () => {
    expect((await t.api('PATCH', `/api/delingsregler/${regel}`, { pauset: true })).json.pauset).toBe(true);
    await last('pause', '2026:12:02 10:00:00', 11);
    await t.ctx.jobs.drain();
    await ansikt(id.pause, noah);
    await t.ctx.jobs.enqueue('auto-deling', null, {});
    await t.ctx.jobs.drain();
    expect((await t.api('GET', `/api/albums/${album}`)).json.assets.map((a: any) => a.id)).not.toContain(id.pause);
    expect((await t.api('POST', `/api/delingsregler/${regel}/kjor`)).status).toBe(400);
    const igjen = await t.api('PATCH', `/api/delingsregler/${regel}`, { pauset: false });
    expect(igjen.json).toMatchObject({ pauset: false, lagt_til: 1, delt: 4 });
  });

  it('angre tar ut bare det regelen delte, og setter den på pause', async () => {
    await t.api('PUT', `/api/albums/${album}/assets`, { ids: [id.sommer] });
    const r = await t.api('POST', `/api/delingsregler/${regel}/angre`);
    expect(r.json).toEqual({ fjernet: 4 });
    const igjen = (await t.api('GET', `/api/albums/${album}`)).json;
    expect(igjen.assets.map((a: any) => a.id)).toEqual([id.sommer]);
    expect((await t.api('GET', '/api/delingsregler')).json[0]).toMatchObject({ pauset: true, delt: 0 });
  });

  it('«alle» krever at alle personene er med, og sletting kan angre og rydde albumet', async () => {
    const r = await t.api('POST', '/api/delingsregler', { person_ids: [emma, noah], krav: 'alle', album_navn: 'Søsken' });
    expect(r.json).toMatchObject({ krav: 'alle', delt: 1, name: 'Bilder av Emma og Noah' });
    expect(r.json.album.name).toBe('Søsken');
    const al = r.json.album.id;
    const d = await t.api('DELETE', `/api/delingsregler/${r.json.id}?angre=true`);
    expect(d.json).toEqual({ ok: true, fjernet: 1 });
    expect((await t.api('GET', `/api/albums/${al}`)).status).toBe(404);
    // Uten angre blir albumet liggende.
    expect((await t.api('DELETE', `/api/delingsregler/${regel}`)).status).toBe(200);
    expect((await t.api('GET', `/api/albums/${album}`)).status).toBe(200);
  });

  it('bruker et eksisterende album, men ikke andres', async () => {
    const eget = (await t.api('POST', '/api/albums', { name: 'Familie' })).json.id;
    const r = await t.api('POST', '/api/delingsregler', { person_ids: [noah], album_id: eget, ta_med_eldre: false });
    expect(r.json).toMatchObject({ album: { id: eget, name: 'Familie' }, delt: 0 });
    const kariAlbum = (await t.api('POST', '/api/albums', { name: 'Karis' }, kari)).json.id;
    expect((await t.api('POST', '/api/delingsregler', { person_ids: [noah], album_id: kariAlbum })).status).toBe(404);
    // Kari kan ikke lage regler for andres personer.
    expect((await t.api('POST', '/api/delingsregler', { person_ids: [noah] }, kari)).status).toBe(404);
  });
});

describe('fotobok', () => {
  const sider = async (body: Buffer) => (await PDFDocument.load(body)).getPageCount();

  it('lager PDF av et album med alle malene', async () => {
    const al = (await t.api('POST', '/api/albums', { name: 'Året vårt', asset_ids: [id.hytte, id.sommer, id.ifjor] })).json.id;
    // Forside + innmat + bakside.
    const forventet: Record<string, number> = { enkel: 2 + 2, kollasj: 2 + 1, 'ett-per-side': 2 + 3 };
    for (const mal of ['enkel', 'kollasj', 'ett-per-side']) {
      const r = await t.f.inject({ method: 'GET', url: `/api/fotobok.pdf?album_id=${al}&mal=${mal}&tittel=${encodeURIComponent('Året vårt 🙂')}`, headers: { authorization: `Bearer ${t.token}` } });
      expect(r.statusCode).toBe(200);
      expect(r.headers['content-type']).toBe('application/pdf');
      expect(r.headers['content-disposition']).toContain(encodeURIComponent('Året vårt 🙂.pdf'));
      expect(r.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
      expect(await sider(r.rawPayload)).toBe(forventet[mal]);
    }
    // Kvadratisk format.
    const k = await t.f.inject({ method: 'POST', url: '/api/fotobok', headers: { authorization: `Bearer ${t.token}`, 'content-type': 'application/json' }, payload: JSON.stringify({ album_id: al, format: 'kvadrat', mal: 'enkel' }) });
    expect(k.statusCode).toBe(200);
    const doc = await PDFDocument.load(k.rawPayload);
    const { width, height } = doc.getPage(1).getSize();
    expect(Math.round(width)).toBe(Math.round(height));
    expect(doc.getPageCount()).toBe(5);
    expect(doc.getTitle()).toBe('Året vårt');
    // Kari har ikke tilgang til albumet.
    expect((await t.api('GET', `/api/fotobok.pdf?album_id=${al}`, undefined, kari)).status).toBe(404);
  });

  it('lager PDF av et tidsrom, og sier fra om feil valg', async () => {
    const r = await t.f.inject({ method: 'GET', url: '/api/fotobok.pdf?fra=2023-01-01&til=2024-12-31&mal=kollasj&format=kvadrat', headers: { authorization: `Bearer ${t.token}` } });
    expect(r.statusCode).toBe(200);
    expect(r.headers['x-skjold-bilder']).toBe('2');
    expect((await t.api('GET', '/api/fotobok.pdf?fra=2023-01-01&til=2024-12-31&mal=plakat')).status).toBe(400);
    expect((await t.api('GET', '/api/fotobok.pdf?fra=2024-01-01&til=2023-12-31')).status).toBe(400);
    expect((await t.api('GET', '/api/fotobok.pdf')).status).toBe(400);
    expect((await t.api('GET', '/api/fotobok.pdf?fra=1990-01-01&til=1990-12-31')).status).toBe(400);
    expect((await t.api('GET', '/api/fotobok.pdf?fra=2023-01-01&til=2024-12-31', undefined, '')).status).toBe(401);
  });
});
