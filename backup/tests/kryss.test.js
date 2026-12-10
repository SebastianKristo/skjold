// Kryss-kopi mellom boliger (kryss.js): kryptering, nøkler, kvote og gjenoppretting fra den andre boligen. Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), http = require('http');
const { Readable } = require('stream');
const { Store } = require('../store');
const lagKryss = require('../kryss');
const X = lagKryss;

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kryss-test-'));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const RASK = { N: 1024, r: 8, p: 1 };       // scrypt med lav kostnad i testene

// ── Krypto ──────────────────────────────────────────────────────────────────
test('krypter og dekrypter: samme nøkkel gir dataene tilbake, alt annet feiler', () => {
  const N = X.underNøkler(crypto.randomBytes(32)), data = Buffer.from('hemmelig innhold '.repeat(100));
  const blob = X.krypter(N, data, 'bit:abc');
  assert.strictEqual(blob.subarray(0, 4).toString(), 'SKK1');
  assert.strictEqual(blob.length, data.length + 4 + 12 + 16);
  assert.ok(!blob.includes(Buffer.from('hemmelig')), 'klarteksten skal ikke synes');
  assert.deepStrictEqual(X.dekrypter(N, blob, 'bit:abc'), data);
  // Samme data to ganger gir ulik chiffertekst (tilfeldig nonce)
  assert.notDeepStrictEqual(X.krypter(N, data, 'bit:abc'), blob);
  // Feil nøkkel
  assert.throws(() => X.dekrypter(X.underNøkler(crypto.randomBytes(32)), blob, 'bit:abc'), /Feil nøkkel/);
  // Endret en byte
  const endret = Buffer.from(blob); endret[30] ^= 1;
  assert.throws(() => X.dekrypter(N, endret, 'bit:abc'), /Feil nøkkel, eller dataene er endret/);
  // Byttet navn (AAD): en bit kan ikke gis ut for å være en annen
  assert.throws(() => X.dekrypter(N, blob, 'bit:def'), /Feil nøkkel/);
  assert.throws(() => X.dekrypter(N, Buffer.from('tull'), 'bit:abc'), /ukjent format/);
  // Navnene er HMAC: avhenger av nøkkelen, ikke bare av blokkhashen
  const h = sha(data);
  assert.match(X.bitId(N, h), /^[0-9a-f]{64}$/);
  assert.notStrictEqual(X.bitId(N, h), h);
  assert.notStrictEqual(X.bitId(N, h), X.bitId(X.underNøkler(crypto.randomBytes(32)), h));
});

test('nøkkelen som tekst: 55 tegn med kontrollsum, tåler små bokstaver og mellomrom, merker skrivefeil', () => {
  const { K, tekst } = X.lagNøkkel();
  assert.match(tekst, /^([0-9A-HJKMNP-TV-Z]{5}-){10}[0-9A-HJKMNP-TV-Z]{5}$/);
  assert.deepStrictEqual(X.lesNøkkel(tekst), K);
  assert.deepStrictEqual(X.lesNøkkel(tekst.toLowerCase().replace(/-/g, ' ')), K);
  const feil = tekst.slice(0, 3) + (tekst[3] === 'A' ? 'B' : 'A') + tekst.slice(4);
  assert.throws(() => X.lesNøkkel(feil), /stemmer ikke|55 tegn/);
  assert.throws(() => X.lesNøkkel('ABC'), /55 tegn/);
});

test('passfrase: scrypt med salt gir samme nøkkel hver gang, og korte passfraser avvises', () => {
  const salt = crypto.randomBytes(16).toString('hex');
  const a = X.avledNøkkel('korrekt hest batteri stift', salt, RASK), b = X.avledNøkkel('korrekt hest batteri stift', salt, RASK);
  assert.deepStrictEqual(a, b); assert.strictEqual(a.length, 32);
  assert.notDeepStrictEqual(X.avledNøkkel('korrekt hest batteri stift', crypto.randomBytes(16).toString('hex'), RASK), a);
  assert.throws(() => X.avledNøkkel('kort', salt, RASK), /minst 12/);
  assert.strictEqual(X.SCRYPT.N, 1 << 17, 'den ekte kostnaden er høy');
});

