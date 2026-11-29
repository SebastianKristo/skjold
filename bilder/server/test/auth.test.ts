import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, type TestApp } from './helpers.js';

let t: TestApp;
beforeAll(async () => {
  t = await makeApp();
});
afterAll(async () => t.stop());

describe('oppsett og innlogging', () => {
  it('helse er offentlig', async () => {
    const r = await t.api('GET', '/api/health');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true });
    expect(typeof r.json.version).toBe('string');
  });

  it('førstegangsoppsett lager admin én gang', async () => {
    expect((await t.api('GET', '/api/setup')).json).toEqual({ needsAdmin: true });
    expect((await t.api('POST', '/api/setup', { email: 'admin@eksempel.no', password: 'kort' })).status).toBe(400);
    const r = await t.api('POST', '/api/setup', { email: 'admin@eksempel.no', name: 'Admin', password: 'hemmelig-passord' });
    expect(r.status).toBe(200);
    expect(r.json.user).toMatchObject({ email: 'admin@eksempel.no', role: 'admin' });
    expect(r.json.user.password_hash).toBeUndefined();
    expect(r.headers['set-cookie']).toContain('skjold_bilder=');
    t.token = r.json.token;
    expect((await t.api('GET', '/api/setup')).json).toEqual({ needsAdmin: false });
    expect((await t.api('POST', '/api/setup', { email: 'b@eksempel.no', password: 'hemmelig-passord' })).status).toBe(409);
  });

  it('logger inn med e-post og passord', async () => {
    expect((await t.api('POST', '/api/auth/login', { email: 'admin@eksempel.no', password: 'feil-passord' }, '')).status).toBe(401);
    const r = await t.api('POST', '/api/auth/login', { email: 'ADMIN@eksempel.no', password: 'hemmelig-passord' }, '');
    expect(r.status).toBe(200);
    const me = await t.api('GET', '/api/me', undefined, r.json.token);
    expect(me.json.email).toBe('admin@eksempel.no');
    // Cookien virker også.
    const cookie = String(r.headers['set-cookie']).split(';')[0];
    const viaCookie = await t.f.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
    expect(viaCookie.statusCode).toBe(200);
    // Utlogging sletter økten.
    await t.api('POST', '/api/auth/logout', undefined, r.json.token);
    expect((await t.api('GET', '/api/me', undefined, r.json.token)).status).toBe(401);
  });

  it('uten innlogging får man 401', async () => {
    expect((await t.api('GET', '/api/timeline/buckets', undefined, '')).status).toBe(401);
    expect((await t.api('GET', '/api/me', undefined, 'tull')).status).toBe(401);
  });

  it('admin lager og endrer brukere', async () => {
    const r = await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord' });
    expect(r.status).toBe(200);
    expect((await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no' })).status).toBe(409);
    const list = await t.api('GET', '/api/admin/users');
    expect(list.json.map((u: any) => u.email)).toEqual(['admin@eksempel.no', 'kari@eksempel.no']);
    const login = await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord' }, '');
    expect((await t.api('GET', '/api/admin/users', undefined, login.json.token)).status).toBe(403);
    // Sperret bruker mister øktene sine.
    expect((await t.api('PATCH', `/api/admin/users/${r.json.id}`, { is_disabled: true })).json.is_disabled).toBe(true);
    expect((await t.api('GET', '/api/me', undefined, login.json.token)).status).toBe(401);
    expect((await t.api('POST', '/api/auth/login', { email: 'kari@eksempel.no', password: 'kari-passord' }, '')).status).toBe(403);
    // Kontraktens PATCH /api/admin/users med id i kroppen virker også.
    expect((await t.api('PATCH', '/api/admin/users', { id: r.json.id, is_disabled: false, name: 'Kari N.' })).json.name).toBe('Kari N.');
  });

  it('ukjente /api-stier gir JSON 404, andre stier gir plassholderen', async () => {
    const r = await t.api('GET', '/api/finnes-ikke');
    expect(r.status).toBe(404);
    expect(r.json.error).toBeTruthy();
    const web = await t.f.inject({ method: 'GET', url: '/album/123' });
    expect(web.statusCode).toBe(200);
    expect(web.body).toContain('SKJOLD');
  });
});

describe('admin fra miljøvariabler', () => {
  it('ADMIN_EMAIL og ADMIN_PASSWORD lager admin ved første oppstart', async () => {
    const a = await makeApp({ env: { ADMIN_EMAIL: 'eier@eksempel.no', ADMIN_PASSWORD: 'eier-passord-123' } });
    try {
      expect((await a.api('GET', '/api/setup')).json.needsAdmin).toBe(false);
      const r = await a.api('POST', '/api/auth/login', { email: 'eier@eksempel.no', password: 'eier-passord-123' });
      expect(r.json.user.role).toBe('admin');
    } finally {
      await a.stop();
    }
  });
});

describe('web-appen', () => {
  it('serverer WEB_DIR, og index.html for appens egne ruter', async () => {
    const web = mkdtempSync(join(tmpdir(), 'skjold-web-'));
    writeFileSync(join(web, 'index.html'), '<html>forside</html>');
    writeFileSync(join(web, 'kart.html'), '<html>kart</html>');
    const a = await makeApp({ env: { WEB_DIR: web } });
    try {
      expect((await a.f.inject({ method: 'GET', url: '/' })).body).toContain('forside');
      expect((await a.f.inject({ method: 'GET', url: '/kart' })).body).toContain('kart');
      expect((await a.f.inject({ method: 'GET', url: '/s/abc123' })).body).toContain('forside');
      expect((await a.f.inject({ method: 'GET', url: '/api/tull' })).statusCode).toBe(404);
    } finally {
      await a.stop();
      rmSync(web, { recursive: true, force: true });
    }
  });
});
