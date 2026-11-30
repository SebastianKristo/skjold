import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeApp, type TestApp } from './helpers.js';
import { kanPasskey } from '../src/oidc.js';

/**
 * «Godkjenn innlogging»: en falsk Skjold Cloud med scopet skjold.godkjenn, refresh_token (rotasjon),
 * /oauth/app/godkjenn, /oauth/app/koble og /oauth/revoke.
 */
async function fakeCloud() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, string>), kid: 'k1', alg: 'ES256', use: 'sig' };
  const codes = new Map<string, { sub: string; challenge: string; scope: string }>();
  const state = {
    rts: new Map<string, string>(), // gyldig refresh_token → fid
    ats: new Map<string, { fid: string; scope: string }>(),
    revoked: [] as string[],
    refreshes: 0,
    ventende: [{ rid: 'rid123', navn: 'Safari på iPad', sted: 'Oslo, NO', t: 1_800_000_000, valg: [12, 34, 56] }],
    svar: [] as { fid: string; rid: string; svar: unknown }[],
    koble: [] as unknown[],
  };
  let url = '';
  const f: FastifyInstance = Fastify();
  f.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, body, done) => done(null, Object.fromEntries(new URLSearchParams(String(body)))));
  const idToken = (claims: Record<string, unknown>) => {
    const h = Buffer.from(JSON.stringify({ alg: 'ES256', kid: 'k1', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return `${h}.${p}.${sign('sha256', Buffer.from(`${h}.${p}`), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
  };
  const basicOk = (h: unknown) => Buffer.from(String(h ?? '').replace('Basic ', ''), 'base64').toString() === 'drive-klient:klient-hemmelig';
  const nyePar = (fid: string, scope: string) => {
    const access_token = `at-${randomBytes(6).toString('hex')}`;
    const refresh_token = `skr_${randomBytes(24).toString('hex')}`;
    state.ats.set(access_token, { fid, scope });
    state.rts.set(refresh_token, fid);
    return { access_token, refresh_token, expires_in: 300, scope, token_type: 'Bearer' };
  };

  f.get('/.well-known/openid-configuration', async () => ({
    issuer: url,
    authorization_endpoint: `${url}/oauth/authorize`,
    token_endpoint: `${url}/oauth/token`,
    jwks_uri: `${url}/.well-known/jwks.json`,
    revocation_endpoint: `${url}/oauth/revoke`,
    scopes_supported: ['openid', 'profile', 'email', 'skjold.godkjenn'],
  }));
  f.get('/.well-known/jwks.json', async () => ({ keys: [jwk] }));
  f.post('/oauth/token', async (req, reply) => {
    const b = req.body as Record<string, string>;
    if (!basicOk(req.headers.authorization)) return reply.code(401).send({ error: 'invalid_client' });
    if (b.grant_type === 'refresh_token') {
      state.refreshes++;
      const fid = state.rts.get(b.refresh_token);
      if (!fid) return reply.code(400).send({ error: 'invalid_grant' });
      state.rts.delete(b.refresh_token);
      return nyePar(fid, 'openid profile email skjold.godkjenn');
    }
    const c = codes.get(b.code);
    codes.delete(b.code);
    if (!c || createHash('sha256').update(b.code_verifier).digest('base64url') !== c.challenge) return reply.code(400).send({ error: 'invalid_grant' });
    const now = Math.floor(Date.now() / 1000);
    const id_token = idToken({ iss: url, aud: 'drive-klient', sub: c.sub, exp: now + 600, iat: now, email: `${c.sub}@eksempel.no`, email_verified: true, name: 'Eier Skjold' });
    if (!c.scope.includes('skjold.godkjenn')) return { access_token: 'at-gammel', id_token, scope: c.scope };
    return { ...nyePar(`fid-${randomBytes(4).toString('hex')}`, c.scope), id_token };
  });
  f.post('/oauth/revoke', async (req) => {
    const b = req.body as Record<string, string>;
    if (basicOk(req.headers.authorization)) {
      state.revoked.push(b.token);
      state.rts.delete(b.token);
    }
    return {};
  });
  const bearer = (req: { headers: Record<string, unknown> }) => state.ats.get(String(req.headers.authorization ?? '').replace('Bearer ', ''));
  f.get('/oauth/app/godkjenn', async (req, reply) => {
    const a = bearer(req as any);
    if (!a) return reply.code(401).send({ error: 'invalid_token' });
    return { ventende: state.ventende };
  });
  f.post('/oauth/app/godkjenn/:rid', async (req, reply) => {
    const a = bearer(req as any);
    if (!a) return reply.code(401).send({ error: 'invalid_token' });
    const { rid } = req.params as { rid: string };
    const svar = (req.body as { svar: unknown }).svar;
    if (rid !== 'rid123') return reply.code(404).send({ error: 'not_found', error_description: 'forespørselen er utløpt' });
    state.svar.push({ fid: a.fid, rid, svar });
    state.ventende = [];
    return { status: svar === 34 ? 'godkjent' : 'avvist' };
  });
  f.get('/oauth/app/koble', async (req, reply) => {
    if (!bearer(req as any)) return reply.code(401).send({ error: 'invalid_token' });
    const kode = String((req.query as { kode: string }).kode);
    if (kode !== 'ABCD-EFGH') return reply.code(404).send({ error: 'not_found', error_description: 'Koden er ukjent eller utløpt. Be serveren om en ny kode.' });
    return { kode, navn: 'Media hjemme', type: 'Skjold Media', versjon: '1.0', fra: 'Oslo, NO', adresser: ['http://192.168.1.20:7979'], innlogging: true, fjerntilgang: false };
  });
  f.post('/oauth/app/koble', async (req, reply) => {
    if (!bearer(req as any)) return reply.code(401).send({ error: 'invalid_token' });
    state.koble.push(req.body);
    return { status: 'koblet', navn: 'Media hjemme', adresse: '', innlogging: true };
  });

  await f.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(f.server.address() as { port: number }).port}`;
  const appCode = (sub: string, scope: string) => {
    const verifier = randomBytes(32).toString('base64url');
    const code = randomBytes(8).toString('hex');
    codes.set(code, { sub, scope, challenge: createHash('sha256').update(verifier).digest('base64url') });
    return { code, verifier };
  };
  return { get url() { return url; }, state, appCode, close: () => f.close() };
}

let cloud: Awaited<ReturnType<typeof fakeCloud>>;
let t: TestApp;
beforeAll(async () => {
  cloud = await fakeCloud();
  t = await makeApp({ env: { OIDC_ISSUER: cloud.url, OIDC_CLIENT_ID: 'drive-klient', OIDC_CLIENT_SECRET: 'klient-hemmelig', SKJOLD_CLOUD_URL: cloud.url } });
});
afterAll(async () => {
  await t.stop();
  await cloud.close();
});

const loggInn = async (scope = 'openid profile email skjold.godkjenn') => {
  const c = cloud.appCode('sub-eier', scope);
  const r = await t.api('POST', '/api/auth/skjold/app', { code: c.code, code_verifier: c.verifier, redirect_uri: 'skjolddrive://auth', device_name: 'iPhone' }, '');
  expect(r.status).toBe(200);
  return r.json.token as string;
};

describe('Godkjenn innlogging', () => {
  it('ber om skjold.godkjenn når Skjold Cloud har scopet', async () => {
    const cfg = await t.api('GET', '/api/auth/skjold/config', undefined, '');
    expect(cfg.json.scope).toBe('openid profile email skjold.godkjenn');
    const start = await t.api('GET', '/api/auth/skjold/login', undefined, '');
    expect(new URL(String(start.headers.location)).searchParams.get('scope')).toContain('skjold.godkjenn');
  });

  it('universell passkey: login_hint=passkey bare når brukeren ber om det, og bare til Skjold Cloud', async () => {
    const cfg = await t.api('GET', '/api/auth/skjold/config', undefined, '');
    expect(cfg.json.passkey).toBe(true);
    const med = new URL(String((await t.api('GET', '/api/auth/skjold/login?passkey=1&return_to=/mappe', undefined, '')).headers.location));
    expect(med.searchParams.get('login_hint')).toBe('passkey');
    expect(med.searchParams.get('code_challenge_method')).toBe('S256');
    const uten = new URL(String((await t.api('GET', '/api/auth/skjold/login', undefined, '')).headers.location));
    expect(uten.searchParams.has('login_hint')).toBe(false);
    // andre OIDC-utstedere (ikke koblet til Skjold Cloud, uten skjold.godkjenn) får aldri hintet
    expect(kanPasskey({}, { scopes_supported: ['openid', 'profile', 'email'] })).toBe(false);
    expect(kanPasskey({}, null)).toBe(false);
    expect(kanPasskey({ cloud: true }, null)).toBe(true);
    expect(kanPasskey({}, { scopes_supported: ['openid', 'skjold.godkjenn'] })).toBe(true);
  });

  it('gammel innlogging uten scopet: trengerNyInnlogging', async () => {
    const tok = await loggInn('openid profile email');
    const r = await t.api('GET', '/api/skjold/godkjenn', undefined, tok);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ventende: [], trengerNyInnlogging: true, tilgjengelig: true });
    expect((await t.api('POST', '/api/skjold/godkjenn/rid123', { svar: 34 }, tok)).json.trengerNyInnlogging).toBe(true);
    expect((await t.api('GET', '/api/skjold/godkjenn', undefined, '')).status).toBe(401);
  });

  it('viser ventende, godkjenner med riktig tall, og lagrer tokenet kryptert', async () => {
    const tok = await loggInn();
    const rad = t.app.ctx.db.get<{ rt: string }>('SELECT rt FROM skjold_godkjenn');
    expect(rad?.rt).toMatch(/^v1\./);
    expect(rad?.rt).not.toContain('skr_');
    const v = await t.api('GET', '/api/skjold/godkjenn', undefined, tok);
    expect(v.json.ventende).toHaveLength(1);
    expect(v.json.ventende[0]).toMatchObject({ rid: 'rid123', navn: 'Safari på iPad', valg: [12, 34, 56] });
    expect((await t.api('POST', '/api/skjold/godkjenn/rid123', { svar: 'tull' }, tok)).status).toBe(400);
    const s = await t.api('POST', '/api/skjold/godkjenn/rid123', { svar: 34 }, tok);
    expect(s.status).toBe(200);
    expect(s.json).toEqual({ status: 'godkjent' });
    expect((await t.api('POST', '/api/skjold/godkjenn/finnesikke', { svar: 'avvis' }, tok)).status).toBe(404);
  });

  it('fornyer access_token med refresh_token, og trenger ny innlogging når det er trukket tilbake', async () => {
    const tok = await loggInn();
    // tøm access_token-hurtigminnet og tving fornyelse
    (t.app.godkjenn as any).at.clear();
    (t.app.godkjenn as any).cache.clear();
    const før = cloud.state.refreshes;
    expect((await t.api('GET', '/api/skjold/godkjenn', undefined, tok)).status).toBe(200);
    expect(cloud.state.refreshes).toBe(før + 1);
    // «Fjern tilgang» i Skjold Cloud: alle tokens er ugyldige
    cloud.state.rts.clear();
    cloud.state.ats.clear();
    (t.app.godkjenn as any).cache.clear();
    const r = await t.api('GET', '/api/skjold/godkjenn', undefined, tok);
    expect(r.json.trengerNyInnlogging).toBe(true);
    expect(t.app.ctx.db.get('SELECT 1 FROM skjold_godkjenn WHERE token_hash = (SELECT token_hash FROM sessions ORDER BY created_at DESC LIMIT 1)')).toBeUndefined();
  });

  it('skriv inn kode: info og kobling via Skjold Cloud', async () => {
    const tok = await loggInn();
    expect((await t.api('GET', '/api/skjold/koble?kode=AAAA-BBBB', undefined, tok)).status).toBe(404);
    const i = await t.api('GET', '/api/skjold/koble?kode=ABCD-EFGH', undefined, tok);
    expect(i.json).toMatchObject({ navn: 'Media hjemme', type: 'Skjold Media' });
    expect((await t.api('POST', '/api/skjold/koble', { kode: 'ABCD-EFGH', svar: 'kanskje' }, tok)).status).toBe(400);
    const k = await t.api('POST', '/api/skjold/koble', { kode: 'ABCD-EFGH', svar: 'ja' }, tok);
    expect(k.json.status).toBe('koblet');
    expect(cloud.state.koble.at(-1)).toEqual({ kode: 'ABCD-EFGH', svar: 'ja' });
  });

  it('utlogging trekker tilbake tokenet hos Skjold Cloud', async () => {
    const tok = await loggInn();
    expect(t.app.ctx.db.get<{ n: number }>('SELECT count(*) AS n FROM skjold_godkjenn')!.n).toBeGreaterThan(0);
    const før = cloud.state.revoked.length;
    expect((await t.api('POST', '/api/auth/logout', {}, tok)).status).toBe(200);
    expect(cloud.state.revoked.length).toBe(før + 1);
    expect(cloud.state.revoked.at(-1)).toMatch(/^skr_/);
  });
});
