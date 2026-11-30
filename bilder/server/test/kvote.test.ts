import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSession } from '../src/auth.js';
import { formatBytes } from '../src/kvote.js';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

let t: TestApp;
let dir = '';
let kariId = '';
let kari = '';
beforeAll(async () => {
  t = await makeApp();
  await setupAdmin(t);
  dir = join(t.dir, 'kilde');
  mkdirSync(dir, { recursive: true });
  const u = await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord-1' });
  kariId = u.json.id;
  kari = await createSession(t.ctx.sql, kariId, 'test');
});
afterAll(async () => {
  await t.stop();
});

const quotaOf = async (id: string) => (await t.api('GET', '/api/admin/users')).json.find((u: any) => u.id === id).quota_bytes;

describe('lagringsgrense', () => {
  it('uten grense: alt godtas, og /api/me viser forbruket', async () => {
    const a = readFileSync(await makeImage(dir, 'a.jpg', { seed: 1 }));
    expect((await t.upload(a, 'a.jpg', {}, kari)).status).toBe(200);
    const me = (await t.api('GET', '/api/me', undefined, kari)).json;
    expect(me).toMatchObject({ quota_bytes: null, used_bytes: a.length });
    expect((await t.api('GET', '/api/me/storage', undefined, kari)).json).toMatchObject({ used_bytes: a.length, quota_bytes: null });
  });

  it('admin setter grensen; over grensen svarer 507 med en norsk melding, og filen lagres ikke', async () => {
    const used = (await t.api('GET', '/api/me/storage', undefined, kari)).json.used_bytes;
    expect((await t.api('PATCH', `/api/admin/users/${kariId}`, { quota_bytes: -5 })).status).toBe(400);
    const r = await t.api('PATCH', `/api/admin/users/${kariId}`, { quota_bytes: used + 100 });
    expect(r.status).toBe(200);
    expect(r.json.quota_bytes).toBe(used + 100);
    const b = readFileSync(await makeImage(dir, 'b.jpg', { seed: 2 }));
    const up = await t.upload(b, 'b.jpg', {}, kari);
    expect(up.status).toBe(507);
    expect(up.json.error).toBe(`Lagringsgrensen din er nådd (${formatBytes(used)} av ${formatBytes(used + 100)}).`);
    expect(up.json).toMatchObject({ used_bytes: used, quota_bytes: used + 100 });
    expect((await t.api('GET', '/api/me/storage', undefined, kari)).json.used_bytes).toBe(used);
    // En fil serveren har fra før tar ikke mer plass, og godtas fortsatt.
    const a = readFileSync(join(dir, 'a.jpg'));
    expect((await t.upload(a, 'a.jpg', {}, kari)).json.duplicate).toBe(true);
    // Admin er ikke berørt av grensen til Kari.
    expect((await t.upload(b, 'b.jpg')).status).toBe(200);
    // Ingen grense igjen.
    expect((await t.api('PATCH', `/api/admin/users/${kariId}`, { quota_bytes: null })).json.quota_bytes).toBeNull();
    expect((await t.upload(b, 'b.jpg', {}, kari)).status).toBe(200);
  });

  it('synk fra Skjold Cloud: tall setter, null fjerner, felt som mangler rører ikke grensen', async () => {
    const cloud = t.cloud as any;
    cloud.load = async () => ({ url: 'https://sky.eksempel.no', server_id: 'srv', server_secret: 'hemmelig' });
    let members: any[] = [];
    cloud.members = async () => members;

    // Ny bruker med grense; eieren får aldri grense.
    members = [
      { sub: 'sub-eier', email: 'admin@eksempel.no', name: 'Admin', role: 'owner', quota_bytes: 5000 },
      { sub: 'sub-kari', email: 'kari@eksempel.no', name: 'Kari', role: 'member' },
      { sub: 'sub-ola', email: 'ola@eksempel.no', name: 'Ola', role: 'member', quota_bytes: 1000 },
    ];
    await t.cloud.syncMembers();
    const ola = (await t.ctx.sql.query<{ id: string }>(`SELECT id FROM users WHERE skjold_sub = 'sub-ola'`))[0].id;
    const admin = (await t.ctx.sql.query<{ id: string }>(`SELECT id FROM users WHERE skjold_sub = 'sub-eier'`))[0].id;
    expect(await quotaOf(ola)).toBe(1000);
    expect(await quotaOf(admin)).toBeNull();

    // Admin setter en grense lokalt. Uten feltet fra Cloud blir den stående.
    await t.api('PATCH', `/api/admin/users/${kariId}`, { quota_bytes: 2000 });
    await t.cloud.syncMembers();
    expect(await quotaOf(kariId)).toBe(2000);

    // Eksisterende brukere får grensen fra Cloud: tall og null.
    members = [
      { sub: 'sub-eier', email: 'admin@eksempel.no', name: 'Admin', role: 'owner' },
      { sub: 'sub-kari', email: 'kari@eksempel.no', name: 'Kari', role: 'member', quota_bytes: 3000 },
      { sub: 'sub-ola', email: 'ola@eksempel.no', name: 'Ola', role: 'member', quota_bytes: null },
    ];
    await t.cloud.syncMembers();
    expect(await quotaOf(kariId)).toBe(3000);
    expect(await quotaOf(ola)).toBeNull();
  });
});
