// Jobbmotoren: riktige filer tilbake, rask vei for uendrede filer, små filer i pakker, uforanderlige versjoner og
// vakten mot løsepengevirus. Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { Store } = require('../store');
const { kjørJobb } = require('../jobb');
const U = require('../utpressing');
const { lagKilde, endre } = require('./ytelse');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jobb-test-'));
let n = 0;
const ctx = store => ({
  store, nodeSpawn: (node, cmd) => spawn('sh', ['-c', cmd]),
  ssh: (node, cmd) => new Promise((ok, no) => execFile('sh', ['-c', cmd], { maxBuffer: 1e9 }, (e, out) => e ? no(e) : ok(out))),
  excluder: () => () => false, snapId: () => 'v' + String(++n).padStart(4, '0'), isLocal: () => false,
});
const alleFiler = dir => { const ut = []; (function gå(d) { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); x.isDirectory() ? gå(p) : ut.push(p) } })(dir); return ut };
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
function sjekkAlt(store, m, kilde) {
  for (const f of alleFiler(kilde)) {
    const e = m.byPath ? m.byPath.get(path.relative(kilde, f)) : m.entries.find(x => x[0] === path.relative(kilde, f));
    assert.ok(e, 'mangler ' + f);
    const innhold = Buffer.concat([...store.readFile(e)]), fasit = fs.readFileSync(f);
    assert.ok(innhold.equals(fasit), 'feil innhold i ' + f);
    assert.strictEqual(e[6], sha(fasit), 'feil sjekksum for ' + f);
  }
}
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('full og trinnvis backup gir de samme filene tilbake, og uendrede filer leses ikke', async () => {
  const kilde = path.join(TMP, 'k1'), store = new Store(path.join(TMP, 'a1'));
  lagKilde(kilde, { små: 1500, store: 3, tekst: 2 });
  fs.writeFileSync(path.join(kilde, 'tom.txt'), '');
  fs.writeFileSync(path.join(kilde, 'akkurat-64k.bin'), crypto.randomBytes(64 * 1024));
  fs.writeFileSync(path.join(kilde, 'over-4m.bin'), crypto.randomBytes(4 * 1024 * 1024 + 17));
  const job = { id: 'k1', node: 'x', path: kilde };
  const r1 = await kjørJobb(job, {}, ctx(store));
  assert.ok(r1.m && !r1.ventende);
  sjekkAlt(store, store.loadSnap('k1', r1.m.id), kilde);
  // Små filer ligger i pakker: mange færre blokkfiler enn filer
  assert.ok(store.have.size < 200, `${store.have.size} blokker for ${r1.m.stats.files} filer`);
  const r2 = await kjørJobb(job, {}, ctx(store));
  assert.strictEqual(r2.m.stats.changed, 0); assert.strictEqual(r2.m.stats.newBytes, 0);
  const endret = endre(kilde, 0.05);
  const r3 = await kjørJobb(job, {}, ctx(store));
  assert.strictEqual(r3.m.stats.changed, endret);
  assert.ok(!r3.ventende, 'vanlige endringer stopper ikke jobben');
  sjekkAlt(store, store.loadSnap('k1', r3.m.id), kilde);
  // Den første versjonen er uendret
  assert.strictEqual(store.listSnaps('k1').length, 3);
});

test('versjoner kan ikke overskrives, og ikke slettes før låsen har gått ut', async () => {
  const store = new Store(path.join(TMP, 'a2'));
  const m = { id: 'v-1', job: 'j', createdAt: Date.now(), level: 6, src: {}, entries: [], stats: {} };
  store.saveSnap(m);
  assert.throws(() => store.saveSnap({ ...m, entries: [['falsk', 'd', 0, 0, 0]] }), /kan ikke overskrives/);
  assert.strictEqual(store.loadSnap('j', 'v-1').entries.length, 0);
  assert.throws(() => store.dropSnap('j', 'v-1', { låsDager: 0 }), /låst/);
  assert.throws(() => store.dropSnap('j', 'v-1', { låsDager: 30, nå: Date.now() + 10 * 864e5 }), /låst i 30 dager/);
  assert.ok(store.dropSnap('j', 'v-1', { låsDager: 30, nå: Date.now() + 31 * 864e5 }));
  assert.throws(() => store.loadSnap('../x', 'v-1'), /Ugyldig/);
  // Filene er skrivebeskyttet
  store.saveSnap({ ...m, id: 'v-2' });
  assert.strictEqual(fs.statSync(store.snapFile('j', 'v-2')).mode & 0o222, 0);
});

