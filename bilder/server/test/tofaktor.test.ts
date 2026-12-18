import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, sjekkTotp, totpAt, TotpLager } from '../src/tofaktor.js';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/** Tofaktor med kode (TOTP, RFC 6238) for innlogging med passord. */

describe('TOTP (RFC 6238)', () => {
  it('gir kodene fra testvektorene i RFC 6238 (SHA-1, 6 sifre)', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    // T = 59 s, 1111111109 s og 1234567890 s (de seks siste sifrene i vektorene).
    expect(totpAt(secret, Math.floor(59 / 30))).toBe('287082');
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe('081804');
    expect(totpAt(secret, Math.floor(1234567890 / 30))).toBe('005924');
    expect(base32Decode(secret).toString()).toBe('12345678901234567890');
  });

  it('godtar ett steg klokkeavvik, men ikke samme kode to ganger', () => {
    const secret = base32Encode(Buffer.from('12345678901234567890'));
    const nå = 1_700_000_000_000;
    const step = Math.floor(nå / 30_000);
    expect(sjekkTotp(secret, totpAt(secret, step), 0, nå)).toBe(step);
    expect(sjekkTotp(secret, totpAt(secret, step - 1), 0, nå)).toBe(step - 1);
    expect(sjekkTotp(secret, totpAt(secret, step - 2), 0, nå)).toBeNull();
    expect(sjekkTotp(secret, totpAt(secret, step), step, nå)).toBeNull();
    expect(sjekkTotp(secret, 'abcdef', 0, nå)).toBeNull();
  });

  it('krypterer hemmeligheten', () => {
    const a = new TotpLager('en-hemmelighet');
    const c = a.krypter('JBSWY3DPEHPK3PXP');
    expect(c).not.toContain('JBSWY3DPEHPK3PXP');
    expect(a.dekrypter(c)).toBe('JBSWY3DPEHPK3PXP');
    expect(new TotpLager('en-annen').dekrypter(c)).toBeNull();
  });
});

describe('tofaktor ved innlogging', () => {
  let t: TestApp;
  let secret = '';
  let reserve: string[] = [];
  const kode = (forskyv = 0) => totpAt(secret, Math.floor(Date.now() / 30_000) + forskyv);
  const login = (body: object) => t.api('POST', '/api/auth/login', { email: 'admin@eksempel.no', password: 'hemmelig-passord', ...body });

  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  it('oppsett: krever passordet, og hemmeligheten gjelder først etter en riktig kode', async () => {
    expect((await t.api('GET', '/api/me/2fa')).json).toMatchObject({ enabled: false });
    expect((await t.api('POST', '/api/me/2fa/setup', { password: 'feil' })).status).toBe(401);
    const s = await t.api('POST', '/api/me/2fa/setup', { password: 'hemmelig-passord' });
    expect(s.status).toBe(200);
    secret = s.json.secret;
    expect(s.json.uri).toMatch(/^otpauth:\/\/totp\/Skjold%20Bilder%3Aadmin%40eksempel\.no\?secret=[A-Z2-7]+&issuer=Skjold%20Bilder/);
    // Lagret kryptert, ikke i klartekst.
    const row = (await t.ctx.sql.query<any>('SELECT totp_pending, totp_secret FROM users'))[0];
    expect(row.totp_pending).not.toContain(secret);
    expect(row.totp_secret).toBeNull();
    // Ikke på ennå: innlogging uten kode virker.
    expect((await login({})).status).toBe(200);
    expect((await t.api('POST', '/api/me/2fa/enable', { code: '000000' })).status).toBe(401);
    const e = await t.api('POST', '/api/me/2fa/enable', { code: kode() });
    expect(e.status).toBe(200);
    reserve = e.json.recovery_codes;
    expect(reserve).toHaveLength(10);
    const me = (await t.api('GET', '/api/me')).json;
    expect(me.two_factor).toBe(true);
    expect(JSON.stringify(me)).not.toContain(secret);
    expect((await t.api('GET', '/api/me/2fa')).json).toEqual({ enabled: true, recovery_left: 10, has_password: true });
  });

  it('innlogging ber om koden, og samme kode virker ikke to ganger', async () => {
    let r = await login({});
    expect(r.status).toBe(401);
    expect(r.json).toMatchObject({ two_factor: true });
    expect(r.json.token).toBeUndefined();
    r = await login({ code: '123456' });
    expect(r.status).toBe(401);
    // Koden fra oppsettet er brukt; neste kode virker.
    // Bruk nøyaktig samme kode selv om tidsvinduet skifter mellom kallene.
    const nesteKode = kode(1);
    r = await login({ code: nesteKode });
    expect(r.status).toBe(200);
    expect(r.json.token).toBeTruthy();
    expect((await login({ code: nesteKode })).status).toBe(401);
  });

  it('reservekode virker én gang', async () => {
    expect((await login({ code: reserve[0] })).status).toBe(200);
    expect((await login({ code: reserve[0] })).status).toBe(401);
    expect((await login({ code: reserve[1].replace('-', '').toUpperCase() })).status).toBe(200);
    expect((await t.api('GET', '/api/me/2fa')).json.recovery_left).toBe(8);
  });

  it('nye reservekoder og av krever kode eller passord', async () => {
    expect((await t.api('POST', '/api/me/2fa/recovery', {})).status).toBe(400);
    const r = await t.api('POST', '/api/me/2fa/recovery', { password: 'hemmelig-passord' });
    expect(r.json.recovery_codes).toHaveLength(10);
    expect((await login({ code: reserve[2] })).status).toBe(401);
    expect((await t.api('POST', '/api/me/2fa/disable', { password: 'feil' })).status).toBe(401);
    expect((await t.api('POST', '/api/me/2fa/disable', { code: r.json.recovery_codes[0] })).json).toEqual({ enabled: false });
    expect((await login({})).status).toBe(200);
  });

  it('administratoren kan slå den av for en bruker', async () => {
    await t.api('POST', '/api/me/2fa/setup', { password: 'hemmelig-passord' }).then(async (s) => {
      secret = s.json.secret;
      await t.api('POST', '/api/me/2fa/enable', { code: kode() });
    });
    const me = (await t.api('GET', '/api/me')).json;
    expect(me.two_factor).toBe(true);
    const r = await t.api('PATCH', `/api/admin/users/${me.id}`, { two_factor: false });
    expect(r.json.two_factor).toBe(false);
    expect((await login({})).status).toBe(200);
  });
});
