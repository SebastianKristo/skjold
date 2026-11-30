import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adresseFraForesporsel, husk, parseLokale, privatVert } from '../src/lokal.js';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

// Adressene på hjemmenettet: appen finner dem selv, uten at noen skriver dem inn.

describe('lokale adresser (ren logikk)', () => {
  it('kjenner igjen private adresser og *.local', () => {
    expect(privatVert('192.168.1.20:2283')).toBe(true);
    expect(privatVert('10.0.0.5')).toBe(true);
    expect(privatVert('172.20.1.2:80')).toBe(true);
    expect(privatVert('tower.local:2283')).toBe(true);
    expect(privatVert('172.32.0.1')).toBe(false);
    expect(privatVert('bilder.eksempel.no')).toBe(false);
    expect(privatVert('8.8.8.8')).toBe(false);
    expect(privatVert('localhost:2283')).toBe(false);
    expect(privatVert('192.168.1.300')).toBe(false);
  });

  it('henter adressen fra Host, men ikke via proxy eller Cloudflare', () => {
    expect(adresseFraForesporsel({ headers: { host: '192.168.1.20:2283' }, protocol: 'http' })).toBe('http://192.168.1.20:2283');
    expect(adresseFraForesporsel({ headers: { host: '192.168.1.20:2283', 'x-forwarded-host': 'bilder.eksempel.no' }, protocol: 'http' })).toBeNull();
    expect(adresseFraForesporsel({ headers: { host: '192.168.1.20', 'cf-ray': 'x' }, protocol: 'http' })).toBeNull();
    expect(adresseFraForesporsel({ headers: { host: 'bilder.eksempel.no' }, protocol: 'https' })).toBeNull();
  });

  it('husker de siste fem, nyeste først, uten duplikater', () => {
    let l = husk([], 'http://192.168.1.20:2283', new Date(0));
    for (let i = 1; i <= 6; i++) l = husk(l, `http://10.0.0.${i}:2283`, new Date(i));
    l = husk(l, 'http://10.0.0.3:2283', new Date(9));
    expect(l.map((x) => x.url)).toEqual(['http://10.0.0.3:2283', 'http://10.0.0.6:2283', 'http://10.0.0.5:2283', 'http://10.0.0.4:2283', 'http://10.0.0.2:2283']);
  });

  it('leser SKJOLD_LOCAL_URL med komma', () => {
    expect(parseLokale(' http://192.168.1.20:2283/ , tower.local, https://bilder.local:2283')).toEqual(['http://192.168.1.20:2283', 'https://bilder.local:2283']);
  });
});

describe('/api/server og /api/health', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await makeApp();
    await setupAdmin(t);
  });
  afterAll(async () => t.stop());

  it('helsesjekken har server_id, og /api/server krever innlogging', async () => {
    const h = await t.api('GET', '/api/health');
    expect(h.json.server_id).toMatch(/^[0-9a-f]{24}$/);
    expect((await t.api('GET', '/api/server', undefined, 'feil')).status).toBe(401);
    const s = await t.api('GET', '/api/server');
    expect(s.json.server_id).toBe(h.json.server_id);
  });

  it('husker adressen serveren åpnes på hjemme, og gir den til appen', async () => {
    const inn = { authorization: `Bearer ${t.token}` };
    await t.f.inject({ method: 'GET', url: '/api/me', headers: { ...inn, host: '192.168.1.20:2283' } });
    await new Promise((r) => setTimeout(r, 50));
    const s = await t.api('GET', '/api/server');
    expect(s.json.local_urls[0]).toBe('http://192.168.1.20:2283');
    // Proxy-forespørsler huskes ikke.
    await t.f.inject({ method: 'GET', url: '/api/me', headers: { ...inn, host: '10.0.0.9:2283', 'x-forwarded-host': 'bilder.eksempel.no' } });
    await new Promise((r) => setTimeout(r, 50));
    expect((await t.api('GET', '/api/server')).json.local_urls).not.toContain('http://10.0.0.9:2283');
  });

  it('uten innlogging huskes ingen adresse (Host-hodet kan forfalskes, lista kan ikke forgiftes)', async () => {
    for (let i = 0; i < 8; i++) {
      await t.f.inject({ method: 'GET', url: '/api/health', headers: { host: `192.168.66.${i}:2283` } });
      await t.f.inject({ method: 'GET', url: '/api/me', headers: { host: `192.168.77.${i}:2283`, authorization: 'Bearer feil' } });
    }
    await new Promise((r) => setTimeout(r, 50));
    const l = (await t.api('GET', '/api/server')).json.local_urls as string[];
    expect(l.some((u) => /192\.168\.(66|77)\./.test(u))).toBe(false);
    expect(l[0]).toBe('http://192.168.1.20:2283');
  });

  it('SKJOLD_LOCAL_URL kommer først', async () => {
    const u = await makeApp({ env: { SKJOLD_LOCAL_URL: 'http://192.168.1.20:2283' } });
    try {
      await setupAdmin(u);
      await u.f.inject({ method: 'GET', url: '/api/me', headers: { host: 'tower.local:2283', authorization: `Bearer ${u.token}` } });
      await new Promise((r) => setTimeout(r, 50));
      expect((await u.api('GET', '/api/server')).json.local_urls).toEqual(['http://192.168.1.20:2283', 'http://tower.local:2283']);
    } finally {
      await u.stop();
    }
  });
});