// ── To boliger ──────────────────────────────────────────────────────────────
let mottakerServer, URL_B, B, cfgB, nåB = Date.now();
const filer = { 'bilder/ferie.txt': Buffer.from('HYTTETUR-HEMMELIG ' + 'a'.repeat(5000)), 'dok/notat.md': Buffer.from('# Notat\nHEMMELIG-NOTAT ' + crypto.randomBytes(3000).toString('hex')), 'stor.bin': crypto.randomBytes(300000) };

// En versjon i arkivet, laget som jobbmotoren gjør det (blokker + manifest)
function lagVersjon(store, job, id, innhold) {
  const entries = [['bilder', 'd', 0, 1700000000, 0o755], ['dok', 'd', 0, 1700000000, 0o755]];
  for (const [p, data] of Object.entries(innhold)) { const r = store.put(data, 3); entries.push([p, 'f', data.length, 1700000000, 0o644, [[r[0], r[1], r[2]]], sha(data)]) }
  store.saveSnap({ v: 2, id, job, createdAt: Date.now(), level: 3, src: { node: 'tower', path: '/mnt/user/' + job }, entries, warnings: 0, stats: { files: Object.keys(innhold).length, orig: 1, stored: 1 } });
}
function lesFil(store, job, id, p) { const m = store.loadSnap(job, id), e = m.byPath.get(p); return Buffer.concat([...store.readFile(e)]) }

// Kaller rutene for eieren slik server.js gjør (json og body)
async function eier(k, metode, p, b = {}) {
  const req = Readable.from([]); req.method = metode; req.headers = {};
  let svar = null; const json = (res, code, o) => { svar = { code, body: o } };
  const h = await k.route(p, req, {}, json, async () => b, (rq, rs, js, bb, handling) => { if (!bb.bekreftelse) { js(rs, 403, { error: 'Bekreft', bekreft: handling }); return true } return false });
  assert.ok(h, 'ruten finnes: ' + p);
  return svar;
}
function bolig(navn, { store, cfg = { jobs: [] }, ...ekstra } = {}) {
  const dir = path.join(TMP, navn), varsler = [];
  const s = store || new Store(path.join(dir, 'arkiv'));
  const k = lagKryss({ cfg, saveCfg: () => {}, store: s, rot: path.join(dir, 'kryss'), nøkkelFil: path.join(dir, 'data', 'kryss-nokkel'), navn: () => navn, scrypt: RASK,
    varsle: (...a) => varsler.push(a), låsDager: () => 1, ...ekstra });
  return { k, store: s, cfg, varsler, dir };
}

before(async () => {
  cfgB = { jobs: [] };
  B = bolig('hytta', { cfg: cfgB, nå: () => nåB });
  mottakerServer = http.createServer((req, res) => B.k.publicRoute(new URL(req.url, 'http://x').pathname, req, res).then(h => { if (!h) { res.writeHead(404); res.end() } }));
  await new Promise(r => mottakerServer.listen(0, '127.0.0.1', r));
  URL_B = 'http://127.0.0.1:' + mottakerServer.address().port;
});
after(() => { mottakerServer && mottakerServer.close(); fs.rmSync(TMP, { recursive: true, force: true }) });

