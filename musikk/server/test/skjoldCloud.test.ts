import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { lanUrls, pairDelay, tunnelDelay, type ChildLike, type SkjoldCloud } from '../src/skjoldCloud.js';

// En falsk Skjold Cloud (lokal http-server): kobling, oppdatering, medlemmer og OIDC.

const KEY = 'skk_testnokkel_123456';
const SECRET = 'hemmelig-server-secret';
const CLIENT_SECRET = 'hemmelig-client-secret';
const TUNNEL = 'hemmelig-tunnel-token';
const REMOTE = 'https://musikk.eksempel.no';

interface FakeCloud {
  app: FastifyInstance;
  url: string;
  /** Svar på pair/auto, ett per forsøk (det siste gjentas). */
  pairReplies: number[];
  pairs: { auth?: string; body: Record<string, unknown> }[];
  puts: { auth?: string; body: Record<string, unknown> }[];
  members: { sub: string; email?: string; name?: string; picture?: string; role?: string }[];
  /** Det id-tokenet sier om kontoen (navn, e-post, bilde), per sub. */
  profiles: Record<string, { sid?: string; email?: string; name?: string; picture?: string }>;
  nonce: string;
  tokenCalls: { auth?: string; body: Record<string, string> }[];
  /** Svar på pair/auto uten OIDC-klient (slik Skjold Cloud gjør når serveren ikke melder inn redirect-URI-er). */
  noOidc: number;
  /** Oppfør deg som en eldre Skjold Cloud som avviser skjoldklang:// som redirect-URI. */
  rejectApp: boolean;
  /** Ingen Skjold-adresse (tunnel) i koblingen. */
  noRemote: boolean;
}

async function fakeCloud(): Promise<FakeCloud> {
  const app = Fastify();
  const f: FakeCloud = { app, url: '', pairReplies: [200], pairs: [], puts: [], members: [], profiles: {}, nonce: '', tokenCalls: [], noOidc: 0, rejectApp: false, noRemote: false };
  const appUri = (b: unknown) => ((b as { redirect_uris?: string[] }).redirect_uris ?? []).some((u) => u.startsWith('skjoldklang:'));
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, body, done) => done(null, Object.fromEntries(new URLSearchParams(String(body)))));
  app.post('/api/cloud/pair/auto', async (req, reply) => {
    f.pairs.push({ auth: req.headers.authorization, body: req.body as Record<string, unknown> });
    if (req.headers.authorization !== `Bearer ${KEY}`) return reply.status(401).send({ error: 'invalid_client' });
    const status = f.pairReplies.length > 1 ? f.pairReplies.shift()! : f.pairReplies[0]!;
    if (status === 401) return reply.status(401).send({ error: 'invalid_client' });
    if (status !== 200) return reply.status(status).send({ error: 'busy' });
    if (f.rejectApp && appUri(req.body)) return reply.status(400).send({ error: 'invalid_request' });
    const oidc = f.noOidc > 0 ? (f.noOidc--, null) : { issuer: `${f.url}/oidc`, client_id: 'klient-1', client_secret: CLIENT_SECRET };
    return {
      server_id: `srv_${f.pairs.length}`, server_secret: SECRET,
      oidc,
      account: { sub: 'eier-1', email: 'eier@eksempel.no', name: 'Eier Eiersen', picture: 'https://bilde.eksempel.no/eier.png' },
      remote: f.noRemote ? { enabled: false } : { enabled: true, hostname: 'musikk.eksempel.no', url: REMOTE, tunnel_id: 't1', tunnel_token: TUNNEL },
    };
  });
  app.put('/api/cloud/servers/:id', async (req, reply) => {
    f.puts.push({ auth: req.headers.authorization, body: req.body as Record<string, unknown> });
    if (f.rejectApp && appUri(req.body)) return reply.status(400).send({ error: 'invalid_request' });
    return { ok: true };
  });
  app.get('/api/cloud/servers/:id/members', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    if (req.headers.authorization !== `Basic ${Buffer.from(`${id}:${SECRET}`).toString('base64')}`) return reply.status(401).send({});
    return { members: f.members };
  });
  app.post('/api/cloud/servers/srv_1/enhetsoppsett', async (req, reply) => {
    const { sub, ss, sted } = req.body as Record<string, string>;
    if (req.headers.authorization !== 'Basic ' + Buffer.from('srv_1:' + SECRET).toString('base64') ||
        sub !== 'eier-1' || ss !== createHash('sha256').update('egen-okt').digest('base64url').slice(0, 22)) return reply.code(403).send();
    return sted === 'st_abc' ? { kode: 'ABC123' } : { hjem: [{ id: 'st_abc', navn: 'Hjem' }] };
  });
  app.get('/oidc/.well-known/openid-configuration', async () => ({
    issuer: `${f.url}/oidc`, authorization_endpoint: `${f.url}/oidc/authorize`, token_endpoint: `${f.url}/oidc/token`,
  }));
  app.post('/oidc/token', async (req, reply) => {
    const body = req.body as Record<string, string>;
    f.tokenCalls.push({ auth: req.headers.authorization, body });
    // kode-<navn> logger inn kontoen <navn>-1 (kode-eier → eier-1).
    const sub = `${String(body.code).replace(/^kode-/, '')}-1`;
    if (!body.code_verifier) return reply.status(400).send({ error: 'invalid_grant' });
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const claims = { iss: `${f.url}/oidc`, aud: 'klient-1', sub, exp: Math.floor(Date.now() / 1000) + 300, nonce: f.nonce, email: `${sub}@eksempel.no`, name: sub === 'medlem-1' ? 'Mona Medlem' : 'Eier', ...f.profiles[sub] };
    const rett = body.redirect_uri === 'skjoldklang://skjold-login' ? { scope: 'openid skjold.godkjenn', refresh_token: 'privat-test' } : {};
    if (rett.scope) Object.assign(claims, { sid: 'telefon' });
    return { ...rett, access_token: 'a', token_type: 'Bearer', id_token: `${b64({ alg: 'RS256' })}.${b64(claims)}.sig` };
  });
  app.get('/oidc/oauth/app/godkjenn', async (req) => {
    expect(req.headers.authorization).toBe('Bearer a');
    return { ventende: [{ rid: 'abc123', valg: [11,23,56] }] };
  });
  app.post('/oidc/oauth/app/musikk-push', async req => {
    expect(req.headers.authorization).toBe('Bearer a');
    expect(req.body).toEqual({ type: 'ios', token: 'a'.repeat(64) });
    return { aktiv: true };
  });
  app.post('/oidc/oauth/app/godkjenn/abc123', async req => {
    expect(req.body).toEqual({ svar: 23, husk: true });
    return { status: 'godkjent' };
  });
  f.url = await app.listen({ port: 0, host: '127.0.0.1' });
  return f;
}

