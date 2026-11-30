// Sikkerhetsgjennomgangen: innloggingssperre, delte lenker med passord, trygge filtyper og return_to.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { Innloggingssperre, safeReturn } from '../src/auth.js';
import { trygMediaType } from '../src/http.js';
import { makeApp, makeImage, setupAdmin, type TestApp } from './helpers.js';

describe('sikkerhet i Bilder', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  const logg = (body: unknown, ip: string) =>
    t.f.inject({ method: 'POST', url: '/api/auth/login', payload: body as any, headers: { 'x-forwarded-for': ip } });

  it('innlogging: sperres etter fem feil per IP + e-post, også riktig passord, men ikke fra en annen IP', async () => {
    for (let i = 0; i < 6; i++) expect((await logg({ email: 'admin@eksempel.no', password: 'feil' }, '203.0.113.5')).statusCode).toBe(401);
    const s = await logg({ email: 'admin@eksempel.no', password: 'feil' }, '203.0.113.5');
    expect(s.statusCode).toBe(429);
    expect((await logg({ email: 'admin@eksempel.no', password: 'hemmelig-passord' }, '203.0.113.5')).statusCode).toBe(429);
    expect((await logg({ email: 'admin@eksempel.no', password: 'hemmelig-passord' }, '203.0.113.6')).statusCode).toBe(200);
    expect((await logg({ email: 'finnes.ikke@eksempel.no', password: 'x' }, '203.0.113.9')).json().error).toBe('Feil e-post eller passord');
  });

  it('delt lenke med passord: sperres etter mange feil', async () => {
    const file = await makeImage(t.dir, 'a.jpg');
    const up = await t.upload(readFileSync(file), 'a.jpg');
    const l = await t.api('POST', '/api/shared-links', { asset_ids: [up.json.id], password: 'riktig-passord' });
    expect(l.status).toBe(200);
    let siste = 0;
    for (let i = 0; i < 8; i++) {
      siste = (await t.f.inject({ method: 'GET', url: `/api/shared/${l.json.key}`, headers: { 'x-share-password': 'feil', 'x-forwarded-for': '198.51.100.3' } })).statusCode;
    }
    expect(siste).toBe(429);
    const ok = await t.f.inject({ method: 'GET', url: `/api/shared/${l.json.key}`, headers: { 'x-share-password': 'riktig-passord', 'x-forwarded-for': '198.51.100.4' } });
    expect(ok.statusCode).toBe(200);
    // Originalen sendes aldri som noe nettleseren kan kjøre.
    const o = await t.f.inject({ method: 'GET', url: `/api/assets/${up.json.id}/original`, headers: { authorization: `Bearer ${t.token}` } });
    expect(o.headers['x-content-type-options']).toBe('nosniff');
  });

  it('filtyper: bare bilde, video og lyd sendes med sin type', () => {
    expect(trygMediaType('image/jpeg')).toBe('image/jpeg');
    expect(trygMediaType('video/mp4')).toBe('video/mp4');
    for (const x of ['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/xml', 'application/javascript', '', 'image/x"; evil']) {
      expect(trygMediaType(x)).toBe('application/octet-stream');
    }
  });

  it('return_to: bare stier på serveren', () => {
    expect(safeReturn('/album/1')).toBe('/album/1');
    expect(safeReturn('//ond.example')).toBe('/');
    expect(safeReturn('/\\ond.example')).toBe('/');
    expect(safeReturn('https://ond.example')).toBe('/');
  });

  it('sperren: dobbel ventetid etter de frie forsøkene', () => {
    const s = new Innloggingssperre();
    for (let i = 0; i < 5; i++) expect(s.feilet('1.1.1.1', 'a', 0)).toBe(0);
    expect(s.feilet('1.1.1.1', 'a', 0)).toBe(1000);
    expect(s.feilet('1.1.1.1', 'a', 0)).toBe(2000);
  });
});
