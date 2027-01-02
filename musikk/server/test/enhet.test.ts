import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { lagSjekker } from '../src/tjenestetoken.js';

// Delt oppsett: Skjold-enhetene i et hjem på samme Skjold-konto bruker Musikk, Podme og Lyrion uten eget oppsett.

const nøkkel = (kid: string) => { const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }); return { kid, priv: privateKey as KeyObject, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256' } }; };
const K1 = nøkkel('k1');
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
let cloud: FastifyInstance, url = '';
const dirs: string[] = [];

/** Tjenestetoken slik Skjold Cloud lager det for en enhet (GET /enhet/musikk i workeren). */
function enhetToken(claims: Record<string, unknown> = {}) {
  const t = Math.floor(Date.now() / 1000);
  const c = { iss: `${url}/oidc`, aud: 'skjold-server:srv_1', sub: 'skjold-enhet:s1-stue', typ: 'skjold-tjeneste', kind_fra: 'skjold-enhet', konto: 'eier-1', scope: 'musikk.enhet', iat: t, exp: t + 300, ...claims };
  const data = `${b64({ alg: 'ES256', typ: 'JWT', kid: K1.kid })}.${b64(c)}`;
  return `${data}.${sign('sha256', Buffer.from(data), { key: K1.priv, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

beforeAll(async () => {
  cloud = Fastify();
  cloud.post('/api/cloud/pair/auto', async () => ({
    server_id: 'srv_1', server_secret: 'hemmelig', oidc: { issuer: `${url}/oidc`, client_id: 'k', client_secret: 'h' },
    account: { sub: 'eier-1', email: 'eier@eksempel.no' }, remote: { enabled: false },
  }));
  cloud.put('/api/cloud/servers/:id', async () => ({ ok: true }));
  cloud.get('/api/cloud/servers/:id/members', async () => ({ members: [] }));
  cloud.get('/oidc/.well-known/jwks.json', async () => ({ keys: [K1.jwk] }));
  url = await cloud.listen({ port: 0, host: '127.0.0.1' });
});
afterAll(async () => { await cloud.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

async function server(podme = false) {
  const dir = mkdtempSync(join(tmpdir(), 'klang-enhet-'));
  dirs.push(dir);
  const db = new Db(':memory:');
  if (podme) {
    db.setSetting('podmeEmail', 'lytter@eksempel.no');
    db.setSetting('podmePassword', 'passord');
    db.setSetting('podmeTokens', JSON.stringify({ access_token: 'podme-tilgang', refresh_token: 'podme-fornyelse', expiration_time: Math.floor(Date.now() / 1000) + 3600 }));
  }
  const built = await buildApp({
    config: { port: 4747, host: '127.0.0.1', dataDir: dir, password: 'klang', adminUser: 'admin', ytmusicSearch: false, cloudKey: 'skk_test_123456', cloudUrl: url },
    db,
    cloud: { localUrls: ['http://192.168.1.20:4747'], env: { PATH: '/usr/bin' }, spawn: () => ({ on: () => undefined, kill: () => true }), schedule: () => () => undefined },
  });
  await built.cloud.start();
  return built;
}
const auth = (token?: string) => (token ? { authorization: `Bearer ${token}` } : {});

describe('Skjold-enhetene og delt oppsett', () => {
  it('enheten melder seg med tjenestetoken: Lyrion og enheten fylles inn når de mangler', async () => {
    const s = await server();
    const r = await s.app.inject({ method: 'POST', url: '/api/skjold/enhet', headers: auth(enhetToken()), payload: { navn: 'Stue', base: 'http://192.168.1.20:8765', lyrion: '192.168.1.20:9000' } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ server: 'skjold-musikk', via: 'skjold-cloud', lyrion: 'http://192.168.1.20:9000', fylt: ['lyrion', 'enhet'], podme: { configured: false } });
    // Andre gang: ingenting nytt, og det brukeren har skrevet inn selv, overskrives ikke
    s.db.setSetting('lmsUrl', 'http://192.168.1.30:9000');
    const r2 = await s.app.inject({ method: 'POST', url: '/api/skjold/enhet', headers: auth(enhetToken()), payload: { base: '192.168.1.20:8765', lyrion: '192.168.1.40:9000' } });
    expect(r2.json()).toMatchObject({ lyrion: 'http://192.168.1.30:9000', fylt: [] });
    expect(s.db.getSetting('skjoldHosts')).toBe('http://192.168.1.20:8765');
    // Rare adresser godtas ikke
    const r3 = await s.app.inject({ method: 'POST', url: '/api/skjold/enhet', headers: auth(enhetToken()), payload: { base: 'http://x@192.168.1.50/sti' } });
    expect(r3.json().fylt).toEqual([]);
    await s.app.close();
  });

  it('uten gyldig token: 401, og enhetens token gjelder ikke resten av API-et', async () => {
    const s = await server();
    expect((await s.app.inject({ method: 'POST', url: '/api/skjold/enhet', payload: {} })).statusCode).toBe(401);
    const t = Math.floor(Date.now() / 1000);
    for (const tok of [enhetToken({ konto: 'en-annen' }), enhetToken({ aud: 'skjold-server:srv_annen' }), enhetToken({ scope: 'musikk.klynge' }),
      enhetToken({ iat: t - 1000, exp: t - 700 }), enhetToken({ sub: 'skjold-server:srv_2' })]) {
      expect((await s.app.inject({ method: 'POST', url: '/api/skjold/enhet', headers: auth(tok), payload: {} })).statusCode).toBe(401);
    }
    // En enhet kan ikke se klyngen, og ikke bruke vanlige endepunkter
    expect((await s.app.inject({ url: '/api/skjold/klynge', headers: auth(enhetToken()) })).statusCode).toBe(401);
    expect((await s.app.inject({ url: '/api/podme', headers: auth(enhetToken()) })).statusCode).toBe(401);
    await s.app.close();
  });

  it('innlogging for Skjold-appen: bare med tjenestetoken, og tokenet virker som en vanlig innlogging', async () => {
    const s = await server();
    const r = await s.app.inject({ method: 'POST', url: '/api/skjold/enhet/innlogging', headers: auth(enhetToken()), payload: { navn: 'Stue' } });
    expect(r.statusCode).toBe(200);
    const { token, user } = r.json();
    expect(user).toMatchObject({ username: 'admin', role: 'admin', skjold_session: false, ring: false });
    expect((await s.app.inject({ url: '/api/me', headers: auth(token) })).statusCode).toBe(200);
    // Med en vanlig innlogging kan man ikke lage nye innlogginger her
    expect((await s.app.inject({ method: 'POST', url: '/api/skjold/enhet/innlogging', headers: auth(token) })).statusCode).toBe(403);
    // Men den vanlige innloggingen kan melde enheten (manuelt oppsett uten Skjold Cloud)
    const hei = await s.app.inject({ method: 'POST', url: '/api/skjold/enhet', headers: auth(token), payload: {} });
    expect(hei.json()).toMatchObject({ via: 'innlogging', server: 'skjold-musikk' });
    await s.app.close();
  });

  it('Podme lånes: bare tilgangsnøkkelen, aldri fornyelsesnøkkelen eller passordet', async () => {
    const s = await server(true);
    const r = await s.app.inject({ url: '/api/skjold/enhet/podme', headers: auth(enhetToken()) });
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    const j = r.json();
    expect(j).toMatchObject({ configured: true, access_token: 'podme-tilgang' });
    expect(j.expiration_time).toBeGreaterThan(Date.now() / 1000);
    expect(JSON.stringify(j)).not.toMatch(/fornyelse|passord/);
    await s.app.close();
  });

  it('Podme uten oppsett: configured false', async () => {
    const s = await server();
    expect((await s.app.inject({ url: '/api/skjold/enhet/podme', headers: auth(enhetToken()) })).json()).toEqual({ configured: false });
    await s.app.close();
  });

  it('modulen: en server kan ikke låne enhetens scope, og en enhet kan ikke få serverens', async () => {
    const sj = lagSjekker({ issuer: `${url}/oidc`, serverId: 'srv_1' });
    expect(await sj.sjekk(enhetToken(), { scope: 'musikk.enhet' })).toMatchObject({ ok: true, enhet: true, fra: 's1-stue' });
    expect((await sj.sjekk(enhetToken({ sub: 'skjold-server:srv_2' }), { scope: 'musikk.enhet' })).ok).toBe(false);
    expect((await sj.sjekk(enhetToken({ scope: 'backup.les' }), { scope: 'backup.les' })).ok).toBe(false);
  });
});
