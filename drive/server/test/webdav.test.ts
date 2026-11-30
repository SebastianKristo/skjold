import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

describe('WebDAV', () => {
  let t: TestApp;
  let basic: string;
  const dav = async (method: string, url: string, opts: { body?: string | Buffer; headers?: Record<string, string>; auth?: string | null } = {}) => {
    const r = await t.app.f.inject({
      method: method as any,
      url,
      headers: { ...(opts.auth === null ? {} : { authorization: opts.auth ?? basic }), ...(opts.headers ?? {}) },
      ...(opts.body !== undefined ? { payload: opts.body } : {}),
    });
    return { status: r.statusCode, body: r.body, headers: r.headers };
  };

  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
    const ap = await t.api('POST', '/api/me/app-passwords', { name: 'Finder' });
    basic = `Basic ${Buffer.from(`kari:${ap.json.password}`).toString('base64')}`;
  });
  afterAll(async () => t.stop());

  it('OPTIONS viser klasse 1 og 2, og innlogging kreves med app-passord', async () => {
    const o = await dav('OPTIONS', '/dav/', { auth: null });
    expect(o.status).toBe(200);
    expect(o.headers.dav).toBe('1, 2');
    expect(String(o.headers.allow)).toContain('PROPFIND');
    const no = await dav('PROPFIND', '/dav/', { auth: null });
    expect(no.status).toBe(401);
    expect(no.headers['www-authenticate']).toContain('Basic');
    // Kontopassordet virker ikke (bare app-passord).
    const pw = await dav('PROPFIND', '/dav/', { auth: `Basic ${Buffer.from('kari:hemmelig-passord').toString('base64')}` });
    expect(pw.status).toBe(401);
  });

  it('MKCOL, PUT, PROPFIND og GET', async () => {
    expect((await dav('MKCOL', '/dav/Dokumenter')).status).toBe(201);
    expect((await dav('MKCOL', '/dav/Dokumenter')).status).toBe(405);
    expect((await dav('MKCOL', '/dav/Finnes/ikke')).status).toBe(409);
    const put = await dav('PUT', `/dav/Dokumenter/${encodeURIComponent('møte notat.txt')}`, { body: 'agenda', headers: { 'content-type': 'text/plain' } });
    expect(put.status).toBe(201);
    expect(put.headers.etag).toMatch(/^"[0-9a-f]{64}"$/);
    expect(readFileSync(join(t.dir, 'filer', 'kari', 'Dokumenter', 'møte notat.txt'), 'utf8')).toBe('agenda');
    // Overskriving: 204.
    expect((await dav('PUT', `/dav/Dokumenter/${encodeURIComponent('møte notat.txt')}`, { body: 'agenda 2' })).status).toBe(204);
    // PUT uten content-type.
    expect((await dav('PUT', '/dav/rot.bin', { body: Buffer.from([1, 2, 3]), headers: { 'content-type': '' } })).status).toBe(201);
    // PUT i en mappe som ikke finnes: 409.
    expect((await dav('PUT', '/dav/Borte/x.txt', { body: 'x' })).status).toBe(409);

    const root = await dav('PROPFIND', '/dav/', { headers: { depth: '1', 'content-type': 'application/xml' }, body: '<?xml version="1.0"?><propfind xmlns="DAV:"><allprop/></propfind>' });
    expect(root.status).toBe(207);
    expect(root.body).toContain('<D:href>/dav/</D:href>');
    expect(root.body).toContain('<D:href>/dav/Dokumenter/</D:href>');
    expect(root.body).toContain('<D:href>/dav/rot.bin</D:href>');
    expect(root.body).toContain('<D:quota-available-bytes>');
    const one = await dav('PROPFIND', `/dav/Dokumenter/${encodeURIComponent('møte notat.txt')}`, { headers: { depth: '0' } });
    expect(one.status).toBe(207);
    expect(one.body).toContain('<D:getcontentlength>8</D:getcontentlength>');
    expect(one.body).toContain(`<D:href>/dav/Dokumenter/m%C3%B8te%20notat.txt</D:href>`);
    expect((await dav('PROPFIND', '/dav/finnes-ikke', { headers: { depth: '0' } })).status).toBe(404);

    const get = await dav('GET', `/dav/Dokumenter/${encodeURIComponent('møte notat.txt')}`);
    expect(get.body).toBe('agenda 2');
    // Synlig i API-et også.
    expect((await t.api('GET', '/api/files?path=/Dokumenter')).json.entries[0].name).toBe('møte notat.txt');
    // Og versjonen fra overskrivingen er tatt vare på.
    expect((await t.api('GET', `/api/files/versions?path=${encodeURIComponent('/Dokumenter/møte notat.txt')}`)).json.versions).toHaveLength(1);
  });

  it('MOVE, COPY og DELETE', async () => {
    const host = 'http://192.168.1.20:8484';
    const mv = await dav('MOVE', '/dav/rot.bin', { headers: { destination: `${host}/dav/Dokumenter/flyttet.bin` } });
    expect(mv.status).toBe(201);
    expect((await dav('GET', '/dav/rot.bin')).status).toBe(404);
    const cp = await dav('COPY', '/dav/Dokumenter', { headers: { destination: `${host}/dav/Kopi/` } });
    expect(cp.status).toBe(201);
    expect((await dav('GET', '/dav/Kopi/flyttet.bin')).status).toBe(200);
    // Overwrite: F og målet finnes → 412.
    const no = await dav('COPY', '/dav/Dokumenter/flyttet.bin', { headers: { destination: `${host}/dav/Kopi/flyttet.bin`, overwrite: 'F' } });
    expect(no.status).toBe(412);
    const yes = await dav('MOVE', '/dav/Dokumenter/flyttet.bin', { headers: { destination: `${host}/dav/Kopi/flyttet.bin` } });
    expect(yes.status).toBe(204);
    expect((await dav('DELETE', '/dav/Kopi')).status).toBe(204);
    expect((await dav('PROPFIND', '/dav/Kopi', { headers: { depth: '0' } })).status).toBe(404);
    // Slettet over WebDAV havner i papirkurven.
    expect((await t.api('GET', '/api/trash')).json.entries.map((e: any) => e.name)).toContain('Kopi');
  });

  it('LOCK og UNLOCK (også på en fil som ikke finnes ennå), og PROPPATCH', async () => {
    const body = '<?xml version="1.0" encoding="utf-8"?><D:lockinfo xmlns:D="DAV:"><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype><D:owner><D:href>Finder</D:href></D:owner></D:lockinfo>';
    const l = await dav('LOCK', '/dav/Dokumenter/ny.docx', { body, headers: { 'content-type': 'text/xml', timeout: 'Second-600', depth: '0' } });
    expect(l.status).toBe(201);
    expect(l.headers['lock-token']).toMatch(/^<opaquelocktoken:[0-9a-f-]+>$/);
    expect(l.body).toContain('<D:lockdiscovery>');
    const pf = await dav('PROPFIND', '/dav/Dokumenter/ny.docx', { headers: { depth: '0' } });
    expect(pf.body).toContain('opaquelocktoken:');
    const refresh = await dav('LOCK', '/dav/Dokumenter/ny.docx', { headers: { timeout: 'Second-600', if: `(${l.headers['lock-token']})` } });
    expect(refresh.status).toBe(200);
    expect((await dav('PUT', '/dav/Dokumenter/ny.docx', { body: 'innhold', headers: { if: `(${l.headers['lock-token']})` } })).status).toBe(204);
    expect((await dav('UNLOCK', '/dav/Dokumenter/ny.docx', { headers: { 'lock-token': l.headers['lock-token'] as string } })).status).toBe(204);
    const pp = await dav('PROPPATCH', '/dav/Dokumenter/ny.docx', {
      body: '<?xml version="1.0"?><D:propertyupdate xmlns:D="DAV:" xmlns:Z="urn:schemas-microsoft-com:"><D:set><D:prop><Z:Win32LastModifiedTime>Wed, 01 Jan 2026 10:00:00 GMT</Z:Win32LastModifiedTime></D:prop></D:set></D:propertyupdate>',
      headers: { 'content-type': 'text/xml' },
    });
    expect(pp.status).toBe(207);
    expect(pp.body).toContain('Win32LastModifiedTime xmlns:x="urn:schemas-microsoft-com:"');
  });

  it('macOS-filer (._ og .DS_Store) lagres, men vises ikke i appene', async () => {
    expect((await dav('PUT', '/dav/._ny.docx', { body: 'apple' })).status).toBe(201);
    expect((await dav('PROPFIND', '/dav/', { headers: { depth: '1' } })).body).toContain('/dav/._ny.docx');
    expect((await t.api('GET', '/api/files?path=/')).json.entries.map((e: any) => e.name)).not.toContain('._ny.docx');
  });
});
