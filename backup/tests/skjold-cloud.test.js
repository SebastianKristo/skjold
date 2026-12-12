// Skjold Backup og Skjold Cloud: autokobling (200, 401, 503), kobling med kode, «Logg inn med Skjold» (eier slipper
// inn, fremmed får 403), førstegangsoppsett med Skjold, QR-kode godkjent med Skjold-kontoen og at passordet virker som før.
// Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { startServer, lagKlient, falskCloud, ventPå, vent } = require('./hjelp');

let C; const servere = [];
before(async () => { C = await falskCloud() });
after(() => { for (const s of servere) s.stop(); C.server.close() });
const start = async o => { const s = await startServer(o); servere.push(s); return s };
const whoami = async s => (await s.api('/api/whoami')).body;

test('autokobling med nøkkel (200): kobler til, lagrer instance_id og viser «Logg inn med Skjold»', async () => {
  const før = C.auto.length;
  const s = await start({ env: { SKJOLD_CLOUD_URL: C.base, SKJOLD_CLOUD_KEY: 'skk_godnokkel123' } });
  await ventPå(async () => (await whoami(s)).skjold, 10000, 'ble ikke koblet');
  const kall = C.auto.slice(før);
  assert.strictEqual(kall.length, 1);
  const b = kall[0].body;
  assert.strictEqual(kall[0].key, 'skk_godnokkel123');
  assert.strictEqual(b.kind, 'skjold-backup');
  assert.strictEqual(b.name, 'Skjold Backup');
  assert.strictEqual(b.upstream, '127.0.0.1');
  assert.deepStrictEqual(b.remote, { name: 'backup' });
  assert.match(b.instance_id, /^[A-Za-z0-9]{32}$/);
  assert.ok(b.redirect_uris.some(u => u.endsWith('/api/auth/skjold/callback')));
  // instance_id lagres varig, og hemmelighetene havner bare i cloud.json
  const lagret = JSON.parse(fs.readFileSync(path.join(s.data, 'cloud.json'), 'utf8'));
  assert.strictEqual(lagret.instance_id, b.instance_id);
  assert.strictEqual((fs.statSync(path.join(s.data, 'cloud.json')).mode & 0o777), 0o600);
  const w = await whoami(s);
  assert.strictEqual(w.skjoldUrl, 'https://backup.eksempel.no');
  assert.ok(!JSON.stringify(w).includes('hemmelighet'));
});

test('autokobling med ugyldig nøkkel (401): prøver ikke igjen', async () => {
  const før = C.auto.length;
  const s = await start({ env: { SKJOLD_CLOUD_URL: C.base, SKJOLD_CLOUD_KEY: 'skk_feilnokkel123' } });
  await ventPå(async () => C.auto.length > før, 5000, 'koblet ikke');
  await vent(1200);   // ventetiden er 150 ms i testene, så her ville den ha prøvd flere ganger
  assert.strictEqual(C.auto.length - før, 1);
  assert.strictEqual((await whoami(s)).skjold, false);
  const lagret = JSON.parse(fs.readFileSync(path.join(s.data, 'cloud.json'), 'utf8'));
  assert.ok(lagret.failed && lagret.failed.key, 'husker at nøkkelen er ugyldig');
  // Etter omstart med samme nøkkel prøver den heller ikke igjen
  s.proc.kill(); await vent(300);
});

test('autokobling når Skjold Cloud er nede (503): prøver igjen med ventetid og kobler til', async () => {
  C.nede = 2; const før = C.auto.length;
  const s = await start({ env: { SKJOLD_CLOUD_URL: C.base, SKJOLD_CLOUD_KEY: 'skk_nedenokkel123' } });
  await ventPå(async () => (await whoami(s)).skjold, 10000, 'kom aldri gjennom');
  assert.strictEqual(C.auto.length - før, 3);
});

