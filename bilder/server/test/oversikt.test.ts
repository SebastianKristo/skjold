import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSession } from '../src/auth.js';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

// Oversikten øverst i Administrasjon (GET /api/admin/oversikt) og fremdriften per jobbtype i /api/admin/jobs.
let t: TestApp;
let dir = '';
let kari = '';
beforeAll(async () => {
  t = await makeApp();
  await setupAdmin(t);
  dir = join(t.dir, 'kilde');
  mkdirSync(dir, { recursive: true });
  const u = await t.api('POST', '/api/admin/users', { email: 'kari@eksempel.no', name: 'Kari', password: 'kari-passord-1' });
  kari = await createSession(t.ctx.sql, u.json.id, 'test');
});
afterAll(async () => t.stop());

describe('oversikt for administratoren', () => {
  it('bare administratorer får se den', async () => {
    expect((await t.api('GET', '/api/admin/oversikt', undefined, kari)).status).toBe(403);
  });

  it('teller bilder, papirkurv, brukere og jobber, og viser versjon, disk, ML og Skjold Cloud', async () => {
    const a = readFileSync(await makeImage(dir, 'a.jpg', { seed: 1 }));
    const b = readFileSync(await makeImage(dir, 'b.jpg', { seed: 2 }));
    await t.upload(a, 'a.jpg');
    const idB = (await t.upload(b, 'b.jpg')).json.id;
    await t.api('DELETE', `/api/assets/${idB}`);

    const r = await t.api('GET', '/api/admin/oversikt');
    expect(r.status).toBe(200);
    const o = r.json;
    expect(o.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(o.assets).toMatchObject({ images: 1, videos: 0, trashed: 1, offline: 0, library: 0 });
    expect(o.assets.bytes).toBe(a.length + b.length);
    expect(o.users).toEqual({ total: 2, admins: 1, disabled: 0 });
    expect(o.libraries).toBe(0);
    expect(o.disk.total_bytes).toBeGreaterThan(0);
    expect(o.disk.free_bytes).toBeGreaterThanOrEqual(0);
    expect(o.jobs.pending).toBeGreaterThan(0); // opplastingen la jobber i køen (arbeiderne er av i testene)
    expect(o.jobs).toMatchObject({ running: 0, failed: 0 });
    // Uten ML_URL er maskinlæringen ikke satt opp.
    expect(o.ml).toMatchObject({ configured: false, ok: false });
    expect(o.cloud).toMatchObject({ paired: false });
    expect(o.progress.clip).toEqual({ done: 0, total: 1 });
  });

  it('jobbene har fremdrift per type (ferdig av totalt)', async () => {
    const before = (await t.api('GET', '/api/admin/jobs')).json.progress;
    expect(before.thumbnail).toEqual({ done: 0, total: 1 });
    expect(before.video).toEqual({ done: 0, total: 0 });
    await t.ctx.jobs.drain();
    const after = (await t.api('GET', '/api/admin/jobs')).json.progress;
    expect(after.thumbnail).toEqual({ done: 1, total: 1 });
    expect(after.metadata).toEqual({ done: 1, total: 1 });
    expect(after).not.toHaveProperty('face-cluster');
  });
});