let A, nøkkelTekst, tokenA;
test('hjemme sender en kryptert kopi til hytta; hytta ser bare krypterte biter', async () => {
  const r = await eier(B.k, 'POST', '/api/kryss/avsendere', { navn: 'Hjemme', kvoteGB: 1 });
  tokenA = r.body.token;
  assert.match(tokenA, /^kryss_/);
  assert.strictEqual(r.body.mottak.på, true, 'mottaket slås på når første avsender legges til');
  assert.ok(!JSON.stringify(cfgB).includes(tokenA), 'mottakeren lagrer bare hashen av tokenet');

  A = bolig('hjemme', { cfg: { jobs: [{ id: 'bilder', node: 'tower', path: '/mnt/user/bilder' }] } });
  lagVersjon(A.store, 'bilder', '20261201-020000', filer);
  // Uten nøkkel: ingen sending
  const uten = await eier(A.k, 'POST', '/api/kryss/mottakere', { navn: 'Hytta', url: URL_B, token: tokenA });
  assert.strictEqual(uten.code, 200);
  await assert.rejects(A.k.sendTil(A.k.visning().mottakere[0].id), /krypteringsnøkkel/);

  const n = await eier(A.k, 'POST', '/api/kryss/nokkel', { generer: true });
  nøkkelTekst = n.body.ny.tekst;
  assert.match(nøkkelTekst, /^[0-9A-Z]{5}-/);
  assert.strictEqual(n.body.nøkkel.kilde, 'generert');
  assert.ok(!JSON.stringify(A.cfg).includes(nøkkelTekst), 'nøkkelen står ikke i oppsettet');
  assert.strictEqual((fs.statSync(path.join(A.dir, 'data', 'kryss-nokkel')).mode & 0o777), 0o600);
  // Ny nøkkel over en gammel krever bekreftelse
  assert.strictEqual((await eier(A.k, 'POST', '/api/kryss/nokkel', { generer: true, erstatt: true })).code, 403);

  const mid = A.k.visning().mottakere[0].id;
  const s = await A.k.sendTil(mid);
  assert.strictEqual(s.versjoner, 1); assert.ok(s.nye >= 3);
  // Hytta har ingenting den kan lese
  const alle = []; const gå = d => { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, x.name); if (x.isDirectory()) gå(f); else alle.push(f) } };
  gå(path.join(B.dir, 'kryss'));
  assert.ok(alle.length >= 4);
  for (const f of alle) {
    const b = fs.readFileSync(f);
    assert.ok(!b.includes(Buffer.from('HEMMELIG')) && !b.includes(Buffer.from('bilder/ferie')), 'klartekst i ' + f);
    if (!f.endsWith('info.json')) assert.strictEqual(b.subarray(0, 4).toString(), 'SKK1');
  }
  // Ingen blokkhash fra arkivet hjemme er brukt som navn hos hytta
  for (const h of A.store.have.keys()) assert.ok(!alle.some(f => f.includes(h)));
  // Oversikten: hvor mye som ligger hos hvem
  const va = A.k.visning().mottakere[0];
  assert.ok(va.status.brukt > 0); assert.strictEqual(va.status.kvote, 1e9); assert.strictEqual(va.sist.status, 'ok'); assert.strictEqual(va.versjoner, 1);
  const vb = B.k.visning().mottak.avsendere[0];
  assert.strictEqual(vb.navn, 'Hjemme'); assert.strictEqual(vb.brukt, va.status.brukt); assert.ok(vb.sist > 0); assert.strictEqual(vb.nøkkel, true);
  // Ingenting nytt: ingenting sendes
  assert.strictEqual((await A.k.sendTil(mid)).versjoner, 0);
});

test('feil token, Skjold-adressen og avslått mottak slipper ikke inn', async () => {
  const f = (h = {}) => fetch(URL_B + '/api/kryss/mottak/status', { headers: h }).then(r => r.status);
  assert.strictEqual(await f(), 401);
  assert.strictEqual(await f({ authorization: 'Bearer kryss_feilfeilfeilfeilfeilfeilfeil' }), 401);
  assert.strictEqual(await f({ authorization: 'Bearer ' + tokenA }), 200);
  assert.strictEqual(await f({ authorization: 'Bearer ' + tokenA, 'cf-connecting-ip': '203.0.113.9' }), 403);
  // Ukryptert data avvises
  const r = await fetch(URL_B + '/api/kryss/mottak/bit/' + 'a'.repeat(64), { method: 'PUT', headers: { authorization: 'Bearer ' + tokenA }, body: 'klartekst' });
  assert.strictEqual(r.status, 400);
  await eier(B.k, 'POST', '/api/kryss/mottak-innstillinger', { på: false });
  assert.strictEqual(await f({ authorization: 'Bearer ' + tokenA }), 503);
  await eier(B.k, 'POST', '/api/kryss/mottak-innstillinger', { på: true });
});

