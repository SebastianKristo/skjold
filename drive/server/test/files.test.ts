import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');

describe('filer', () => {
  let t: TestApp;
  const disk = (p: string) => join(t.dir, 'filer', 'kari', ...p.split('/').filter(Boolean));
  beforeAll(async () => {
    t = await makeApp({ env: { VERSIONS_KEEP: '3' } });
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  it('laster opp, lister og laster ned (med Range og ETag)', async () => {
    const up = await t.put(`/api/files/upload?path=${enc('/Dokumenter/rapport.txt')}&mtime=1700000000000`, 'hei verden');
    expect(up.status).toBe(200);
    expect(up.json).toMatchObject({ name: 'rapport.txt', path: '/Dokumenter/rapport.txt', type: 'file', size: 10, mime: 'text/plain', mtime: 1700000000000, etag: sha('hei verden'), starred: false, shared: false, has_thumb: true });
    // Filen ligger som en vanlig fil på disken, med samme navn og mappe.
    expect(readFileSync(disk('/Dokumenter/rapport.txt'), 'utf8')).toBe('hei verden');

    const root = await t.api('GET', '/api/files?path=/');
    expect(root.json.folder).toMatchObject({ id: 'root', path: '/', type: 'folder' });
    expect(root.json.entries.map((e: any) => e.name)).toEqual(['Dokumenter']);
    const docs = await t.api('GET', `/api/files?path=${enc('/Dokumenter')}`);
    expect(docs.json.entries).toHaveLength(1);
    const byId = await t.api('GET', `/api/files?id=${docs.json.folder.id}`);
    expect(byId.json.entries[0].id).toBe(up.json.id);

    const dl = await t.api('GET', `/api/files/download?path=${enc('/Dokumenter/rapport.txt')}`);
    expect(dl.body).toBe('hei verden');
    expect(dl.headers.etag).toBe(`"${sha('hei verden')}"`);
    expect(dl.headers['content-disposition']).toContain('attachment');
    const part = await t.api('GET', `/api/files/download?id=${up.json.id}`, undefined, undefined, { range: 'bytes=4-9' });
    expect(part.status).toBe(206);
    expect(part.body).toBe('verden');
    const inline = await t.api('GET', `/api/files/download?id=${up.json.id}&inline=1`);
    expect(inline.headers['content-disposition']).toContain('inline');
    const notMod = await t.api('GET', `/api/files/download?id=${up.json.id}`, undefined, undefined, { 'if-none-match': `"${sha('hei verden')}"` });
    expect(notMod.status).toBe(304);
    // Uten innlogging: nei.
    expect((await t.api('GET', '/api/files?path=/', undefined, '')).status).toBe(401);
    // Ingen «..».
    expect((await t.api('GET', `/api/files?path=${enc('/../../etc')}`)).status).toBe(400);
  });

  it('ny versjon ved overskriving, If-Match gir 412 eller konfliktkopi', async () => {
    const p = enc('/Dokumenter/rapport.txt');
    const v1 = (await t.api('GET', `/api/files/info?path=${p}`)).json;
    const v2 = await t.put(`/api/files/upload?path=${p}`, 'versjon to', { 'if-match': `"${v1.etag}"` });
    expect(v2.status).toBe(200);
    expect(v2.json.id).toBe(v1.id);
    expect(v2.json.etag).toBe(sha('versjon to'));
    // Gammel etag: konflikt.
    const stale = await t.put(`/api/files/upload?path=${p}`, 'fra mobilen', { 'if-match': `"${v1.etag}"` });
    expect(stale.status).toBe(412);
    expect(stale.json.entry.etag).toBe(sha('versjon to'));
    // Med conflict=rename lagres en kopi ved siden av.
    const copy = await t.put(`/api/files/upload?path=${p}&conflict=rename`, 'fra mobilen', { 'if-match': v1.etag, 'x-device-name': 'iPhone' });
    expect(copy.status).toBe(200);
    expect(copy.json.name).toMatch(/^rapport \(konflikt fra iPhone \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\)\.txt$/);
    expect(readFileSync(disk('/Dokumenter/rapport.txt'), 'utf8')).toBe('versjon to');
    // If-None-Match: * stopper overskriving.
    expect((await t.put(`/api/files/upload?path=${p}`, 'x', { 'if-none-match': '*' })).status).toBe(412);

    const vs = await t.api('GET', `/api/files/versions?path=${p}`);
    expect(vs.json.versions).toHaveLength(1);
    expect(vs.json.versions[0]).toMatchObject({ size: 10 });
    const old = await t.api('GET', `/api/files/versions/${vs.json.versions[0].id}/download`);
    expect(old.body).toBe('hei verden');
    expect(old.headers['content-disposition']).toContain('rapport (');
    const back = await t.api('POST', `/api/files/versions/${vs.json.versions[0].id}/restore`);
    expect(back.json.etag).toBe(sha('hei verden'));
    expect(readFileSync(disk('/Dokumenter/rapport.txt'), 'utf8')).toBe('hei verden');
    // Det som var gjeldende, er nå selv en versjon.
    expect((await t.api('GET', `/api/files/versions?path=${p}`)).json.versions).toHaveLength(2);
    expect((await t.api('GET', `/api/files/info?path=${p}`)).json.versions).toBe(2);

    // Høyst VERSIONS_KEEP (3) versjoner, pluss den eldste fra den siste uka (vern mot løsepengevirus, slettevern.ts).
    for (let i = 0; i < 5; i++) await t.put(`/api/files/upload?path=${p}`, `runde ${i}`);
    const alle = (await t.api('GET', `/api/files/versions?path=${p}`)).json.versions;
    expect(alle).toHaveLength(4);
    expect((await t.api('GET', `/api/files/versions/${alle[3].id}/download`)).body).toBe('hei verden');
  });

  it('mapper, flytt, gi nytt navn og kopier', async () => {
    const mk = await t.api('POST', '/api/files/folder', { path: '/Bilder/Sommer' });
    expect(mk.json).toMatchObject({ name: 'Sommer', path: '/Bilder/Sommer', type: 'folder' });
    expect((await t.api('POST', '/api/files/folder', { path: '/Bilder/Sommer' })).status).toBe(409);
    await t.put(`/api/files/upload?path=${enc('/Bilder/Sommer/strand.txt')}`, 'sand');
    const mv = await t.api('POST', '/api/files/move', { from: '/Bilder/Sommer', to: '/Arkiv/Sommer 2026' });
    expect(mv.json).toMatchObject({ path: '/Arkiv/Sommer 2026', id: mk.json.id });
    expect(existsSync(disk('/Arkiv/Sommer 2026/strand.txt'))).toBe(true);
    const inside = await t.api('GET', `/api/files?path=${enc('/Arkiv/Sommer 2026')}`);
    expect(inside.json.entries[0].path).toBe('/Arkiv/Sommer 2026/strand.txt');
    // Inn i seg selv: nei.
    expect((await t.api('POST', '/api/files/move', { from: '/Arkiv', to: '/Arkiv/Sommer 2026/Arkiv' })).status).toBe(400);
    // Navnet finnes: 409.
    await t.put(`/api/files/upload?path=${enc('/Arkiv/annen.txt')}`, 'a');
    expect((await t.api('POST', '/api/files/move', { from: '/Arkiv/annen.txt', to: '/Arkiv/Sommer 2026/strand.txt' })).status).toBe(409);
    const rn = await t.api('POST', '/api/files/rename', { path: '/Arkiv/annen.txt', name: 'tredje.txt' });
    expect(rn.json.path).toBe('/Arkiv/tredje.txt');
    // Flytt med parent_id.
    const arkiv = (await t.api('GET', `/api/files/info?path=/Arkiv`)).json;
    const mv2 = await t.api('POST', '/api/files/move', { id: rn.json.id, parent_id: 'root' });
    expect(mv2.json.path).toBe('/tredje.txt');
    await t.api('POST', '/api/files/move', { id: rn.json.id, parent_id: arkiv.id });

    const cp = await t.api('POST', '/api/files/copy', { from: '/Arkiv/Sommer 2026', to: '/Kopi' });
    expect(cp.json).toMatchObject({ path: '/Kopi', type: 'folder' });
    expect(readFileSync(disk('/Kopi/strand.txt'), 'utf8')).toBe('sand');
    const kopi = await t.api('GET', '/api/files?path=/Kopi');
    expect(kopi.json.entries[0]).toMatchObject({ name: 'strand.txt', etag: sha('sand') });
  });

  it('papirkurv: slett, gjenopprett (også når navnet er tatt) og tøm', async () => {
    const f = (await t.api('GET', '/api/files/info?path=/Kopi')).json;
    expect((await t.api('DELETE', '/api/files?path=/Kopi')).json).toMatchObject({ ok: true });
    expect(existsSync(disk('/Kopi'))).toBe(false);
    expect(existsSync(join(t.dir, 'filer', '.skjold', 'papirkurv', 'kari', f.id, 'strand.txt'))).toBe(true);
    const trash = await t.api('GET', '/api/trash');
    expect(trash.json.entries.map((e: any) => e.name)).toEqual(['Kopi']);
    expect(trash.json.entries[0].trashed_at).toBeGreaterThan(0);
    // Ny mappe med samme navn, så gjenopprett: får et ledig navn.
    await t.api('POST', '/api/files/folder', { path: '/Kopi' });
    const r = await t.api('POST', '/api/trash/restore', { ids: [f.id] });
    expect(r.json.entries[0].path).toBe('/Kopi (gjenopprettet)');
    expect(readFileSync(disk('/Kopi (gjenopprettet)/strand.txt'), 'utf8')).toBe('sand');
    expect((await t.api('GET', `/api/files?path=${enc('/Kopi (gjenopprettet)')}`)).json.entries).toHaveLength(1);
    // Slett og tøm for godt.
    await t.api('DELETE', `/api/files?path=${enc('/Kopi (gjenopprettet)')}`);
    await t.api('DELETE', '/api/files?path=/Kopi');
    expect((await t.api('GET', '/api/trash')).json.entries).toHaveLength(2);
    const purge = await t.api('DELETE', '/api/trash', { ids: [f.id] });
    expect(purge.json.deleted).toBe(1);
    expect(existsSync(join(t.dir, 'filer', '.skjold', 'papirkurv', 'kari', f.id))).toBe(false);
    expect((await t.api('DELETE', '/api/trash')).json.deleted).toBe(1);
    expect((await t.api('GET', '/api/trash')).json.entries).toHaveLength(0);
  });

  it('stjerne, søk, nylige, bruk og zip', async () => {
    const s = await t.api('POST', '/api/files/star', { path: '/Dokumenter/rapport.txt', starred: true });
    expect(s.json.starred).toBe(true);
    expect((await t.api('GET', '/api/starred')).json.entries.map((e: any) => e.name)).toEqual(['rapport.txt']);
    const q = await t.api('GET', '/api/search?q=RAPP');
    expect(q.json.entries.some((e: any) => e.name === 'rapport.txt')).toBe(true);
    expect((await t.api('GET', '/api/search?q=strand&type=document')).json.entries).toHaveLength(1);
    expect((await t.api('GET', '/api/search?q=strand&type=image')).json.entries).toHaveLength(0);
    const recent = await t.api('GET', '/api/recent');
    expect(recent.json.entries.length).toBeGreaterThan(0);
    expect(recent.json.entries.every((e: any) => e.type === 'file')).toBe(true);
    const u = await t.api('GET', '/api/usage');
    expect(u.json.used_bytes).toBeGreaterThan(0);
    expect(u.json.by_type.document).toBeGreaterThan(0);
    const z = await t.app.f.inject({ method: 'GET', url: '/api/files/zip?path=/Arkiv', headers: { authorization: `Bearer ${t.token}` } });
    expect(z.statusCode).toBe(200);
    expect(z.headers['content-type']).toBe('application/zip');
    expect(z.rawPayload.subarray(0, 2).toString()).toBe('PK');
    expect(z.rawPayload.includes(Buffer.from('Sommer 2026/strand.txt'))).toBe(true);
  });

  it('miniatyrer av bilder (og 404 for typer uten miniatyr)', async () => {
    const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#f0c46a' } }).png().toBuffer();
    const up = await t.put(`/api/files/upload?path=${enc('/Bilder/gull.png')}`, png);
    expect(up.json).toMatchObject({ mime: 'image/png', has_thumb: true });
    const th = await t.app.f.inject({ method: 'GET', url: `/api/thumb?id=${up.json.id}&size=256`, headers: { authorization: `Bearer ${t.token}` } });
    expect(th.statusCode).toBe(200);
    expect(th.headers['content-type']).toBe('image/webp');
    const meta = await sharp(th.rawPayload).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(256);
    // Tekst har fått miniatyr (første side, se miniatyrer.test.ts); JSON har det ikke.
    await t.put(`/api/files/upload?path=${enc('/Dokumenter/data.json')}`, '{"a":1}');
    expect((await t.api('GET', `/api/thumb?path=${enc('/Dokumenter/data.json')}`)).status).toBe(404);
  });

  it('kvote: 507 når det ikke er plass', async () => {
    const { token } = await addUser(t, 'liten');
    const id = t.app.ctx.db.get<{ id: string }>('SELECT id FROM users WHERE username = ?', 'liten')!.id;
    await t.api('PATCH', '/api/admin/users', { id, quota_bytes: 5 });
    expect((await t.put('/api/files/upload?path=/a.txt', '123', {}, token)).status).toBe(200);
    expect((await t.put('/api/files/upload?path=/b.txt', '12345', {}, token)).status).toBe(507);
  });

  it('skanneren finner endringer gjort rett i mappa (f.eks. over SMB)', async () => {
    mkdirSync(disk('/Fra SMB'), { recursive: true });
    writeFileSync(disk('/Fra SMB/notat.md'), '# hei');
    writeFileSync(disk('/Dokumenter/rapport.txt'), 'endret utenfra!');
    rmSync(disk('/Arkiv/tredje.txt'));
    const before = t.app.ctx.store.cursor(t.app.ctx.db.get<{ id: string }>('SELECT id FROM users WHERE username = ?', 'kari')!.id);
    const r = await t.api('POST', '/api/admin/scan');
    expect(r.json).toMatchObject({ added: 2, changed: 1, removed: 1 });
    const smb = await t.api('GET', `/api/files?path=${enc('/Fra SMB')}`);
    expect(smb.json.entries[0]).toMatchObject({ name: 'notat.md', mime: 'text/markdown', etag: sha('# hei') });
    expect((await t.api('GET', `/api/files/info?path=${enc('/Dokumenter/rapport.txt')}`)).json.etag).toBe(sha('endret utenfra!'));
    expect((await t.api('GET', `/api/files/info?path=${enc('/Arkiv/tredje.txt')}`)).status).toBe(404);
    // Endringene kommer i synk-loggen.
    const ch = await t.api('GET', `/api/changes?cursor=${before}`);
    expect(ch.json.changes.map((c: any) => c.op).sort()).toEqual(['delete', 'upsert', 'upsert', 'upsert']);
    // En ny skanning finner ingenting.
    expect((await t.api('POST', '/api/admin/scan')).json).toMatchObject({ added: 0, changed: 0, removed: 0 });
    // Skanning av bare én mappe (slik fs.watch gjør).
    writeFileSync(disk('/Fra SMB/to.md'), 'to');
    const kari = t.app.ctx.db.get<{ id: string }>('SELECT id FROM users WHERE username = ?', 'kari')!.id;
    expect(await t.app.ctx.store.scan(kari, '/Fra SMB', false)).toMatchObject({ added: 1 });
  });
});