/** Falsk cloudflared: husker miljø og argumenter, og kan «krasje». */
class FakeChild extends EventEmitter implements ChildLike {
  killed = false;
  constructor(public args: string[], public env: NodeJS.ProcessEnv) { super(); }
  kill() { this.killed = true; return true; }
}

let cloud: FakeCloud;
let dirs: string[] = [];
let spawned: FakeChild[] = [];
let timers: { fn: () => void; ms: number }[] = [];

beforeAll(async () => { cloud = await fakeCloud(); });
afterAll(async () => {
  await cloud.app.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
beforeEach(() => {
  cloud.pairReplies = [200];
  cloud.pairs = [];
  cloud.puts = [];
  cloud.members = [];
  cloud.profiles = {};
  cloud.tokenCalls = [];
  cloud.noOidc = 0;
  cloud.rejectApp = false;
  cloud.noRemote = false;
  spawned = [];
  timers = [];
});

async function server(opts: { db?: Db; key?: string; cloudUrl?: string; publicUrl?: string; localUrls?: string[] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'klang-cloud-'));
  dirs.push(dir);
  const db = opts.db ?? new Db(':memory:');
  const built = await buildApp({
    config: { port: 4747, host: '127.0.0.1', dataDir: dir, password: 'klang', adminUser: 'admin', ytmusicSearch: false, cloudKey: 'key' in opts ? opts.key : KEY, cloudUrl: 'cloudUrl' in opts ? opts.cloudUrl : cloud.url, publicUrl: opts.publicUrl },
    db,
    cloud: {
      localUrls: opts.localUrls ?? ['http://192.168.1.20:4747'],
      env: { PATH: '/usr/bin' },
      spawn: (_cmd, args, o) => { const c = new FakeChild(args, o.env); spawned.push(c); return c; },
      schedule: (fn, ms) => { const t = { fn, ms }; timers.push(t); return () => { timers = timers.filter((x) => x !== t); }; },
    },
  });
  const token = (await built.app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token as string;
  const auth = { authorization: `Bearer ${token}` };
  return { ...built, auth, close: () => built.app.close() };
}

const pairingOf = (c: SkjoldCloud) => c.pairing()!;

describe('Skjold Cloud: adressene som meldes inn', () => {
  it('melder KLANG_PUBLIC_URL som ekstern adresse, så Skjold Cloud kan lage flis til dem det deles med', async () => {
    const s = await server({ publicUrl: 'https://musikk.eksempel.no' });
    await s.cloud.start();
    expect(cloud.pairs[0]!.body).toMatchObject({ urls: { remote: 'https://musikk.eksempel.no', local: ['http://192.168.1.20:4747'] } });
    await s.close();
  });

  it('hopper over Docker-adresser (172.17–31.x) når adressen hjemme finnes', () => {
    const a = (address: string) => ({ address, family: 'IPv4' as const, internal: false, netmask: '', mac: '', cidr: null });
    expect(lanUrls(4747, { eth0: [a('172.18.0.5')] })).toEqual([]);
    expect(lanUrls(4747, { eth0: [a('172.18.0.5')], eth1: [a('192.168.1.20')] })).toEqual(['http://192.168.1.20:4747']);
  });
});

describe('Skjold Cloud: automatisk kobling', () => {
  it('kobler til med SKJOLD_CLOUD_KEY ved oppstart og lagrer svaret', async () => {
    const s = await server();
    await s.cloud.start();
    expect(cloud.pairs).toHaveLength(1);
    const { auth, body } = cloud.pairs[0]!;
    expect(auth).toBe(`Bearer ${KEY}`);
    expect(body).toMatchObject({
      kind: 'skjold-musikk', name: 'Skjold Musikk', port: 4747, upstream: '127.0.0.1',
      urls: { remote: '', local: ['http://192.168.1.20:4747'] },
      // Den dype lenken i appen er alltid med, så Skjold Cloud alltid lager innloggingsklienten.
      redirect_uris: ['http://192.168.1.20:4747/api/auth/skjold/callback', 'skjoldklang://skjold-login'],
    });
    expect(body.instance_id).toMatch(/^[A-Za-z0-9]{32}$/);
    // instance_id lages én gang og er varig.
    expect(s.db.getSetting('skjoldCloud.instanceId')).toBe(body.instance_id);
    expect(pairingOf(s.cloud)).toMatchObject({ server_id: 'srv_1', server_secret: SECRET, auto: true });

    // Navn, versjon og adresser oppdateres med Basic server_id:server_secret, nå med Skjold-adressen.
    expect(cloud.puts).toHaveLength(1);
    expect(cloud.puts[0]!.auth).toBe(`Basic ${Buffer.from(`srv_1:${SECRET}`).toString('base64')}`);
    expect(cloud.puts[0]!.body).toMatchObject({ urls: { remote: REMOTE } });
    expect(cloud.puts[0]!.body.redirect_uris).toContain(`${REMOTE}/api/auth/skjold/callback`);

    // Skjold-adressen blir den offentlige adressen når KLANG_PUBLIC_URL ikke er satt.
    const settings = (await s.app.inject({ url: '/api/settings', headers: s.auth })).json();
    expect(settings.publicUrl).toBe(REMOTE);

    // Admin ser status, men aldri hemmelighetene.
    const res = await s.app.inject({ url: '/api/cloud', headers: s.auth });
    expect(res.json()).toMatchObject({ state: 'paired', paired: true, auto: true, envKey: true, remoteUrl: REMOTE, oidc: true, tunnel: 'running', account: { email: 'eier@eksempel.no' } });
    for (const secret of [SECRET, CLIENT_SECRET, TUNNEL, KEY]) expect(res.body).not.toContain(secret);
    await s.close();
  });

  it('kjører cloudflared med tokenet i miljøet, aldri som argument, og starter på nytt med økende ventetid', async () => {
    const s = await server();
    await s.cloud.start();
    expect(spawned).toHaveLength(1);
    const c = spawned[0]!;
    expect(c.args).toEqual(['tunnel', '--no-autoupdate', 'run']);
    expect(c.args.join(' ')).not.toContain(TUNNEL);
    expect(c.env.TUNNEL_TOKEN).toBe(TUNNEL);
    expect(c.env.PATH).toBe('/usr/bin');

    c.emit('exit', 1);
    expect(timers.map((t) => t.ms)).toEqual([1000]);
    timers.shift()!.fn();
    expect(spawned).toHaveLength(2);
    spawned[1]!.emit('exit', 1);
    expect(timers.map((t) => t.ms)).toEqual([2000]);
    expect([0, 1, 2, 5, 6, 10].map(tunnelDelay)).toEqual([1000, 2000, 4000, 32_000, 60_000, 60_000]);

    // Når serveren stopper, stoppes tunnelen og den startes ikke igjen.
    timers.shift()!.fn();
    await s.close();
    expect(spawned[2]!.killed).toBe(true);
    spawned[2]!.emit('exit', 0);
    expect(timers).toHaveLength(0);
  });

  it('kobler ikke på nytt når serveren allerede er koblet', async () => {
    const db = new Db(':memory:');
    const first = await server({ db });
    await first.cloud.start();
    const id = first.db.getSetting('skjoldCloud.instanceId');
    await first.close();
    expect(cloud.pairs).toHaveLength(1);

    const again = await server({ db });
    await again.cloud.start();
    expect(cloud.pairs).toHaveLength(1);
    expect(again.db.getSetting('skjoldCloud.instanceId')).toBe(id);
    // Ved oppstart oppdateres adressene, og tunnelen startes fra det lagrede svaret.
    expect(cloud.puts).toHaveLength(2);
    expect(spawned.at(-1)!.env.TUNNEL_TOKEN).toBe(TUNNEL);
    await again.close();
  });

  it('uten adresse til Skjold Cloud: sier hva som mangler og prøver ikke igjen', async () => {
    const s = await server({ cloudUrl: undefined });
    await s.cloud.start();
    const st = (await s.app.inject({ url: '/api/cloud', headers: s.auth })).json();
    expect(st).toMatchObject({ state: 'error', paired: false });
    expect(st.message).toMatch(/SKJOLD_CLOUD_URL/);
    expect(timers).toHaveLength(0);
    await s.close();
  });

  it('allerede koblet: bruker den lagrede adressen selv om innstillingen er tom', async () => {
    const db = new Db(':memory:');
    const s = await server({ db });
    await s.cloud.start();
    await s.close();
    const igjen = await server({ db, cloudUrl: undefined });
    await igjen.cloud.start();
    expect(igjen.cloud.paired()).toBe(true);
    expect(igjen.cloud.cloudUrl).toBe(cloud.url);
    await igjen.close();
  });

  it('401: logger det, viser det i admin og prøver ikke igjen før nøkkelen byttes', async () => {
    cloud.pairReplies = [401];
    const db = new Db(':memory:');
    const s = await server({ db });
    await s.cloud.start();
    expect(cloud.pairs).toHaveLength(1);
    expect(timers).toHaveLength(0);
    const st = (await s.app.inject({ url: '/api/cloud', headers: s.auth })).json();
    expect(st).toMatchObject({ state: 'invalid_key', paired: false });
    expect(st.message).toMatch(/ugyldig/);
    await s.close();

    // Ny oppstart med samme nøkkel: ingen nye forsøk.
    const again = await server({ db });
    await again.cloud.start();
    expect(cloud.pairs).toHaveLength(1);

    // En ny nøkkel fra admin prøves med en gang.
    cloud.pairReplies = [200];
    const put = await again.app.inject({ method: 'PUT', url: '/api/cloud', headers: again.auth, payload: { key: KEY } });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ state: 'paired', auto: true, keySaved: true });
    expect(cloud.pairs).toHaveLength(2);
    await again.close();
  });

  it('429 og 5xx: prøver igjen med økende ventetid', async () => {
    cloud.pairReplies = [429, 503, 200];
    const s = await server();
    await s.cloud.start();
    expect(s.cloud.status().state).toBe('waiting');
    expect(timers.map((t) => t.ms)).toEqual([30_000]);
    timers.shift()!.fn();
    await s.cloud.pairNow();
    expect(timers.map((t) => t.ms)).toEqual([60_000]);
    timers.shift()!.fn();
    await s.cloud.pairNow();
    expect(cloud.pairs).toHaveLength(3);
    expect(s.cloud.status().state).toBe('paired');
    expect([0, 1, 2, 5, 6, 20].map(pairDelay)).toEqual([30_000, 60_000, 120_000, 960_000, 1_800_000, 1_800_000]);
    await s.close();
  });

  it('nøkkelen kan legges inn i innstillingene, og «Koble fra» glemmer koblingen', async () => {
    const db = new Db(':memory:');
    const s = await server({ db, key: undefined });
    await s.cloud.start();
    expect(cloud.pairs).toHaveLength(0);
    expect((await s.app.inject({ method: 'PUT', url: '/api/cloud', headers: s.auth, payload: { key: 'feil' } })).statusCode).toBe(400);
    const put = await s.app.inject({ method: 'PUT', url: '/api/cloud', headers: s.auth, payload: { key: KEY } });
    expect(put.json()).toMatchObject({ paired: true });
    // Allerede koblet: ingen ny kobling.
    expect((await s.app.inject({ method: 'PUT', url: '/api/cloud', headers: s.auth, payload: { key: KEY } })).statusCode).toBe(409);
    expect(cloud.pairs).toHaveLength(1);

    const del = await s.app.inject({ method: 'DELETE', url: '/api/cloud', headers: s.auth });
    expect(del.json()).toMatchObject({ paired: false, keySaved: false, tunnel: 'off' });
    expect(spawned[0]!.killed).toBe(true);
    expect(db.getSetting('skjoldCloud.pairing')).toBe('');
    await s.close();
  });

  it('«Koble fra» med SKJOLD_CLOUD_KEY: kobler ikke til igjen med samme nøkkel ved neste oppstart', async () => {
    const db = new Db(':memory:');
    const s = await server({ db });
    await s.cloud.start();
    await s.app.inject({ method: 'DELETE', url: '/api/cloud', headers: s.auth });
    await s.close();
    const again = await server({ db });
    await again.cloud.start();
    expect(cloud.pairs).toHaveLength(1);
    expect(again.cloud.status().state).toBe('off');
    await again.close();
  });

  it('bare admin ser og endrer koblingen', async () => {
    const s = await server({ key: undefined });
    await s.app.inject({ method: 'POST', url: '/api/users', headers: s.auth, payload: { username: 'vanlig', password: 'passord123' } });
    const t = (await s.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'vanlig', password: 'passord123' } })).json().token;
    expect((await s.app.inject({ url: '/api/cloud', headers: { authorization: `Bearer ${t}` } })).statusCode).toBe(403);
    expect((await s.app.inject({ method: 'DELETE', url: '/api/cloud', headers: { authorization: `Bearer ${t}` } })).statusCode).toBe(403);
    expect((await s.app.inject({ url: '/api/cloud' })).statusCode).toBe(401);
    await s.close();
  });
});

