// Slettevern: sikkerhetsbufferen for bilder som slettes for godt, og delte lenker fra deaktiverte brukere.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ryddBuffer } from '../src/slettevern.js';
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
