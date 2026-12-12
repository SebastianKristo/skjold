// Tofaktor med kode (TOTP, RFC 6238) og reservekoder.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, totpAt, verifyTotp } from '../src/auth.js';
import { addUser, makeApp, setupAdmin, type TestApp } from './helpers.js';

const nå = () => totpAt(hemmelighet, Math.floor(Date.now() / 30_000));
let hemmelighet = '';

describe('TOTP (RFC 6238)', () => {
  it('gir testvektorene fra RFC 6238 (SHA-1, de seks siste sifrene)', () => {
    const s = base32Encode(Buffer.from('12345678901234567890'));
    expect(base32Decode(s).toString()).toBe('12345678901234567890');
    expect(totpAt(s, Math.floor(59 / 30))).toBe('287082');
    expect(totpAt(s, Math.floor(1111111109 / 30))).toBe('081804');
    expect(totpAt(s, Math.floor(1234567890 / 30))).toBe('005924');
    expect(totpAt(s, Math.floor(2000000000 / 30))).toBe('279037');
  });

  it('godtar ett steg før og etter, men ikke eldre, og ikke samme steg to ganger', () => {
    const s = base32Encode(Buffer.from('12345678901234567890'));
    const t = 1111111109_000;
    const steg = Math.floor(t / 30_000);
    expect(verifyTotp(s, totpAt(s, steg), 0, t)).toBe(steg);
    expect(verifyTotp(s, totpAt(s, steg - 1), 0, t)).toBe(steg - 1);
    expect(verifyTotp(s, totpAt(s, steg + 1), 0, t)).toBe(steg + 1);
    expect(verifyTotp(s, totpAt(s, steg - 2), 0, t)).toBeNull();
    expect(verifyTotp(s, totpAt(s, steg), steg, t)).toBeNull();
    expect(verifyTotp(s, '12345', 0, t)).toBeNull();
    expect(verifyTotp(s, 'abcdef', 0, t)).toBeNull();
  });
});

