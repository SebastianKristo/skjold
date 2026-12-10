// Skjold Cloud: statussiden, varsler, oppdateringskommandoer og felles utlogging (src/cloud/status.ts og
// src/cloud/hendelser.ts) mot en falsk Skjold Cloud (Fastify): hjerteslag med helse og oppdatering, kommando kjøres
// én gang, varsel sendes og grupperes, og logout_token godtas eller avvises.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-cloud-status-'));
process.env.SKJOLD_DATA_DIR = tmp;
process.env.SKJOLD_LOCAL_URLS = 'http://192.168.1.50:7979';

const { CloudStatus, LogoutFeil, lagNokkelHenter, sjekkLogoutToken, trygtMal } = await import('../src/cloud/status.js');

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const annen = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, string>), kid: 'k1', alg: 'ES256', use: 'sig' };
const s = { puts: [] as any[], resultater: [] as any[], varsler: [] as any[], kommandoer: [] as any[], varselStatus: 202 };
const basic = `Basic ${Buffer.from('srv-test:hemmelig').toString('base64')}`;
let cloud: FastifyInstance;
let url = '';

before(async () => {
  cloud = Fastify();
  cloud.put('/api/cloud/servers/:id', async (req, reply) => {
    if (req.headers.authorization !== basic) return reply.code(401).send({});
    s.puts.push(req.body);
    return { ok: true, server_id: 'srv-test', kommandoer: s.kommandoer };
  });
  cloud.post('/api/cloud/servers/:id/kommando/:kid', async (req) => {
    s.resultater.push({ id: (req.params as any).kid, body: req.body });
    return { ok: true };
  });
  cloud.post('/api/cloud/servers/:id/varsel', async (req, reply) => {
    if (req.headers.authorization !== basic) return reply.code(401).send({});
    s.varsler.push(req.body);
    return reply.code(s.varselStatus).send({ ok: s.varselStatus === 202 });
  });
  cloud.get('/.well-known/openid-configuration', async () => ({ issuer: url, jwks_uri: `${url}/.well-known/jwks.json` }));
  cloud.get('/.well-known/jwks.json', async () => ({ keys: [jwk] }));
  await cloud.listen({ port: 0, host: '127.0.0.1' });
  const a = cloud.server.address();
  url = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}`;
});
after(async () => {
  await cloud.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});
beforeEach(() => {
  s.puts.length = 0;
  s.resultater.length = 0;
  s.varsler.length = 0;
  s.kommandoer = [];
  s.varselStatus = 202;
});

const kobling = () => ({ url, server_id: 'srv-test', server_secret: 'hemmelig' });
const minne = () => {
  const m = new Map<string, unknown>();
  return { hent: <T>(k: string) => m.get(k) as T | undefined, lagre: (k: string, v: unknown) => void m.set(k, v) };
};
const logout = (ekstra: Record<string, unknown> = {}, o: { typ?: string; nokkel?: crypto.KeyObject } = {}) => {
  const now = Math.floor(Date.now() / 1000);
  const h = Buffer.from(JSON.stringify({ alg: 'ES256', kid: 'k1', typ: o.typ ?? 'logout+jwt' })).toString('base64url');
  const p = Buffer.from(JSON.stringify({
    iss: url, aud: 'media-klient', iat: now, exp: now + 120, jti: crypto.randomUUID(), sub: 'sub-venn', sid: 'sid-1',
    events: { 'http://schemas.openid.net/event/backchannel-logout': {} }, ...ekstra,
  })).toString('base64url');
  const sig = crypto.sign('sha256', Buffer.from(`${h}.${p}`), { key: o.nokkel ?? privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${h}.${p}.${sig}`;
};

test('hjerteslaget har helse og oppdatering', async () => {
  const st = new CloudStatus({
    kobling, lager: minne(), felt: () => ({ kind: 'skjold-media', version: '1.0.0' }),
    disker: () => [{ navn: 'data', sti: tmp }],
    oppdatering: () => ({ siste_versjon: '1.1.0', kan_oppdatere: false, kan_rulle_tilbake: false }),
  });
  assert.equal(await st.puls(), true);
  const b = s.puts[0];
  assert.equal(b.kind, 'skjold-media');
  assert.equal(b.helse.disk[0].navn, 'data');
  assert.ok(b.helse.disk[0].total > 0);
  assert.deepEqual(b.oppdatering, { siste_versjon: '1.1.0', kan_oppdatere: false, kan_rulle_tilbake: false });
});

