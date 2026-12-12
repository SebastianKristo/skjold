import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Massevakt } from '../src/slettevern.js';
import type { StoreHendelse } from '../src/store.js';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

describe('massevakt', () => {
  it('sier fra én gang per vindu når grensen passeres', () => {
    const varsler: [string, number, string][] = [];
    const v = new Massevakt({ grense: 5, vinduMs: 60_000, varsle: (o, n, h) => varsler.push([o, n, h]) });
    v.tell('a', 4, 'slettet', 1000);
    expect(varsler).toEqual([]);
    v.tell('b', 4, 'slettet', 1000);
    v.tell('a', 1, 'overskrevet', 2000);
    expect(varsler).toEqual([['a', 5, 'overskrevet']]);
    v.tell('a', 10, 'slettet', 3000);
    expect(varsler).toHaveLength(1);
    // Nytt vindu: nytt varsel.
    v.tell('a', 5, 'slettet', 100_000);
    expect(varsler).toHaveLength(2);
    // 0 slår den av.
    const av = new Massevakt({ grense: 0, vinduMs: 60_000, varsle: () => varsler.push(['x', 0, '']) });
    av.tell('a', 1000, 'slettet');
    expect(varsler).toHaveLength(2);
  });
});

describe('slettevern', () => {
  let t: TestApp;
  let ola: { token: string; user: any };
  const hendelser: StoreHendelse[] = [];
  beforeAll(async () => {
    t = await makeApp({ env: { MASSE_GRENSE: '8', VERSIONS_KEEP: '2' } });
    await setupAdmin(t);
    ola = await addUser(t, 'ola');
    t.app.ctx.store.events.on('hendelse', (h: StoreHendelse) => hendelser.push(h));
  });
  afterAll(async () => t.stop());

  it('tømt papirkurv havner i sikkerhetsbufferen, og administratoren kan legge den tilbake', async () => {
    await t.put(`/api/files/upload?path=${enc('/Bilder/ferie.jpg')}`, 'første', {}, ola.token);
    await t.put(`/api/files/upload?path=${enc('/Bilder/ferie.jpg')}`, 'andre', {}, ola.token);
    await t.put(`/api/files/upload?path=${enc('/Bilder/Under/hytta.jpg')}`, 'hytta', {}, ola.token);
    expect((await t.api('DELETE', `/api/files?path=${enc('/Bilder')}`, undefined, ola.token)).status).toBe(200);
    expect((await t.api('DELETE', '/api/trash', undefined, ola.token)).json.deleted).toBe(1);
    expect((await t.api('GET', '/api/trash', undefined, ola.token)).json.entries).toEqual([]);
    expect((await t.api('GET', '/api/usage', undefined, ola.token)).json.used_bytes).toBe(0);

    // Brukeren (eller en tyv med økten) ser ikke bufferen.
    expect((await t.api('GET', '/api/admin/slettet', undefined, ola.token)).status).toBe(403);
    const liste = (await t.api('GET', '/api/admin/slettet')).json;
    expect(liste.dager).toBe(7);
    expect(liste.entries).toHaveLength(1);
    const b = liste.entries[0];
    expect(b).toMatchObject({ name: 'Bilder', path: '/Bilder', type: 'folder', owner: { username: 'ola' } });
    expect(b.size).toBe('andre'.length + 'hytta'.length);
    expect(b.slettes_at - b.purged_at).toBe(7 * 86400_000);
    expect((await t.api('POST', `/api/admin/slettet/${b.id}/gjenopprett`, undefined, ola.token)).status).toBe(403);

    const g = await t.api('POST', `/api/admin/slettet/${b.id}/gjenopprett`);
    expect(g.status).toBe(200);
    expect((await t.api('GET', '/api/admin/slettet')).json.entries).toEqual([]);
    const trash = (await t.api('GET', '/api/trash', undefined, ola.token)).json.entries;
    expect(trash.map((e: any) => e.name)).toEqual(['Bilder']);
    // Får en ny frist i papirkurven.
    expect(trash[0].trashed_at).toBeGreaterThan(Date.now() - 60_000);
    await t.api('POST', '/api/trash/restore', { ids: [trash[0].id] }, ola.token);
    expect((await t.api('GET', `/api/files/download?path=${enc('/Bilder/ferie.jpg')}`, undefined, ola.token)).body).toBe('andre');
    expect((await t.api('GET', `/api/files/download?path=${enc('/Bilder/Under/hytta.jpg')}`, undefined, ola.token)).body).toBe('hytta');
    // Versjonene er med tilbake.
    const v = (await t.api('GET', `/api/files/versions?path=${enc('/Bilder/ferie.jpg')}`, undefined, ola.token)).json.versions;
    expect(v).toHaveLength(1);
    expect((await t.api('GET', `/api/files/versions/${v[0].id}/download`, undefined, ola.token)).body).toBe('første');
    // Ukjent eller ugyldig id.
    expect((await t.api('POST', '/api/admin/slettet/finnes-ikke/gjenopprett')).status).toBe(404);
    expect((await t.api('POST', `/api/admin/slettet/${enc('../x')}/gjenopprett`)).status).toBe(400);
  });

  it('bufferen ryddes etter SLETTET_DAGER', async () => {
    await t.put(`/api/files/upload?path=${enc('/gammel.txt')}`, 'gammel', {}, ola.token);
    await t.api('DELETE', `/api/files?path=${enc('/gammel.txt')}`, undefined, ola.token);
    await t.api('DELETE', '/api/trash', undefined, ola.token);
    const dir = join(t.app.ctx.config.filesDir, '.skjold', 'slettet');
    expect(readdirSync(dir)).toHaveLength(1);
    await t.app.ctx.store.ryddBuffer(Date.now() + 6 * 86400_000);
    expect(readdirSync(dir)).toHaveLength(1);
    await t.app.ctx.store.ryddBuffer(Date.now() + 8 * 86400_000);
    expect(readdirSync(dir)).toHaveLength(0);
  });

  it('mange slettinger på kort tid gir et varsel', async () => {
    const per = await addUser(t, 'per');
    hendelser.length = 0;
    for (let i = 0; i < 9; i++) await t.put(`/api/files/upload?path=${enc(`/Masse/f${i}.txt`)}`, `innhold ${i}`, {}, per.token);
    expect(hendelser.filter((h) => h.type === 'masse')).toEqual([]);
    // Overskrivinger teller også (som når et løsepengevirus krypterer gjennom synken).
    for (let i = 0; i < 9; i++) await t.put(`/api/files/upload?path=${enc(`/Masse/f${i}.txt`)}`, `kryptert ${i}`, {}, per.token);
    const masse = hendelser.filter((h) => h.type === 'masse');
    expect(masse).toHaveLength(1);
    expect(masse[0]).toMatchObject({ type: 'masse', ownerId: per.user.id, antall: 8, hva: 'overskrevet' });
    // Sletting av mange filer på én gang (en mappe) teller hver fil, men gir ikke nytt varsel i samme vindu.
    await t.api('DELETE', `/api/files?path=${enc('/Masse')}`, undefined, per.token);
    expect(hendelser.filter((h) => h.type === 'masse')).toHaveLength(1);
  });

  it('den eldste versjonen fra den siste uka beholdes selv om grensen på antall er nådd', async () => {
    await t.put(`/api/files/upload?path=${enc('/rapport.docx')}`, 'originalen', {}, ola.token);
    for (let i = 1; i <= 5; i++) await t.put(`/api/files/upload?path=${enc('/rapport.docx')}`, `kryptert ${i}`, {}, ola.token);
    const v = (await t.api('GET', `/api/files/versions?path=${enc('/rapport.docx')}`, undefined, ola.token)).json.versions;
    // VERSIONS_KEEP=2 pluss den vernede.
    expect(v).toHaveLength(3);
    expect((await t.api('GET', `/api/files/versions/${v[2].id}/download`, undefined, ola.token)).body).toBe('originalen');
    expect((await t.api('GET', `/api/files/versions/${v[0].id}/download`, undefined, ola.token)).body).toBe('kryptert 4');
  });
});

describe('slettevern av (SLETTET_DAGER=0)', () => {
  it('sletter for godt med en gang, som før', async () => {
    const t = await makeApp({ env: { SLETTET_DAGER: '0' } });
    await setupAdmin(t);
    await t.put(`/api/files/upload?path=${enc('/borte.txt')}`, 'x');
    await t.api('DELETE', `/api/files?path=${enc('/borte.txt')}`);
    await t.api('DELETE', '/api/trash');
    expect((await t.api('GET', '/api/admin/slettet')).json.entries).toEqual([]);
    expect(existsSync(join(t.app.ctx.config.filesDir, '.skjold', 'slettet')) && readdirSync(join(t.app.ctx.config.filesDir, '.skjold', 'slettet')).length).toBeFalsy();
    await t.stop();
  });
});