test('gjenoppretting fra den andre boligen: en ny maskin med nøkkelen henter versjonen tilbake', async () => {
  // Hjemme er borte. Eieren lager et nytt token på hytta for den samme avsenderen.
  const avs = B.k.visning().mottak.avsendere[0];
  const t = (await eier(B.k, 'POST', `/api/kryss/avsendere/${avs.id}/nytt-token`)).body.token;
  const C = bolig('ny-maskin');
  await eier(C.k, 'POST', '/api/kryss/mottakere', { navn: 'Hytta', url: URL_B, token: t, på: false });
  const mid = C.k.visning().mottakere[0].id;
  // Uten nøkkel kan ingenting leses
  await assert.rejects(C.k.versjoner(mid), /nøkkelen/);
  // Feil nøkkel avvises med en gang (nøkkel-id-en hos hytta stemmer ikke)
  assert.strictEqual((await eier(C.k, 'POST', '/api/kryss/nokkel', { nøkkel: X.lagNøkkel().tekst })).code, 400);
  const ok = await eier(C.k, 'POST', '/api/kryss/nokkel', { nøkkel: nøkkelTekst.toLowerCase() });
  assert.strictEqual(ok.code, 200, JSON.stringify(ok.body));
  const v = await C.k.versjoner(mid);
  assert.strictEqual(v.length, 1);
  assert.strictEqual(v[0].job, 'bilder'); assert.strictEqual(v[0].snap, '20261201-020000'); assert.strictEqual(v[0].her, false);
  const r = await C.k.hent(mid, v[0].id);
  assert.strictEqual(r.job, 'bilder'); assert.ok(r.biter >= 3);
  for (const [p, data] of Object.entries(filer)) assert.deepStrictEqual(lesFil(C.store, 'bilder', '20261201-020000', p), data);
  assert.strictEqual(C.store.listSnaps('bilder')[0].stats.fraKryss, 'Hytta');
  assert.strictEqual((await C.k.versjoner(mid))[0].her, true);
  // En gang til: finnes alt, ingenting å hente
  assert.strictEqual((await C.k.hent(mid, v[0].id)).biter, 0);
});

test('en avsender med en annen nøkkel kan ikke blande seg inn i kopiene', async () => {
  const avs = B.k.visning().mottak.avsendere[0];
  const t = (await eier(B.k, 'POST', `/api/kryss/avsendere/${avs.id}/nytt-token`)).body.token;
  const D = bolig('annen', { cfg: { jobs: [{ id: 'bilder' }] } });
  lagVersjon(D.store, 'bilder', '20261202-020000', { 'a.txt': Buffer.from('noe annet') });
  await eier(D.k, 'POST', '/api/kryss/mottakere', { navn: 'Hytta', url: URL_B, token: t });
  // Vanligvis stopper settNøkkel en nøkkel som ikke passer. Tvinges den inn, stopper sendingen.
  await assert.rejects(D.k.settNøkkel({ generer: true }), /stemmer ikke med kopiene hos Hytta/);
  await D.k.settNøkkel({ generer: true, erstatt: true });
  await assert.rejects(D.k.sendTil(D.k.visning().mottakere[0].id), /annen nøkkel/);
  assert.strictEqual(D.varsler.length, 1);
});

test('kvoten: mottakeren tar ikke imot mer enn avsenderen har fått, og avsenderen får beskjed', async () => {
  const r = await eier(B.k, 'POST', '/api/kryss/avsendere', { navn: 'Hytta 2', kvoteGB: 0.00005 });   // 50 kB
  assert.strictEqual(r.code, 200);
  assert.strictEqual((await eier(B.k, 'POST', '/api/kryss/avsendere', { navn: 'x', kvoteGB: 0 })).code, 400);
  const E = bolig('hytte2', { cfg: { jobs: [{ id: 'stor' }] } });
  lagVersjon(E.store, 'stor', '20261203-020000', { 'tilfeldig.bin': crypto.randomBytes(200000) });
  await eier(E.k, 'POST', '/api/kryss/mottakere', { navn: 'Hytta', url: URL_B, token: r.body.token });
  await E.k.settNøkkel({ generer: true });
  const mid = E.k.visning().mottakere[0].id;
  await assert.rejects(E.k.sendTil(mid), /Kvoten er full/);
  const m = E.k.visning().mottakere[0];
  assert.strictEqual(m.sist.status, 'fail'); assert.strictEqual(m.sist.kvoteFull, true);
  assert.match(E.varsler[0][0], /kvoten hos Hytta er full/); assert.strictEqual(E.varsler[0][2], 'warning');
  const a = B.k.visning().mottak.avsendere.find(x => x.navn === 'Hytta 2');
  assert.ok(a.brukt <= a.kvote, `brukt ${a.brukt} over kvoten ${a.kvote}`);
  // Større kvote: nå går det
  await eier(B.k, 'POST', '/api/kryss/avsendere/' + a.id, { kvoteGB: 1 });
  assert.strictEqual((await E.k.sendTil(mid)).versjoner, 1);
  // Å slette en avsender (og kopiene) krever bekreftelse
  assert.strictEqual((await eier(B.k, 'DELETE', '/api/kryss/avsendere/' + a.id)).code, 403);
  assert.strictEqual((await eier(B.k, 'DELETE', '/api/kryss/avsendere/' + a.id, { bekreftelse: 'ok' })).code, 200);
  assert.ok(!fs.existsSync(path.join(B.dir, 'kryss', a.id)));
});

