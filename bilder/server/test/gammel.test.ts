import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Sql } from '../src/db.js';
import type { Funn, Hjelper } from '../src/gammel.js';
import { filfinner } from '../src/gammelFlett.js';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

/**
 * En ekte «gammel» server lager biblioteket, og en ny server tar mappen i bruk. Databasen til den gamle gis rett videre
 * i stedet for å gå gjennom docker/gammel.sh.
 */
let gammel: TestApp;
let ny: TestApp;
let rot: string;
let adaGammel: string;
let adaNy: string;
let adaToken: string;
const id: Record<string, string> = {};
let funn: Funn;
let ryddet = 0;

const hjelper: Hjelper = {
  tilgjengelig: async () => true,
  finn: async () => funn,
  aapne: async () => ({ kind: gammel.ctx.sql.kind, query: (t, p) => gammel.ctx.sql.query(t, p), tx: (f) => gammel.ctx.sql.tx(f), close: async () => {} }) as Sql,
  rydd: async () => { ryddet++; },
};
const treet = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? treet(join(d, e.name)) : [`${join(d, e.name)}:${statSync(join(d, e.name)).size}:${statSync(join(d, e.name)).mtimeMs}`])).sort();

async function les(body: Record<string, unknown> = {}) {
  const r = await ny.api('POST', '/api/admin/gammel/les', { mappe: rot, ...body });
  expect(r.status).toBe(202);
  await ny.gammel.ferdig();
  return ny.gammel.status;
}
async function importer(brukere: unknown[]) {
  const r = await ny.api('POST', '/api/admin/gammel/importer', { brukere });
  await ny.gammel.ferdig();
  return r;
}

beforeAll(async () => {
  gammel = await makeApp();
  const g = await setupAdmin(gammel, 'eier@eksempel.no');
  await gammel.api('POST', '/api/admin/users', { email: 'ada@eksempel.no', name: 'Ada', password: 'hemmelig-passord' });
  adaGammel = (await gammel.ctx.sql.query<{ id: string }>(`SELECT id FROM users WHERE email = 'ada@eksempel.no'`))[0].id;
  const adaG = (await gammel.api('POST', '/api/auth/login', { email: 'ada@eksempel.no', password: 'hemmelig-passord' }, '')).json.token;
  const src = join(gammel.dir, 'kilde');
  mkdirSync(src);
  for (const [i, n] of ['tur', 'hytte', 'skjult', 'slettet', 'borte', 'felles', 'adas'].entries()) {
    const p = await makeImage(src, `${n}.jpg`, { seed: i + 1, date: '2020:07:14 12:00:00' });
    id[n] = (await gammel.upload(readFileSync(p), `${n}.jpg`, {}, n === 'adas' ? adaG : undefined)).json.id;
  }
  await gammel.ctx.jobs.drain();
  const s = gammel.ctx.sql;
  const [f] = await s.query<{ id: string }>(`INSERT INTO folders (owner_id, name, require_unlock, pin_hash, lock_type) VALUES ($1, 'Privat', true, 'hash', 'pin') RETURNING id`, [g.user.id]);
  await s.query('UPDATE assets SET folder_id = $1 WHERE id = $2', [f.id, id.skjult]);
  await s.query('UPDATE assets SET is_trashed = true, trashed_at = now() WHERE id = $1', [id.slettet]);
  await s.query(`UPDATE assets SET is_favorite = true, description = 'Fin tur', taken_at = '1999-01-02T03:04:05Z', local_taken_at = '1999-01-02 04:04:05' WHERE id = $1`, [id.tur]);
  await s.query('UPDATE assets SET is_favorite = true WHERE id = $1', [id.felles]);
  const [al] = await s.query<{ id: string }>(`INSERT INTO albums (owner_id, name, cover_asset_id) VALUES ($1, 'Sommer', $2) RETURNING id`, [g.user.id, id.hytte]);
  id.album = al.id;
  for (const n of ['tur', 'hytte', 'felles', 'slettet', 'adas']) await s.query('INSERT INTO album_assets (album_id, asset_id, added_by) VALUES ($1, $2, $3)', [al.id, id[n], n === 'adas' ? adaGammel : g.user.id]);
  await s.query('INSERT INTO album_members (album_id, user_id, role) VALUES ($1, $2, $3)', [al.id, adaGammel, 'editor']);
  const [p] = await s.query<{ id: string }>(`INSERT INTO people (owner_id, name, share_photos) VALUES ($1, 'Kari', true) RETURNING id`, [g.user.id]);
  const vek = `[${Array.from({ length: 512 }, (_, i) => (i % 7) / 10).join(',')}]`;
  const [a] = await s.query<{ id: string }>('INSERT INTO faces (asset_id, owner_id, person_id, x1, y1, x2, y2, embedding) VALUES ($1, $2, $3, 0.1, 0.2, 0.3, 0.4, $4::vector) RETURNING id', [id.tur, g.user.id, p.id, vek]);
  await s.query('UPDATE people SET cover_face_id = $1 WHERE id = $2', [a.id, p.id]);
  const [t] = await s.query<{ id: string }>(`INSERT INTO tags (owner_id, name) VALUES ($1, 'Fjell') RETURNING id`, [g.user.id]);
  await s.query('INSERT INTO asset_tags (asset_id, tag_id) VALUES ($1, $2)', [id.tur, t.id]);
  await s.query('INSERT INTO shared_links (key, owner_id, album_id) VALUES ($1, $2, $3)', ['gammel-lenke', g.user.id, al.id]);

  // Mappen slik den ser ut når den er montert.
  rot = mkdtempSync(join(tmpdir(), 'gammel-'));
  cpSync(gammel.ctx.storage.root, join(rot, 'upload'), { recursive: true, preserveTimestamps: true });
  const [b] = await s.query<{ p: string }>('SELECT original_path AS p FROM assets WHERE id = $1', [id.borte]);
  unlinkSync(b.p.replace(gammel.ctx.storage.root, join(rot, 'upload')));
  // Den gamle opplastingsmappen er borte fra den opprinnelige plassen.
  rmSync(gammel.ctx.storage.root, { recursive: true });
  funn = { db: [{ sti: join(rot, 'db'), versjon: '16', ibruk: false }], kopi: [] };

  ny = await makeApp({ env: { GAMMEL_ROOT: rot }, gammelHjelper: hjelper });
  await setupAdmin(ny, 'EIER@eksempel.no');
  await ny.api('POST', '/api/admin/users', { email: 'ny-ada@eksempel.no', name: 'Ada', password: 'hemmelig-passord' });
  adaNy = (await ny.ctx.sql.query<{ id: string }>(`SELECT id FROM users WHERE email = 'ny-ada@eksempel.no'`))[0].id;
  adaToken = (await ny.api('POST', '/api/auth/login', { email: 'ny-ada@eksempel.no', password: 'hemmelig-passord' }, '')).json.token;
  // Ett av bildene er alt lastet opp på nytt.
  await ny.upload(readFileSync(join(src, 'felles.jpg')), 'felles.jpg');
}, 120_000);
afterAll(async () => {
  await gammel.stop();
  await ny.stop();
  rmSync(rot, { recursive: true, force: true });
});

