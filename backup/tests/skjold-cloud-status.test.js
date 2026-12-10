// Tester for skjold-cloud-status.js (samme fil i stack/, backup/ og glimt/): diskene, kommandoene (bare én gang),
// varslene (samlet og begrenset), logout_token (godtas og avvises) og adressene i hjerteslaget.
// Kjør med: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const CS = require('../skjold-cloud-status');

const ISS = 'https://hjem.eksempel.no', KLIENT = 'skjold_test';
const nøkkel = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = { ...nøkkel.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256', use: 'sig' };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function signer(innhold, hode = {}, privat = nøkkel.privateKey) {
  const d = b64({ alg: 'ES256', typ: 'logout+jwt', kid: 'k1', ...hode }) + '.' + b64(innhold);
  return d + '.' + crypto.sign('sha256', Buffer.from(d), { key: privat, dsaEncoding: 'ieee-p1363' }).toString('base64url');
}
const nå = () => Math.floor(Date.now() / 1000);
const logout = (ekstra = {}) => ({ iss: ISS, aud: KLIENT, iat: nå(), exp: nå() + 120, jti: crypto.randomUUID(), sub: 'konto-1', sid: 'sid-1',
  events: { [CS.HENDELSE]: {} }, ...ekstra });
const nøkler = async () => [jwk];
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-status-'));

test('diskHelse: brukt og total i byte, samme disk én gang, mapper som mangler hoppes over', () => {
  const statfs = () => ({ blocks: 1000, bsize: 4096, bavail: 100, bfree: 120 });
  const stat = p => ({ dev: p === '/b' ? 2 : 1 });
  const d = CS.diskHelse([{ navn: 'data', sti: '/a' }, { navn: 'samme', sti: '/a2' }, { navn: 'arkiv', sti: '/b' }], { statfs, stat });
  assert.deepEqual(d, [{ navn: 'data', brukt: 900 * 4096, total: 1000 * 4096 }, { navn: 'arkiv', brukt: 900 * 4096, total: 1000 * 4096 }]);
  assert.deepEqual(CS.diskHelse([{ navn: 'borte', sti: path.join(tmp(), 'finnes-ikke') }]), []);
  assert.equal(CS.diskHelse([{ navn: 'tmp', sti: os.tmpdir() }]).length, 1);
  assert.deepEqual(CS.fulleDisker(d, 90), [{ navn: 'data', prosent: 90 }, { navn: 'arkiv', prosent: 90 }]);
  assert.deepEqual(CS.fulleDisker(d, 95), []);
});

test('kommandoene: hver id kjøres bare én gang, også etter omstart; startet så ok eller feil', async () => {
  const fil = path.join(tmp(), 'kommandoer.json'), meldt = [], kjørt = [];
  const meld = async (id, status, e) => { meldt.push({ id, status, ...e }) };
  const lag = () => CS.lagKommandoer({ fil, meld, async utfor(k) { kjørt.push(k.id); if (k.type === 'rull-tilbake') throw new Error('ingen forrige'); return { versjon: k.versjon, melding: 'Ferdig' } } });
  const k = lag();
  k.håndter([{ id: 'kmd_1', type: 'oppdater', versjon: '1.5.0' }]);
  k.håndter([{ id: 'kmd_1', type: 'oppdater', versjon: '1.5.0' }]);   // samme kommando i neste hjerteslag
  await k.vent();
  assert.deepEqual(kjørt, ['kmd_1']);
  assert.deepEqual(meldt, [{ id: 'kmd_1', status: 'startet' }, { id: 'kmd_1', status: 'ok', versjon: '1.5.0', melding: 'Ferdig' }]);
  // Etter omstart: id-en er husket i fila.
  const k2 = lag();
  k2.håndter([{ id: 'kmd_1', type: 'oppdater', versjon: '1.5.0' }, { id: 'kmd_2', type: 'rull-tilbake', versjon: '1.4.0' }, { id: 'kmd_3', type: 'slett-alt' }]);
  await k2.vent();
  assert.deepEqual(kjørt, ['kmd_1', 'kmd_2']);
  assert.deepEqual(meldt.slice(2), [{ id: 'kmd_2', status: 'startet' }, { id: 'kmd_2', status: 'feil', melding: 'ingen forrige' }]);
});

test('kommandoene: omstart underveis huskes, og «ok» meldes etter oppstart', async () => {
  const fil = path.join(tmp(), 'kommandoer.json'), meldt = [];
  const meld = async (id, status, e) => { meldt.push({ id, status, ...e }) };
  const k = CS.lagKommandoer({ fil, meld, async utfor(x, { husk }) { husk({ fra: 'abc' }); return { omstart: true } } });
  k.håndter([{ id: 'kmd_9', type: 'oppdater', versjon: '2.0.0' }]);
  await k.vent();
  assert.deepEqual(meldt, [{ id: 'kmd_9', status: 'startet' }]);
  const etter = CS.lagKommandoer({ fil, meld, utfor: async () => { throw new Error('skal ikke kjøres') } });
  const v = etter.ventende();
  assert.equal(v.id, 'kmd_9'); assert.equal(v.fra, 'abc'); assert.equal(v.versjon, '2.0.0');
  await etter.ferdig('kmd_9', { versjon: '2.0.0', melding: 'Oppdatert' });
  assert.equal(etter.ventende(), null);
  assert.deepEqual(meldt.at(-1), { id: 'kmd_9', status: 'ok', versjon: '2.0.0', melding: 'Oppdatert' });
  etter.håndter([{ id: 'kmd_9', type: 'oppdater' }]);
  await etter.vent();
  assert.equal(meldt.length, 2);
});

