import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

describe('deling', () => {
  let t: TestApp;
  let ola: { token: string; user: any };
  beforeAll(async () => {
    t = await makeApp({ env: { PUBLIC_URL: 'https://drive.eksempel.no' } });
    await setupAdmin(t);
    ola = await addUser(t, 'ola');
    await t.put(`/api/files/upload?path=${enc('/Prosjekt/plan.txt')}`, 'planen');
    await t.put(`/api/files/upload?path=${enc('/Prosjekt/Under/detalj.txt')}`, 'detaljer');
    await t.put(`/api/files/upload?path=${enc('/hemmelig.txt')}`, 'ikke delt');
  });
  afterAll(async () => t.stop());

  it('lenke til en mappe: bla, last ned og zip uten innlogging', async () => {
    const s = await t.api('POST', '/api/shares', { path: '/Prosjekt', kind: 'link' });
    expect(s.status).toBe(200);
    expect(s.json).toMatchObject({ kind: 'link', role: 'viewer', has_password: false, allow_upload: false });
    expect(s.json.url).toMatch(/^https:\/\/drive\.eksempel\.no\/s\/[A-Za-z0-9_-]+$/);
    const tok = s.json.token;
    const pub = await t.api('GET', `/api/public/${tok}`, undefined, '');
    expect(pub.json.share).toMatchObject({ role: 'viewer', needs_password: false, owner: { name: 'Kari Nordmann' } });
    expect(pub.json.entry).toMatchObject({ name: 'Prosjekt', path: '/' });
    expect(pub.json.entries.map((e: any) => [e.name, e.path])).toEqual([['Under', '/Under'], ['plan.txt', '/plan.txt']]);
    const sub = await t.api('GET', `/api/public/${tok}/files?path=/Under`, undefined, '');
    expect(sub.json.entries[0]).toMatchObject({ name: 'detalj.txt', path: '/Under/detalj.txt' });
    expect((await t.api('GET', `/api/public/${tok}/download?path=/plan.txt`, undefined, '')).body).toBe('planen');
    // Kan ikke gå ut av den delte mappa.
    expect((await t.api('GET', `/api/public/${tok}/download?path=${enc('/../hemmelig.txt')}`, undefined, '')).status).toBe(400);
    expect((await t.api('GET', `/api/public/${tok}/download?path=/hemmelig.txt`, undefined, '')).status).toBe(404);
    const z = await t.app.f.inject({ method: 'GET', url: `/api/public/${tok}/zip` });
    expect(z.rawPayload.subarray(0, 2).toString()).toBe('PK');
    // Ikke tillatt å laste opp.
    expect((await t.put(`/api/public/${tok}/upload?path=/ny.txt`, 'x', {}, '')).status).toBe(403);
    // Mappa vises som delt hos eieren.
    expect((await t.api('GET', '/api/files?path=/')).json.entries.find((e: any) => e.name === 'Prosjekt').shared).toBe(true);
    expect((await t.api('GET', '/api/files/info?path=/Prosjekt')).json.shares).toHaveLength(1);
    // Stopp delingen.
    await t.api('DELETE', `/api/shares/${s.json.id}`);
    expect((await t.api('GET', `/api/public/${tok}`, undefined, '')).status).toBe(404);
  });

  it('lenke med passord, utløp og opplasting', async () => {
    const s = await t.api('POST', '/api/shares', { path: '/Prosjekt', kind: 'link', password: 'åpne-meg', allow_upload: true });
    const tok = s.json.token;
    expect(s.json.has_password).toBe(true);
    const locked = await t.api('GET', `/api/public/${tok}`, undefined, '');
    expect(locked.json.share.needs_password).toBe(true);
    expect(locked.json.entries).toEqual([]);
    expect((await t.api('GET', `/api/public/${tok}/download?path=/plan.txt`, undefined, '')).status).toBe(401);
    expect((await t.api('POST', `/api/public/${tok}/access`, { password: 'feil' }, '')).status).toBe(401);
    const a = await t.api('POST', `/api/public/${tok}/access`, { password: 'åpne-meg' }, '');
    const access = a.json.access;
    expect((await t.api('GET', `/api/public/${tok}/download?path=/plan.txt&access=${access}`, undefined, '')).body).toBe('planen');
    // Opplasting: samme navn gir et ledig navn, ikke overskriving.
    const up = await t.put(`/api/public/${tok}/upload?path=/plan.txt&access=${access}`, 'fra gjest', {}, '');
    expect(up.status).toBe(200);
    expect(up.json).toMatchObject({ name: 'plan (2).txt', path: '/plan (2).txt' });
    expect((await t.api('GET', `/api/files/download?path=${enc('/Prosjekt/plan.txt')}`)).body).toBe('planen');
    // Utløpt lenke.
    await t.api('PATCH', `/api/shares/${s.json.id}`, { expires_at: Date.now() - 1000 });
    expect((await t.api('GET', `/api/public/${tok}`, undefined, '')).status).toBe(410);
  });

  it('deling med en annen bruker: lesetilgang og redigering', async () => {
    const s = await t.api('POST', '/api/shares', { path: '/Prosjekt', kind: 'user', email: 'ola@eksempel.no', role: 'viewer' });
    expect(s.json).toMatchObject({ kind: 'user', role: 'viewer', user: { username: 'ola' } });
    const mine = await t.api('GET', '/api/shared-with-me', undefined, ola.token);
    expect(mine.json.entries).toHaveLength(1);
    const folder = mine.json.entries[0];
    expect(folder).toMatchObject({ name: 'Prosjekt', role: 'viewer', owner: { username: 'kari' } });
    // Ola kan bla og laste ned med id.
    const list = await t.api('GET', `/api/files?id=${folder.id}`, undefined, ola.token);
    expect(list.json.entries.map((e: any) => e.name)).toContain('plan.txt');
    const plan = list.json.entries.find((e: any) => e.name === 'plan.txt');
    expect((await t.api('GET', `/api/files/download?id=${plan.id}`, undefined, ola.token)).body).toBe('planen');
    // Men ikke se andre filer hos Kari.
    const secret = (await t.api('GET', `/api/files/info?path=/hemmelig.txt`)).json;
    expect((await t.api('GET', `/api/files/download?id=${secret.id}`, undefined, ola.token)).status).toBe(404);
    // Og ikke laste opp med lesetilgang.
    expect((await t.put(`/api/files/upload?parent_id=${folder.id}&name=ola.txt`, 'x', {}, ola.token)).status).toBe(403);
    // Redaktør: kan laste opp i mappa (filen havner hos Kari).
    await t.api('POST', '/api/shares', { path: '/Prosjekt', kind: 'user', user_id: ola.user.id, role: 'editor' });
    const up = await t.put(`/api/files/upload?parent_id=${folder.id}&name=ola.txt`, 'fra ola', {}, ola.token);
    expect(up.status).toBe(200);
    expect(up.json.owner).toMatchObject({ username: 'kari' });
    expect((await t.api('GET', `/api/files/download?path=${enc('/Prosjekt/ola.txt')}`)).body).toBe('fra ola');
    expect((await t.api('DELETE', `/api/files?id=${up.json.id}`, undefined, ola.token)).status).toBe(200);
    // Bare eieren kan dele videre.
    expect((await t.api('POST', '/api/shares', { id: folder.id, kind: 'link' }, ola.token)).status).toBe(403);
    // Ringen i brukerlister følger Skjold-kontoen (Ola har ingen).
    expect(s.json.user.ring).toBe(false);
  });

  it('delinger fra en deaktivert bruker virker ikke (og virker igjen når brukeren aktiveres)', async () => {
    const per = await addUser(t, 'per');
    await t.put(`/api/files/upload?path=${enc('/Per/notat.txt')}`, 'pers notat', {}, per.token);
    const lenke = (await t.api('POST', '/api/shares', { path: '/Per', kind: 'link' }, per.token)).json;
    const tilOla = (await t.api('POST', '/api/shares', { path: '/Per', kind: 'user', user_id: ola.user.id }, per.token)).json;
    expect(tilOla.kind).toBe('user');
    expect((await t.api('GET', `/api/public/${lenke.token}/download?path=/notat.txt`, undefined, '')).body).toBe('pers notat');
    const delt = (await t.api('GET', '/api/shared-with-me', undefined, ola.token)).json.entries.find((e: any) => e.name === 'Per');
    expect(delt).toBeTruthy();

    // Administratoren (Kari) deaktiverer Per.
    expect((await t.api('PATCH', `/api/admin/users/${per.user.id}`, { disabled: true })).status).toBe(200);
    expect((await t.api('GET', `/api/public/${lenke.token}`, undefined, '')).status).toBe(404);
    expect((await t.api('GET', `/api/public/${lenke.token}/download?path=/notat.txt`, undefined, '')).status).toBe(404);
    expect((await t.api('GET', `/api/public/${lenke.token}/zip`, undefined, '')).status).toBe(404);
    expect((await t.put(`/api/public/${lenke.token}/upload?path=/ny.txt`, 'x', {}, '')).status).toBe(404);
    // Deling med en bruker stopper også: ikke i lista, ikke i søk, ingen tilgang med id.
    expect((await t.api('GET', '/api/shared-with-me', undefined, ola.token)).json.entries.find((e: any) => e.name === 'Per')).toBeUndefined();
    expect((await t.api('GET', '/api/search?q=notat&source=shared', undefined, ola.token)).json.entries).toEqual([]);
    expect((await t.api('GET', `/api/files?id=${delt.id}`, undefined, ola.token)).status).toBe(404);

    // Aktivert igjen: delingene virker som før (de ble ikke slettet).
    expect((await t.api('PATCH', `/api/admin/users/${per.user.id}`, { disabled: false })).status).toBe(200);
    expect((await t.api('GET', `/api/public/${lenke.token}/download?path=/notat.txt`, undefined, '')).body).toBe('pers notat');
    expect((await t.api('GET', `/api/files?id=${delt.id}`, undefined, ola.token)).status).toBe(200);
  });
});
