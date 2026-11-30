import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { lagSjekker } from '../src/tjenestetoken.js';

// Tjenestetoken fra Skjold Cloud i stedet for klyngenøkkelen: Skjold Backup ser klyngen uten nøkkel og adresse.

const nøkkel = (kid: string) => { const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }); return { kid, priv: privateKey as KeyObject, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'ES256' } }; };
const K1 = nøkkel('k1'), FREMMED = nøkkel('k1');
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
let cloud: FastifyInstance, url = '', jwksKall = 0;
const dirs: string[] = [];

function lag(claims: Record<string, unknown> = {}, k = K1) {
  const t = Math.floor(Date.now() / 1000);
  const c = { iss: `${url}/oidc`, aud: 'skjold-server:srv_1', sub: 'skjold-server:srv_backup', typ: 'skjold-tjeneste', kind_fra: 'skjold-backup', konto: 'eier-1', scope: 'backup.les', iat: t, exp: t + 300, ...claims };
  const data = `${b64({ alg: 'ES256', typ: 'JWT', kid: k.kid })}.${b64(c)}`;
  return `${data}.${sign('sha256', Buffer.from(data), { key: k.priv, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

beforeAll(async () => {
  cloud = Fastify();
  cloud.post('/api/cloud/pair/auto', async () => ({
    server_id: 'srv_1', server_secret: 'hemmelig', oidc: { issuer: `${url}/oidc`, client_id: 'k', client_secret: 'h' },
    account: { sub: 'eier-1', email: 'eier@eksempel.no' }, remote: { enabled: false },
  }));
  cloud.put('/api/cloud/servers/:id', async () => ({ ok: true }));
  cloud.get('/api/cloud/servers/:id/members', async () => ({ members: [] }));
  cloud.get('/oidc/.well-known/jwks.json', async () => { jwksKall++; return { keys: [K1.jwk] }; });
  url = await cloud.listen({ port: 0, host: '127.0.0.1' });
});
afterAll(async () => { await cloud.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

async function server(cluster?: { status(): Promise<never>; setPreferred(): void }) {
  const dir = mkdtempSync(join(tmpdir(), 'klang-tt-'));
  dirs.push(dir);
  const built = await buildApp({
    config: { port: 4747, host: '127.0.0.1', dataDir: dir, password: 'klang', adminUser: 'admin', ytmusicSearch: false, cloudKey: 'skk_test_123456', cloudUrl: url },
    db: new Db(':memory:'), cluster,
    cloud: { localUrls: ['http://192.168.1.20:4747'], env: { PATH: '/usr/bin' }, spawn: () => ({ on: () => undefined, kill: () => true }), schedule: () => () => undefined },
  });
  return { ...built, dir };
}
const klynge = (s: { app: FastifyInstance }, token?: string) => s.app.inject({ url: '/api/skjold/klynge', headers: token ? { authorization: `Bearer ${token}` } : {} });

describe('tjenestetoken i Skjold Musikk', () => {
  it('uten kobling til Skjold Cloud avvises alt', async () => {
    const s = await server();
    expect((await klynge(s, lag())).statusCode).toBe(401);
    await s.app.close();
  });

  it('Backup på samme konto ser klyngen med token i stedet for nøkkelen', async () => {
    const status = { me: 'hjem', role: 'leader', leader: 'hjem', nodes: [] };
    const s = await server({ status: async () => status as never, setPreferred: () => undefined });
    await s.cloud.start();
    expect(s.cloud.serverId()).toBe('srv_1');
    // Agenten på samme maskin får server_id og utsteder (ingen hemmeligheter)
    const id = JSON.parse(readFileSync(join(s.dir, 'skjold-cloud-id.json'), 'utf8'));
    expect(id).toEqual({ server_id: 'srv_1', issuer: `${url}/oidc`, konto: 'eier-1' });
    expect(JSON.stringify(id)).not.toContain('hemmelig');

    expect((await klynge(s)).statusCode).toBe(401);
    const r = await klynge(s, lag());
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ enabled: true, server: 'skjold-musikk', leader: 'hjem' });
    expect((await klynge(s, lag({ scope: 'musikk.klynge', kind_fra: 'skjold-musikk' }))).statusCode).toBe(200);
    // feil server, feil scope, feil konto, utløpt, feil nøkkel, OIDC-token
    const t = Math.floor(Date.now() / 1000);
    for (const tok of [lag({ aud: 'skjold-server:srv_annen' }), lag({ scope: 'drive.snarvei' }), lag({ konto: 'en-annen' }),
      lag({ iat: t - 1000, exp: t - 700 }), lag({}, FREMMED), lag({ typ: 'at' })]) {
      expect((await klynge(s, tok)).statusCode).toBe(401);
    }
    // Den vanlige innloggingen gjelder ikke her, og /api/cluster krever fortsatt admin
    expect((await s.app.inject({ url: '/api/cluster', headers: { authorization: `Bearer ${lag()}` } })).statusCode).toBe(401);
    // «Koble fra» fjerner fila
    s.cloud.disconnect();
    expect(existsSync(join(s.dir, 'skjold-cloud-id.json'))).toBe(false);
    expect((await klynge(s, lag())).statusCode).toBe(401);
    await s.app.close();
  });

  it('uten klynge: svarer enabled false', async () => {
    const s = await server();
    await s.cloud.start();
    expect((await klynge(s, lag())).json()).toMatchObject({ enabled: false, server: 'skjold-musikk' });
    await s.app.close();
  });

  it('modulen mellomlagrer nøklene og henter på nytt ved ukjent kid', async () => {
    const før = jwksKall;
    let tid = Date.now();
    const s = lagSjekker({ issuer: `${url}/oidc`, serverId: 'srv_1', now: () => tid });
    expect((await s.sjekk(lag())).ok).toBe(true);
    expect((await s.sjekk(lag())).ok).toBe(true);
    expect(jwksKall - før).toBe(1);
    tid += 31_000;
    expect(await s.sjekk(lag({}, nøkkel('k2')))).toEqual({ ok: false, feil: 'ukjent nøkkel' });
    expect(jwksKall - før).toBe(2);
  });
});
