import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { tmpdir } from 'node:os';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CloudStatus, LogoutFeil, sjekkLogoutToken, lagNokkelHenter, trygtMal, type StatusLager } from '../src/cloudStatus.js';
import { createSession, sha256 } from '../src/auth.js';
import { makeApp, setupAdmin, type TestApp } from './helpers.js';

/**
 * Falsk Skjold Cloud: hjerteslag (PUT), kommandoresultater, varsler og en OIDC-utsteder (discovery + JWKS med ES256)
 * som signerer logout_token.
 */
async function falskCloud() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const annen = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, string>), kid: 'k1', alg: 'ES256', use: 'sig' };
  const s = {
    puts: [] as any[],
    resultater: [] as { id: string; body: any }[],
    varsler: [] as any[],
    kommandoer: [] as any[],
    varselStatus: 202,
  };
  const basic = `Basic ${Buffer.from('srv-test:hemmelig').toString('base64')}`;
  const f: FastifyInstance = Fastify();
  f.put('/api/cloud/servers/:id', async (req, reply) => {
    if (req.headers.authorization !== basic) return reply.code(401).send({});
    s.puts.push(req.body);
    return { ok: true, server_id: 'srv-test', kommandoer: s.kommandoer };
  });
  f.post('/api/cloud/servers/:id/kommando/:kid', async (req, reply) => {
    if (req.headers.authorization !== basic) return reply.code(401).send({});
    s.resultater.push({ id: (req.params as any).kid, body: req.body });
    return { ok: true };
  });
  f.post('/api/cloud/servers/:id/varsel', async (req, reply) => {
    if (req.headers.authorization !== basic) return reply.code(401).send({});
    s.varsler.push(req.body);
    return reply.code(s.varselStatus).send({ ok: s.varselStatus === 202 });
  });
  let url = '';
  f.get('/.well-known/openid-configuration', async () => ({
    issuer: url, jwks_uri: `${url}/.well-known/jwks.json`, authorization_endpoint: `${url}/oauth/authorize`, token_endpoint: `${url}/oauth/token`,
  }));
  f.get('/.well-known/jwks.json', async () => ({ keys: [jwk] }));
  await f.listen({ port: 0, host: '127.0.0.1' });
  const a = f.server.address();
  url = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}`;
  const jwt = (claims: Record<string, unknown>, o: { typ?: string; nokkel?: typeof privateKey } = {}) => {
    const h = Buffer.from(JSON.stringify({ alg: 'ES256', kid: 'k1', typ: o.typ ?? 'logout+jwt' })).toString('base64url');
    const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const sig = sign('sha256', Buffer.from(`${h}.${p}`), { key: o.nokkel ?? privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
    return `${h}.${p}.${sig}`;
  };
  const logout = (ekstra: Record<string, unknown> = {}, o: { typ?: string; nokkel?: typeof privateKey } = {}) => {
    const now = Math.floor(Date.now() / 1000);
    return jwt({
      iss: url, aud: 'klient-1', iat: now, exp: now + 120, jti: randomUUID(), sub: 'sub-venn', sid: 'sid-1',
      events: { 'http://schemas.openid.net/event/backchannel-logout': {} }, ...ekstra,
    }, o);
  };
  return { f, s, get url() { return url; }, logout, annen, close: () => f.close() };
}

type Falsk = Awaited<ReturnType<typeof falskCloud>>;

function minneLager(): StatusLager & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return { data, hent: <T>(k: string) => data.get(k) as T | undefined, lagre: (k, v) => void data.set(k, v) };
}

describe('CloudStatus mot en falsk Skjold Cloud', () => {
  let c: Falsk;
  beforeAll(async () => { c = await falskCloud(); });
  afterAll(async () => { await c.close(); });
  beforeEach(() => {
    c.s.puts.length = 0; c.s.resultater.length = 0; c.s.varsler.length = 0; c.s.kommandoer = []; c.s.varselStatus = 202;
  });
  const kobling = () => ({ url: c.url, server_id: 'srv-test', server_secret: 'hemmelig' });

  it('sender hjerteslag med helse og oppdatering', async () => {
    const st = new CloudStatus({
      kobling, lager: minneLager(),
      felt: () => ({ kind: 'skjold-drive', name: 'Skjold Drive', version: '0.1.0' }),
      disker: () => [{ navn: 'data', sti: tmpdir() }, { navn: 'samme', sti: tmpdir() }, { navn: 'borte', sti: '/finnes/ikke' }],
      backupSist: () => '2026-12-10T03:00:00Z',
      oppdatering: () => ({ siste_versjon: '1.2.0', kan_oppdatere: false, kan_rulle_tilbake: false }),
      oidc: () => ({ backchannel_logout_uri: 'https://drive.eksempel.no/api/auth/skjold/backchannel-logout' }),
    });
    expect(await st.puls()).toBe(true);
    const b = c.s.puts[0];
    expect(b.kind).toBe('skjold-drive');
    expect(b.helse.disk).toHaveLength(1);
    expect(b.helse.disk[0]).toMatchObject({ navn: 'data' });
    expect(b.helse.disk[0].total).toBeGreaterThan(0);
    expect(b.helse.disk[0].brukt).toBeLessThanOrEqual(b.helse.disk[0].total);
    expect(b.helse.backup_sist).toBe('2026-12-10T03:00:00Z');
    expect(b.oppdatering).toEqual({ siste_versjon: '1.2.0', kan_oppdatere: false, kan_rulle_tilbake: false });
    expect(b.oidc.backchannel_logout_uri).toContain('/backchannel-logout');
  });

  it('gjør ingenting uten kobling', async () => {
    const st = new CloudStatus({ kobling: () => null, felt: () => ({}) });
    expect(await st.puls()).toBe(false);
    expect(await st.varsel({ tittel: 'Hei' })).toBe(false);
    expect(c.s.puts).toHaveLength(0);
  });

  it('kjører hver kommando bare én gang, også etter omstart', async () => {
    const lager = minneLager();
    let kjort = 0;
    const lag = () => new CloudStatus({
      kobling, lager, felt: () => ({}),
      utfor: async (k) => { kjort++; return { versjon: k.versjon, melding: 'Ferdig' }; },
    });
    c.s.kommandoer = [{ id: 'kmd_1', type: 'oppdater', versjon: '1.5.0' }];
    const st = lag();
    await st.puls();
    await st.puls();
    await st.ferdig();
    expect(kjort).toBe(1);
    expect(c.s.resultater.map((r) => r.body.status)).toEqual(['startet', 'ok']);
    expect(c.s.resultater[1].body).toMatchObject({ versjon: '1.5.0', melding: 'Ferdig' });
    // Ny prosess med samme lager: kommandoen er sett før.
    const st2 = lag();
    await st2.puls();
    await st2.ferdig();
    expect(kjort).toBe(1);
  });

  it('melder feil når tjenesten ikke kan oppdatere seg selv', async () => {
    c.s.kommandoer = [{ id: 'kmd_2', type: 'rull-tilbake', versjon: '1.0.0' }];
    const st = new CloudStatus({ kobling, lager: minneLager(), felt: () => ({}) });
    await st.puls();
    await st.ferdig();
    expect(c.s.resultater).toHaveLength(1);
    expect(c.s.resultater[0].body.status).toBe('feil');
  });

  it('melder feil når kommandoen kaster', async () => {
    c.s.kommandoer = [{ id: 'kmd_3', type: 'oppdater', versjon: '2.0.0' }];
    const st = new CloudStatus({ kobling, lager: minneLager(), felt: () => ({}), utfor: async () => { throw new Error('docker pull feilet'); } });
    await st.puls();
    await st.ferdig();
    expect(c.s.resultater.map((r) => r.body.status)).toEqual(['startet', 'feil']);
    expect(c.s.resultater[1].body.melding).toBe('docker pull feilet');
  });

  it('sender varsel og grupperer samme hendelse', async () => {
    let t = 1_000_000;
    const st = new CloudStatus({ kobling, lager: minneLager(), felt: () => ({}), na: () => t });
    expect(await st.varsel({ nivå: 'advarsel', tittel: 'Jobben feilet', tekst: 'Noe gikk galt.', nokkel: 'jobb' })).toBe(true);
    expect(c.s.varsler[0]).toEqual({ nivå: 'advarsel', tittel: 'Jobben feilet', tekst: 'Noe gikk galt.' });
    expect(await st.varsel({ tittel: 'Jobben feilet', nokkel: 'jobb' })).toBe(false);
    expect(await st.varsel({ tittel: 'Jobben feilet', nokkel: 'jobb' })).toBe(false);
    t += 7 * 3600_000;
    expect(await st.varsel({ tittel: 'Jobben feilet', tekst: 'Igjen.', nokkel: 'jobb' })).toBe(true);
    expect(c.s.varsler).toHaveLength(2);
    expect(c.s.varsler[1].tekst).toBe('Igjen. (2 ganger til siden forrige varsel.)');
  });

  it('holder seg under grensen i timen og stopper etter 429', async () => {
    const st = new CloudStatus({ kobling, lager: minneLager(), felt: () => ({}), maksIRunde: 3 });
    for (let i = 0; i < 5; i++) await st.varsel({ tittel: `Hendelse ${i}` });
    expect(c.s.varsler).toHaveLength(3);
    const st2 = new CloudStatus({ kobling, lager: minneLager(), felt: () => ({}) });
    c.s.varselStatus = 429;
    expect(await st2.varsel({ tittel: 'A' })).toBe(false);
    c.s.varselStatus = 202;
    expect(await st2.varsel({ tittel: 'B' })).toBe(false);
    expect(c.s.varsler).toHaveLength(4);
  });

  it('varsler når disken er nesten full', async () => {
    const st = new CloudStatus({ kobling, lager: minneLager(), felt: () => ({}), tjeneste: 'Skjold Drive' });
    (st as any).helse = async () => ({ disk: [{ navn: 'filer', brukt: 95, total: 100 }] });
    await st.puls();
    await st.puls();
    expect(c.s.varsler).toHaveLength(1);
    expect(c.s.varsler[0]).toMatchObject({ nivå: 'advarsel', tittel: 'Disken er nesten full', tekst: 'Skjold Drive: filer er 95 % full.' });
  });

  it('godtar et gyldig logout_token og avviser feil', async () => {
    const v = { issuer: c.url, clientId: 'klient-1', nokler: lagNokkelHenter(fetch, c.url) };
    await expect(sjekkLogoutToken(c.logout(), v)).resolves.toEqual({ sub: 'sub-venn', sid: 'sid-1' });
    const feil = async (t: string) => expect(sjekkLogoutToken(t, v)).rejects.toBeInstanceOf(LogoutFeil);
    await feil(c.logout({ nonce: 'n' }));
    await feil(c.logout({ aud: 'annen-klient' }));
    await feil(c.logout({ iss: 'https://ond.eksempel.no' }));
    await feil(c.logout({ events: {} }));
    await feil(c.logout({ sub: undefined, sid: undefined }));
    await feil(c.logout({ exp: Math.floor(Date.now() / 1000) - 600 }));
    await feil(c.logout({}, { typ: 'JWT' }));
    await feil(c.logout({}, { nokkel: c.annen }));
    await feil('ikke.et.token');
    // Samme token to ganger godtas ikke.
    const t = c.logout();
    await sjekkLogoutToken(t, v);
    await feil(t);
  });

  it('trygtMal gir bare en sti', () => {
    expect(trygtMal('https://drive.eksempel.no/mappe?x=1')).toBe('/mappe?x=1');
    expect(trygtMal('https://ond.eksempel.no//ond.no')).toBe('/');
    expect(trygtMal(undefined)).toBe('/');
  });
});

describe('felles utlogging i Drive', () => {
  let c: Falsk;
  let t: TestApp;
  beforeAll(async () => {
    c = await falskCloud();
    t = await makeApp();
    await setupAdmin(t);
    t.app.ctx.db.setSetting('cloud', {
      url: c.url, server_id: 'srv-test', server_secret: 'hemmelig', oidc: { issuer: c.url, client_id: 'klient-1' }, paired_at: new Date().toISOString(),
    });
  });
  afterAll(async () => { await t.stop(); await c.close(); });

  const okt = (sid: string) => {
    const db = t.app.ctx.db;
    const id = randomUUID();
    db.run(`INSERT INTO users (id, username, email, name, role, skjold_sub, created_at) VALUES (?, ?, ?, ?, 'user', ?, ?)`, id, `venn${id.slice(0, 6)}`, null, 'Venn', `sub-${id}`, Date.now());
    const token = createSession(db, id, { skjold: true, method: 'skjold', skjoldSid: sid });
    return { id, token, finnes: () => Boolean(db.get('SELECT 1 FROM sessions WHERE token_hash = ?', sha256(token))) };
  };

  it('back-channel sletter økten med samme sid', async () => {
    const a = okt('sid-1');
    const b = okt('sid-2');
    const r = await t.app.f.inject({
      method: 'POST', url: '/api/auth/skjold/backchannel-logout',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({ logout_token: c.logout() }).toString(),
    });
    expect(r.statusCode).toBe(200);
    expect(a.finnes()).toBe(false);
    expect(b.finnes()).toBe(true);
  });

  it('back-channel avviser et ugyldig token', async () => {
    const a = okt('sid-1');
    const r = await t.app.f.inject({
      method: 'POST', url: '/api/auth/skjold/backchannel-logout',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: new URLSearchParams({ logout_token: c.logout({ nonce: 'x' }) }).toString(),
    });
    expect(r.statusCode).toBe(400);
    expect(a.finnes()).toBe(true);
  });

  it('front-channel sletter økten og kan vises i en ramme hos Cloud', async () => {
    const a = okt('sid-front');
    const r = await t.app.f.inject({ method: 'GET', url: `/api/auth/skjold/frontchannel-logout?iss=${encodeURIComponent(c.url)}&sid=sid-front` });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-security-policy']).toBe(`frame-ancestors ${c.url}`);
    expect(a.finnes()).toBe(false);
  });

  it('start sender til Skjold med prompt=none, og faller tilbake til vanlig innlogging', async () => {
    const r = await t.app.f.inject({ method: 'GET', url: `/api/auth/skjold/start?iss=${encodeURIComponent(c.url)}&target_link_uri=${encodeURIComponent('https://drive.eksempel.no/mappe')}` });
    expect(r.statusCode).toBe(302);
    const u = new URL(String(r.headers.location));
    expect(u.pathname).toBe('/oauth/authorize');
    expect(u.searchParams.get('prompt')).toBe('none');
    const cb = await t.app.f.inject({ method: 'GET', url: `/api/auth/skjold/callback?error=login_required&state=${u.searchParams.get('state')}` });
    expect(cb.statusCode).toBe(302);
    expect(cb.headers.location).toBe('/api/auth/skjold/login?return_to=%2Fmappe');
    const ukjent = await t.app.f.inject({ method: 'GET', url: '/api/auth/skjold/start?iss=https://ond.eksempel.no' });
    expect(ukjent.statusCode).toBe(400);
  });
});
