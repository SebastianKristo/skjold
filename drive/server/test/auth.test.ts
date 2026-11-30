import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, makeApp, setupAdmin, type TestApp } from './helpers.js';

describe('oppsett og innlogging', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
  });
  afterAll(async () => t.stop());

  it('første konto blir admin, og oppsettet kan bare gjøres én gang', async () => {
    expect((await t.api('GET', '/api/setup', undefined, '')).json).toEqual({ needsAdmin: true });
    expect((await t.api('GET', '/api/auth/skjold/config', undefined, '')).json).toEqual({ enabled: false });
    expect((await t.api('GET', '/api/system/info', undefined, '')).json).toMatchObject({ name: 'Skjold Drive', setup: false, webdav: '/dav', skjold: { login: false } });
    const bad = await t.api('POST', '/api/setup', { username: 'Kari Nordmann', password: 'hemmelig-passord' }, '');
    expect(bad.status).toBe(400);
    const s = await setupAdmin(t);
    expect(s.user).toMatchObject({ username: 'kari', role: 'admin', skjold: false, ring: false, skjold_session: false, used_bytes: 0 });
    expect((await t.api('GET', '/api/setup', undefined, '')).json).toEqual({ needsAdmin: false });
    const again = await t.api('POST', '/api/setup', { username: 'ola', password: 'hemmelig-passord' }, '');
    expect(again.status).toBe(409);
  });

  it('logger inn med brukernavn eller e-post, og ut igjen', async () => {
    const a = await t.api('POST', '/api/auth/login', { username: 'kari', password: 'hemmelig-passord', device_name: 'Testmaskin' }, '');
    expect(a.status).toBe(200);
    expect(a.headers['set-cookie']).toMatch(/^skjold_drive=/);
    const b = await t.api('POST', '/api/auth/login', { email: 'KARI@eksempel.no', password: 'hemmelig-passord' }, '');
    expect(b.status).toBe(200);
    expect((await t.api('POST', '/api/auth/login', { username: 'kari', password: 'feil-passord' }, '')).status).toBe(401);
    const me = await t.api('GET', '/api/me', undefined, a.json.token);
    expect(me.json).toMatchObject({ username: 'kari', email: 'kari@eksempel.no', ring: false, skjold: false, quota_bytes: null });
    // Med cookie i stedet for header.
    const cookie = String(a.headers['set-cookie']).split(';')[0];
    expect((await t.api('GET', '/api/me', undefined, '', { cookie })).status).toBe(200);
    await t.api('POST', '/api/auth/logout', undefined, a.json.token);
    expect((await t.api('GET', '/api/me', undefined, a.json.token)).status).toBe(401);
  });

  it('app-passord: lages, vises uten hemmelighet og kan slettes', async () => {
    const c = await t.api('POST', '/api/me/app-passwords', { name: 'Finder på Mac' });
    expect(c.json.password).toMatch(/^[a-z2-9]{5}(-[a-z2-9]{5}){3}$/);
    const list = await t.api('GET', '/api/me/app-passwords');
    expect(list.json.app_passwords).toHaveLength(1);
    expect(JSON.stringify(list.json)).not.toContain(c.json.password);
    expect((await t.api('DELETE', `/api/me/app-passwords/${c.json.id}`)).status).toBe(200);
    expect((await t.api('GET', '/api/me/app-passwords')).json.app_passwords).toHaveLength(0);
  });

  it('admin: brukere, kvote, sperring og statistikk', async () => {
    const { token, user } = await addUser(t, 'ola');
    expect(user).toMatchObject({ username: 'ola', role: 'user', disabled: false });
    expect((await t.api('GET', '/api/admin/users', undefined, token)).status).toBe(403);
    const p = await t.api('PATCH', '/api/admin/users', { id: user.id, quota_bytes: 1000 });
    expect(p.json.quota_bytes).toBe(1000);
    expect((await t.api('GET', '/api/me', undefined, token)).json.quota_bytes).toBe(1000);
    const list = await t.api('GET', '/api/admin/users');
    expect(list.json.users.map((u: any) => u.username)).toEqual(['kari', 'ola']);
    const stats = await t.api('GET', '/api/admin/stats');
    expect(stats.json).toMatchObject({ users: 2, files: 0 });
    // Admin kan ikke ta fra seg selv admin.
    const me = list.json.users[0];
    expect((await t.api('PATCH', `/api/admin/users/${me.id}`, { role: 'user' })).status).toBe(400);
    await t.api('PATCH', `/api/admin/users/${user.id}`, { disabled: true });
    expect((await t.api('GET', '/api/me', undefined, token)).status).toBe(401);
    await t.api('PATCH', `/api/admin/users/${user.id}`, { disabled: false });
  });

  it('ring-regelen: i lister følger ringen Skjold-kontoen, for meg selv bare i en Skjold-økt', async () => {
    const ola = t.app.ctx.db.get<{ id: string }>('SELECT id FROM users WHERE username = ?', 'ola')!;
    t.app.ctx.db.run('UPDATE users SET skjold_sub = ? WHERE id = ?', 'sub-ola', ola.id);
    const s = await t.api('GET', '/api/users/search?q=ola');
    expect(s.json.users[0]).toMatchObject({ username: 'ola', skjold: true, ring: true });
    // Ola logger inn med passord: har Skjold-konto, men ikke Skjold-økt → ingen ring for seg selv.
    const l = await t.api('POST', '/api/auth/login', { username: 'ola', password: 'annet-passord' }, '');
    const me = await t.api('GET', '/api/me', undefined, l.json.token);
    expect(me.json).toMatchObject({ skjold: true, skjold_session: false, ring: false });
  });
});