describe('import fra en tidligere Skjold Bilder', () => {
  let eier: string;
  it('er bare for administratorer, og bare for mapper under GAMMEL_ROOT', async () => {
    eier = (await ny.ctx.sql.query<{ id: string }>(`SELECT id FROM users WHERE role = 'admin'`))[0].id;
    for (const [m, u] of [['GET', ''], ['POST', '/les'], ['POST', '/importer'], ['DELETE', '']] as const) {
      expect((await ny.api(m, `/api/admin/gammel${u}`, m === 'POST' ? {} : undefined, adaToken)).status).toBe(403);
    }
    expect((await ny.api('POST', '/api/admin/gammel/les', { mappe: '/etc' })).status).toBe(400);
    expect((await ny.api('POST', '/api/admin/gammel/les', { mappe: `${rot}/../` })).status).toBe(400);
    expect((await ny.api('GET', '/api/admin/gammel')).json).toMatchObject({ finnes: true, mapper: [{ navn: 'Hele mappen' }, { navn: 'upload' }], status: { tilstand: 'tom' } });
  });

  it('viser hva som finnes, og foreslår bruker etter e-post, uten å endre noe', async () => {
    const s = await les();
    expect(s).toMatchObject({ tilstand: 'klar', kilde: 'database', totalt: 6 });
    expect(s.brukere.find((u) => u.epost === 'eier@eksempel.no')).toMatchObject({ bilder: 5, album: 1, personer: 1, forslag: eier });
    expect(s.brukere.find((u) => u.id === adaGammel)).toMatchObject({ bilder: 1, forslag: null });
    expect((await ny.ctx.sql.query('SELECT 1 FROM assets')).length).toBe(1);
  });

  it('krever et valg for hver bruker', async () => {
    const g = ny.gammel.status.brukere.find((u) => u.id !== adaGammel)!.id;
    expect((await importer([{ fra: g, til: eier }])).status).toBe(400);
    expect((await importer([{ fra: g, til: null }, { fra: adaGammel, til: null }])).status).toBe(400);
    expect((await importer([{ fra: g, til: adaGammel }, { fra: adaGammel, til: null }])).status).toBe(400);
    expect((await ny.ctx.sql.query('SELECT 1 FROM assets')).length).toBe(1);
  });

  it('tar med bilder, album, personer og favoritter, og lar mappen være urørt', async () => {
    const før = treet(rot);
    const g = ny.gammel.status.brukere.find((u) => u.id !== adaGammel)!.id;
    expect((await importer([{ fra: g, til: eier }, { fra: adaGammel, til: adaNy }])).status).toBe(202);
    expect(ny.gammel.status.feil).toBeNull();
    expect(ny.gammel.status).toMatchObject({ tilstand: 'ferdig', resultat: { nye: 4, fantes: 1, mangler: 1, album: 1, personer: 1, mapper: 1 } });
    expect(ryddet).toBeGreaterThan(0);
    const s = ny.ctx.sql;
    const [tur] = await s.query('SELECT *, local_taken_at::text AS lokal FROM assets WHERE id = $1', [id.tur]);
    expect(tur).toMatchObject({ owner_id: eier, is_favorite: true, description: 'Fin tur', lokal: '1999-01-02 04:04:05', source: 'library', is_offline: false });
    expect(tur.original_path.startsWith(join(rot, 'upload'))).toBe(true);
    expect((await s.query('SELECT owner_id FROM assets WHERE id = $1', [id.adas]))[0].owner_id).toBe(adaNy);
    expect(await s.query('SELECT 1 FROM assets WHERE id = ANY($1::uuid[])', [[id.slettet, id.borte]])).toHaveLength(0);
    // Bildet som fantes: ikke doblet, men hjertet fulgte med.
    expect(await s.query(`SELECT is_favorite FROM assets WHERE original_name = 'felles.jpg'`)).toEqual([{ is_favorite: true }]);
    // Album med omslag, medlem og bilder fra begge brukerne.
    const al = await s.query(`SELECT al.id, al.cover_asset_id, (SELECT count(*)::int FROM album_assets x WHERE x.album_id = al.id) AS n, (SELECT user_id FROM album_members m WHERE m.album_id = al.id) AS medlem FROM albums al`);
    expect(al).toEqual([{ id: id.album, cover_asset_id: id.hytte, n: 4, medlem: adaNy }]);
    const [p] = await s.query('SELECT p.name, p.share_photos, f.asset_id, vector_dims(f.embedding) AS d FROM people p JOIN faces f ON f.id = p.cover_face_id AND f.person_id = p.id');
    expect(p).toEqual({ name: 'Kari', share_photos: false, asset_id: id.tur, d: 512 });
    expect(await s.query('SELECT t.name FROM asset_tags x JOIN tags t ON t.id = x.tag_id WHERE x.asset_id = $1', [id.tur])).toEqual([{ name: 'Fjell' }]);
    expect(await s.query('SELECT 1 FROM shared_links')).toHaveLength(0);
    // Miniatyr og original kan vises.
    expect((await ny.api('GET', `/api/assets/${id.tur}/thumb`)).status).toBe(200);
    expect((await ny.api('GET', `/api/assets/${id.tur}/original`)).status).toBe(200);
    expect(treet(rot)).toEqual(før);
  });

  it('holder låste mapper låst og ute av tidslinjen', async () => {
    const [a] = await ny.ctx.sql.query('SELECT fo.name, fo.require_unlock, fo.pin_hash FROM assets a JOIN folders fo ON fo.id = a.folder_id WHERE a.id = $1', [id.skjult]);
    expect(a).toEqual({ name: 'Privat', require_unlock: true, pin_hash: 'hash' });
    const { json } = await ny.api('GET', '/api/search?limit=50&q=skjult');
    expect(JSON.stringify(json)).not.toContain(id.skjult);
  });

  it('kan kjøres igjen uten dobbelt opp, og uten å angre det brukeren har endret', async () => {
    await ny.ctx.sql.query('UPDATE assets SET is_favorite = false WHERE id = $1', [id.tur]);
    const s = await les();
    await importer(s.brukere.map((u) => ({ fra: u.id, til: u.id === adaGammel ? adaNy : eier })));
    expect(ny.gammel.status.resultat).toMatchObject({ nye: 0, fantes: 5, album: 0, personer: 0, mapper: 0 });
    expect((await ny.ctx.sql.query('SELECT is_favorite FROM assets WHERE id = $1', [id.tur]))[0].is_favorite).toBe(false);
    expect(await ny.ctx.sql.query('SELECT 1 FROM faces')).toHaveLength(1);
    expect(await ny.ctx.sql.query('SELECT 1 FROM albums')).toHaveLength(1);
  });

  it('kan legge samme mappe til en annen bruker også', async () => {
    const s = await les();
    await importer(s.brukere.map((u) => ({ fra: u.id, til: u.id === adaGammel ? null : adaNy })));
    expect(ny.gammel.status.feil).toBeNull();
    expect(ny.gammel.status.resultat).toMatchObject({ nye: 4, fantes: 0, album: 1, personer: 1, mapper: 1 });
    expect(await ny.ctx.sql.query(`SELECT 1 FROM assets a JOIN folders f ON f.id = a.folder_id WHERE a.owner_id = $1 AND a.original_name = 'skjult.jpg' AND f.owner_id = $1`, [adaNy])).toHaveLength(1);
  });

  it('sletter aldri originalen når bildet slettes for godt her', async () => {
    const [{ p }] = await ny.ctx.sql.query<{ p: string }>('SELECT original_path AS p FROM assets WHERE id = $1', [id.hytte]);
    await ny.api('DELETE', '/api/assets', { ids: [id.hytte], force: true });
    const { purgeAssets } = await import('../src/routes/assets.js');
    await purgeAssets(ny.ctx, [id.hytte]);
    expect(await ny.ctx.sql.query('SELECT 1 FROM assets WHERE id = $1', [id.hytte])).toHaveLength(0);
    expect(existsSync(p)).toBe(true);
  });

  it('stopper når den gamle databasen er i bruk, men kan bruke nattkopien eller bare filene', async () => {
    funn = { db: [{ sti: join(rot, 'db'), versjon: '16', ibruk: true }], kopi: [] };
    expect(await les()).toMatchObject({ tilstand: 'feil', i_bruk: true });
    funn.kopi = [{ sti: join(rot, 'k'), dato: '2026-12-01' }];
    expect(await les()).toMatchObject({ tilstand: 'klar', kilde: 'kopi', kilde_dato: '2026-12-01' });
    const s = await les({ bare_filer: true });
    expect(s).toMatchObject({ tilstand: 'klar', kilde: 'filer' });
    expect(s.merknader.join()).toContain('låste mapper');
    expect(s.brukere.map((u) => u.bilder).sort()).toEqual([1, 5]);
    await importer(s.brukere.map((u) => ({ fra: u.id, til: u.bilder === 1 ? adaNy : null })));
    expect(await ny.ctx.sql.query('SELECT owner_id FROM libraries')).toEqual([{ owner_id: adaNy }]);
    expect((await ny.api('DELETE', '/api/admin/gammel')).status).toBe(200);
    expect(ny.gammel.status.tilstand).toBe('tom');
  });
});