test('vakten: filer kryptert av et løsepengevirus gir ingen ny versjon, men en som venter', async () => {
  const kilde = path.join(TMP, 'k3'), store = new Store(path.join(TMP, 'a3'));
  fs.mkdirSync(path.join(kilde, 'dok'), { recursive: true });
  for (let i = 0; i < 120; i++) fs.writeFileSync(path.join(kilde, 'dok', `rapport-${i}.txt`), `Dette er rapport ${i}. `.repeat(200));
  const job = { id: 'k3', node: 'x', path: kilde };
  const før = await kjørJobb(job, {}, ctx(store));
  assert.ok(før.m);
  // «Krypter»: tilfeldige bytes, ny endelse, og et løsepengebrev
  for (let i = 0; i < 90; i++) { const f = path.join(kilde, 'dok', `rapport-${i}.txt`); fs.writeFileSync(f + '.locked', crypto.randomBytes(4000)); fs.unlinkSync(f) }
  fs.writeFileSync(path.join(kilde, 'dok', 'HOW_TO_DECRYPT.txt'), 'Betal');
  fs.writeFileSync(path.join(kilde, 'README_RESTORE_FILES.html'), 'Betal');
  const r = await kjørJobb(job, {}, ctx(store));
  assert.ok(r.ventende, 'versjonen venter'); assert.ok(!r.m);
  assert.ok(r.vurdering.grunner.length >= 3, r.vurdering.grunner.join(' | '));
  assert.ok(r.vurdering.grunner.some(g => /endelser som løsepengevirus/.test(g)));
  assert.ok(r.vurdering.grunner.some(g => /løsepengebrev/.test(g)));
  assert.ok(r.vurdering.grunner.some(g => /ny endelse/.test(g)));
  // Forrige versjon er den siste vanlige; den nye ligger til side
  assert.deepStrictEqual(store.listSnaps('k3').map(s => s.id), [før.m.id]);
  assert.strictEqual(store.listPending('k3').length, 1);
  // Oppryddingen tar ikke blokkene til den ventende versjonen
  store.gc();
  const v = store.listPending('k3')[0], vm = store.lesManifest('k3', v.id, true);
  for (const e of vm.entries) if (e[1] === 'f') assert.strictEqual(Buffer.concat([...store.readFile(e)]).length, e[2]);
  // Godkjent: blir en vanlig versjon
  store.approvePending('k3', v.id);
  assert.strictEqual(store.listSnaps('k3').length, 2); assert.strictEqual(store.listPending('k3').length, 0);
  // Med godkjennNeste (eieren har sagt at endringen er ventet) lagres neste versjon som vanlig
  fs.writeFileSync(path.join(kilde, 'dok', 'ny.txt.locked'), crypto.randomBytes(100));
  const r2 = await kjørJobb({ ...job, godkjennNeste: true }, {}, ctx(store));
  assert.ok(r2.m);
});

test('vakten: entropihopp i filer som var tekst', () => {
  const forrige = new Map(), nye = [], endrede = [];
  for (let i = 0; i < 40; i++) { const p = `notat-${i}.md`; forrige.set(p, [p, 'f', 100, 1, 0o644, [], 'x', 4.2]); const e = [p, 'f', 100, 2, 0o644, [], 'y', i < 30 ? 7.98 : 4.3]; nye.push(e); endrede.push(e) }
  const v = U.vurder({ forrige, nye, endrede, terskler: { andel: 2 } });
  assert.ok(v.grunner.some(g => /ser nå krypterte ut/.test(g)), v.grunner.join(' | '));
  // Vanlige endringer: ingen alarm
  const rolig = U.vurder({ forrige, nye: nye.map(e => [...e.slice(0, 7), 4.4]), endrede: endrede.slice(0, 5).map(e => [...e.slice(0, 7), 4.4]) });
  assert.strictEqual(rolig.mistenkelig, false);
  assert.ok(U.entropi(crypto.randomBytes(65536)) > 7.9); assert.ok(U.entropi(Buffer.from('a'.repeat(1000))) < 0.1);
});

test('vakten: første backup og nye mapper med vanlige filer gir ingen alarm', () => {
  const nye = Array.from({ length: 500 }, (_, i) => [`bilder/IMG_${i}.jpg`, 'f', 1, 1, 0, [], 'x', 7.95]);
  assert.strictEqual(U.vurder({ forrige: null, nye, endrede: nye }).mistenkelig, false);
  const forrige = new Map(nye.slice(0, 100).map(e => [e[0], e]));
  assert.strictEqual(U.vurder({ forrige, nye, endrede: nye.slice(100) }).mistenkelig, false);
});
