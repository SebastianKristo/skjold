// Sikkerhetsgjennomgangen: innloggingssperre (også for tofaktorkoden), tokens i loggen, proxyen på reserven.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { request } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { Innloggingssperre, normaliserAdresse, utenTokens } from '../src/auth.js';
import { startProxy } from '../src/cluster/proxy.js';

let app: FastifyInstance;
let dir = '';
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'klang-sikkerhet-'));
  ({ app } = await buildApp({ config: { port: 0, host: '127.0.0.1', dataDir: dir, password: 'klang-passord' }, db: new Db(':memory:') }));
});
afterAll(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });

const logg = (password: string, ip: string, username = 'admin') =>
  app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password }, headers: { 'x-forwarded-for': ip } });

describe('innloggingssperre', () => {
  it('dobbel ventetid etter fem feil, logges', () => {
    const linjer: string[] = [];
    const s = new Innloggingssperre({ logg: (m) => linjer.push(m) });
    for (let i = 0; i < 5; i++) expect(s.feilet('1.1.1.1', 'admin', 0)).toBe(0);
    expect(s.feilet('1.1.1.1', 'admin', 0)).toBe(1000);
    expect(s.feilet('1.1.1.1', 'admin', 0)).toBe(2000);
    expect(linjer.length).toBe(2);
  });

  it('/api/auth/login: sperret etter mange feil, også riktig passord, men ikke fra en annen IP', async () => {
    for (let i = 0; i < 6; i++) expect((await logg('feil', '203.0.113.10')).statusCode).toBe(401);
    expect((await logg('feil', '203.0.113.10')).statusCode).toBe(429);
    expect((await logg('klang-passord', '203.0.113.10')).statusCode).toBe(429);
    expect((await logg('klang-passord', '203.0.113.11')).statusCode).toBe(200);
    expect((await logg('x', '203.0.113.12', 'finnes-ikke')).json().error).toBe('Feil brukernavn eller passord');
  });

  it('brukernavnet alene sperres etter mange feil fra mange IP-er (X-Forwarded-For)', async () => {
    for (let i = 0; i < 21; i++) await logg('feil', `198.51.100.${i}`, 'ingen-slik');
    expect((await logg('feil', '198.51.100.99', 'ingen-slik')).statusCode).toBe(429);
  });
});

describe('%-kodede adresser', () => {
  it('normaliserAdresse dekoder bare vanlige tegn i stien', () => {
    expect(normaliserAdresse('/%61pi/users?q=%61')).toBe('/api/users?q=%61');
    expect(normaliserAdresse('/api%2Fusers')).toBe('/api%2Fusers');
    expect(normaliserAdresse('/api/x/%E2%9C%93')).toBe('/api/x/%E2%9C%93');
  });

  it('/%61pi/… slipper ikke forbi innloggingen', async () => {
    for (const url of ['/%61pi/users', '/api/%75sers', '/%61%70%69/me']) {
      expect((await app.inject({ url })).statusCode).toBe(401);
    }
  });
});

describe('tokens i loggen', () => {
  it('?t= og lignende fjernes fra adressen som logges', () => {
    expect(utenTokens('/api/stream/x?t=hemmelig.sig&maxBitRate=128')).toBe('/api/stream/x?t=…&maxBitRate=128');
    expect(utenTokens('/api/cover/a?size=300&t=abc')).toBe('/api/cover/a?size=300&t=…');
    // Søkeordet (også fra søket på Hjem i Skjold OS) skal ikke i loggen.
    expect(utenTokens('/api/search?q=hemmelig%20ord&remote=false&limit=6')).toBe('/api/search?q=…&remote=false&limit=6');
    expect(utenTokens('/api/x?k=1&code=2')).toBe('/api/x?k=…&code=…');
  });
});

describe('proxyen på reserven', () => {
  const servers: Server[] = [];
  afterAll(() => { for (const s of servers) s.close(); });

  it('sender aldri videre til en annen vert (absolutt adresse eller //vert)', async () => {
    let annenTruffet = false;
    const annen = createServer((_q, r) => { annenTruffet = true; r.end('annen'); });
    const leder = createServer((_q, r) => r.end('leder'));
    servers.push(annen, leder);
    await new Promise<void>((ok) => annen.listen(0, '127.0.0.1', ok));
    await new Promise<void>((ok) => leder.listen(0, '127.0.0.1', ok));
    const ap = (annen.address() as AddressInfo).port;
    const lp = (leder.address() as AddressInfo).port;
    const proxy = await startProxy({ port: 0, host: '127.0.0.1', node: 'hytta', target: () => `http://127.0.0.1:${lp}` });
    servers.push(proxy);
    const pp = (proxy.address() as AddressInfo).port;
    const send = (path: string) => new Promise<{ status: number; body: string }>((ok, no) => {
      const r = request({ host: '127.0.0.1', port: pp, path, method: 'GET' }, (res) => {
        let b = '';
        res.on('data', (c) => { b += c; });
        res.on('end', () => ok({ status: res.statusCode ?? 0, body: b }));
      });
      r.on('error', no);
      r.end();
    });
    expect((await send('/api/health')).body).toBe('leder');
    expect((await send(`http://127.0.0.1:${ap}/hemmelig`)).status).toBe(400);
    expect((await send(`//127.0.0.1:${ap}/hemmelig`)).status).toBe(400);
    expect(annenTruffet).toBe(false);
  });
});

describe('token i adressen (?t=)', () => {
  it('gjelder bare for GET og HEAD, ikke for endringer', async () => {
    const token = (await logg('klang-passord', '203.0.113.50')).json().token as string;
    expect((await app.inject({ url: `/api/me?t=${encodeURIComponent(token)}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: `/api/me/2fa/setup?t=${encodeURIComponent(token)}` })).statusCode).toBe(401);
    expect((await app.inject({ method: 'PATCH', url: `/api/me?t=${encodeURIComponent(token)}`, payload: { displayName: 'x' } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/me/2fa/setup', headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(200);
  });
});