it('filfinner: følger ikke lenker ut av mappen, og krever riktig størrelse', () => {
  const d = mkdtempSync(join(tmpdir(), 'finner-'));
  try {
    const u = '11111111-2222-4333-8444-555555555555';
    mkdirSync(join(d, 'gammel/up', u, '2020'), { recursive: true });
    mkdirSync(join(d, 'gammel/ekstern/tur'), { recursive: true });
    writeFileSync(join(d, 'hemmelig.jpg'), 'abcd');
    writeFileSync(join(d, 'gammel/up', u, '2020/a.jpg'), 'abcd');
    writeFileSync(join(d, 'gammel/ekstern/tur/b.jpg'), 'abcd');
    symlinkSync(join(d, 'hemmelig.jpg'), join(d, 'gammel/up', u, '2020/c.jpg'));
    const f = filfinner([join(d, 'gammel/up')], [join(d, 'gammel')]);
    expect(f(`/data/upload/${u}/2020/a.jpg`, 4)).toBe(join(d, 'gammel/up', u, '2020/a.jpg'));
    expect(f(`/data/upload/${u}/2020/a.jpg`, 5)).toBeNull();
    expect(f(`/data/upload/${u}/2020/c.jpg`, 4)).toBeNull();
    expect(f(`/data/upload/${u}/../../../hemmelig.jpg`, 4)).toBeNull();
    expect(f('/bibliotek/ekstern/tur/b.jpg', 4)).toBe(join(d, 'gammel/ekstern/tur/b.jpg'));
    expect(f(join(d, 'hemmelig.jpg'), 4)).toBeNull();
  } finally { rmSync(d, { recursive: true, force: true }); }
});