test('førstegangsoppsett med Skjold: eieren blir logget inn uten passord, og Skjold-adressen meldes til Cloud', async () => {
  const s = await start({ env: { SKJOLD_CLOUD_URL: C.base, SKJOLD_CLOUD_KEY: 'skk_godnokkel123' } });
  await ventPå(async () => (await whoami(s)).skjold, 10000, 'ble ikke koblet');
  let w = await whoami(s);
  assert.strictEqual(w.setup, true);
  // Nettleseren bruker en adresse Cloud ikke kjenner (localhost): den legges til med PUT før innloggingen starter
  const putsFør = C.puts.length, lokal = s.base.replace('127.0.0.1', 'localhost');
  const r = await s.skjoldLogin(lokal + '/api/auth/skjold/start');
  assert.strictEqual(r.status, 200, String(r.body).slice(0, 300));
  assert.ok(C.puts.length > putsFør, 'sendte PUT til Skjold Cloud');
  assert.ok(C.puts.at(-1).redirect_uris.includes(lokal + '/api/auth/skjold/callback'));
  const host = new URL(lokal).host;
  assert.ok(s.jar[host] && s.jar[host].bsid, 'fikk økt');
  const w2 = (await s.req(lokal + '/api/whoami')).body;
  assert.strictEqual(w2.authed, true);
  assert.strictEqual(w2.setup, false);
  assert.strictEqual(w2.password, false);
  assert.strictEqual(w2.me.via, 'skjold');
  assert.strictEqual(w2.me.email, 'eier@eksempel.no');
  assert.strictEqual(w2.me.picture, C.base + '/oauth/bilde/eier-1?v=1');
  // Ingen passord er satt: passordinnlogging avvises, og «Koble fra» er sperret så eieren ikke låser seg ute
  assert.strictEqual((await s.api('/api/login', { body: { password: 'hvasomhelst' } })).status, 400);
  assert.strictEqual((await s.req(lokal + '/api/cloud', { method: 'DELETE' })).status, 409);
  // Passordet kan settes senere, og da virker det
  assert.strictEqual((await s.req(lokal + '/api/password', { body: { password: 'nytt-passord' } })).status, 200);
  assert.strictEqual((await s.api('/api/login', { body: { password: 'nytt-passord' } })).status, 200);
});

test('«Logg inn med Skjold»: eieren slipper inn, en fremmed får 403', async () => {
  const s = await start({ env: { SKJOLD_CLOUD_URL: C.base, SKJOLD_CLOUD_KEY: 'skk_godnokkel123' } });
  await ventPå(async () => (await whoami(s)).skjold, 10000, 'ble ikke koblet');
  assert.strictEqual((await s.api('/api/login', { body: { password: 'hemmelig-passord' } })).status, 200);   // oppsett med passord
  await s.api('/api/logout');
  C.bruker = { sub: 'fremmed-9', email: 'fremmed@eksempel.no', name: 'Fremmed' };
  try {
    delete s.jar[new URL(s.base).host];
    const r = await s.skjoldLogin();
    assert.strictEqual(r.status, 403);
    assert.match(String(r.body), /Ingen tilgang/);
    assert.strictEqual((await whoami(s)).authed, false);
  } finally { C.bruker = { sub: 'eier-1', email: 'eier@eksempel.no', name: 'Eier Eksempel', picture: '/oauth/bilde/eier-1?v=1' } }
  // Universell passkey: login_hint=passkey bare med passkey=1
  const hint = async (u) => { const x = await s.api(u); assert.strictEqual(x.status, 302); return new URL(x.headers.get('location')).searchParams.get('login_hint') };
  assert.strictEqual(await hint('/api/auth/skjold/start?passkey=1&til=/'), 'passkey');
  assert.strictEqual(await hint('/api/auth/skjold/start?til=/'), null);
  const r = await s.skjoldLogin('/api/auth/skjold/start?til=/innstillinger');
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get('refresh'), /\/innstillinger$/);
  const w = await whoami(s);
  assert.strictEqual(w.authed, true);
  assert.strictEqual(w.me.via, 'skjold');
  // Delt med noen: de slipper inn når de står i medlemslisten
  C.medlemmer.push({ sub: 'venn-2', email: 'venn@eksempel.no', role: 'member' });
  C.bruker = { sub: 'venn-2', email: 'venn@eksempel.no', name: 'Venn' };
  try { delete s.jar[new URL(s.base).host]; assert.strictEqual((await s.skjoldLogin()).status, 200) }
  finally { C.medlemmer.pop(); C.bruker = { sub: 'eier-1', email: 'eier@eksempel.no', name: 'Eier Eksempel', picture: '/oauth/bilde/eier-1?v=1' } }
});