test('varslene: like varsler sendes én gang, tette varsler samles, 429 gir pause', async () => {
  const sendt = []; let svar = 202, t = 1_000_000;
  const v = CS.lagVarsler({ send: async x => { sendt.push(x); return { status: svar } }, tjeneste: 'Skjold Test', samleMs: 60e3, nå: () => t });
  assert.equal(v.varsle({ nivå: 'advarsel', tittel: 'Backup feilet: hjem', tekst: 'SSH feilet', nøkkel: 'jobb:hjem' }), true);
  assert.equal(v.varsle({ nivå: 'advarsel', tittel: 'Backup feilet: hjem', nøkkel: 'jobb:hjem' }), false);   // gjentakelse
  assert.equal(v.varsle({ nivå: 'kritisk', tittel: 'Vakten stoppet hjem', nøkkel: 'vakt:hjem', lenke: 'https://backup.eksempel.no/' }), true);
  await v.tøm();
  assert.equal(sendt.length, 1);
  assert.equal(sendt[0].nivå, 'kritisk');
  assert.equal(sendt[0].tittel, '2 hendelser i Skjold Test');
  assert.match(sendt[0].tekst, /Backup feilet: hjem: SSH feilet\n• Vakten stoppet hjem/);
  assert.equal(sendt[0].lenke, 'https://backup.eksempel.no/');
  // Verre nivå på samme nøkkel sendes; glem() gjør at neste feil varsles igjen.
  assert.equal(v.varsle({ nivå: 'kritisk', tittel: 'Backup feilet: hjem', nøkkel: 'jobb:hjem' }), true);
  await v.tøm();
  v.glem('jobb:hjem');
  assert.equal(v.varsle({ nivå: 'info', tittel: 'Backup feilet: hjem', nøkkel: 'jobb:hjem' }), true);
  svar = 429; await v.tøm();
  assert.equal(sendt.length, 3);
  v.varsle({ nivå: 'kritisk', tittel: 'Ny ting' }); await v.tøm();
  assert.equal(sendt.length, 3, 'pause etter 429');
  t += 61 * 60e3; svar = 202;
  v.varsle({ nivå: 'info', tittel: 'Etter pausen' }); await v.tøm();
  assert.equal(sendt.length, 4);
  v.stopp();
});

test('varslene: høyst perTime i timen (kritiske slipper likevel gjennom)', async () => {
  const sendt = [];
  const v = CS.lagVarsler({ send: async x => { sendt.push(x); return { status: 202 } }, samleMs: 60e3, perTime: 2 });
  for (let i = 0; i < 4; i++) { v.varsle({ tittel: 'Hendelse ' + i }); await v.tøm() }
  assert.equal(sendt.length, 2);
  v.varsle({ nivå: 'kritisk', tittel: 'Viktig' }); await v.tøm();
  assert.equal(sendt.length, 3);
  v.stopp();
});

test('logout_token: gyldig token godtas, og hver feil avvises', async () => {
  const o = { issuer: ISS, klient: KLIENT, nøkler };
  assert.deepEqual(await CS.sjekkLogoutToken(signer(logout({ jti: 'j1' })), o), { sub: 'konto-1', sid: 'sid-1', jti: 'j1' });
  const brukt = new Map();
  const tok = signer(logout());
  await CS.sjekkLogoutToken(tok, { ...o, brukt });
  await assert.rejects(CS.sjekkLogoutToken(tok, { ...o, brukt }), /brukt før/);
  await assert.rejects(CS.sjekkLogoutToken(signer(logout({ nonce: 'n' })), o), /nonce/);
  await assert.rejects(CS.sjekkLogoutToken(signer(logout({ aud: 'annen' })), o), /mottaker/);
  await assert.rejects(CS.sjekkLogoutToken(signer(logout({ iss: 'https://ond.eksempel.no' })), o), /utsteder/);
  await assert.rejects(CS.sjekkLogoutToken(signer(logout({ events: {} })), o), /hendelsen/);
  await assert.rejects(CS.sjekkLogoutToken(signer(logout({ exp: nå() - 600, iat: nå() - 700 })), o), /utløpt/);
  await assert.rejects(CS.sjekkLogoutToken(signer(logout(), { typ: 'JWT' }), o), /type/);
  await assert.rejects(CS.sjekkLogoutToken(signer(logout(), { alg: 'none' }), o), /algoritme/);
  const annen = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  await assert.rejects(CS.sjekkLogoutToken(signer(logout(), {}, annen.privateKey), o), /signatur/);
  await assert.rejects(CS.sjekkLogoutToken('a.b', o), /ugyldig/);
  const { sid, ...utenSid } = logout();
  assert.equal((await CS.sjekkLogoutToken(signer(utenSid), o)).sid, '');
});

