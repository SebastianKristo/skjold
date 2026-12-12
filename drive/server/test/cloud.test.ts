import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lokalAdresse, type ChildLike, type Schedule, type SpawnLike } from '../src/cloud.js';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/**
 * Falsk Skjold Cloud: kobling med nøkkel (pair/auto), PUT av serveren, medlemslisten og en OIDC-utsteder
 * (discovery, JWKS med ES256, token, userinfo) for «Logg inn med Skjold».
 */
async function fakeCloud() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, string>), kid: 'k1', alg: 'ES256', use: 'sig' };
  const codes = new Map<string, { sub: string; email: string; nonce?: string; challenge: string; client: string; redirect: string }>();
  const state = {
    mode: 'ok' as 'ok' | '401' | '503',
    auto: [] as { auth: string; body: any }[],
    puts: [] as { body: any }[],
    members: [
      { sub: 'sub-eier', email: 'eier@eksempel.no', name: 'Eier Skjold', role: 'owner', picture: '/oauth/bilde/sub-eier?v=1' },
      { sub: 'sub-venn', email: 'venn@eksempel.no', name: 'Venn Skjold', role: 'member' },
    ] as Record<string, string>[],
  };
  let url = '';
  const basic = `Basic ${Buffer.from('srv-drive:srv-hemmelig').toString('base64')}`;
  const f: FastifyInstance = Fastify();
  f.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, body, done) => done(null, Object.fromEntries(new URLSearchParams(String(body)))));
  const idToken = (claims: Record<string, unknown>) => {
    const h = Buffer.from(JSON.stringify({ alg: 'ES256', kid: 'k1', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const s = sign('sha256', Buffer.from(`${h}.${p}`), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    return `${h}.${p}.${s}`;
  };

  f.post('/api/cloud/pair/auto', async (req, reply) => {
    state.auto.push({ auth: String(req.headers.authorization ?? ''), body: req.body });
    if (state.mode === '401' || req.headers.authorization !== 'Bearer skk_riktig_nokkel') return reply.code(401).send({ error: 'invalid_client' });
    if (state.mode === '503') return reply.code(503).send({ error: 'unavailable' });
    return {
      server_id: 'srv-drive',
      server_secret: 'srv-hemmelig',
      oidc: { issuer: url, client_id: 'drive-klient', client_secret: 'klient-hemmelig' },
      account: { sub: 'sub-eier', email: 'eier@eksempel.no', name: 'Eier Skjold' },
      remote: { enabled: true, hostname: 'drive-hjemme.eksempel.no', url: 'https://drive-hjemme.eksempel.no', tunnel_id: 't-1', tunnel_token: 'tunnel-hemmelig-token' },
    };
  });
  f.put('/api/cloud/servers/:id', async (req, reply) => {
    if (req.headers.authorization !== basic) return reply.code(401).send({});
    state.puts.push({ body: req.body });
    return { ok: true };
  });
  f.delete('/api/cloud/servers/:id', async () => ({ ok: true }));
  f.get('/api/cloud/servers/:id/members', async (req, reply) => {
    if (req.headers.authorization !== basic) return reply.code(401).send({});
    return { members: state.members };
  });

  f.get('/.well-known/openid-configuration', async () => ({
    issuer: url,
    authorization_endpoint: `${url}/oauth/authorize`,
    token_endpoint: `${url}/oauth/token`,
    userinfo_endpoint: `${url}/oauth/userinfo`,
    jwks_uri: `${url}/.well-known/jwks.json`,
  }));
  f.get('/.well-known/jwks.json', async () => ({ keys: [jwk] }));
  f.post('/oauth/token', async (req, reply) => {
    const b = req.body as Record<string, string>;
    const c = codes.get(b.code);
    codes.delete(b.code);
    if (!c) return reply.code(400).send({ error: 'invalid_grant' });
    const basicC = Buffer.from(String(req.headers.authorization ?? '').replace('Basic ', ''), 'base64').toString();
    if (basicC !== `${c.client}:klient-hemmelig`) return reply.code(401).send({ error: 'invalid_client' });
    if (createHash('sha256').update(b.code_verifier).digest('base64url') !== c.challenge) return reply.code(400).send({ error: 'invalid_grant' });
    if (b.redirect_uri !== c.redirect) return reply.code(400).send({ error: 'invalid_grant' });
    const now = Math.floor(Date.now() / 1000);
    return { access_token: `at-${c.sub}`, id_token: idToken({ iss: url, aud: c.client, sub: c.sub, exp: now + 600, iat: now, nonce: c.nonce, email: c.email, email_verified: true }) };
  });
  f.get('/oauth/userinfo', async (req) => {
    const sub = String(req.headers.authorization).replace('Bearer at-', '');
    return { sub, name: sub === 'sub-eier' ? 'Eier Skjold' : 'Ny Person', picture: `/oauth/bilde/${sub}?v=2` };
  });

  await f.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(f.server.address() as { port: number }).port}`;

  const authorize = (location: string, who: { sub: string; email: string }) => {
    const u = new URL(location);
    expect(u.origin + u.pathname).toBe(`${url}/oauth/authorize`);
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    const code = randomBytes(8).toString('hex');
    codes.set(code, { ...who, nonce: u.searchParams.get('nonce') ?? undefined, challenge: u.searchParams.get('code_challenge')!, client: u.searchParams.get('client_id')!, redirect: u.searchParams.get('redirect_uri')! });
    return { code, state: u.searchParams.get('state')! };
  };
  const appCode = (who: { sub: string; email: string }, redirect: string) => {
    const verifier = randomBytes(32).toString('base64url');
    const code = randomBytes(8).toString('hex');
    codes.set(code, { ...who, challenge: createHash('sha256').update(verifier).digest('base64url'), client: 'drive-klient', redirect });
    return { code, verifier };
  };
  return { get url() { return url; }, state, authorize, appCode, close: () => f.close() };
}

function fakes() {
  const spawned: { cmd: string; args: string[]; env: NodeJS.ProcessEnv; exit: (c: number) => void; killed: boolean }[] = [];
  const timers: { ms: number; fn: () => void }[] = [];
  const spawn: SpawnLike = (cmd, args, opts) => {
    const handlers: Record<string, (x: any) => void> = {};
    const rec = { cmd, args, env: opts.env, exit: (c: number) => handlers.exit?.(c), killed: false };
    spawned.push(rec);
    const child = {
      on: (ev: string, fn: (x: any) => void) => {
        handlers[ev] = fn;
        return child;
      },
      kill: () => {
        rec.killed = true;
        return true;
      },
    } as unknown as ChildLike;
    return child;
  };
  const schedule: Schedule = (fn, ms) => {
    timers.push({ ms, fn });
    return () => undefined;
  };
  return { spawned, timers, spawn, schedule };
}

let cloud: Awaited<ReturnType<typeof fakeCloud>>;
beforeAll(async () => {
  cloud = await fakeCloud();
});
afterAll(async () => cloud.close());
beforeEach(() => {
  cloud.state.mode = 'ok';
  cloud.state.auto = [];
  cloud.state.puts = [];
});

const env = () => ({ SKJOLD_CLOUD_URL: cloud.url, SKJOLD_CLOUD_KEY: 'skk_riktig_nokkel', ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: 'hemmelig-passord' });
async function login(t: TestApp) {
  t.token = (await t.api('POST', '/api/auth/login', { username: 'admin', password: 'hemmelig-passord' }, '')).json.token;
}

describe('Skjold Cloud', () => {
  it('kobler til med SKJOLD_CLOUD_KEY, starter tunnelen, synker brukere og bruker Skjold-adressen i lenker', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'skjold-drive-cloud-'));
    const f = fakes();
    const t = await makeApp({ dir, env: env(), cloud: { spawn: f.spawn, schedule: f.schedule, env: { PATH: '/usr/bin' } } });
    try {
      expect(cloud.state.auto).toHaveLength(1);
      const { auth, body } = cloud.state.auto[0];
      expect(auth).toBe('Bearer skk_riktig_nokkel');
      expect(body).toMatchObject({
        kind: 'skjold-drive',
        name: 'Skjold Drive',
        port: 8484,
        upstream: '127.0.0.1',
        urls: { remote: '', local: ['http://192.168.1.20:8484'] },
        redirect_uris: ['http://192.168.1.20:8484/api/auth/skjold/callback', 'skjolddrive://auth', 'skjolddrive-desktop://auth', 'skjoldkontor://auth', 'skjoldkontor-desktop://auth', 'skjolddokument://auth', 'skjolddokument-desktop://auth', 'skjoldregneark://auth', 'skjoldregneark-desktop://auth', 'skjoldpresentasjon://auth', 'skjoldpresentasjon-desktop://auth'],
        remote: { name: 'drive' },
      });
      expect(body.instance_id).toMatch(/^[A-Za-z0-9]{32}$/);
      // Tunnelen: tokenet i miljøet, aldri som argument.
      expect(f.spawned).toHaveLength(1);
      expect(f.spawned[0]).toMatchObject({ cmd: 'cloudflared', args: ['tunnel', '--no-autoupdate', 'run'] });
      expect(f.spawned[0].env.TUNNEL_TOKEN).toBe('tunnel-hemmelig-token');

      await login(t);
      const st = await t.api('GET', '/api/admin/cloud');
      expect(st.json).toMatchObject({ paired: true, auto: true, tunnel: 'running', oidc: true, remote_url: 'https://drive-hjemme.eksempel.no' });
      expect(JSON.stringify(st.json)).not.toMatch(/hemmelig/);
      // Medlemmene er synket: eieren blir admin, og brukernavnet lages av e-posten.
      const users = (await t.api('GET', '/api/admin/users')).json.users;
      expect(users.map((u: any) => [u.username, u.role, u.ring])).toEqual([
        ['admin', 'admin', false],
        ['eier', 'admin', true],
        ['venn', 'user', true],
      ]);
      expect(users[1].avatar_url).toBe(`${cloud.url}/oauth/bilde/sub-eier?v=1`);
      // Et medlem som fjernes, sperres.
      cloud.state.members = cloud.state.members.slice(0, 1);
      expect((await t.api('POST', '/api/admin/cloud/sync')).json).toMatchObject({ disabled: 1 });
      // Delte lenker bruker Skjold-adressen.
      await t.api('POST', '/api/files/folder', { path: '/Delt' });
      const s = await t.api('POST', '/api/shares', { path: '/Delt', kind: 'link' });
      expect(s.json.url).toMatch(/^https:\/\/drive-hjemme\.eksempel\.no\/s\//);
      expect((await t.api('GET', '/api/system/info', undefined, '')).json.skjold.login).toBe(true);
    } finally {
      await t.stop();
    }
    // Omstart: kobler ikke på nytt, men melder adressene (PUT).
    const f2 = fakes();
    const again = await makeApp({ dir, env: env(), cloud: { spawn: f2.spawn, schedule: f2.schedule } });
    try {
      expect(cloud.state.auto).toHaveLength(1);
      expect(cloud.state.puts).toHaveLength(1);
      expect(cloud.state.puts[0].body).toMatchObject({ kind: 'skjold-drive' });
      expect(f2.spawned).toHaveLength(1);
    } finally {
      await again.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('401 prøver ikke igjen; 503 prøver igjen med ventetid', async () => {
    cloud.state.mode = '401';
    const f = fakes();
    const t = await makeApp({ env: env(), cloud: { spawn: f.spawn, schedule: f.schedule } });
    try {
      expect(cloud.state.auto).toHaveLength(1);
      expect(f.timers).toHaveLength(0);
      await login(t);
      expect((await t.api('GET', '/api/admin/cloud')).json).toMatchObject({ paired: false, auto_state: 'invalid_key' });
    } finally {
      await t.stop();
    }
    cloud.state.mode = '503';
    const f2 = fakes();
    const t2 = await makeApp({ env: env(), cloud: { spawn: f2.spawn, schedule: f2.schedule } });
    try {
      expect(f2.timers.map((x) => x.ms)).toEqual([30_000]);
      cloud.state.mode = 'ok';
      f2.timers[0].fn();
      await t2.app.cloud.pairNow();
      expect((await t2.app.cloud.status()).paired).toBe(true);
    } finally {
      await t2.stop();
    }
  });

  it('Host-injeksjon: bare adresser på hjemmenettet meldes som ny redirect_uri', async () => {
    for (const ok of ['http://localhost:8484', 'http://127.0.0.1', 'http://192.168.1.20:8484', 'http://10.0.0.5', 'http://172.20.1.2', 'http://100.101.102.103', 'http://[fd12:3456::1]', 'http://nas.local', 'http://drive.lan', 'http://skjold-drive:8484']) {
      expect(lokalAdresse(ok), ok).toBe(true);
    }
    for (const nei of ['https://angriper.eksempel.no', 'http://8.8.8.8', 'http://172.32.0.1', 'http://100.128.0.1', 'https://drive.eksempel.no', 'ikke en adresse']) {
      expect(lokalAdresse(nei), nei).toBe(false);
    }
    const t = await makeApp({ env: env() });
    try {
      const før = cloud.state.puts.length;
      const r = await t.api('GET', '/api/auth/skjold/login', undefined, '', { host: 'angriper.eksempel.no', 'x-forwarded-host': 'angriper.eksempel.no' });
      expect(r.status).toBe(302);
      const ru = new URL(String(r.headers.location)).searchParams.get('redirect_uri');
      expect(ru).not.toContain('angriper');
      expect(cloud.state.puts.length).toBe(før);
      expect(JSON.stringify(t.app.ctx.db.getSetting('cloud_web_bases') ?? [])).not.toContain('angriper');
    } finally {
      await t.stop();
    }
  });

  it('Logg inn med Skjold: web og app gir Skjold-økt med ring', async () => {
    const t = await makeApp({ env: env() });
    try {
      cloud.state.members = [{ sub: 'sub-eier', email: 'eier@eksempel.no', name: 'Eier Skjold', role: 'owner' }];
      await t.app.cloud.syncMembers();
      // Appene henter oppsettet først (åpent, uten innlogging).
      const cfg = await t.api('GET', '/api/auth/skjold/config', undefined, '');
      expect(cfg.status).toBe(200);
      expect(cfg.json).toMatchObject({ enabled: true, client_id: 'drive-klient', authorization_endpoint: `${cloud.url}/oauth/authorize`, scope: 'openid profile email' });
      expect(cfg.json.app_redirect_uris).toEqual(['skjolddrive://auth', 'skjolddrive-desktop://auth', 'skjoldkontor://auth', 'skjoldkontor-desktop://auth', 'skjolddokument://auth', 'skjolddokument-desktop://auth', 'skjoldregneark://auth', 'skjoldregneark-desktop://auth', 'skjoldpresentasjon://auth', 'skjoldpresentasjon-desktop://auth']);
      expect(JSON.stringify(cfg.json)).not.toMatch(/hemmelig/);
      // Koblet til Skjold Cloud: «Logg inn med passkey» (universell Skjold-passkey) vises
      expect(cfg.json.passkey).toBe(true);
      expect((await t.api('GET', '/api/system/info', undefined, '')).json.skjold).toEqual({ login: true, passkey: true });
      // Web: redirect til Skjold, så callback med kode.
      const start = await t.api('GET', '/api/auth/skjold/login?return_to=/mappe', undefined, '');
      expect(start.status).toBe(302);
      // Adressen nettleseren brukte, meldes til Skjold Cloud før innloggingen, så redirect_uri er registrert.
      const ru = new URL(String(start.headers.location)).searchParams.get('redirect_uri');
      expect(cloud.state.puts.at(-1)?.body.redirect_uris).toContain(ru);
      // App-adressene ligger blant de 11 første, så en Skjold Cloud med grense på 10 aldri kutter Presentasjon.
      const sendt: string[] = cloud.state.puts.at(-1)?.body.redirect_uris ?? [];
      expect(sendt.slice(0, 10)).toContain('skjoldpresentasjon://auth');
      expect(sendt.indexOf('skjoldpresentasjon://auth')).toBeLessThan(sendt.indexOf(ru!));
      const a = cloud.authorize(String(start.headers.location), { sub: 'sub-eier', email: 'eier@eksempel.no' });
      // Login-CSRF: innloggingen er bundet til nettleseren som startet den. Uten (eller med feil) informasjonskapsel: nei.
      const flyt = String(start.headers['set-cookie']).split(';')[0];
      expect(flyt).toMatch(/^skjold_flyt=.{20,}/);
      expect(String(start.headers['set-cookie'])).toMatch(/HttpOnly; SameSite=Lax/);
      expect((await t.api('GET', `/api/auth/skjold/callback?code=${a.code}&state=${a.state}`, undefined, '', { cookie: 'skjold_flyt=feil' })).status).toBe(400);
      const start2 = await t.api('GET', '/api/auth/skjold/login?return_to=/mappe', undefined, '');
      const a2 = cloud.authorize(String(start2.headers.location), { sub: 'sub-eier', email: 'eier@eksempel.no' });
      expect((await t.api('GET', `/api/auth/skjold/callback?code=${a2.code}&state=${a2.state}`, undefined, '')).status).toBe(400);
      const start3 = await t.api('GET', '/api/auth/skjold/login?return_to=/mappe', undefined, '');
      const a3 = cloud.authorize(String(start3.headers.location), { sub: 'sub-eier', email: 'eier@eksempel.no' });
      const cb = await t.api('GET', `/api/auth/skjold/callback?code=${a3.code}&state=${a3.state}`, undefined, '', { cookie: String(start3.headers['set-cookie']).split(';')[0] });
      expect(cb.status).toBe(302);
      expect(cb.headers.location).toBe('/mappe');
      const cookie = String(cb.headers['set-cookie']).split(';')[0];
      const me = await t.api('GET', '/api/me', undefined, '', { cookie });
      expect(me.json).toMatchObject({ username: 'eier', skjold: true, skjold_session: true, ring: true, name: 'Eier Skjold' });
      // Samme state kan ikke brukes to ganger.
      expect((await t.api('GET', `/api/auth/skjold/callback?code=${a3.code}&state=${a3.state}`, undefined, '', { cookie: String(start3.headers['set-cookie']).split(';')[0] })).status).toBe(400);

      // Appen: egen PKCE med skjolddrive://auth.
      const c = cloud.appCode({ sub: 'sub-eier', email: 'eier@eksempel.no' }, 'skjolddrive://auth');
      const app = await t.api('POST', '/api/auth/skjold/app', { code: c.code, code_verifier: c.verifier, redirect_uri: 'skjolddrive://auth', device_name: 'iPhone' }, '');
      expect(app.status).toBe(200);
      expect(app.json.user).toMatchObject({ username: 'eier', ring: true, skjold_session: true });
      // Ukjent Skjold-konto uten deling: ingen tilgang.
      const u = cloud.appCode({ sub: 'sub-fremmed', email: 'fremmed@eksempel.no' }, 'skjolddrive://auth');
      expect((await t.api('POST', '/api/auth/skjold/app', { code: u.code, code_verifier: u.verifier, redirect_uri: 'skjolddrive://auth' }, '')).status).toBe(403);
    } finally {
      await t.stop();
    }
  });

  it('lagringsgrensen fra Skjold Cloud: tall setter, null fjerner, felt som mangler rører ikke grensen', async () => {
    const t = await makeApp({ env: env() });
    const before = cloud.state.members;
    try {
      const quota = (sub: string) => t.app.ctx.db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE skjold_sub = ?', sub)?.quota_bytes;
      // Ny bruker med grense, og eieren får aldri grense.
      cloud.state.members = [
        { sub: 'sub-eier', email: 'eier@eksempel.no', name: 'Eier Skjold', role: 'owner', quota_bytes: 5000 },
        { sub: 'sub-venn', email: 'venn@eksempel.no', name: 'Venn Skjold', role: 'member', quota_bytes: 1000 },
      ] as any;
      await t.app.cloud.syncMembers();
      expect(quota('sub-venn')).toBe(1000);
      expect(quota('sub-eier')).toBeNull();
      // Admin setter en grense lokalt. Uten feltet fra Cloud blir den stående.
      t.app.ctx.db.run('UPDATE users SET quota_bytes = 2000 WHERE skjold_sub = ?', 'sub-venn');
      cloud.state.members = [{ sub: 'sub-venn', email: 'venn@eksempel.no', name: 'Venn Skjold', role: 'member' }];
      await t.app.cloud.syncMembers();
      expect(quota('sub-venn')).toBe(2000);
      // Eksisterende bruker får ny grense fra Cloud.
      cloud.state.members = [{ sub: 'sub-venn', email: 'venn@eksempel.no', name: 'Venn Skjold', role: 'member', quota_bytes: 3000 }] as any;
      await t.app.cloud.syncMembers();
      expect(quota('sub-venn')).toBe(3000);
      // null = eieren har valgt «ingen grense».
      cloud.state.members = [{ sub: 'sub-venn', email: 'venn@eksempel.no', name: 'Venn Skjold', role: 'member', quota_bytes: null }] as any;
      await t.app.cloud.syncMembers();
      expect(quota('sub-venn')).toBeNull();
    } finally {
      cloud.state.members = before;
      await t.stop();
    }
  });
});
