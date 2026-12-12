import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');

describe('store filer i biter', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  it('laster opp i biter, fortsetter etter brudd og sjekker sha256', async () => {
    const data = randomBytes(10_000);
    const s = await t.api('POST', '/api/uploads', { path: '/Video/stor.mov', size: data.length, mtime: 1700000000000 });
    expect(s.json).toMatchObject({ chunk_size: 4096, offset: 0 });
    const id = s.json.id;
    expect((await t.put(`/api/uploads/${id}?offset=0`, data.subarray(0, 4096))).json).toMatchObject({ offset: 4096 });
    // Feil offset: 409 med riktig offset.
    const wrong = await t.put(`/api/uploads/${id}?offset=0`, data.subarray(0, 4096));
    expect(wrong.status).toBe(409);
    expect(wrong.json.offset).toBe(4096);
    // «Brudd»: klienten spør hvor langt den kom.
    expect((await t.api('GET', `/api/uploads/${id}`)).json).toMatchObject({ offset: 4096, size: 10_000 });
    // Ikke ferdig ennå.
    expect((await t.api('POST', `/api/uploads/${id}/finish`, {})).status).toBe(409);
    await t.put(`/api/uploads/${id}?offset=4096`, data.subarray(4096, 8192));
    // For mye data: 400.
    expect((await t.put(`/api/uploads/${id}?offset=8192`, Buffer.concat([data.subarray(8192), Buffer.from('ekstra')]))).status).toBe(400);
    const now = (await t.api('GET', `/api/uploads/${id}`)).json.offset;
    await t.put(`/api/uploads/${id}?offset=${now}`, data.subarray(now));
    const done = await t.api('POST', `/api/uploads/${id}/finish`, { sha256: sha(data) });
    expect(done.status).toBe(200);
    expect(done.json).toMatchObject({ path: '/Video/stor.mov', size: 10_000, etag: sha(data), mime: 'video/quicktime', mtime: 1700000000000 });
    expect(readFileSync(join(t.dir, 'filer', 'kari', 'Video', 'stor.mov')).equals(data)).toBe(true);
    // Opplastingen er borte etterpå.
    expect((await t.api('GET', `/api/uploads/${id}`)).status).toBe(404);
  });

  it('feil kontrollsum avviser filen', async () => {
    const s = await t.api('POST', '/api/uploads', { path: '/feil.bin', size: 3 });
    await t.put(`/api/uploads/${s.json.id}?offset=0`, 'abc');
    const r = await t.api('POST', `/api/uploads/${s.json.id}/finish`, { sha256: sha('xyz') });
    expect(r.status).toBe(400);
    expect((await t.api('GET', `/api/files/info?path=/feil.bin`)).status).toBe(404);
  });
});

describe('endringer (synk)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  it('cursor=0 gir hele treet, så bare det som er endret', async () => {
    await t.put(`/api/files/upload?path=${enc('/A/en.txt')}`, '1');
    await t.put(`/api/files/upload?path=${enc('/A/to.txt')}`, '2');
    const full = await t.api('GET', '/api/changes?cursor=0');
    expect(full.json.more).toBe(false);
    expect(full.json.changes.map((c: any) => [c.op, c.path])).toEqual([['upsert', '/A'], ['upsert', '/A/en.txt'], ['upsert', '/A/to.txt']]);
    expect(full.json.changes[1].entry).toMatchObject({ name: 'en.txt', size: 1 });
    const c0 = full.json.cursor;
    expect(c0).toBeGreaterThan(0);
    expect((await t.api('GET', `/api/changes?cursor=${c0}`)).json).toMatchObject({ cursor: c0, changes: [], more: false });

    await t.api('POST', '/api/files/move', { from: '/A', to: '/B' });
    await t.api('DELETE', `/api/files?path=${enc('/B/to.txt')}`);
    await t.put(`/api/files/upload?path=${enc('/B/en.txt')}`, 'ny');
    const d = await t.api('GET', `/api/changes?cursor=${c0}`);
    expect(d.json.changes.map((c: any) => [c.op, c.path, c.from_path])).toEqual([
      ['move', '/B', '/A'],
      ['delete', '/B/to.txt', null],
      ['upsert', '/B/en.txt', null],
    ]);
    // file_id er med på hver linje, også for delete (Finder-utvidelsen på Mac trenger id-en).
    const to = full.json.changes.find((c: any) => c.path === '/A/to.txt');
    expect(to.file_id).toBe(to.entry.id);
    expect(d.json.changes[1].file_id).toBe(to.entry.id);
    expect(d.json.changes[0].file_id).toBe(full.json.changes[0].entry.id);
    expect(d.json.changes[2].entry.etag).toBe(sha('ny'));
    // Sidevis med limit.
    const p1 = await t.api('GET', `/api/changes?cursor=${c0}&limit=2`);
    expect(p1.json.more).toBe(true);
    expect(p1.json.changes).toHaveLength(2);
    const p2 = await t.api('GET', `/api/changes?cursor=${p1.json.cursor}&limit=2`);
    expect(p2.json.changes).toHaveLength(1);
    // Ukjent (for høy) cursor: start på nytt.
    expect((await t.api('GET', '/api/changes?cursor=999999')).json.reset).toBe(true);
  });

  it('long-poll svarer når noe endres, og etter tidsgrensen ellers', async () => {
    const c = (await t.api('GET', '/api/changes?cursor=0')).json.cursor;
    const start = Date.now();
    const wait = t.api('GET', `/api/changes/wait?cursor=${c}`);
    await new Promise((r) => setTimeout(r, 150));
    await t.put('/api/files/upload?path=/ny.txt', 'x');
    const r = await wait;
    expect(r.json.changed).toBe(true);
    expect(r.json.cursor).toBeGreaterThan(c);
    expect(Date.now() - start).toBeLessThan(2500);
    // Allerede bak: svarer med en gang.
    expect((await t.api('GET', `/api/changes/wait?cursor=${c}`)).json.changed).toBe(true);
    // Ingenting skjer: svarer etter timeout.
    const t0 = Date.now();
    const idle = await t.api('GET', `/api/changes/wait?cursor=${r.json.cursor}&timeout=1`);
    expect(idle.json).toMatchObject({ changed: false, cursor: r.json.cursor });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(900);
  });
});
