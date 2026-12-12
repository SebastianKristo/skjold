// Arkivsjekken (arkivsjekk.js) mot et ekte arkiv (store.js) i en midlertidig mappe. Kjør:  node --test tests/
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), zlib = require('zlib');
const { Store } = require('../store');
const A = require('../arkivsjekk');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ark-test-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// Et arkiv med én versjon og fem filer (én blokk hver)
function lagArkiv() {
  const rot = fs.mkdtempSync(path.join(TMP, 'arkiv-'));
  const store = new Store(path.join(rot, '.hytte-store'));
  const entries = [];
  for (let i = 0; i < 5; i++) {
    const data = Buffer.from(`fil ${i} `.repeat(1000 + i));
    const [h, c, n] = store.put(data, 3);
    entries.push([`mappe/fil-${i}.txt`, 'f', data.length, 1700000000, 0o644, [[h, c, n]], sha(data)]);
  }
  store.saveSnap({ job: 'dok', id: '20261201-031500', createdAt: Date.now(), level: 3, src: { node: 'tower', path: '/mnt/user/dok' }, stats: {}, entries });
  return { store, entries, rot };
}
function lag(store, ekstra = {}) {
  const varsler = [], logg = [];
  const a = A({ store, fil: path.join(TMP, crypto.randomBytes(4).toString('hex'), 'ark.json'), varsle: (...x) => varsler.push(x), log: (m, k) => logg.push([m, k]), ...ekstra });
  return { a, varsler, logg };
}

test('innstillinger og planen: 04:10 hver natt, én gang per døgn', () => {
  assert.deepStrictEqual(A.vaskInnstillinger({}), { på: true, tid: '04:10', gbPerNatt: 50 });
  assert.throws(() => A.vaskInnstillinger({ tid: '25:00' }), /TT:MM/);
  assert.throws(() => A.vaskInnstillinger({ gbPerNatt: 0 }), /GB per natt/);
  const inn = A.vaskInnstillinger({});
  assert.strictEqual(A.planNøkkel(inn, new Date(2026, 11, 12, 4, 0)), null);
  assert.strictEqual(A.planNøkkel(inn, new Date(2026, 11, 12, 4, 10)), 'd2026-12-12');
  assert.strictEqual(A.planNøkkel({ ...inn, på: false }, new Date(2026, 11, 12, 5, 0)), null);
});

test('et helt arkiv er OK, og hele arkivet er sjekket etter én runde', async () => {
  const { store } = lagArkiv();
  const { a, varsler } = lag(store);
  const r = await a.kjør('manuell');
  assert.strictEqual(r.status, 'ok');
  assert.strictEqual(r.blokker, 5);
  assert.strictEqual(r.versjoner, 1);
  assert.ok(r.rundt);
  assert.strictEqual(varsler.length, 0);
  const v = a.visning();
  assert.ok(v.sisteRunde && v.sisteRunde.blokker === 5);
  assert.strictEqual(v.runde.blokker, 0, 'ny runde begynner neste natt');
});

test('en endret blokk merkes som skadet og gir varsel', async () => {
  const { store, entries } = lagArkiv();
  const h = entries[2][5][0][0], f = store.bpath(h);
  // Gyldig zstd, men et annet innhold: det en angriper eller en svikt kunne gjort uten at zstd merker det
  fs.chmodSync(f, 0o644); fs.writeFileSync(f, zlib.zstdCompressSync(Buffer.from('noe helt annet')));
  // En blokk som ikke kan pakkes ut
  const h2 = entries[3][5][0][0], f2 = store.bpath(h2);
  fs.chmodSync(f2, 0o644); fs.writeFileSync(f2, Buffer.from('ikke zstd'));
  const { a, varsler } = lag(store);
  const r = await a.kjør('manuell');
  assert.strictEqual(r.status, 'fail');
  assert.strictEqual(r.skadet, 2);
  const v = a.visning();
  assert.deepStrictEqual(v.skadet.map(x => x.blokk).sort(), [h, h2].sort());
  assert.match(v.skadet.find(x => x.blokk === h).grunn, /sha256/);
  assert.match(v.skadet.find(x => x.blokk === h2).grunn, /zstd/);
  assert.strictEqual(varsler.length, 1);
  assert.match(varsler[0][0], /arkivsjekken fant feil/);
  assert.strictEqual(varsler[0][2], 'alert');
});

test('en blokk som mangler i arkivet, men som en versjon trenger, gir varsel', async () => {
  const { store, entries } = lagArkiv();
  const h = entries[1][5][0][0];
  fs.unlinkSync(store.bpath(h)); store.have.delete(h);
  const { a, varsler } = lag(store);
  const r = await a.kjør('manuell');
  assert.strictEqual(r.status, 'fail');
  assert.strictEqual(r.mangler, 1);
  assert.strictEqual(a.visning().mangler[0].sti, 'mappe/fil-1.txt');
  assert.match(varsler[0][1], /mangler/);
});

test('litt hver natt: markøren tar opp der den slapp, og runden blir ferdig', async () => {
  const { store } = lagArkiv();
  const { a } = lag(store);
  a.settInnstillinger({ gbPerNatt: 1 });
  // 1 GB er mye mer enn arkivet; sett grensen lavt ved å late som hver blokk er stor
  for (const k of store.have.keys()) store.have.set(k, 0.4e9);
  const r1 = await a.kjør('plan');
  assert.strictEqual(r1.blokker, 3); assert.ok(!r1.rundt);
  const r2 = await a.kjør('plan');
  assert.strictEqual(r2.blokker, 2); assert.ok(r2.rundt);
  assert.strictEqual(a.visning().sisteRunde.blokker, 5);
});

test('sjekken endrer og sletter ingenting', async () => {
  const { store, rot } = lagArkiv();
  const før = [];
  const gå = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) gå(p); else før.push([p, fs.statSync(p).mtimeMs, fs.statSync(p).size]) } };
  gå(rot);
  const { a } = lag(store);
  await a.kjør('manuell', { alt: true });
  const etter = []; const gå2 = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) gå2(p); else etter.push([p, fs.statSync(p).mtimeMs, fs.statSync(p).size]) } };
  gå2(rot);
  assert.deepStrictEqual(etter, før);
});

test('tikk starter bare én gang per døgn, og ikke mens noe annet kjører', async () => {
  const { store } = lagArkiv();
  let t = new Date(2026, 11, 12, 3, 0).getTime();
  const { a } = lag(store, { nå: () => t });
  t = new Date(2026, 11, 12, 4, 15).getTime();
  assert.strictEqual(a.tikk(new Date(t), true), false, 'opptatt');
  assert.strictEqual(a.tikk(new Date(t)), true);
  while (a.kjører()) await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(a.tikk(new Date(t)), false, 'samme døgn');
});
