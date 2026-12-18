// Slettevern: sikkerhetsbufferen for bilder som slettes for godt, og delte lenker fra deaktiverte brukere.
import { existsSync, readFileSync, readdirSync, rmSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Massevakt, ryddBuffer } from '../src/slettevern.js';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

describe('slettevern i Bilder', () => {
  let t: TestApp;
  let kari = '';
  let kariId = '';
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
    kariId = (await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord' })).json.id;
    kari = (await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord' }, '')).json.token;
  });
  afterAll(async () => t.stop());

  const last = async (navn: string, seed: number, token = kari) =>
    (await t.upload(readFileSync(await makeImage(t.dir, navn, { seed })), navn, {}, token)).json.id as string;

  it('tømt papirkurv og «slett for godt» havner i bufferen; bare administratoren kan legge bildet tilbake', async () => {
    const a = await last('ferie.jpg', 901);
    const b = await last('hytta.jpg', 902);
    await t.ctx.jobs.drain();
    const orig = (await t.ctx.sql.query<{ original_path: string }>('SELECT original_path FROM assets WHERE id = $1', [a]))[0].original_path;
    // Rett til «slett for godt» uten papirkurven, og papirkurven tømt.
    expect((await t.api('DELETE', '/api/assets', { ids: [a], force: true }, kari)).status).toBe(200);
    await t.api('DELETE', `/api/assets/${b}`, undefined, kari);
    expect((await t.api('POST', '/api/trash/empty', {}, kari)).json.deleted).toBe(1);
    expect(existsSync(orig)).toBe(false);
    expect(await t.ctx.sql.query('SELECT 1 FROM assets WHERE id = ANY($1::uuid[])', [[a, b]])).toEqual([]);

    // Brukeren ser ikke bufferen.
    expect((await t.api('GET', '/api/admin/slettet', undefined, kari)).status).toBe(403);
    const liste = (await t.api('GET', '/api/admin/slettet')).json;
    expect(liste.dager).toBe(7);
    expect(liste.entries.map((e: any) => e.original_name).sort()).toEqual(['ferie.jpg', 'hytta.jpg']);
    expect(liste.entries[0]).toMatchObject({ owner_id: kariId, owner_name: 'Kari', type: 'image' });
    expect(liste.entries[0].fil).toBeUndefined();
    const ferie = liste.entries.find((e: any) => e.original_name === 'ferie.jpg');
    // Forhåndsvisning av originalen: bare for administratoren.
    expect((await t.api('GET', `/api/admin/slettet/${ferie.id}/fil`, undefined, kari)).status).toBe(403);
    const fil = await t.api('GET', `/api/admin/slettet/${ferie.id}/fil`);
    expect(fil.status).toBe(200);
    expect(fil.headers['content-type']).toBe('image/jpeg');
    expect((await t.api('GET', '/api/admin/slettet/..%2Fx/fil')).status).toBe(400);
    expect((await t.api('POST', `/api/admin/slettet/${ferie.id}/gjenopprett`, {}, kari)).status).toBe(403);

    const g = await t.api('POST', `/api/admin/slettet/${ferie.id}/gjenopprett`, {});
    expect(g.status).toBe(200);
    await t.ctx.jobs.drain();
    const ny = (await t.api('GET', `/api/assets/${g.json.id}`, undefined, kari)).json;
    expect(ny.original_name).toBe('ferie.jpg');
    expect((await t.api('GET', '/api/admin/slettet')).json.entries).toHaveLength(1);
    expect((await t.api('POST', `/api/admin/slettet/${ferie.id}/gjenopprett`, {})).status).toBe(404);
    expect((await t.api('POST', '/api/admin/slettet/..%2Fx/gjenopprett', {})).status).toBe(400);
  });

  it('bufferen ryddes etter SLETTET_DAGER, og automatisk tømming går ikke via den', async () => {
    const dir = join(t.ctx.storage.root, '.slettet');
    expect(readdirSync(dir).length).toBeGreaterThan(0);
    await ryddBuffer(t.ctx, 7, Date.now() + 6 * 86400_000);
    expect(readdirSync(dir).length).toBeGreaterThan(0);
    await ryddBuffer(t.ctx, 7, Date.now() + 8 * 86400_000);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('beholder originalen og raden hvis metadata i bufferen ikke kan skrives', async () => {
    const id = await last('behold.jpg', 990);
    await t.ctx.jobs.drain();
    const sti = (await t.ctx.sql.query('SELECT original_path FROM assets WHERE id = $1', [id]))[0].original_path;
    const innhold = readFileSync(sti);
    const sperre = join(t.ctx.storage.root, '.slettet', `${id}.json`);
    writeFileSync(sperre, 'behold', { flag: 'wx' });
    try {
      expect((await t.api('DELETE', '/api/assets', { ids: [id], force: true }, kari)).status).toBe(503);
      expect(readFileSync(sti)).toEqual(innhold);
      expect(readFileSync(sperre, 'utf8')).toBe('behold');
      expect(await t.ctx.sql.query('SELECT id FROM assets WHERE id = $1', [id])).toEqual([{ id }]);
    } finally {
      rmSync(sperre);
    }
  });

  it('bekrefter bare lesbare, uendrede originaler utenfor papirkurven', async () => {
    const data = readFileSync(await makeImage(t.dir, 'kontroll.jpg', { seed: 814 }));
    expect((await t.upload(data, 'kontroll.jpg', { checksum: '0'.repeat(40) })).status).toBe(422);
    const id = (await t.upload(data, 'kontroll.jpg')).json.id;
    await t.ctx.jobs.drain();
    const [rad] = await t.ctx.sql.query('SELECT original_path, checksum FROM assets WHERE id = $1', [id]);
    const sjekk = async () => (await t.api('POST', '/api/assets/check', { checksums: [rad.checksum], verify: true })).json;
    const sperret = { verified: [], blocked: [rad.checksum] };
    expect(await sjekk()).toEqual({ verified: [rad.checksum], blocked: [] });
    await t.ctx.sql.query('UPDATE assets SET is_offline = true WHERE id = $1', [id]);
    expect(await sjekk()).toEqual(sperret);
    await t.ctx.sql.query('UPDATE assets SET is_offline = false, is_trashed = true WHERE id = $1', [id]);
    expect(await sjekk()).toEqual(sperret);
    await t.ctx.sql.query('UPDATE assets SET is_trashed = false WHERE id = $1', [id]);
    renameSync(rad.original_path, rad.original_path + '.flyttet');
    try {
      expect(await sjekk()).toEqual(sperret);
      writeFileSync(rad.original_path, 'annet innhold');
      expect(await sjekk()).toEqual(sperret);
    } finally {
      renameSync(rad.original_path + '.flyttet', rad.original_path);
    }
    await t.ctx.jobs.drain();
  });

  it('delte lenker og skjermsparere fra en deaktivert bruker virker ikke', async () => {
    const id = await last('deles.jpg', 903);
    await t.ctx.jobs.drain();
    const lenke = (await t.api('POST', '/api/shared-links', { asset_ids: [id] }, kari)).json;
    const skjerm = (await t.api('POST', '/api/skjermsparere', { name: 'Stua' }, kari)).json;
    const hent = (url: string) => t.f.inject({ method: 'GET', url });
    expect((await hent(`/api/shared/${lenke.key}`)).statusCode).toBe(200);
    expect((await hent(`/api/shared/${lenke.key}/assets/${id}/thumb`)).statusCode).toBe(200);
    expect((await hent(skjerm.api)).statusCode).toBe(200);

    expect((await t.api('PATCH', `/api/admin/users/${kariId}`, { is_disabled: true })).status).toBe(200);
    expect((await hent(`/api/shared/${lenke.key}`)).statusCode).toBe(404);
    expect((await hent(`/api/shared/${lenke.key}/assets/${id}/thumb`)).statusCode).toBe(404);
    expect((await hent(`/api/shared/${lenke.key}/assets/${id}/original`)).statusCode).toBe(404);
    expect((await hent(skjerm.api)).statusCode).toBe(401);

    // Aktivert igjen: virker som før.
    expect((await t.api('PATCH', `/api/admin/users/${kariId}`, { is_disabled: false })).status).toBe(200);
    expect((await hent(`/api/shared/${lenke.key}`)).statusCode).toBe(200);
  });
});

describe('slettevern av (SLETTET_DAGER=0)', () => {
  it('sletter originalen med en gang, som før', async () => {
    const t = await makeApp({ env: { SLETTET_DAGER: '0' } });
    await setupAdmin(t);
    const id = (await t.upload(readFileSync(await makeImage(t.dir, 'x.jpg', { seed: 904 })), 'x.jpg')).json.id;
    const orig = (await t.ctx.sql.query<{ original_path: string }>('SELECT original_path FROM assets WHERE id = $1', [id]))[0].original_path;
    await t.api('DELETE', '/api/assets', { ids: [id], force: true });
    expect(existsSync(orig)).toBe(false);
    expect((await t.api('GET', '/api/admin/slettet')).json.entries).toEqual([]);
    await t.stop();
  });
});

describe('massevakt', () => {
  it('teller per bruker i et glidende vindu og varsler én gang per vindu', () => {
    const varsler: [string, number, string][] = [];
    const v = new Massevakt({ grense: 5, vinduMs: 60_000, varsle: (o, n, h) => varsler.push([o, n, h]) });
    v.tell('a', 3, 'lagt i papirkurven', 0);
    v.tell('b', 3, 'lagt i papirkurven', 1000);
    expect(varsler).toEqual([]);
    v.tell('a', 2, 'slettet for godt', 2000);
    expect(varsler).toEqual([['a', 5, 'slettet for godt']]);
    v.tell('a', 10, 'slettet for godt', 3000);
    expect(varsler).toHaveLength(1);
    // Utenfor vinduet teller det på nytt.
    v.tell('a', 2, 'lagt i papirkurven', 120_000);
    expect(varsler).toHaveLength(1);
    v.tell('a', 5, 'lagt i papirkurven', 130_000);
    expect(varsler).toHaveLength(2);
  });

  it('mange slettinger gir kritisk varsel og vises i Administrasjon', async () => {
    const t = await makeApp({ env: { MASSE_GRENSE: '3', MASSE_MINUTTER: '10' } });
    await setupAdmin(t);
    const sendt: any[] = [];
    t.cloud.puls.varsel = async (v: any) => { sendt.push(v); return true; };
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await t.upload(readFileSync(await makeImage(t.dir, `m${i}.jpg`, { seed: 910 + i })), `m${i}.jpg`)).json.id);
    await t.api('DELETE', '/api/assets', { ids: ids.slice(0, 2) });
    expect(sendt).toEqual([]);
    await t.api('DELETE', `/api/assets/${ids[2]}`);
    for (let i = 0; i < 50 && !sendt.length; i++) await new Promise((r) => setTimeout(r, 20));
    expect(sendt[0]).toMatchObject({ nivå: 'kritisk', til: 'konto', tittel: 'Mange bilder slettet på kort tid i Skjold Bilder' });
    expect(sendt[0].tekst).toMatch(/^3 bilder er lagt i papirkurven for Admin/);
    const liste = (await t.api('GET', '/api/admin/slettet')).json;
    expect(liste.massevakt[0]).toMatchObject({ antall: 3, hva: 'lagt i papirkurven', owner_name: 'Admin' });
    await t.stop();
  });
});