describe('Logg inn med Skjold', () => {
  /** Gå gjennom innloggingen slik nettleseren gjør, med `code` som Skjold Cloud gir tilbake. */
  async function loginWith(s: Awaited<ReturnType<typeof server>>, code: string) {
    const start = await s.app.inject({ url: '/api/auth/skjold/start?return=/login' });
    expect(start.statusCode).toBe(302);
    const loc = new URL(start.headers.location as string);
    expect(loc.origin + loc.pathname).toBe(`${cloud.url}/oidc/authorize`);
    expect(loc.searchParams.get('client_id')).toBe('klient-1');
    expect(loc.searchParams.get('redirect_uri')).toBe(`${REMOTE}/api/auth/skjold/callback`);
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
    cloud.nonce = loc.searchParams.get('nonce')!;
    const cb = await s.app.inject({ url: `/api/auth/skjold/callback?code=${code}&state=${loc.searchParams.get('state')}` });
    expect(cb.statusCode).toBe(302);
    return new URL(cb.headers.location as string, 'http://x');
  }

  it('er av før serveren er koblet', async () => {
    const s = await server({ key: undefined });
    expect((await s.app.inject({ url: '/api/auth/public/skjold' })).json()).toMatchObject({ enabled: false, reason: expect.stringMatching(/ikke koblet til Skjold Cloud/) });
    const r = await s.app.inject({ url: '/api/auth/skjold/start' });
    expect(r.headers.location).toMatch(/^\/login\?skjold_error=/);
    await s.close();
  });

  it('eieren logges inn som admin, medlemmer får egen bruker, andre slipper ikke inn', async () => {
    cloud.members = [{ sub: 'eier-1', email: 'eier@eksempel.no', name: 'Eier' }, { sub: 'medlem-1', email: 'mona@eksempel.no', name: 'Mona Medlem' }];
    const s = await server();
    await s.cloud.start();
    expect((await s.app.inject({ url: '/api/auth/public/skjold' })).json()).toEqual({ enabled: true, passkey: true, passkeyAccountUrl: `${cloud.url}/konto/?side=sikkerhet`, app: true, base: REMOTE });

    const owner = await loginWith(s, 'kode-eier');
    expect(owner.pathname).toBe('/login');
    const one = owner.searchParams.get('skjold')!;
    expect(one).toBeTruthy();
    // Klienthemmeligheten går til token-endepunktet, med PKCE.
    expect(cloud.tokenCalls[0]!.auth).toBe(`Basic ${Buffer.from(`klient-1:${CLIENT_SECRET}`).toString('base64')}`);
    expect(cloud.tokenCalls[0]!.body.code_verifier).toBeTruthy();
    const ex = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/exchange', payload: { code: one } });
    expect(ex.statusCode).toBe(200);
    expect(ex.json().user).toMatchObject({ username: 'admin', role: 'admin', skjold: true });
    // Engangskoden virker bare én gang.
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/exchange', payload: { code: one } })).statusCode).toBe(401);

    const member = await loginWith(s, 'kode-medlem');
    const mx = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/exchange', payload: { code: member.searchParams.get('skjold') } });
    // Medlemmet fikk bruker allerede ved medlemssynken (brukernavn fra e-posten i Skjold Cloud).
    expect(mx.json().user).toMatchObject({ username: 'mona', displayName: 'Mona Medlem', role: 'user', skjold: true });

    const stranger = await loginWith(s, 'kode-fremmed');
    expect(stranger.searchParams.get('skjold')).toBeNull();
    expect(stranger.searchParams.get('skjold_error')).toMatch(/ikke tilgang/);
    await s.close();
  });

  it('universell passkey: login_hint=passkey bare med passkey=1', async () => {
    const s = await server();
    await s.cloud.start();
    const start = async (q: string) => new URL((await s.app.inject({ url: `/api/auth/skjold/start?${q}` })).headers.location as string);
    const med = await start('return=/login&passkey=1');
    expect(med.origin + med.pathname).toBe(`${cloud.url}/oidc/authorize`);
    expect(med.searchParams.get('login_hint')).toBe('passkey');
    expect(med.searchParams.get('code_challenge_method')).toBe('S256');
    expect((await start('return=/login')).searchParams.has('login_hint')).toBe(false);
    // Appen: samme hint, med app_challenge og den dype lenken.
    const app = await start(`app=${encodeURIComponent('skjoldklang://skjold-login')}&app_challenge=${'a'.repeat(43)}&passkey=1`);
    expect(app.searchParams.get('login_hint')).toBe('passkey');
    await s.close();
  });

  it('avviser ukjent eller gammel state', async () => {
    const s = await server();
    await s.cloud.start();
    const r = await s.app.inject({ url: '/api/auth/skjold/callback?code=kode-eier&state=finnes-ikke' });
    expect(r.headers.location).toMatch(/skjold_error=/);
    await s.close();
  });
});