test('passfrase: saltet ligger hos mottakeren, så samme passfrase virker på en ny maskin', async () => {
  const r = await eier(B.k, 'POST', '/api/kryss/avsendere', { navn: 'Passfrase', kvoteGB: 1 });
  const F = bolig('pf', { cfg: { jobs: [{ id: 'dok' }] } });
  lagVersjon(F.store, 'dok', '20261204-020000', { 'brev.txt': Buffer.from('Kjære deg') });
  await eier(F.k, 'POST', '/api/kryss/mottakere', { navn: 'Hytta', url: URL_B, token: r.body.token });
  assert.strictEqual((await eier(F.k, 'POST', '/api/kryss/nokkel', { passfrase: 'for kort' })).code, 400);
  const n = (await eier(F.k, 'POST', '/api/kryss/nokkel', { passfrase: 'tre hvite seil over fjorden' })).body;
  assert.strictEqual(n.nøkkel.kilde, 'passfrase'); assert.strictEqual(n.ny.tekst, null);
  await F.k.sendTil(F.k.visning().mottakere[0].id);
  const G = bolig('pf-ny');
  const t = (await eier(B.k, 'POST', `/api/kryss/avsendere/${r.body.avsender}/nytt-token`)).body.token;
  await eier(G.k, 'POST', '/api/kryss/mottakere', { navn: 'Hytta', url: URL_B, token: t, på: false });
  assert.strictEqual((await eier(G.k, 'POST', '/api/kryss/nokkel', { passfrase: 'tre hvite seil over fjorden!' })).code, 400, 'feil passfrase');
  const g = (await eier(G.k, 'POST', '/api/kryss/nokkel', { passfrase: 'tre hvite seil over fjorden' })).body;
  assert.strictEqual(g.nøkkel.id, n.nøkkel.id);
  const mid = G.k.visning().mottakere[0].id, v = await G.k.versjoner(mid);
  await G.k.hent(mid, v[0].id);
  assert.deepStrictEqual(lesFil(G.store, 'dok', '20261204-020000', 'brev.txt'), Buffer.from('Kjære deg'));
});

test('låsen hos mottakeren: unge kopier kan ikke slettes, eldre ryddes når avsenderen bare beholder de nyeste', async () => {
  const r = await eier(B.k, 'POST', '/api/kryss/avsendere', { navn: 'Lås', kvoteGB: 1 });
  const H = bolig('las', { cfg: { jobs: [{ id: 'arkiv' }] } });
  await eier(H.k, 'POST', '/api/kryss/mottakere', { navn: 'Hytta', url: URL_B, token: r.body.token, behold: 1 });
  await H.k.settNøkkel({ generer: true });
  const mid = H.k.visning().mottakere[0].id;
  lagVersjon(H.store, 'arkiv', '20261205-020000', { 'v1.txt': Buffer.from('første ' + crypto.randomBytes(2000).toString('hex')) });
  await H.k.sendTil(mid);
  lagVersjon(H.store, 'arkiv', '20261206-020000', { 'v2.txt': Buffer.from('andre ' + crypto.randomBytes(2000).toString('hex')) });
  await H.k.sendTil(mid);
  const st = () => H.k.visning().mottakere[0].status;
  assert.strictEqual(st().manifester, 2, 'den eldste er låst og ligger der fortsatt');
  // Direkte forsøk på å slette en ung kopi
  const x = H.cfg.kryss.mottakere[0].manifester[0];
  const del = await fetch(URL_B + '/api/kryss/mottak/manifest/' + x.id, { method: 'DELETE', headers: { authorization: 'Bearer ' + r.body.token } });
  assert.strictEqual(del.status, 423);
  // To dager senere hos mottakeren: neste sending rydder den gamle versjonen og bitene den alene brukte
  const før = st().biter;
  nåB = Date.now() + 2 * 864e5;
  try {
    lagVersjon(H.store, 'arkiv', '20261207-020000', { 'v2.txt': Buffer.from('tredje') });
    await H.k.sendTil(mid);
  } finally { nåB = Date.now() }
  assert.strictEqual(st().manifester, 1, 'bare den nyeste er igjen');
  assert.ok(st().biter < før, `bitene er ryddet (${st().biter} mot ${før})`);
});

