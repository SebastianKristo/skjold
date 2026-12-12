// Sikkerhetsgjennomgangen: innloggingssperre, åpne videresendinger, trygge filtyper, stier og tilgang.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Innloggingssperre } from '../src/auth.js';
import { trygInlineType } from '../src/http.js';
import { safeReturn } from '../src/routes/auth.js';
import { addUser, enc, makeApp, setupAdmin, type TestApp } from './helpers.js';

describe('Innloggingssperre (felles regel)', () => {
  it('fem frie feil, så dobbel ventetid for hver feil, opp til taket', () => {
    const logg: string[] = [];
    const s = new Innloggingssperre({ logg: (m) => logg.push(m), maksMs: 8000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) expect(s.feilet('1.2.3.4', 'kari', t0)).toBe(0);
    expect(s.vent('1.2.3.4', 'kari', t0)).toBe(0);
    expect(s.feilet('1.2.3.4', 'kari', t0)).toBe(1000);
    expect(s.feilet('1.2.3.4', 'kari', t0)).toBe(2000);
    expect(s.feilet('1.2.3.4', 'kari', t0)).toBe(4000);
    expect(s.feilet('1.2.3.4', 'kari', t0)).toBe(8000);
    expect(s.feilet('1.2.3.4', 'kari', t0)).toBe(8000);
    expect(s.vent('1.2.3.4', 'KARI', t0 + 1000)).toBe(7000);
    // En annen IP er ikke sperret for samme bruker (ennå), og en annen bruker fra samme IP heller ikke.
    expect(s.vent('5.6.7.8', 'kari', t0)).toBe(0);
    expect(s.vent('1.2.3.4', 'ola', t0)).toBe(0);
    expect(logg.length).toBeGreaterThan(0);
    expect(logg[0]).toContain('kari');
    s.lyktes('1.2.3.4', 'kari');
    expect(s.vent('1.2.3.4', 'kari', t0)).toBe(0);
  });

  it('brukernavnet teller også på tvers av IP-er (X-Forwarded-For kan forfalskes)', () => {
    const s = new Innloggingssperre();
    const t0 = 5_000_000;
    for (let i = 0; i < 20; i++) s.feilet(`10.0.0.${i}`, 'kari', t0);
    expect(s.vent('10.0.0.99', 'kari', t0)).toBe(0);
    s.feilet('10.0.0.21', 'kari', t0);
    expect(s.vent('10.0.0.99', 'kari', t0)).toBeGreaterThan(0);
  });
});

describe('sikkerhet i Drive-serveren', () => {
  let t: TestApp;
  let ola: string;

  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
    ola = (await addUser(t, 'ola')).token;
  });
  afterAll(() => t.stop());

  it('innlogging: sperres etter mange feil, også når brukeren ikke finnes, og riktig passord virker etterpå', async () => {
    const feil = async (username: string) => t.api('POST', '/api/auth/login', { username, password: 'feil-passord' }, '', { 'x-forwarded-for': '203.0.113.7' });
    for (let i = 0; i < 5; i++) expect((await feil('kari')).status).toBe(401);
    const s = await feil('kari');
    expect(s.status).toBe(401);
    const sperret = await feil('kari');
    expect(sperret.status).toBe(429);
    expect(sperret.json.retry_after).toBeGreaterThan(0);
    // Riktig passord er også sperret mens ventetiden gjelder (ellers kunne man gjette videre).
    const ok = await t.api('POST', '/api/auth/login', { username: 'kari', password: 'hemmelig-passord' }, '', { 'x-forwarded-for': '203.0.113.7' });
    expect(ok.status).toBe(429);
    // Fra en annen adresse går det.
    const annen = await t.api('POST', '/api/auth/login', { username: 'kari', password: 'hemmelig-passord' }, '', { 'x-forwarded-for': '203.0.113.8' });
    expect(annen.status).toBe(200);
    // Ukjent bruker: samme svar som feil passord.
    expect((await t.api('POST', '/api/auth/login', { username: 'finnes-ikke', password: 'x' }, '')).json.error).toBe('Feil brukernavn eller passord');
  });

  it('passord på delelenke: sperres etter mange feil', async () => {
    await t.put(`/api/files/upload?path=${enc('/hemmelig.txt')}`, 'hemmelig');
    const del = await t.api('POST', '/api/shares', { path: '/hemmelig.txt', password: 'riktig-passord' });
    const tok = del.json.token;
    let siste = 0;
    for (let i = 0; i < 8; i++) siste = (await t.api('POST', `/api/public/${tok}/access`, { password: 'feil' }, '', { 'x-forwarded-for': '198.51.100.1' })).status;
    expect(siste).toBe(429);
  });

  it('return_to: bare stier på serveren (ingen //vert eller /\\vert)', () => {
    expect(safeReturn('/innstillinger')).toBe('/innstillinger');
    expect(safeReturn('//ond.example')).toBe('/');
    expect(safeReturn('/\\ond.example')).toBe('/');
    expect(safeReturn('/\tond')).toBe('/');
    expect(safeReturn('https://ond.example')).toBe('/');
  });

  it('XML, SVG og HTML vises aldri som en side (inline)', async () => {
    for (const t of ['text/html', 'image/svg+xml', 'application/xml', 'text/xml', 'application/xhtml+xml', 'application/rss+xml']) {
      expect(trygInlineType(t)).toBe('text/plain; charset=utf-8');
    }
    expect(trygInlineType('application/pdf')).toBe('application/pdf');
    expect(trygInlineType('image/png')).toBe('image/png');
    const up = await t.put(`/api/files/upload?path=${enc('/x.xml')}`, '<x:script xmlns:x="http://www.w3.org/1999/xhtml">alert(1)</x:script>');
    const r = await t.api('GET', `/api/files/download?id=${up.json.id}&inline=1`);
    expect(r.headers['content-type']).toBe('text/plain; charset=utf-8');
  });

  it('WebDAV i nettleseren: filer sendes med CSP sandbox', async () => {
    const ap = await t.api('POST', '/api/me/app-passwords', { name: 'test' });
    await t.put(`/api/files/upload?path=${enc('/side.html')}`, '<script>alert(1)</script>');
    const r = await t.app.f.inject({ method: 'GET', url: '/dav/side.html', headers: { authorization: `Basic ${Buffer.from(`kari:${ap.json.password}`).toString('base64')}` } });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-security-policy']).toBe('sandbox');
  });

  it('stjerne: en som bare kan se, kan ikke stjernemerke eierens fil', async () => {
    const up = await t.put(`/api/files/upload?path=${enc('/delt.txt')}`, 'delt');
    await t.api('POST', '/api/shares', { path: '/delt.txt', kind: 'user', username: 'ola', role: 'viewer' });
    const r = await t.api('POST', '/api/files/star', { id: up.json.id, starred: true }, ola);
    expect(r.status).toBe(403);
    expect((await t.api('GET', `/api/files/info?id=${up.json.id}`)).json.starred).toBe(false);
  });

  it('Store.abs kaster for stier som går ut av brukerens mappe', () => {
    const kari = t.app.ctx.db.get<{ id: string }>("SELECT id FROM users WHERE username = 'kari'")!.id;
    expect(() => t.app.ctx.store.abs(kari, '/../ola/x')).toThrow();
    expect(() => t.app.ctx.store.abs(kari, '/a/../../x')).toThrow();
    expect(t.app.ctx.store.abs(kari, '/a/b.txt')).toMatch(/kari[\\/]a[\\/]b\.txt$/);
  });

  it('admin kan ikke gi to brukere samme e-post', async () => {
    const ola2 = t.app.ctx.db.get<{ id: string }>("SELECT id FROM users WHERE username = 'ola'")!.id;
    const r = await t.api('PATCH', `/api/admin/users/${ola2}`, { email: 'kari@eksempel.no' });
    expect(r.status).toBe(409);
  });

  it('chunk-opplasting: sha256 som ikke er tekst gir 400, ikke 500', async () => {
    const u = await t.api('POST', '/api/uploads', { path: '/biter.txt', size: 2 });
    await t.put(`/api/uploads/${u.json.id}?offset=0`, 'ab');
    const r = await t.api('POST', `/api/uploads/${u.json.id}/finish`, { sha256: 123 });
    expect(r.status).toBe(400);
  });

  it('chunk-opplasting: en stoppet deling stopper også en opplasting som er i gang', async () => {
    const mappe = (await t.api('POST', '/api/files/folder', { path: '/Felles' })).json;
    const del = (await t.api('POST', '/api/shares', { id: mappe.id, kind: 'user', username: 'ola', role: 'editor' })).json;
    const u = await t.api('POST', '/api/uploads', { parent_id: mappe.id, name: 'snikfil.txt', size: 4 }, ola);
    expect(u.status).toBe(200);
    expect((await t.put(`/api/uploads/${u.json.id}?offset=0`, 'ab', {}, ola)).status).toBe(200);
    // Eieren stopper delingen midt i opplastingen.
    expect((await t.api('DELETE', `/api/shares/${del.id}`)).status).toBe(200);
    expect((await t.put(`/api/uploads/${u.json.id}?offset=2`, 'cd', {}, ola)).status).toBe(404);
    expect((await t.api('POST', `/api/uploads/${u.json.id}/finish`, {}, ola)).status).toBe(404);
    expect((await t.api('GET', '/api/files/info?path=/Felles/snikfil.txt')).status).toBe(404);
  });

  it('chunk-opplasting: lagringsgrensen sjekkes igjen når filen legges på plass', async () => {
    const olaId = t.app.ctx.db.get<{ id: string }>("SELECT id FROM users WHERE username = 'ola'")!.id;
    t.app.ctx.db.run('UPDATE users SET quota_bytes = ? WHERE id = ?', 10, olaId);
    const a = await t.api('POST', '/api/uploads', { path: '/a.txt', size: 6 }, ola);
    const b = await t.api('POST', '/api/uploads', { path: '/b.txt', size: 6 }, ola);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    await t.put(`/api/uploads/${a.json.id}?offset=0`, 'aaaaaa', {}, ola);
    await t.put(`/api/uploads/${b.json.id}?offset=0`, 'bbbbbb', {}, ola);
    expect((await t.api('POST', `/api/uploads/${a.json.id}/finish`, {}, ola)).status).toBe(200);
    expect((await t.api('POST', `/api/uploads/${b.json.id}/finish`, {}, ola)).status).toBe(507);
    t.app.ctx.db.run('UPDATE users SET quota_bytes = NULL WHERE id = ?', olaId);
  });
});