test('QR-kode godkjent med Skjold-kontoen på telefonen logger inn skjermen', async () => {
  const s = await start({ env: { SKJOLD_CLOUD_URL: C.base, SKJOLD_CLOUD_KEY: 'skk_godnokkel123' } });
  await ventPå(async () => (await whoami(s)).skjold, 10000, 'ble ikke koblet');
  await s.api('/api/login', { body: { password: 'hemmelig-passord' } }); await s.api('/api/logout');
  delete s.jar[new URL(s.base).host];
  const w = await whoami(s); assert.strictEqual(w.qrSkjold, true);
  const q = (await s.api('/api/qr/start', { body: { mode: 'skjold' } })).body;
  assert.strictEqual(q.mode, 'skjold');
  // QR-koden peker til Skjold-adressen (https). Telefonen her åpner samme sti på testserveren.
  assert.ok(q.link.startsWith('https://backup.eksempel.no/api/auth/skjold/start?'), q.link);
  const telefon = lagKlient(s.base);   // en egen «telefon» med egne informasjonskapsler
  const side = await telefon.skjoldLogin('/api/auth/skjold/start' + q.link.slice(q.link.indexOf('?')));
  assert.strictEqual(side.status, 200);
  assert.match(String(side.body), /Logg inn på skjermen\?/);
  assert.strictEqual((await s.api('/api/qr/' + q.id + '?k=' + encodeURIComponent(q.k))).body.status, 'pending', 'ikke godkjent før bekreftelsen');
  const c = /name="c" value="([^"]+)"/.exec(side.body)[1];
  const ok = await telefon.req('/api/auth/skjold/qr-godkjenn', { form: { id: q.id, k: q.k, c } });
  assert.strictEqual(ok.status, 200);
  const st = await s.api('/api/qr/' + q.id + '?k=' + encodeURIComponent(q.k));
  assert.strictEqual(st.body.status, 'approved');
  const me = await whoami(s);
  assert.strictEqual(me.authed, true);
  assert.strictEqual(me.me.via, 'skjold');
});
test('kobling med kode i Innstillinger', async () => {
  C.kodeGodkjent = false;
  const s = await start({ env: { SKJOLD_CLOUD_URL: C.base } });
  assert.strictEqual((await s.api('/api/login', { body: { password: 'hemmelig-passord' } })).status, 200);
  assert.strictEqual((await s.api('/api/cloud')).body.connected, false);
  const k = (await s.api('/api/cloud/code', { method: 'POST' })).body;
  assert.strictEqual(k.code.state, 'pending');
  assert.strictEqual(k.code.user_code, 'BKUP-1234');
  assert.strictEqual((await s.api('/api/cloud/code/poll', { method: 'POST' })).body.connected, false);
  C.kodeGodkjent = true;
  const p = (await s.api('/api/cloud/code/poll', { method: 'POST' })).body;
  assert.strictEqual(p.connected, true);
  assert.strictEqual(p.remote.url, 'https://backup.eksempel.no');
  assert.ok(!JSON.stringify(p).includes('hemmelighet'));
  // Med passord kan den kobles fra
  const d = await s.api('/api/cloud', { method: 'DELETE' });
  assert.strictEqual(d.status, 200);
  assert.strictEqual((await s.api('/api/cloud')).body.connected, false);
});

test('passordinnlogging, tofaktor-sjekk og widgeten virker som før', async () => {
  const s = await start();
  let w = await whoami(s);
  assert.strictEqual(w.setup, true);
  assert.strictEqual(w.skjold, false);
  // Førstegangsoppsett via Skjold-adressen (tunnelen) kan ikke velge passord
  assert.strictEqual((await s.api('/api/login', { body: { password: 'hemmelig-passord' }, headers: { 'cf-connecting-ip': '203.0.113.9' } })).status, 403);
  assert.strictEqual((await s.api('/api/login', { body: { password: 'kort' } })).status, 400);
  assert.strictEqual((await s.api('/api/login', { body: { password: 'hemmelig-passord' } })).status, 200);
  w = await whoami(s);
  assert.strictEqual(w.authed, true);
  assert.strictEqual(w.me.via, 'passord');
  assert.strictEqual(w.password, true);
  const st = (await s.api('/api/state')).body;
  assert.strictEqual(st.me.via, 'passord');
  await s.api('/api/logout');
  assert.strictEqual((await s.api('/api/login', { body: { password: 'feil-passord' } })).status, 401);
  assert.strictEqual((await s.api('/api/login', { body: { password: 'hemmelig-passord' } })).status, 200);
  // Widgeten i Skjold Stack (API-nøkkel) og nøkkelen til Skjold Musikk (x-hytte-key)
  const key = (await s.api('/api/state')).body.apiKey;
  assert.strictEqual((await fetch(s.base + '/api/widget', { headers: { 'x-api-key': key } })).status, 200);
  const hk = (await s.api('/api/state')).body.skjoldKey;
  assert.strictEqual((await fetch(s.base + '/api/skjold/status', { headers: { 'x-hytte-key': hk } })).status, 200);
  assert.strictEqual((await fetch(s.base + '/api/skjold/status', { headers: { 'x-hytte-key': 'feil' } })).status, 401);
  // Uten Skjold Cloud svarer innloggingssidene tydelig
  assert.strictEqual((await s.api('/api/auth/skjold/start')).status, 503);
});

test('bare adresser på hjemmenettet meldes til Skjold Cloud av seg selv (ikke en offentlig Host fra hvem som helst)', () => {
  const { lokalAdresse } = require('../cloud');
  for (const u of ['http://localhost:8090', 'http://127.0.0.1:8090', 'http://192.168.1.20:8090', 'http://10.0.0.5', 'http://172.16.0.1',
    'http://100.64.1.2', 'http://[::1]:8090', 'http://backup.local', 'http://nas:8090']) assert.strictEqual(lokalAdresse(u), true, u);
  for (const u of ['https://ond.eksempel.no', 'http://172.32.0.1', 'http://8.8.8.8', 'ugyldig']) assert.strictEqual(lokalAdresse(u), false, u);
});