test('en kommando kjøres bare én gang, og uten oppdaterer meldes feil', async () => {
  const lager = minne();
  s.kommandoer = [{ id: 'kmd_1', type: 'oppdater', versjon: '1.1.0' }];
  const st = new CloudStatus({ kobling, lager, felt: () => ({}) });
  await st.puls();
  await st.puls();
  await st.ferdig();
  assert.equal(s.resultater.length, 1);
  assert.equal(s.resultater[0].body.status, 'feil');
  let kjort = 0;
  s.kommandoer = [{ id: 'kmd_2', type: 'oppdater', versjon: '1.1.0' }];
  const st2 = new CloudStatus({ kobling, lager, felt: () => ({}), utfor: async (k) => { kjort++; return { versjon: k.versjon }; } });
  await st2.puls();
  await st2.puls();
  await st2.ferdig();
  assert.equal(kjort, 1);
  assert.deepEqual(s.resultater.slice(1).map((r) => r.body.status), ['startet', 'ok']);
});

test('varsler sendes, grupperes og stopper etter 429', async () => {
  let t = 1_000_000;
  const st = new CloudStatus({ kobling, lager: minne(), felt: () => ({}), na: () => t });
  assert.equal(await st.varsel({ nivå: 'kritisk', tittel: 'Jellyfin svarer ikke', nokkel: 'jellyfin' }), true);
  assert.equal(await st.varsel({ nivå: 'kritisk', tittel: 'Jellyfin svarer ikke', nokkel: 'jellyfin' }), false);
  t += 7 * 3600_000;
  assert.equal(await st.varsel({ nivå: 'kritisk', tittel: 'Jellyfin svarer ikke', tekst: 'Igjen.', nokkel: 'jellyfin' }), true);
  assert.equal(s.varsler[1].tekst, 'Igjen. (1 gang til siden forrige varsel.)');
  s.varselStatus = 429;
  assert.equal(await st.varsel({ tittel: 'Annet' }), false);
  s.varselStatus = 202;
  assert.equal(await st.varsel({ tittel: 'Tredje' }), false);
  assert.equal(s.varsler.length, 3);
});

test('varsler i admin som går videre til Skjold Cloud', async () => {
  const { varselFraAlert } = await import('../src/cloud/hendelser.js');
  assert.equal(varselFraAlert('error', 'jellyfin', 'Medie-motoren: ECONNREFUSED')?.tittel, 'Jellyfin svarer ikke');
  assert.equal(varselFraAlert('error', 'jellyfin', 'Medie-motoren: ECONNREFUSED')?.nivå, 'kritisk');
  assert.equal(varselFraAlert('error', 'ffmpeg', 'Transkoding feilet (kode 1): x')?.tittel, 'Transkoding feilet');
  assert.equal(varselFraAlert('error', 'ffmpeg', 'Nedlastingen feilet: x', { action: 'download' })?.tittel, 'En nedlasting feilet');
  assert.equal(varselFraAlert('warning', 'ffmpeg', 'hw-fallback', { action: 'hw-fallback' }), null);
  assert.equal(varselFraAlert('warning', 'scan', 'Katalogvedlikehold fjernet 2 manglende filer'), null);
  const { onAlert, recordAlert } = await import('../src/admin/alerts.js');
  const sett: string[] = [];
  const av = onAlert((_l, _s, m) => sett.push(m));
  recordAlert('error', 'ffmpeg', 'Transkoding feilet (kode 1): test');
  recordAlert('error', 'ffmpeg', 'Transkoding feilet (kode 1): test'); // samme melding telles bare opp
  av();
  assert.deepEqual(sett, ['Transkoding feilet (kode 1): test']);
});

test('logout_token godtas og avvises', async () => {
  const v = { issuer: url, clientId: 'media-klient', nokler: lagNokkelHenter(fetch, url) };
  assert.deepEqual(await sjekkLogoutToken(logout(), v), { sub: 'sub-venn', sid: 'sid-1' });
  for (const t of [logout({ nonce: 'n' }), logout({ aud: 'annen' }), logout({ events: {} }), logout({ sub: undefined, sid: undefined }), logout({}, { typ: 'JWT' }), logout({}, { nokkel: annen }), 'a.b.c']) {
    await assert.rejects(sjekkLogoutToken(t, v), LogoutFeil);
  }
  const én = logout();
  await sjekkLogoutToken(én, v);
  await assert.rejects(sjekkLogoutToken(én, v), LogoutFeil);
});

test('trygtMal gir bare en sti', () => {
  assert.equal(trygtMal('https://media.eksempel.no/film/1'), '/film/1');
  assert.equal(trygtMal('https://ond.eksempel.no//ond'), '/');
});
