import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { base32Decode, base32Encode, totpAt, verifyTotp } from '../src/auth.js';

let app: FastifyInstance;
let dir = '';
let token = '';
const auth = () => ({ authorization: `Bearer ${token}` });
const login = (payload: object) => app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang', ...payload } });

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'klang-2fa-'));
  ({ app } = await buildApp({ config: { port: 0, host: '127.0.0.1', dataDir: dir, password: 'klang' }, db: new Db(':memory:') }));
  token = (await login({})).json().token;
});
afterAll(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });

describe('TOTP', () => {
  it('stemmer med RFC 6238-testvektorene', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    expect(base32Decode(secret).toString()).toBe('12345678901234567890');
    expect(totpAt(secret, Math.floor(59 / 30))).toBe('287082');
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(verifyTotp(secret, '081804', 0, 1111111109_000)).toBe(Math.floor(1111111109 / 30));
    expect(verifyTotp(secret, '081804', Math.floor(1111111109 / 30), 1111111109_000)).toBeNull(); // gjenbruk
  });
});

describe('tofaktor ved innlogging', () => {
  let secret = '';
  let recovery: string[] = [];

  it('slås på med en gyldig kode', async () => {
    const setup = (await app.inject({ method: 'POST', url: '/api/me/2fa/setup', headers: auth() })).json();
    expect(setup.uri).toMatch(/^otpauth:\/\/totp\//);
    expect(setup.qr).toContain('<svg');
    secret = setup.secret;
    const bad = await app.inject({ method: 'POST', url: '/api/me/2fa/enable', headers: auth(), payload: { code: '000000' } });
    expect(bad.statusCode).toBe(400);
    const step = Math.floor(Date.now() / 30_000) - 1;
    const ok = await app.inject({ method: 'POST', url: '/api/me/2fa/enable', headers: auth(), payload: { code: totpAt(secret, step) } });
    expect(ok.statusCode).toBe(200);
    recovery = ok.json().recoveryCodes;
    expect(recovery).toHaveLength(8);
    expect(ok.json().user.twoFactor).toBe(true);
    // Gamle økter logges ut, den nye virker.
    expect((await app.inject({ url: '/api/me', headers: auth() })).statusCode).toBe(401);
    token = ok.json().token;
    expect((await app.inject({ url: '/api/me', headers: auth() })).statusCode).toBe(200);
  });

  it('krever kode etter passordet', async () => {
    expect((await login({})).json()).toEqual({ twoFactor: true });
    expect((await login({ code: '123456' })).statusCode).toBe(401);
    const r = await login({ code: totpAt(secret, Math.floor(Date.now() / 30_000)) });
    expect(r.statusCode).toBe(200);
    expect(r.json().token).toBeTruthy();
  });

  it('godtar en reservekode bare én gang', async () => {
    expect((await login({ code: recovery[0].toUpperCase() })).statusCode).toBe(200);
    expect((await login({ code: recovery[0] })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/me/2fa', headers: auth() })).json().recoveryLeft).toBe(7);
  });

  it('slås av med passord', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/me/2fa/disable', headers: auth(), payload: { password: 'feil' } })).statusCode).toBe(400);
    const r = await app.inject({ method: 'POST', url: '/api/me/2fa/disable', headers: auth(), payload: { password: 'klang' } });
    expect(r.json().user.twoFactor).toBe(false);
    expect((await login({})).json().token).toBeTruthy();
  });
});

describe('profilbilde', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);

  it('lagres, vises og slettes', async () => {
    const bad = await app.inject({ method: 'PUT', url: '/api/me/avatar', headers: auth(), payload: { image: `data:text/plain;base64,${Buffer.alloc(200, 65).toString('base64')}` } });
    expect(bad.statusCode).toBe(415);
    const r = await app.inject({ method: 'PUT', url: '/api/me/avatar', headers: auth(), payload: { image: `data:image/png;base64,${png.toString('base64')}` } });
    expect(r.statusCode).toBe(200);
    const { id, avatar } = r.json().user;
    expect(avatar).toBeTruthy();
    const img = await app.inject({ url: `/api/users/${id}/avatar?v=${avatar}&t=${token}` });
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.rawPayload.equals(png)).toBe(true);
    await app.inject({ method: 'DELETE', url: '/api/me/avatar', headers: auth() });
    expect((await app.inject({ url: `/api/users/${id}/avatar?t=${token}` })).statusCode).toBe(404);
  });
});
