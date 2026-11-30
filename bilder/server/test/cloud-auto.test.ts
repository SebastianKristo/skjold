import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp, type App } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase, type Sql } from '../src/db.js';
import type { ChildLike, Schedule, SpawnLike } from '../src/cloud.js';

/**
 * Falsk Skjold Cloud for kobling med nøkkel: POST /api/cloud/pair/auto, PUT /api/cloud/servers/<id>
 * og medlemslisten. `mode` styrer hva pair/auto svarer.
 */
async function fakeCloud() {
  const state = {
    mode: 'ok' as 'ok' | '401' | '429' | '500',
    auto: [] as { auth: string; body: any }[],
    puts: [] as { auth: string; body: any }[],
    deletes: 0,
  };
  const f: FastifyInstance = Fastify();
  const basic = `Basic ${Buffer.from('srv-auto:srv-hemmelig').toString('base64')}`;
  f.post('/api/cloud/pair/auto', async (req, reply) => {
    state.auto.push({ auth: String(req.headers.authorization ?? ''), body: req.body });
    if (state.mode === '401' || req.headers.authorization !== 'Bearer skk_riktig_nokkel') return reply.code(401).send({ error: 'invalid_client' });
    if (state.mode === '429') return reply.code(429).send({ error: 'slow_down' });
    if (state.mode === '500') return reply.code(503).send({ error: 'unavailable' });
    return {
      server_id: 'srv-auto',
      server_secret: 'srv-hemmelig',
      oidc: { issuer: 'https://hjem.eksempel.no', client_id: 'bilder-klient', client_secret: 'klient-hemmelig' },
      account: { sub: 'sub-eier', email: 'eier@eksempel.no', name: 'Eier' },
      remote: { enabled: true, hostname: 'bilder-hjemme.eksempel.no', url: 'https://bilder-hjemme.eksempel.no', tunnel_id: 't-1', tunnel_token: 'tunnel-hemmelig-token' },
    };
  });
  f.put('/api/cloud/servers/:id', async (req, reply) => {
    if (req.headers.authorization !== basic) return reply.code(401).send({});
    state.puts.push({ auth: String(req.headers.authorization), body: req.body });
    return { ok: true };
  });
  f.delete('/api/cloud/servers/:id', async () => {
    state.deletes++;
    return { ok: true };
  });
  f.get('/api/cloud/servers/:id/members', async (req, reply) => {
    if (req.headers.authorization !== basic) return reply.code(401).send({});
    return [{ sub: 'sub-eier', email: 'eier@eksempel.no', name: 'Eier', role: 'owner' }];
  });
  await f.listen({ port: 0, host: '127.0.0.1' });
  const url = `http://127.0.0.1:${(f.server.address() as { port: number }).port}`;
  return { url, state, close: () => f.close() };
}

/** Falsk cloudflared og falske tidtakere, så testene ser hva som startes og hvor lenge det ventes. */
function fakes() {
  const spawned: { cmd: string; args: string[]; env: NodeJS.ProcessEnv; exit: (code: number) => void; killed: boolean }[] = [];
  const timers: { ms: number; fn: () => void; cancelled: boolean }[] = [];
  const spawn: SpawnLike = (cmd, args, opts) => {
    const handlers: Record<string, (x: any) => void> = {};
    const rec = { cmd, args, env: opts.env, exit: (code: number) => handlers.exit?.(code), killed: false };
    spawned.push(rec);
    const child: ChildLike = {
      on: (ev: string, fn: (x: any) => void) => {
        handlers[ev] = fn;
        return child;
      },
      kill: () => {
        rec.killed = true;
        return true;
      },
    } as ChildLike;
    return child;
  };
  const schedule: Schedule = (fn, ms) => {
    const t = { ms, fn, cancelled: false };
    timers.push(t);
    return () => {
      t.cancelled = true;
    };
  };
  return { spawned, timers, spawn, schedule };
}

let cloud: Awaited<ReturnType<typeof fakeCloud>>;
let dir: string;
beforeAll(async () => {
  cloud = await fakeCloud();
  dir = mkdtempSync(join(tmpdir(), 'skjold-bilder-cloud-'));
});
afterAll(async () => {
  await cloud.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  cloud.state.mode = 'ok';
  cloud.state.auto = [];
  cloud.state.puts = [];
});

/** En server mot den falske Skjold Cloud. Samme `sql` gir «samme server etter omstart». */
async function start(sql: Sql, f: ReturnType<typeof fakes>, env: Record<string, string> = {}) {
  const config = loadConfig({
    UPLOAD_DIR: join(dir, 'upload'),
    ML_URL: '',
    START_WORKER: 'false',
    SKJOLD_CLOUD_URL: cloud.url,
    SKJOLD_CLOUD_KEY: 'skk_riktig_nokkel',
    SKJOLD_LOCAL_URL: 'http://192.168.1.20:2283',
    ADMIN_EMAIL: 'admin@eksempel.no',
    ADMIN_PASSWORD: 'hemmelig-passord',
    ...env,
  });
  const app = await buildApp({ config, sql, cloud: { spawn: f.spawn, schedule: f.schedule, env: { PATH: '/usr/bin' } } });
  await app.cloudReady;
  return app;
}