test('utloggingsrutene: back-channel avslutter økten (200), ugyldig token gir 400; front-channel krever riktig iss', async t => {
  const kall = [];
  const u = CS.lagUtlogging({ issuer: () => ISS, klient: () => KLIENT, nøkler, avslutt: async a => { kall.push(a); return 1 } });
  const srv = http.createServer(async (req, res) => { if (!(await u.handle(req, res, new URL(req.url, 'http://x')))) { res.writeHead(404); res.end() } });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const base = 'http://127.0.0.1:' + srv.address().port;
  const post = body => fetch(base + CS.BACK, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  let r = await post({ logout_token: signer(logout()) });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(kall, [{ sub: 'konto-1', sid: 'sid-1' }]);
  r = await post({ logout_token: signer(logout({ aud: 'annen' })) });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error, 'invalid_request');
  r = await post({});
  assert.equal(r.status, 400);
  assert.equal(kall.length, 1);
  r = await fetch(base + CS.FRONT + '?iss=' + encodeURIComponent('https://ond.eksempel.no') + '&sid=sid-2');
  assert.equal(r.status, 200);
  assert.equal(kall.length, 1);
  r = await fetch(base + CS.FRONT + '?iss=' + encodeURIComponent(ISS) + '&sid=sid-2');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors https:\/\/hjem\.eksempel\.no/);
  assert.deepEqual(kall[1], { sid: 'sid-2' });
  r = await fetch(base + '/annet');
  assert.equal(r.status, 404);
});

test('JWKS hentes fra /.well-known/jwks.json og huskes', async () => {
  let n = 0;
  const hent = async url => { n++; return { ok: url.endsWith('/.well-known/jwks.json'), json: async () => ({ keys: [jwk] }) } };
  const ns = CS.lagNøkler({ issuer: () => ISS, hent });
  assert.deepEqual(await ns('k1'), [jwk]);
  await ns('k1');
  assert.equal(n, 1);
});

test('oidcFelt: back-channel bare via Skjold-adressen; hjemmenettet bare med lokal adresse', () => {
  assert.deepEqual(CS.oidcFelt({ offentlig: 'https://stack.eksempel.no/', lokal: 'http://192.168.1.20:7575' }), {
    backchannel_logout_uri: 'https://stack.eksempel.no/api/auth/skjold/backchannel-logout',
    frontchannel_logout_uri: 'https://stack.eksempel.no/api/auth/skjold/frontchannel-logout',
    post_logout_redirect_uris: ['https://stack.eksempel.no/'], initiate_login_uri: 'https://stack.eksempel.no/api/auth/skjold/start' });
  const lan = CS.oidcFelt({ lokal: 'http://192.168.1.20:7575' });
  assert.equal(lan.backchannel_logout_uri, '');
  assert.equal(lan.initiate_login_uri, 'http://192.168.1.20:7575/api/auth/skjold/start');
  assert.equal(CS.oidcFelt({ lokal: 'http://musikk.eksempel.no' }), undefined);
  assert.equal(CS.oidcFelt({}), undefined);
});

test('tredjepartStart: stille innlogging bare fra riktig utsteder, og bare stien fra target_link_uri', () => {
  const u = s => new URL(s, 'http://192.168.1.20:7575');
  assert.deepEqual(CS.tredjepartStart(u('/api/auth/skjold/start?iss=' + encodeURIComponent(ISS) + '&target_link_uri=' + encodeURIComponent('https://ond.eksempel.no/side?x=1')), ISS), { stille: true, til: '/side?x=1' });
  assert.deepEqual(CS.tredjepartStart(u('/api/auth/skjold/start?iss=https://ond.eksempel.no'), ISS), { stille: false, til: null });
  assert.deepEqual(CS.tredjepartStart(u('/api/auth/skjold/start?til=/'), ISS), { stille: false, til: null });
  assert.ok(CS.STILLE_FEIL.test('login_required') && !CS.STILLE_FEIL.test('access_denied'));
});

test('id_token og familiefeltene', () => {
  assert.equal(CS.idTokenInnhold('a.' + b64({ sid: 's1' }) + '.c').sid, 's1');
  assert.deepEqual(CS.idTokenInnhold('tull'), {});
  const c = CS.skjoldClaims({ skjold_rolle: 'barn', barn: true, skjold_grenser: { alder: 12 }, skjold_tjenester: ['skjold-media'] });
  assert.equal(c.barn, true); assert.deepEqual(c.grenser, { alder: 12 }); assert.deepEqual(c.tjenester, ['skjold-media']);
  assert.equal(CS.skjoldClaims({}).barn, false);
});