// ── I den ekte serveren (sender til seg selv, så begge sidene og rutene i server.js er med) ──
test('i serveren: mottak, token, nøkkel, sending og oversikt', async () => {
  const { startServer, ventPå } = require('./hjelp');
  const kilde = path.join(TMP, 'kilde'), d = path.join(kilde, 'bilder');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'hemmelig.txt'), 'SERVER-HEMMELIG '.repeat(500));
  const s = await startServer({ kilde });
  try {
    await s.api('/api/login', { body: { password: 'hemmelig-passord' } });
    const v0 = (await s.api('/api/kryss')).body;
    assert.strictEqual(v0.nøkkel, null); assert.strictEqual(v0.mottak.på, false);
    assert.strictEqual((await fetch(s.base + '/api/kryss/mottak/status')).status, 503, 'mottaket er av som standard');
    const a = (await s.api('/api/kryss/avsendere', { body: { navn: 'Meg selv', kvoteGB: 2 } })).body;
    assert.match(a.token, /^kryss_/);
    assert.strictEqual((await s.api('/api/kryss/mottakere', { body: { navn: 'Speilet', url: s.base, token: 'kryss_feil' } })).status, 400);
    assert.strictEqual((await s.api('/api/kryss/mottakere', { body: { navn: 'Speilet', url: s.base, token: a.token } })).status, 200);
    const n = (await s.api('/api/kryss/nokkel', { body: { generer: true } })).body;
    assert.ok(n.ny.tekst);
    assert.strictEqual((await s.api('/api/kryss')).body.ny, undefined, 'nøkkelen vises bare én gang');
    const j = await s.api('/api/jobs', { body: { node: 'Denne serveren', path: d, id: 'bilder', runNow: true } });
    assert.strictEqual(j.status, 200);
    await ventPå(async () => { const x = (await s.api('/api/state')).body.jobs.find(y => y.id === 'bilder'); return x && x.snapshots > 0 && x.status === 'ok' }, 30000, 'jobben ble ikke ferdig');
    const mid = (await s.api('/api/kryss')).body.mottakere[0].id;
    assert.strictEqual((await s.api(`/api/kryss/mottakere/${mid}/send`, { body: {} })).status, 202);
    const v = await ventPå(async () => { const x = (await s.api('/api/state')).body.kryss; const m = x.mottakere[0]; return m.sist && !m.drift && !m.iKø && x }, 30000, 'sendingen ble ikke ferdig');
    assert.strictEqual(v.mottakere[0].sist.status, 'ok', JSON.stringify(v.mottakere[0].sist));
    assert.ok(v.mottakere[0].status.brukt > 0); assert.strictEqual(v.mottak.avsendere[0].brukt, v.mottakere[0].status.brukt);
    const vers = (await s.api(`/api/kryss/mottakere/${mid}/versjoner`)).body.versjoner;
    assert.strictEqual(vers.length, 1); assert.strictEqual(vers[0].job, 'bilder'); assert.strictEqual(vers[0].her, true);
    // Ingenting i kryss-mappa kan leses
    const gå = p => fs.readdirSync(p, { withFileTypes: true }).flatMap(x => x.isDirectory() ? gå(path.join(p, x.name)) : [path.join(p, x.name)]);
    for (const f of gå(path.join(s.root, 'arkiv', '.skjold-kryss'))) assert.ok(!fs.readFileSync(f).includes(Buffer.from('SERVER-HEMMELIG')));
    assert.ok(!fs.readFileSync(path.join(s.data, 'config.json'), 'utf8').includes(n.ny.tekst));
    // Å slette en avsender krever bekreftelse (slette-PIN, passkey eller passord)
    const del = await s.api('/api/kryss/avsendere/' + v.mottak.avsendere[0].id, { method: 'DELETE', body: {} });
    assert.strictEqual(del.status, 403); assert.strictEqual(del.body.bekreft, 'kryss');
  } catch (e) { e.message += '\nServerlogg:\n' + s.logg(); throw e } finally { s.stop() }
});