describe('Logg inn med Skjold uten fast adresse (Docker uten KLANG_PUBLIC_URL og SKJOLD_LOCAL_URL)', () => {
  const APP_Q = `app=${encodeURIComponent('skjoldklang://skjold-login')}&app_challenge=${'a'.repeat(43)}`;
  /** Server uten Skjold-adresse og uten adresse hjemme, som lytter på en ekte port. */
  async function utenAdresse() {
    cloud.noRemote = true;
    const s = await server({ localUrls: [] });
    await s.cloud.start();
    const base = (await s.app.listen({ port: 0, host: '127.0.0.1' })).replace('localhost', '127.0.0.1');
    return { ...s, base };
  }

  it('bruker adressen appen nådde serveren på, og melder den inn i Skjold Cloud', async () => {
    const s = await utenAdresse();
    const r = await fetch(`${s.base}/api/auth/skjold/start?${APP_Q}`, { redirect: 'manual' });
    expect(r.status).toBe(302);
    const loc = new URL(r.headers.get('location')!);
    expect(loc.origin + loc.pathname).toBe(`${cloud.url}/oidc/authorize`);
    expect(loc.searchParams.get('redirect_uri')).toBe(`${s.base}/api/auth/skjold/callback`);
    const sist = cloud.puts.at(-1)!.body as { redirect_uris: string[]; urls: { local: string[] } };
    expect(sist.redirect_uris).toContain(`${s.base}/api/auth/skjold/callback`);
    expect(sist.urls.local).toContain(s.base);
    // Andre gang: allerede kjent, ingen ny innmelding.
    const n = cloud.puts.length;
    await fetch(`${s.base}/api/auth/skjold/start?${APP_Q}`, { redirect: 'manual' });
    expect(cloud.puts.length).toBe(n);
    await s.close();
  });

  it('bak en proxy: X-Forwarded-Host godtas når serveren svarer der', async () => {
    const s = await utenAdresse();
    const host = new URL(s.base).host;
    const r = await s.app.inject({ url: `/api/auth/skjold/start?return=/login`, headers: { 'x-forwarded-host': host, 'x-forwarded-proto': 'http' } });
    expect(new URL(r.headers.location as string).searchParams.get('redirect_uri')).toBe(`${s.base}/api/auth/skjold/callback`);
    await s.close();
  });

  it('en forfalsket adresse brukes aldri (ingen åpen omdirigering)', async () => {
    const s = await utenAdresse();
    const n = cloud.puts.length;
    const r = await s.app.inject({ url: `/api/auth/skjold/start?${APP_Q}`, headers: { 'x-forwarded-host': '127.0.0.1:1', 'x-forwarded-proto': 'https' } });
    const loc = r.headers.location as string;
    expect(loc.startsWith('skjoldklang://skjold-login?skjold_error=')).toBe(true);
    expect(decodeURIComponent(loc)).toMatch(/Fant ikke adressen til serveren/);
    expect(cloud.puts.length).toBe(n);
    expect(s.cloud.laerteAdresser()).toEqual([]);
    await s.close();
  });

  it('KLANG_PUBLIC_URL overstyrer adressen fra forespørselen', async () => {
    cloud.noRemote = true;
    const s = await server({ localUrls: [], publicUrl: 'https://musikk.eksempel.no' });
    await s.cloud.start();
    const base = (await s.app.listen({ port: 0, host: '127.0.0.1' })).replace('localhost', '127.0.0.1');
    const r = await fetch(`${base}/api/auth/skjold/start?return=/login`, { redirect: 'manual' });
    expect(new URL(r.headers.get('location')!).searchParams.get('redirect_uri')).toBe('https://musikk.eksempel.no/api/auth/skjold/callback');
    expect(s.cloud.laerteAdresser()).toEqual([]);
    await s.close();
  });

  it('SKJOLD_LOCAL_URL overstyrer også', async () => {
    cloud.noRemote = true;
    const s = await server({ localUrls: ['http://192.168.1.20:4747'] });
    await s.cloud.start();
    const r = await s.app.inject({ url: '/api/auth/skjold/start?return=/login', headers: { host: '127.0.0.1:4747' } });
    expect(new URL(r.headers.location as string).searchParams.get('redirect_uri')).toBe('http://192.168.1.20:4747/api/auth/skjold/callback');
    await s.close();
  });
});