async function admin(app: App) {
  const r = await app.f.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'admin@eksempel.no', password: 'hemmelig-passord' } });
  return r.json().token as string;
}

const call = async (app: App, token: string, method: string, url: string, body?: unknown) => {
  const r = await app.f.inject({ method: method as any, url, headers: { authorization: `Bearer ${token}` }, ...(body !== undefined ? { payload: body as any } : {}) });
  return { status: r.statusCode, json: r.json() };
};

describe('Skjold Cloud: kobling med nøkkel', () => {
  it('kobler til ved oppstart, starter tunnelen og bruker Skjold-adressen i lenker', async () => {
    const sql = await openDatabase('');
    const f = fakes();
    const app = await start(sql, f);
    try {
      expect(cloud.state.auto).toHaveLength(1);
      const { auth, body } = cloud.state.auto[0];
      expect(auth).toBe('Bearer skk_riktig_nokkel');
      expect(body).toMatchObject({
        kind: 'skjold-bilder',
        name: 'Skjold Bilder',
        port: 2283,
        upstream: '127.0.0.1',
        urls: { remote: '', local: ['http://192.168.1.20:2283'] },
        redirect_uris: ['http://192.168.1.20:2283/api/auth/skjold/callback', 'skjoldbilder://auth'],
      });
      expect(body.version).toMatch(/^\d+\.\d+\.\d+/);
      expect(body.instance_id).toMatch(/^[A-Za-z0-9]{32}$/);

      // Tunnelen: tokenet i miljøet, aldri som argument.
      expect(f.spawned).toHaveLength(1);
      expect(f.spawned[0].cmd).toBe('cloudflared');
      expect(f.spawned[0].args).toEqual(['tunnel', '--no-autoupdate', 'run']);
      expect(f.spawned[0].args.join(' ')).not.toContain('tunnel-hemmelig-token');
      expect(f.spawned[0].env.TUNNEL_TOKEN).toBe('tunnel-hemmelig-token');

      const token = await admin(app);
      const st = await call(app, token, 'GET', '/api/admin/cloud');
      expect(st.json).toMatchObject({
        paired: true, auto: true, auto_state: 'paired', env_key: true, tunnel: 'running', oidc: true,
        remote_url: 'https://bilder-hjemme.eksempel.no', account: { email: 'eier@eksempel.no' },
      });
      // Ingen hemmeligheter til appen.
      expect(JSON.stringify(st.json)).not.toMatch(/hemmelig/);

      // Delte lenker bruker Skjold-adressen.
      const album = await call(app, token, 'POST', '/api/albums', { name: 'Sommer' });
      const link = await call(app, token, 'POST', '/api/shared-links', { album_id: album.json.id });
      expect(link.json.url).toMatch(/^https:\/\/bilder-hjemme\.eksempel\.no\/s\//);

      // Stopper tunnelen: startes igjen med økende ventetid.
      f.spawned[0].exit(1);
      expect(f.timers.at(-1)!.ms).toBe(1000);
      f.timers.at(-1)!.fn();
      expect(f.spawned).toHaveLength(2);
      f.spawned[1].exit(1);
      expect(f.timers.at(-1)!.ms).toBe(2000);
      f.timers.at(-1)!.fn();
      expect(f.spawned).toHaveLength(3);
      expect(f.spawned[2].env.TUNNEL_TOKEN).toBe('tunnel-hemmelig-token');
    } finally {
      await app.close();
    }

    // Omstart: kobler ikke på nytt, men melder adressene med Basic-innlogging.
    const f2 = fakes();
    const again = await start(sql, f2);
    try {
      expect(cloud.state.auto).toHaveLength(1);
      expect(cloud.state.puts).toHaveLength(1);
      expect(cloud.state.puts[0].auth).toBe(`Basic ${Buffer.from('srv-auto:srv-hemmelig').toString('base64')}`);
      expect(cloud.state.puts[0].body).toMatchObject({ kind: 'skjold-bilder', urls: { remote: 'https://bilder-hjemme.eksempel.no' } });
      expect(f2.spawned).toHaveLength(1);
      expect(f2.spawned[0].env.TUNNEL_TOKEN).toBe('tunnel-hemmelig-token');
      // Samme instance_id etter omstart.
      expect(await again.cloud.instanceId()).toBe(cloud.state.auto[0].body.instance_id);
    } finally {
      await again.close();
      await sql.close();
    }
  });

  it('401: viser feilen og prøver ikke igjen før nøkkelen er byttet', async () => {
    const sql = await openDatabase('');
    const f = fakes();
    const app = await start(sql, f, { SKJOLD_CLOUD_KEY: 'skk_feil_nokkel' });
    try {
      expect(cloud.state.auto).toHaveLength(1);
      expect(f.timers).toHaveLength(0);
      const token = await admin(app);
      const st = await call(app, token, 'GET', '/api/admin/cloud');
      expect(st.json).toMatchObject({ paired: false, auto_state: 'invalid_key' });
      expect(st.json.message).toContain('ugyldig');
    } finally {
      await app.close();
    }
    // Omstart med samme nøkkel: ingen nye forsøk.
    const app2 = await start(sql, fakes(), { SKJOLD_CLOUD_KEY: 'skk_feil_nokkel' });
    try {
      expect(cloud.state.auto).toHaveLength(1);
      // Ny nøkkel fra appen: kobler med en gang.
      const token = await admin(app2);
      const bad = await call(app2, token, 'PUT', '/api/admin/cloud/key', { key: 'kort' });
      expect(bad.status).toBe(400);
      const r = await call(app2, token, 'PUT', '/api/admin/cloud/key', { key: 'skk_riktig_nokkel' });
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ paired: true, auto: true, key_saved: true });
      expect(cloud.state.auto).toHaveLength(2);
      expect(cloud.state.auto[1].auth).toBe('Bearer skk_riktig_nokkel');
      // Allerede koblet: å lagre nøkkelen igjen kobler ikke på nytt.
      await call(app2, token, 'PUT', '/api/admin/cloud/key', { key: 'skk_riktig_nokkel' });
      expect(cloud.state.auto).toHaveLength(2);
    } finally {
      await app2.close();
      await sql.close();
    }
  });

  it('429 og 5xx: prøver igjen med økende ventetid, høyst 30 min', async () => {
    const sql = await openDatabase('');
    const f = fakes();
    cloud.state.mode = '429';
    const app = await start(sql, f);
    try {
      expect(f.timers.map((t) => t.ms)).toEqual([30_000]);
      cloud.state.mode = '500';
      f.timers[0].fn();
      await app.cloud.pairNow();
      expect(f.timers.map((t) => t.ms)).toEqual([30_000, 60_000]);
      for (let i = 0; i < 8; i++) {
        f.timers.at(-1)!.fn();
        await app.cloud.pairNow();
      }
      expect(f.timers.at(-1)!.ms).toBe(30 * 60_000);
      const st = await app.cloud.status();
      expect(st.auto_state).toBe('waiting');
      expect(st.next_retry_at).toBeTruthy();
      // Skjold Cloud svarer igjen: koblet.
      cloud.state.mode = 'ok';
      f.timers.at(-1)!.fn();
      await app.cloud.pairNow();
      expect((await app.cloud.status()).paired).toBe(true);
      expect(cloud.state.auto.length).toBe(11);
    } finally {
      await app.close();
      await sql.close();
    }
  });

  it('uten nøkkel gjøres ingenting, og koble fra glemmer koblingen', async () => {
    const sql = await openDatabase('');
    const f = fakes();
    const app = await start(sql, f, { SKJOLD_CLOUD_KEY: '' });
    try {
      expect(cloud.state.auto).toHaveLength(0);
      const token = await admin(app);
      expect((await call(app, token, 'GET', '/api/admin/cloud')).json).toMatchObject({ paired: false, auto_state: 'off', env_key: false });
      await call(app, token, 'PUT', '/api/admin/cloud/key', { key: 'skk_riktig_nokkel' });
      expect(f.spawned).toHaveLength(1);
      const off = await call(app, token, 'DELETE', '/api/admin/cloud');
      expect(off.json).toMatchObject({ paired: false, key_saved: false, tunnel: 'off' });
      expect(f.spawned[0].killed).toBe(true);
      expect(cloud.state.deletes).toBeGreaterThan(0);
    } finally {
      await app.close();
      await sql.close();
    }
  });
});