describe('tofaktor i Drive', () => {
  let t: TestApp;
  let ola: { token: string; user: any };
  let reserve: string[] = [];
  const login = (code?: string, ip = '198.51.100.1') =>
    t.api('POST', '/api/auth/login', { username: 'kari', password: 'hemmelig-passord', ...(code !== undefined ? { code } : {}) }, '', { 'x-forwarded-for': ip });

  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
    ola = await addUser(t, 'ola');
  });
  afterAll(() => t.stop());

  it('oppsett: hemmelighet og QR-adresse én gang, på krever kode og passord, og gir reservekoder', async () => {
    expect((await t.api('GET', '/api/me/2fa')).json).toMatchObject({ enabled: false, recovery_left: 0 });
    expect((await t.api('POST', '/api/me/2fa/enable', { code: '123456', password: 'hemmelig-passord' })).status).toBe(400);
    const s = await t.api('POST', '/api/me/2fa/setup');
    expect(s.status).toBe(200);
    expect(s.json.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(s.json.uri).toMatch(/^otpauth:\/\/totp\/Skjold%20Drive%3Akari%40eksempel\.no\?secret=[A-Z2-7]{32}&issuer=Skjold%20Drive/);
    hemmelighet = s.json.secret;
    expect((await t.api('POST', '/api/me/2fa/enable', { code: '000000', password: 'hemmelig-passord' })).status).toBe(400);
    expect((await t.api('POST', '/api/me/2fa/enable', { code: nå(), password: 'feil-passord' })).status).toBe(403);
    const e = await t.api('POST', '/api/me/2fa/enable', { code: nå(), password: 'hemmelig-passord' });
    expect(e.status).toBe(200);
    expect(e.json.recovery_codes).toHaveLength(10);
    expect(e.json.recovery_codes[0]).toMatch(/^[a-z0-9]{4}-[a-z0-9]{4}$/);
    expect(e.json.user.two_factor).toBe(true);
    reserve = e.json.recovery_codes;
    expect((await t.api('GET', '/api/me/2fa')).json).toMatchObject({ enabled: true, recovery_left: 10 });
    // Økta som slo det på, virker fortsatt.
    expect((await t.api('GET', '/api/me')).status).toBe(200);
    // Nytt oppsett mens det er på: 409.
    expect((await t.api('POST', '/api/me/2fa/setup')).status).toBe(409);
  });

  it('hemmeligheten og reservekodene er aldri med i andre svar', async () => {
    for (const url of ['/api/me', '/api/admin/users', '/api/me/2fa', '/api/users/search?q=']) {
      const r = await t.api('GET', url, undefined, url.includes('search') ? ola.token : undefined);
      expect(r.status).toBe(200);
      expect(r.body).not.toContain(hemmelighet);
      expect(r.body).not.toMatch(/totp/);
    }
    const admin = await t.api('GET', '/api/admin/users');
    expect(admin.json.users.find((u: any) => u.username === 'kari').two_factor).toBe(true);
    expect(admin.json.users.find((u: any) => u.username === 'ola').two_factor).toBe(false);
  });

  it('innlogging: passord alene gir two_factor, så kode; samme kode kan ikke brukes to ganger', async () => {
    const uten = await login();
    expect(uten.status).toBe(401);
    expect(uten.json).toMatchObject({ two_factor: true });
    expect(uten.json.token).toBeUndefined();
    const feil = await login('000000');
    expect(feil.status).toBe(401);
    expect(feil.json.two_factor).toBe(true);
    // Feil passord sier ingenting om tofaktor.
    const feilPassord = await t.api('POST', '/api/auth/login', { username: 'kari', password: 'nei', code: nå() }, '', { 'x-forwarded-for': '198.51.100.1' });
    expect(feilPassord.status).toBe(401);
    expect(feilPassord.json.two_factor).toBeUndefined();
    // Koden fra oppsettet er brukt; vent ikke på neste steg, bruk neste steg direkte (±1 er lov).
    const neste = totpAt(hemmelighet, Math.floor(Date.now() / 30_000) + 1);
    const ok = await login(neste);
    expect(ok.status).toBe(200);
    expect(ok.json.token).toBeTruthy();
    expect(ok.json.user.two_factor).toBe(true);
    expect((await login(neste)).status).toBe(401);
  });

  it('reservekode virker én gang', async () => {
    const r = await login(reserve[0]!.toUpperCase());
    expect(r.status).toBe(200);
    expect((await login(reserve[0]!)).status).toBe(401);
    expect((await t.api('GET', '/api/me/2fa')).json.recovery_left).toBe(9);
  });

  it('mange feil koder gir sperre (429)', async () => {
    const ip = '198.51.100.99';
    let siste = 0;
    for (let i = 0; i < 8; i++) siste = (await login('111111', ip)).status;
    expect(siste).toBe(429);
  });

  it('app-passord (WebDAV) virker fortsatt uten kode', async () => {
    const ap = await t.api('POST', '/api/me/app-passwords', { name: 'Finder' });
    const basic = Buffer.from(`kari:${ap.json.password}`).toString('base64');
    const r = await t.app.f.inject({ method: 'PROPFIND', url: '/dav/', headers: { authorization: `Basic ${basic}`, depth: '0' } });
    expect(r.statusCode).toBe(207);
  });

  it('nye reservekoder og av krever passord og kode', async () => {
    expect((await t.api('POST', '/api/me/2fa/recovery', { password: 'hemmelig-passord', code: '000000' })).status).toBe(403);
    const ny = await t.api('POST', '/api/me/2fa/recovery', { password: 'hemmelig-passord', code: reserve[1] });
    expect(ny.status).toBe(200);
    expect(ny.json.recovery_codes).toHaveLength(10);
    // De gamle virker ikke lenger.
    expect((await login(reserve[2]!)).status).toBe(401);
    expect((await t.api('POST', '/api/me/2fa/disable', { password: 'feil', code: ny.json.recovery_codes[0] })).status).toBe(403);
    const av = await t.api('POST', '/api/me/2fa/disable', { password: 'hemmelig-passord', code: ny.json.recovery_codes[0] });
    expect(av.status).toBe(200);
    expect(av.json.user.two_factor).toBe(false);
    expect((await login(undefined, '198.51.100.50')).status).toBe(200);
  });

  it('administratoren kan slå av tofaktor for en bruker som har mistet telefonen', async () => {
    const s = await t.api('POST', '/api/me/2fa/setup', undefined, ola.token);
    const kode = totpAt(s.json.secret, Math.floor(Date.now() / 30_000));
    expect((await t.api('POST', '/api/me/2fa/enable', { code: kode, password: 'annet-passord' }, ola.token)).status).toBe(200);
    const før = await t.api('POST', '/api/auth/login', { username: 'ola', password: 'annet-passord' }, '');
    expect(før.json.two_factor).toBe(true);
    // Vanlige brukere kan ikke.
    expect((await t.api('PATCH', `/api/admin/users/${ola.user.id}`, { two_factor: false }, ola.token)).status).toBe(403);
    const r = await t.api('PATCH', `/api/admin/users/${ola.user.id}`, { two_factor: false });
    expect(r.json.two_factor).toBe(false);
    expect((await t.api('POST', '/api/auth/login', { username: 'ola', password: 'annet-passord' }, '')).status).toBe(200);
  });

  it('uten passord (bare Skjold) kan ikke tofaktor slås på', async () => {
    const c = await t.api('POST', '/api/admin/users', { username: 'per', name: 'Per' });
    expect(c.status).toBe(200);
    // Ingen innlogging mulig uten passord her; sjekk regelen direkte med en økt.
    const { createSession } = await import('../src/auth.js');
    const tok = createSession(t.app.ctx.db, c.json.id, {});
    const r = await t.api('POST', '/api/me/2fa/setup', undefined, tok);
    expect(r.status).toBe(400);
  });
});