describe('Logg inn med Skjold: appen rett til Skjold Cloud (Android)', () => {
  const b64url = (v: string) => createHash('sha256').update(v).digest('base64url');
  const verifier = 'w'.repeat(48);

  it('begin gir adressen hos Skjold Cloud med den dype lenken, finish krever app_verifier', async () => {
    const s = await server();
    await s.cloud.start();
    const begin = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/begin', payload: { app_challenge: b64url(verifier), passkey: true } });
    expect(begin.statusCode).toBe(200);
    const loc = new URL(begin.json().url as string);
    expect(loc.origin + loc.pathname).toBe(`${cloud.url}/oidc/authorize`);
    expect(loc.searchParams.get('redirect_uri')).toBe('skjoldklang://skjold-login');
    expect(loc.searchParams.get('login_hint')).toBe('passkey');
    cloud.nonce = loc.searchParams.get('nonce')!;
    const state = loc.searchParams.get('state')!;

    // Feil app_verifier: avvist, og flyten er brukt opp.
    const bad = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/finish', payload: { code: 'kode-eier', state, app_verifier: 'feil' } });
    expect(bad.statusCode).toBe(401);
    expect(cloud.tokenCalls).toHaveLength(0);
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/finish', payload: { code: 'kode-eier', state, app_verifier: verifier } })).statusCode).toBe(401);

    const again = new URL((await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/begin', payload: { app_challenge: b64url(verifier), godkjenn: true } })).json().url as string);
    expect(again.searchParams.has('login_hint')).toBe(false);
    cloud.nonce = again.searchParams.get('nonce')!;
    const ok = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/finish', payload: { code: 'kode-eier', state: again.searchParams.get('state'), app_verifier: verifier, device: 'android' } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user).toMatchObject({ role: 'admin', skjold: true });
    expect(again.searchParams.get('scope')).toContain('skjold.godkjenn');
    expect(ok.body).not.toContain('privat-test');
    const nokkel = ok.json().godkjenning;
    expect(nokkel).toHaveLength(43);
    const be = (payload: object) => s.app.inject({ method: 'POST', url: '/api/me/godkjenn', headers: { authorization: 'Bearer ' + ok.json().token }, payload });
    const push = { type: 'ios', token: 'a'.repeat(64) };
    expect((await be({ push })).statusCode).toBe(403);
    expect((await be({ nokkel, push })).json()).toEqual({ aktiv: true });
    expect((await be({})).statusCode).toBe(403);
    expect((await be({ nokkel: 'x'.repeat(43) })).statusCode).toBe(403);
    expect((await be({ nokkel })).json().ventende[0].rid).toBe('abc123');
    expect((await be({ nokkel, rid: 'abc123', svar: 23, husk: true })).json().status).toBe('godkjent');
    expect((await be({ nokkel, glem: true })).statusCode).toBe(200);
    expect((await be({ nokkel })).statusCode).toBe(403);
    // Koden byttes med samme redirect_uri som i begin.
    expect(cloud.tokenCalls.at(-1)!.body.redirect_uri).toBe('skjoldklang://skjold-login');

    // En flyt fra begin kan ikke fullføres via web-tilbakekallet.
    const third = new URL((await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/begin', payload: { app_challenge: b64url(verifier) } })).json().url as string);
    const cb = await s.app.inject({ url: `/api/auth/skjold/callback?code=kode-eier&state=${third.searchParams.get('state')}` });
    expect(cb.headers.location).toMatch(/^\/login\?skjold_error=/);

    // Uten app_challenge: avvist.
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/begin', payload: {} })).statusCode).toBe(400);
    await s.close();
  });

  it('begin uten kobling gir en klar feilmelding', async () => {
    const s = await server({ key: undefined });
    const r = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/begin', payload: { app_challenge: b64url(verifier) } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/ikke koblet til Skjold Cloud/);
    await s.close();
  });

  it('en eldre Skjold Cloud som avviser den dype lenken: kobler uten, og appen bruker nettleserflyten', async () => {
    cloud.rejectApp = true;
    const s = await server();
    await s.cloud.start();
    expect(cloud.pairs).toHaveLength(2);
    expect(cloud.pairs[1]!.body.redirect_uris).toEqual(['http://192.168.1.20:4747/api/auth/skjold/callback']);
    expect(s.cloud.status().state).toBe('paired');
    expect((await s.app.inject({ url: '/api/auth/public/skjold' })).json()).toMatchObject({ enabled: true, app: false, base: REMOTE });
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/begin', payload: { app_challenge: b64url(verifier) } })).statusCode).toBe(409);
    await s.close();
  });
});

describe('Skjold Cloud: kobling uten OIDC repareres', () => {
  it('kobler på nytt med nøkkelen én gang når OIDC mangler, og «Logg inn med Skjold» slås på', async () => {
    cloud.noOidc = 1;
    const db = new Db(':memory:');
    const s = await server({ db });
    await s.cloud.start();
    expect(cloud.pairs).toHaveLength(2);
    // Andre gang med samme instance_id, og nå med Skjold-adressen fra første kobling.
    expect(cloud.pairs[1]!.body.instance_id).toBe(cloud.pairs[0]!.body.instance_id);
    expect(cloud.pairs[1]!.body.redirect_uris).toContain(`${REMOTE}/api/auth/skjold/callback`);
    expect(s.cloud.oidcEnabled()).toBe(true);
    expect(s.cloud.serverId()).toBe('srv_2');
    expect((await s.app.inject({ url: '/api/auth/public/skjold' })).json()).toMatchObject({ enabled: true, app: true });
    await s.close();
  });

  it('prøver bare én gang per nøkkel, og forteller admin hva som må gjøres', async () => {
    cloud.noOidc = 5;
    const db = new Db(':memory:');
    const s = await server({ db });
    await s.cloud.start();
    expect(cloud.pairs).toHaveLength(2);
    expect(s.cloud.oidcEnabled()).toBe(false);
    expect(s.cloud.status().message).toMatch(/Koble fra og til igjen/);
    await s.close();
    const again = await server({ db });
    await again.cloud.start();
    expect(cloud.pairs).toHaveLength(2);
    const pub = (await again.app.inject({ url: '/api/auth/public/skjold' })).json();
    expect(pub).toMatchObject({ enabled: false, reason: expect.stringMatching(/uten innlogging/) });
    await again.close();
  });
});

describe('Universell Skjold-bruker', () => {
  type S = Awaited<ReturnType<typeof server>>;
  const b64url = (v: string) => createHash('sha256').update(v).digest('base64url');

  /** Gå gjennom innloggingen. `query` legges til start-adressen. Gir tilbake adressen serveren sendte tilbake til. */
  async function flow(s: S, code: string, query = 'return=/login') {
    const start = await s.app.inject({ url: `/api/auth/skjold/start?${query}` });
    expect(start.statusCode).toBe(302);
    const loc = new URL(start.headers.location as string, 'http://x');
    if (!loc.searchParams.get('state')) return loc;
    cloud.nonce = loc.searchParams.get('nonce')!;
    const cb = await s.app.inject({ url: `/api/auth/skjold/callback?code=${code}&state=${loc.searchParams.get('state')}` });
    expect(cb.statusCode).toBe(302);
    return new URL(cb.headers.location as string, 'http://x');
  }
  async function skjoldLogin(s: S, code: string) {
    const back = await flow(s, code);
    const ex = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/exchange', payload: { code: back.searchParams.get('skjold') } });
    expect(ex.statusCode).toBe(200);
    return ex.json() as { token: string; user: Record<string, unknown> };
  }
  const passwordLogin = async (s: S, username: string, password: string) =>
    (await s.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } })).json() as { token: string; user: Record<string, unknown> };
  const usersOf = async (s: S) => (await s.app.inject({ url: '/api/users', headers: s.auth })).json().users as Record<string, unknown>[];

  it('innlogging kobler en bruker som finnes fra før på e-post, med navn og bilde fra Skjold', async () => {
    const s = await server();
    await s.cloud.start();
    const made = await s.app.inject({ method: 'POST', url: '/api/users', headers: s.auth, payload: { username: 'ola', password: 'passord123', email: 'Ola@Eksempel.no' } });
    expect(made.statusCode).toBe(201);
    const olaId = made.json().user.id;
    cloud.members = [{ sub: 'ola-1', email: 'ola@eksempel.no', name: 'Ola Nordmann' }];
    cloud.profiles['ola-1'] = { email: 'ola@eksempel.no', name: 'Ola Nordmann', picture: 'https://hjem.eksempel.no/oauth/bilde/ola-1?v=1' };
    const r = await skjoldLogin(s, 'kode-ola');
    expect(r.user).toMatchObject({ id: olaId, username: 'ola', displayName: 'Ola Nordmann', skjold: true, picture: 'https://hjem.eksempel.no/oauth/bilde/ola-1?v=1' });
    expect(r.user.avatar).toMatch(/^s/);
    // Ingen ekstra bruker ble laget.
    expect((await usersOf(s)).filter((u) => u.username !== 'admin' && u.username !== 'eier1')).toHaveLength(1);
    await s.close();
  });

  it('navn og bilde oppdateres ved medlemssynk og innlogging, men et eget bilde lastet opp etterpå vinner', async () => {
    cloud.members = [{ sub: 'mona-1', email: 'mona@eksempel.no', name: 'Mona', picture: 'https://hjem.eksempel.no/oauth/bilde/mona-1?v=1' }];
    const s = await server();
    await s.cloud.start();
    const mona = () => usersOf(s).then((l) => l.find((u) => u.username === 'mona')!);
    expect(await mona()).toMatchObject({ displayName: 'Mona', skjold: true, ring: true, picture: 'https://hjem.eksempel.no/oauth/bilde/mona-1?v=1' });

    cloud.members = [{ sub: 'mona-1', email: 'mona@eksempel.no', name: 'Mona Medlem', picture: 'https://hjem.eksempel.no/oauth/bilde/mona-1?v=2' }];
    await s.cloud.syncMembers();
    expect(await mona()).toMatchObject({ displayName: 'Mona Medlem', picture: 'https://hjem.eksempel.no/oauth/bilde/mona-1?v=2' });

    cloud.profiles['mona-1'] = { name: 'Mona M.', email: 'mona@eksempel.no', picture: 'https://hjem.eksempel.no/oauth/bilde/mona-1?v=3' };
    const r = await skjoldLogin(s, 'kode-mona');
    expect(r.user).toMatchObject({ displayName: 'Mona M.', picture: 'https://hjem.eksempel.no/oauth/bilde/mona-1?v=3' });

    // Adressen til profilbildet sender videre til Skjold-bildet (for eldre apper).
    const pic = await s.app.inject({ url: `/api/users/${r.user.id}/avatar?t=${r.token}` });
    expect(pic.statusCode).toBe(302);
    expect(pic.headers.location).toBe('https://hjem.eksempel.no/oauth/bilde/mona-1?v=3');

    // Eget bilde lastet opp etter synken vinner, også når synken kjører igjen med samme bilde.
    await new Promise((ok) => setTimeout(ok, 5));
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]);
    const up = await s.app.inject({ method: 'PUT', url: '/api/me/avatar', headers: { authorization: `Bearer ${r.token}` }, payload: { image: png.toString('base64') } });
    expect(up.json().user).toMatchObject({ picture: null });
    expect(up.json().user.avatar).not.toMatch(/^s/);
    cloud.members = [{ sub: 'mona-1', email: 'mona@eksempel.no', name: 'Mona M.', picture: 'https://hjem.eksempel.no/oauth/bilde/mona-1?v=3' }];
    await s.cloud.syncMembers();
    expect(await mona()).toMatchObject({ picture: null });

    // Et nytt bilde i Skjold (ny versjon) vises igjen.
    await new Promise((ok) => setTimeout(ok, 5));
    cloud.members = [{ sub: 'mona-1', email: 'mona@eksempel.no', name: 'Mona M.', picture: 'https://hjem.eksempel.no/oauth/bilde/mona-1?v=4' }];
    await s.cloud.syncMembers();
    expect(await mona()).toMatchObject({ picture: 'https://hjem.eksempel.no/oauth/bilde/mona-1?v=4' });
    await s.close();
  });

  it('eieren blir administrator, også når kontoen kobles på e-post til en vanlig bruker', async () => {
    const db = new Db(':memory:');
    const first = await server({ db, key: undefined });
    await first.app.inject({ method: 'POST', url: '/api/users', headers: first.auth, payload: { username: 'eier', password: 'passord123', email: 'eier@eksempel.no' } });
    await first.close();
    const s = await server({ db });
    await s.cloud.start();
    const eier = db.getUserByName('eier')!;
    expect(eier).toMatchObject({ role: 'admin', skjold_sub: 'eier-1', skjold_picture: 'https://bilde.eksempel.no/eier.png' });
    // Admin-brukeren som fantes, ble ikke koblet.
    expect(db.getUserByName('admin')!.skjold_sub).toBeNull();
    const r = await skjoldLogin(s, 'kode-eier');
    expect(r.user).toMatchObject({ username: 'eier', role: 'admin' });
    await s.close();
  });

  it('en fremmed Skjold-konto avvises', async () => {
    cloud.members = [{ sub: 'mona-1', email: 'mona@eksempel.no' }];
    const s = await server();
    await s.cloud.start();
    const back = await flow(s, 'kode-fremmed');
    expect(back.searchParams.get('skjold')).toBeNull();
    expect(back.searchParams.get('skjold_error')).toMatch(/ikke tilgang/);
    expect(s.db.getUserBySub('fremmed-1')).toBeUndefined();
    await s.close();
  });

  it('enhetsoppsett bruker bare innlogget Skjold-identitet og økt', async () => {
    cloud.profiles['eier-1'] = { sid: 'egen-okt' };
    const s = await server();
    await s.cloud.start();
    const post = (token: string, sted?: string) => s.app.inject({
      method: 'POST', url: '/api/me/skjold/enhetsoppsett', headers: { authorization: `Bearer ${token}` },
      payload: { sted, sub: 'annen', ss: 'annen' },
    });
    expect((await post('')).statusCode).toBe(401);
    expect((await post((await passwordLogin(s, 'admin', 'klang')).token)).statusCode).toBe(403);
    const { token } = await skjoldLogin(s, 'kode-eier');
    expect((await post(token)).json()).toEqual({ hjem: [{ id: 'st_abc', navn: 'Hjem' }] });
    const svar = await post(token, 'st_abc');
    expect(svar.headers['cache-control']).toBe('no-store');
    expect(svar.json()).toEqual({ kode: 'ABC123' });
    await s.close();
  });

  it('ringen er på bare i Skjold-økter', async () => {
    const s = await server();
    await s.cloud.start();
    // Admin er koblet til eieren, men logget inn med passord: Skjold-bruker, ikke Skjold-økt.
    const pw = await passwordLogin(s, 'admin', 'klang');
    expect(pw.user).toMatchObject({ skjold: true, skjold_session: false, ring: false });
    expect((await s.app.inject({ url: '/api/me', headers: { authorization: `Bearer ${pw.token}` } })).json()).toMatchObject({ skjold: true, skjold_session: false, ring: false });

    const sk = await skjoldLogin(s, 'kode-eier');
    expect(sk.user).toMatchObject({ skjold: true, skjold_session: true, ring: true });
    const meRes = (await s.app.inject({ url: '/api/me', headers: { authorization: `Bearer ${sk.token}` } })).json();
    expect(meRes).toMatchObject({ skjold: true, skjold_session: true, ring: true, picture: 'https://bilde.eksempel.no/eier.png' });

    // En lokal bruker uten Skjold får aldri ring.
    await s.app.inject({ method: 'POST', url: '/api/users', headers: s.auth, payload: { username: 'lokal', password: 'passord123' } });
    const lokal = await passwordLogin(s, 'lokal', 'passord123');
    expect(lokal.user).toMatchObject({ skjold: false, skjold_session: false, ring: false, picture: null });
    const list = await usersOf(s);
    expect(list.find((u) => u.username === 'lokal')).toMatchObject({ ring: false });
    expect(list.find((u) => u.username === 'admin')).toMatchObject({ ring: true });

    // Når serveren kobles fra, er det ikke lenger en Skjold-økt.
    await s.app.inject({ method: 'DELETE', url: '/api/cloud', headers: { authorization: `Bearer ${sk.token}` } });
    expect((await s.app.inject({ url: '/api/me', headers: { authorization: `Bearer ${sk.token}` } })).json()).toMatchObject({ skjold: false, ring: false, picture: null });
    await s.close();
  });

  it('appen: sendes videre til den dype lenken, og engangskoden krever app_verifier', async () => {
    const s = await server();
    await s.cloud.start();
    const verifier = 'v'.repeat(48);
    const q = `app=${encodeURIComponent('skjoldklang://skjold-login')}&app_challenge=${b64url(verifier)}`;
    const back = await flow(s, 'kode-eier', q);
    expect(back.protocol).toBe('skjoldklang:');
    expect(back.href.startsWith('skjoldklang://skjold-login?skjold=')).toBe(true);
    const code = back.searchParams.get('skjold');
    // Uten riktig app_verifier virker ikke koden, og den er brukt opp.
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/exchange', payload: { code, app_verifier: 'feil' } })).statusCode).toBe(401);
    expect((await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/exchange', payload: { code, app_verifier: verifier } })).statusCode).toBe(401);

    const again = await flow(s, 'kode-eier', q);
    const ok = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/exchange', payload: { code: again.searchParams.get('skjold'), app_verifier: verifier, device: 'ios' } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user).toMatchObject({ role: 'admin', ring: true });

    // Uten app_challenge: feil tilbake til appen. Andre skjemaer enn skjoldklang:// godtas ikke.
    const noChallenge = await flow(s, 'kode-eier', `app=${encodeURIComponent('skjoldklang://skjold-login')}`);
    expect(noChallenge.href).toMatch(/^skjoldklang:\/\/skjold-login\?skjold_error=/);
    const evil = await flow(s, 'kode-eier', `app=${encodeURIComponent('https://ond.eksempel.no/x')}&app_challenge=${b64url(verifier)}`);
    expect(evil.origin + evil.pathname).toBe('http://x/login');
    await s.close();
  });

  it('«Koble til Skjold-konto» kobler en lokal bruker og gir en Skjold-økt', async () => {
    cloud.members = [{ sub: 'kari-1', name: 'Kari', picture: 'https://hjem.eksempel.no/oauth/bilde/kari-1?v=1' }];
    cloud.profiles['kari-1'] = { email: 'kari@eksempel.no', name: 'Kari Nordmann' };
    const s = await server();
    // Kari har ikke e-post i medlemslista, så synken lager en egen bruker for henne. Den lokale kontoen kobles i stedet.
    await s.app.inject({ method: 'POST', url: '/api/users', headers: s.auth, payload: { username: 'kari', password: 'passord123' } });
    const kari = await passwordLogin(s, 'kari', 'passord123');
    const ticket = (await s.app.inject({ method: 'POST', url: '/api/me/skjold/link', headers: { authorization: `Bearer ${kari.token}` } })).json().ticket;
    // Før koblingen: ikke koblet til Skjold Cloud ennå.
    expect(ticket).toBeUndefined();
    await s.cloud.start();
    const t2 = (await s.app.inject({ method: 'POST', url: '/api/me/skjold/link', headers: { authorization: `Bearer ${kari.token}` } })).json().ticket as string;
    expect(t2).toBeTruthy();
    // Synken laget allerede en Skjold-bruker for kari-1: koblingen avvises, for kontoen hører til en annen bruker.
    const taken = await flow(s, 'kode-kari', `link=${t2}&return=/login`);
    expect(taken.searchParams.get('skjold_error')).toMatch(/allerede koblet/);

    // Uten den andre brukeren går det.
    s.db.deleteUser(s.db.getUserBySub('kari-1')!.id);
    const t3 = (await s.app.inject({ method: 'POST', url: '/api/me/skjold/link', headers: { authorization: `Bearer ${kari.token}` } })).json().ticket as string;
    const back = await flow(s, 'kode-kari', `link=${t3}&return=/login`);
    const ex = await s.app.inject({ method: 'POST', url: '/api/auth/public/skjold/exchange', payload: { code: back.searchParams.get('skjold') } });
    expect(ex.json().user).toMatchObject({ id: kari.user.id, username: 'kari', displayName: 'Kari Nordmann', email: 'kari@eksempel.no', skjold: true, ring: true, picture: 'https://hjem.eksempel.no/oauth/bilde/kari-1?v=1' });
    // Billetten virker bare én gang.
    const reused = await flow(s, 'kode-kari', `link=${t3}&return=/login`);
    expect(reused.searchParams.get('skjold_error')).toMatch(/gikk ut på tid/);
    await s.close();
  });
});

import { vi } from 'vitest';
import { signToken } from '../src/auth.js';
import { sourceAddress } from '../src/musikkOppsett.js';
import { NavidromeSource } from '../src/sources/navidrome.js';

describe('Førstegangsoppsett', () => {
  it('tolker lokale adresser og bevarer eksplisitte porter og stier', () => {
    expect(sourceAddress('192.168.1.8', 'navidrome')).toBe('http://192.168.1.8:4533');
    expect(sourceAddress('nas.local', 'plex')).toBe('http://nas.local:32400');
    expect(sourceAddress('10.0.0.2', 'jellyfin')).toBe('http://10.0.0.2:8096');
    expect(sourceAddress('10.0.0.2:8888/min/', 'jellyfin')).toBe('http://10.0.0.2:8888/min');
    expect(sourceAddress('music.example.org', 'plex')).toBe('https://music.example.org');
    for (const url of ['http://example.org', 'https://ola:pass@nas', 'file:///tmp', 'nas?token=1', '']) {
      expect(() => sourceAddress(url, 'plex')).toThrow();
    }
  });

  it('viser oppsett én gang per ny konto og krever admin for delt og privat tilgang', async () => {
    const s = await server();
    const url = '/api/music-setup';
    try {
      const member = { sub: 'ada-new', role: 'member', name: 'Ada', email: 'ada@example.org' };
      const u = s.cloud.linkMember(member);
      const headers = { authorization: 'Bearer ' + signToken(s.db.secret(), u.id, u.token_version, undefined, Date.now(), true) };
      const get = async () => (await s.app.inject({ url, headers })).json();
      const post = (payload: object, admin = false) => s.app.inject({ method: 'POST', url: url + (admin ? '/admin' : ''), payload, headers: admin ? s.auth : headers });
      const accept = async (source?: string) => {
        const [r] = (await s.app.inject({ url: url + '/admin', headers: s.auth })).json().requests;
        expect((await post({ action: 'accept', uid: u.id, id: r.id, source }, true)).statusCode).toBe(200);
      };
      for (const id of ['a','b','c']) s.db.upsertSource({ id, kind: 'navidrome', name: id, enabled: true, url: 'https://' + id + '.example.org', priority: 1 });
      s.db.setSetting('sourceUsers', JSON.stringify({ c: [1] }));
      s.library.reload();
      expect((await s.app.inject({ url, headers: s.auth })).json().show).toBe(false);
      expect((await post({ action: 'default', source: 'b' }, true)).statusCode).toBe(200);
      expect(await get()).toMatchObject({ show: true, standard: 'b' });
      await post({ action: 'seen' });
      s.cloud.linkMember(member);
      expect((await get()).show).toBe(false);
      expect(s.library.forUser(u.id).enabled().map(x => x.config.id)).toEqual(['b']);
      expect((await post({ action: 'choose', id: 'c' })).statusCode).toBe(403);
      expect((await s.app.inject({ url: url + '/admin', headers })).statusCode).toBe(403);
      await post({ action: 'request', note: 'c' });
      await accept('c');
      expect((await get()).selected).toBe('c');
      const host = { kind: 'navidrome', url: '192.168.1.9' };
      const connect = { ...host, action: 'connect', username: 'Ada', secret: 'privat-pass' };
      expect((await post(connect)).statusCode).toBe(403);
      await post({ ...host, action: 'approveHost' });
      await accept();
      vi.spyOn(NavidromeSource.prototype, 'ping').mockRejectedValueOnce(Error('nei')).mockResolvedValue({ ok: true, message: undefined, version: '1' });
      expect((await post(connect)).statusCode).toBe(422);
      expect(s.db.listSources()).toHaveLength(3);
      expect((await post(connect)).statusCode).toBe(200);
      const id = (await get()).selected;
      expect(s.library.forUser(u.id).enabled().map(x => x.config.id)).toEqual([id]);
      expect(() => s.library.forUser(1).source(id)).toThrow();
      expect((await s.app.inject({ method: 'PATCH', url: '/api/sources/' + id, headers: s.auth, payload: { users: [] } })).statusCode).toBe(403);
      expect(JSON.stringify(await get())).not.toContain('privat-pass');
      expect(s.library.enabled().some(x => x.config.id === id)).toBe(false);
      expect((await post({ action: 'disconnect', id: 'b' })).statusCode).toBe(403);
      expect((await post({ action: 'disconnect', id })).statusCode).toBe(200);
      expect(s.db.listSources()).toHaveLength(3);
      expect((await get()).selected).toBe('standard');
    } finally {
      vi.restoreAllMocks();
      await s.close();
    }
  });
});