describe('Reserve på hytta (SKJOLD_RESERVE_STED=hytta)', () => {
  it('kopien av databasen gir samme server og tunnel, uten ny kobling og uten å melde adresser', async () => {
    const sql = await openDatabase('');
    const hjem = await start(sql, fakes(), { SKJOLD_RESERVE_STED: 'hjem' });
    const id = await hjem.cloud.instanceId();
    expect((await hjem.f.inject({ method: 'GET', url: '/api/health' })).headers['x-skjold-sted']).toBe('hjem');
    await hjem.close();
    // Samme database (som etter pg_restore av kopien på hytta)
    cloud.state.auto = []; cloud.state.puts = [];
    const f = fakes();
    const hytta = await start(sql, f, { SKJOLD_RESERVE_STED: 'hytta' });
    try {
      expect(await hytta.cloud.instanceId()).toBe(id);
      expect(cloud.state.auto).toHaveLength(0);
      expect(cloud.state.puts).toHaveLength(0);
      expect(f.spawned).toHaveLength(1);
      expect(f.spawned[0].env.TUNNEL_TOKEN).toBe('tunnel-hemmelig-token');
      expect((await hytta.f.inject({ method: 'GET', url: '/api/health' })).headers['x-skjold-sted']).toBe('hytta');
    } finally { await hytta.close(); }
  });

  it('reserve uten kobling i kopien kobler ikke til på nytt', async () => {
    const f = fakes();
    const app = await start(await openDatabase(''), f, { SKJOLD_RESERVE_STED: 'hytta' });
    try {
      expect(cloud.state.auto).toHaveLength(0);
      expect(f.spawned).toHaveLength(0);
    } finally { await app.close(); }
  });
});
