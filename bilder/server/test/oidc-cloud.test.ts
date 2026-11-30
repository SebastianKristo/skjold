import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/**
 * Falsk Skjold-hjem: OIDC-utsteder (discovery, JWKS med ES256, token, userinfo) og Skjold Cloud
 * (pair/start, pair/poll, members), med formene fra skjold/sky/README.md.
 */
async function fakeSkjold() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const other = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, string>), kid: 'k1', alg: 'ES256', use: 'sig' };
  const codes = new Map<string, { sub: string; email: string; name: string; nonce?: string; challenge: string; client: string; redirect: string }>();
  const state = { approved: false, members: [] as Record<string, string>[], badKey: false, polls: 0, picture: 1 };
  let url = '';
  const f: FastifyInstance = Fastify();
  f.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, body, done) => done(null, Object.fromEntries(new URLSearchParams(String(body)))));

  const idToken = (claims: Record<string, unknown>, key: KeyObject) => {
    const h = Buffer.from(JSON.stringify({ alg: 'ES256', kid: 'k1', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const s = sign('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    return `${h}.${p}.${s}`;
  };

  f.get('/.well-known/openid-configuration', async () => ({
    issuer: url,
    authorization_endpoint: `${url}/oauth/authorize`,
    token_endpoint: `${url}/oauth/token`,
    userinfo_endpoint: `${url}/oauth/userinfo`,
    jwks_uri: `${url}/.well-known/jwks.json`,
    code_challenge_methods_supported: ['S256'],
    id_token_signing_alg_values_supported: ['ES256'],
  }));
  f.get('/.well-known/jwks.json', async () => ({ keys: [jwk] }));
  f.post('/oauth/token', async (req, reply) => {
    const b = req.body as Record<string, string>;
    const basic = Buffer.from(String(req.headers.authorization ?? '').replace('Basic ', ''), 'base64').toString();
    const c = codes.get(b.code);
    codes.delete(b.code);
    if (!c) return reply.code(400).send({ error: 'invalid_grant' });
    if (basic !== `${c.client}:hemmelig-klient`) return reply.code(401).send({ error: 'invalid_client' });
    if (createHash('sha256').update(b.code_verifier).digest('base64url') !== c.challenge) return reply.code(400).send({ error: 'invalid_grant' });
    if (b.redirect_uri !== c.redirect) return reply.code(400).send({ error: 'invalid_grant' });
    const now = Math.floor(Date.now() / 1000);
    return {
      access_token: `at-${c.sub}`,
      token_type: 'Bearer',
      id_token: idToken({ iss: url, aud: c.client, sub: c.sub, exp: now + 3600, iat: now, nonce: c.nonce, email: c.email }, state.badKey ? other : privateKey),
    };
  });
  f.get('/oauth/userinfo', async (req) => {
    const sub = String(req.headers.authorization).replace('Bearer at-', '');
    return { sub, name: sub === 'sub-admin' ? 'Admin Skjold' : 'Ny Person', picture: `/oauth/bilde/${sub}?v=${state.picture}`, email_verified: true };
  });

  f.post('/api/cloud/pair/start', async (req) => {
    const b = req.body as Record<string, any>;
    if (b.kind !== 'skjold-bilder') return { error: 'feil kind' };
    (state as any).start = b;
    return { device_code: 'enhet-1', user_code: 'K7Q2-XM4P', verification_uri: `${url}/koble`, verification_uri_complete: `${url}/koble?kode=K7Q2-XM4P`, expires_in: 600, interval: 3 };
  });
  f.post('/api/cloud/pair/poll', async (req, reply) => {
    state.polls++;
    if ((req.body as any).device_code !== 'enhet-1') return reply.code(400).send({ error: 'expired_token' });
    if (!state.approved) return reply.code(428).send({ error: 'authorization_pending' });
    return {
      server_id: 'srv-1',
      server_secret: 'srv-hemmelig',
      oidc: { issuer: url, client_id: 'sky-klient', client_secret: 'hemmelig-klient' },
      account: { sub: 'sub-admin', email: 'admin@eksempel.no', name: 'Admin Skjold' },
    };
  });
  f.get('/api/cloud/servers/:id/members', async (req, reply) => {
    if (req.headers.authorization !== `Basic ${Buffer.from('srv-1:srv-hemmelig').toString('base64')}`) return reply.code(401).send({});
    return state.members;
  });

  await f.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(f.server.address() as any).port}`;

  /** «Brukeren logger inn hos Skjold»: lag en kode for authorize-adressen serveren sendte oss til. */
  const authorize = (location: string, who: { sub: string; email: string }) => {
    const u = new URL(location);
    expect(u.origin + u.pathname).toBe(`${url}/oauth/authorize`);
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    expect(u.searchParams.get('scope')).toContain('openid');
    const code = randomBytes(8).toString('hex');
    codes.set(code, { ...who, name: '', nonce: u.searchParams.get('nonce') ?? undefined, challenge: u.searchParams.get('code_challenge')!, client: u.searchParams.get('client_id')!, redirect: u.searchParams.get('redirect_uri')! });
    return { code, state: u.searchParams.get('state')!, redirect: u.searchParams.get('redirect_uri')! };
  };
  /** Appens egen flyt: den lager verifier og challenge selv. */
  const appCode = (who: { sub: string; email: string }, client: string, redirect: string) => {
    const verifier = randomBytes(32).toString('base64url');
    const code = randomBytes(8).toString('hex');
    codes.set(code, { ...who, name: '', challenge: createHash('sha256').update(verifier).digest('base64url'), client, redirect });
    return { code, verifier };
  };
  return { get url() { return url; }, state, authorize, appCode, close: () => f.close() };
}

let sk: Awaited<ReturnType<typeof fakeSkjold>>;
beforeAll(async () => {
  sk = await fakeSkjold();
});
afterAll(async () => sk.close());

describe('Logg inn med Skjold (OIDC)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp({ env: { OIDC_ISSUER: sk.url, OIDC_CLIENT_ID: 'klient', OIDC_CLIENT_SECRET: 'hemmelig-klient', PUBLIC_URL: 'https://bilder.eksempel.no' } });
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  it('viser oppsettet til appene', async () => {
    const r = await t.api('GET', '/api/auth/skjold/config', undefined, '');
    expect(r.json).toMatchObject({ enabled: true, issuer: sk.url, client_id: 'klient', authorization_endpoint: `${sk.url}/oauth/authorize` });
  });

  it('web: redirect med PKCE og nonce, callback setter økt og kobler kontoen etter e-post', async () => {
    const start = await t.f.inject({ method: 'GET', url: '/api/auth/skjold/login?return_to=/album' });
    expect(start.statusCode).toBe(302);
    const a = sk.authorize(String(start.headers.location), { sub: 'sub-admin', email: 'admin@eksempel.no' });
    expect(a.redirect).toBe('https://bilder.eksempel.no/api/auth/skjold/callback');
    const cb = await t.f.inject({ method: 'GET', url: `/api/auth/skjold/callback?code=${a.code}&state=${a.state}` });
    expect(cb.statusCode).toBe(302);
    expect(cb.headers.location).toBe('/album');
    const cookie = String(cb.headers['set-cookie']);
    expect(cookie).toContain('Secure');
    const me = await t.f.inject({ method: 'GET', url: '/api/me', headers: { cookie: cookie.split(';')[0] } });
    // Navn og bilde kommer fra Skjold (bildet som hel adresse hos utstederen). Økten er en Skjold-økt, så ringen vises.
    expect(me.json()).toMatchObject({
      email: 'admin@eksempel.no', skjold: true, skjold_session: true, ring: true, role: 'admin',
      name: 'Admin Skjold', avatar_url: `${sk.url}/oauth/bilde/sub-admin?v=1`,
    });
    // Samme bruker med passord: ikke en Skjold-økt, så ingen ring.
    const pw = await t.api('GET', '/api/me');
    expect(pw.json).toMatchObject({ skjold: true, skjold_session: false, ring: false });
    // Samme state kan ikke brukes to ganger.
    const again = await t.f.inject({ method: 'GET', url: `/api/auth/skjold/callback?code=${a.code}&state=${a.state}` });
    expect(again.statusCode).toBe(400);
    expect(again.body).toContain('utløpt eller allerede brukt');
  });

  it('avviser ukjente brukere når automatisk registrering er av', async () => {
    const start = await t.f.inject({ method: 'GET', url: '/api/auth/skjold/login' });
    const a = sk.authorize(String(start.headers.location), { sub: 'sub-fremmed', email: 'fremmed@eksempel.no' });
    const cb = await t.f.inject({ method: 'GET', url: `/api/auth/skjold/callback?code=${a.code}&state=${a.state}` });
    expect(cb.statusCode).toBe(403);
    expect(cb.body).toContain('Skjold Cloud');
  });

  it('avviser id_token med feil signatur', async () => {
    sk.state.badKey = true;
    try {
      const start = await t.f.inject({ method: 'GET', url: '/api/auth/skjold/login' });
      const a = sk.authorize(String(start.headers.location), { sub: 'sub-admin', email: 'admin@eksempel.no' });
      const cb = await t.f.inject({ method: 'GET', url: `/api/auth/skjold/callback?code=${a.code}&state=${a.state}` });
      expect(cb.statusCode).toBe(400);
      expect(cb.body).toContain('Signaturen');
    } finally {
      sk.state.badKey = false;
    }
  });

  it('appen: bytter kode og code_verifier mot token', async () => {
    const c = sk.appCode({ sub: 'sub-admin', email: 'admin@eksempel.no' }, 'klient', 'skjoldbilder://auth');
    const bad = await t.api('POST', '/api/auth/skjold/app', { code: c.code, code_verifier: 'feil', redirect_uri: 'skjoldbilder://auth' }, '');
    expect(bad.status).toBe(401);
    const c2 = sk.appCode({ sub: 'sub-admin', email: 'admin@eksempel.no' }, 'klient', 'skjoldbilder://auth');
    const r = await t.api('POST', '/api/auth/skjold/app', { code: c2.code, code_verifier: c2.verifier, redirect_uri: 'skjoldbilder://auth' }, '');
    expect(r.status).toBe(200);
    expect(r.json.user).toMatchObject({ email: 'admin@eksempel.no', skjold_session: true, ring: true });
    const me = await t.api('GET', '/api/me', undefined, r.json.token);
    expect(me.json).toMatchObject({ skjold_session: true, ring: true });
  });

  it('navn og bilde oppdateres ved innlogging, men et eget bilde beholdes', async () => {
    sk.state.picture = 2;
    const c = sk.appCode({ sub: 'sub-admin', email: 'admin@eksempel.no' }, 'klient', 'skjoldbilder://auth');
    const r = await t.api('POST', '/api/auth/skjold/app', { code: c.code, code_verifier: c.verifier, redirect_uri: 'skjoldbilder://auth' }, '');
    expect(r.json.user.avatar_url).toBe(`${sk.url}/oauth/bilde/sub-admin?v=2`);
    await t.api('PATCH', '/api/me', { avatar_url: 'https://bilder.eksempel.no/mitt-bilde.jpg' });
    sk.state.picture = 3;
    const c2 = sk.appCode({ sub: 'sub-admin', email: 'admin@eksempel.no' }, 'klient', 'skjoldbilder://auth');
    const r2 = await t.api('POST', '/api/auth/skjold/app', { code: c2.code, code_verifier: c2.verifier, redirect_uri: 'skjoldbilder://auth' }, '');
    expect(r2.json.user.avatar_url).toBe('https://bilder.eksempel.no/mitt-bilde.jpg');
    // Tilbake til bildet fra Skjold.
    await t.api('PATCH', '/api/me', { avatar_url: null });
    const c3 = sk.appCode({ sub: 'sub-admin', email: 'admin@eksempel.no' }, 'klient', 'skjoldbilder://auth');
    const r3 = await t.api('POST', '/api/auth/skjold/app', { code: c3.code, code_verifier: c3.verifier, redirect_uri: 'skjoldbilder://auth' }, '');
    expect(r3.json.user.avatar_url).toBe(`${sk.url}/oauth/bilde/sub-admin?v=3`);
    sk.state.picture = 1;
  });

  it('lokal konto: «Koble til Skjold-konto» på web lagrer skjold_sub og gir en Skjold-økt', async () => {
    await t.api('POST', '/api/admin/users', { email: 'lokal@eksempel.no', name: 'Lokal', password: 'lokalt-passord' });
    const login = await t.api('POST', '/api/auth/login', { email: 'lokal@eksempel.no', password: 'lokalt-passord' }, '');
    expect(login.json.user).toMatchObject({ skjold: false, skjold_session: false, ring: false });
    const tok = login.json.token;
    expect((await t.api('POST', '/api/auth/skjold/link', {}, '')).status).toBe(401);
    const start = await t.api('POST', '/api/auth/skjold/link', { return_to: '/innstillinger' }, tok);
    expect(start.status).toBe(200);
    // Skjold-kontoen har en annen e-post enn den lokale kontoen.
    const a = sk.authorize(start.json.url, { sub: 'sub-lokal', email: 'lokal-skjold@eksempel.no' });
    const cb = await t.f.inject({ method: 'GET', url: `/api/auth/skjold/callback?code=${a.code}&state=${a.state}` });
    expect(cb.statusCode).toBe(302);
    expect(cb.headers.location).toBe('/innstillinger');
    const cookie = String(cb.headers['set-cookie']).split(';')[0];
    const me = (await t.f.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).json();
    expect(me).toMatchObject({ email: 'lokal@eksempel.no', skjold: true, skjold_session: true, ring: true, has_password: true });
    // Den gamle passordøkten er fortsatt uten ring.
    expect((await t.api('GET', '/api/me', undefined, tok)).json).toMatchObject({ skjold: true, ring: false });
    // Nå kan brukeren logge inn med Skjold.
    const s2 = await t.f.inject({ method: 'GET', url: '/api/auth/skjold/login' });
    const a2 = sk.authorize(String(s2.headers.location), { sub: 'sub-lokal', email: 'lokal-skjold@eksempel.no' });
    expect((await t.f.inject({ method: 'GET', url: `/api/auth/skjold/callback?code=${a2.code}&state=${a2.state}` })).statusCode).toBe(302);
  });

  it('appen: «Koble til Skjold-konto», og en Skjold-konto kan ikke kobles til to brukere', async () => {
    await t.api('POST', '/api/admin/users', { email: 'app@eksempel.no', name: 'App', password: 'app-passord-1' });
    const tok = (await t.api('POST', '/api/auth/login', { email: 'app@eksempel.no', password: 'app-passord-1' }, '')).json.token;
    const taken = sk.appCode({ sub: 'sub-lokal', email: 'x@eksempel.no' }, 'klient', 'skjoldbilder://auth');
    const dup = await t.api('POST', '/api/auth/skjold/app/link', { code: taken.code, code_verifier: taken.verifier, redirect_uri: 'skjoldbilder://auth' }, tok);
    expect(dup.status).toBe(409);
    const c = sk.appCode({ sub: 'sub-app', email: 'app-skjold@eksempel.no' }, 'klient', 'skjoldbilder://auth');
    const r = await t.api('POST', '/api/auth/skjold/app/link', { code: c.code, code_verifier: c.verifier, redirect_uri: 'skjoldbilder://auth' }, tok);
    expect(r.status).toBe(200);
    expect(r.json.user).toMatchObject({ email: 'app@eksempel.no', skjold: true, skjold_session: true, ring: true, name: 'Ny Person' });
  });
});

describe('Skjold Cloud: kobling med kode og synk av brukere', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp({ env: { OIDC_ISSUER: sk.url, PUBLIC_URL: 'https://bilder.eksempel.no' } });
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  it('uten kobling er Skjold-innlogging av', async () => {
    expect((await t.api('GET', '/api/auth/skjold/config', undefined, '')).json).toEqual({ enabled: false });
  });

  it('kobler til med kode, og får OIDC-klienten og brukerne', async () => {
    const r = await t.api('POST', '/api/admin/cloud/pair', { name: 'Bilder hjemme' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ state: 'pending', user_code: 'K7Q2-XM4P', verification_uri_complete: `${sk.url}/koble?kode=K7Q2-XM4P` });
    const start = (sk.state as any).start;
    expect(start).toMatchObject({ kind: 'skjold-bilder', name: 'Bilder hjemme', urls: { remote: 'https://bilder.eksempel.no' } });
    expect(start.redirect_uris).toEqual(['https://bilder.eksempel.no/api/auth/skjold/callback', 'skjoldbilder://auth']);
    expect((await t.cloud.pollOnce()).state).toBe('pending');

    sk.state.members = [
      { sub: 'sub-admin', email: 'admin@eksempel.no', name: 'Admin Skjold', picture: '/oauth/bilde/sub-admin?v=1', role: 'owner' },
      { sub: 'sub-kari', email: 'kari@eksempel.no', name: 'Kari', role: 'member' },
      { sub: 'sub-ola', email: 'ola@eksempel.no', name: 'Ola', role: 'admin' },
    ];
    sk.state.approved = true;
    expect((await t.cloud.pollOnce()).state).toBe('paired');
    const status = (await t.api('GET', '/api/admin/cloud/pair')).json;
    expect(status).toMatchObject({ paired: true, server_id: 'srv-1' });

    const users = (await t.api('GET', '/api/admin/users')).json;
    expect(users.map((u: any) => [u.email, u.role, u.skjold]).sort()).toEqual([
      ['admin@eksempel.no', 'admin', true],
      ['kari@eksempel.no', 'user', true],
      ['ola@eksempel.no', 'admin', true],
    ]);
    expect(users.find((u: any) => u.email === 'admin@eksempel.no').avatar_url).toBe(`${sk.url}/oauth/bilde/sub-admin?v=1`);

    // Innlogging bruker nå klienten fra koblingen.
    const cfg = (await t.api('GET', '/api/auth/skjold/config', undefined, '')).json;
    expect(cfg).toMatchObject({ enabled: true, client_id: 'sky-klient' });
    const startLogin = await t.f.inject({ method: 'GET', url: '/api/auth/skjold/login' });
    const a = sk.authorize(String(startLogin.headers.location), { sub: 'sub-kari', email: 'kari@eksempel.no' });
    const cb = await t.f.inject({ method: 'GET', url: `/api/auth/skjold/callback?code=${a.code}&state=${a.state}` });
    expect(cb.statusCode).toBe(302);
  });

  it('medlemmer som fjernes i Skjold Cloud, sperres ved neste synk', async () => {
    sk.state.members = sk.state.members.filter((m) => m.sub !== 'sub-kari');
    const r = await t.api('POST', '/api/admin/cloud/sync');
    expect(r.json).toEqual({ created: 0, updated: 2, disabled: 1 });
    const kari = (await t.api('GET', '/api/admin/users')).json.find((u: any) => u.email === 'kari@eksempel.no');
    expect(kari.is_disabled).toBe(true);
  });

  it('synken oppdaterer navn og profilbilde fra Skjold', async () => {
    sk.state.members = sk.state.members.map((m) => (m.sub === 'sub-ola' ? { ...m, name: 'Ola Nordmann', picture: '/oauth/bilde/sub-ola?v=2' } : m));
    await t.api('POST', '/api/admin/cloud/sync');
    const ola = (await t.api('GET', '/api/admin/users')).json.find((u: any) => u.email === 'ola@eksempel.no');
    expect(ola).toMatchObject({ name: 'Ola Nordmann', avatar_url: `${sk.url}/oauth/bilde/sub-ola?v=2`, skjold: true, ring: true });
  });

  it('eieren blir administrator, også når den lokale kontoen var vanlig bruker', async () => {
    await t.api('POST', '/api/admin/users', { email: 'eier@eksempel.no', name: 'Eier lokalt', role: 'user', password: 'eier-passord-1' });
    sk.state.members = [...sk.state.members, { sub: 'sub-eier', email: 'eier@eksempel.no', name: 'Eier', role: 'owner' }];
    await t.api('POST', '/api/admin/cloud/sync');
    const eier = (await t.api('GET', '/api/admin/users')).json.find((u: any) => u.email === 'eier@eksempel.no');
    expect(eier).toMatchObject({ role: 'admin', skjold: true, name: 'Eier' });
  });
});
