// Ukentlig gjenopprettingstest (gjenopprettingstest.js) med et falskt lager, og «Test nå» i den ekte serveren. Kjør:  node --test tests/
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const G = require('../gjenopprettingstest');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gjt-test-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// Et falskt lager: én versjon per jobb, filinnholdet i et Map. «ødelagt» gir feil innhold, «mangler» kaster.
function falskLager(filer, { ødelagt = [], mangler = [] } = {}) {
  const entries = Object.entries(filer).map(([p, data]) => [p, 'f', data.length, 1700000000, 0o644, [['blokk-' + p, data.length, data.length]], sha(data)]);
  entries.push(['mappe', 'd', 0, 1700000000, 0o755], ['tom.txt', 'f', 0, 1700000000, 0o644, [], sha(Buffer.alloc(0))]);
  return {
    lest: [],
    listSnaps: job => job === 'tom' ? [] : [{ id: '20261206-033000', createdAt: 1 }],
    loadSnap: () => ({ entries }),
    *readFile(e) {
      this.lest.push(e[0]);
      if (mangler.includes(e[0])) throw new Error('ENOENT: blokken finnes ikke');
      const d = filer[e[0]];
      if (ødelagt.includes(e[0])) { const x = Buffer.from(d); x[0] ^= 0xff; yield x; return }
      yield d.subarray(0, 3); yield d.subarray(3);
    },
  };
}
const filer = Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['dok/fil-' + i + '.txt', Buffer.from('innhold nummer ' + i + ' ' + 'x'.repeat(i * 10))]));
function lag(lager, ekstra = {}) {
  const varsler = [], logg = [];
  const g = G({ store: lager, jobber: () => [{ id: 'dokumenter', node: 'tower', path: '/mnt/user/dok' }, { id: 'tom', node: 'tower', path: '/x' }],
    fil: path.join(TMP, crypto.randomBytes(4).toString('hex'), 'gjt.json'), tmpRot: path.join(TMP, 'tmp'), varsle: (...a) => varsler.push(a), log: (m, k) => logg.push([m, k]), ...ekstra });
  return { g, varsler, logg };
}

test('innstillinger og planen: søndag 03:30 som standard, én gang per uke', () => {
  const inn = G.vaskInnstillinger({});
  assert.deepStrictEqual(inn, { på: true, dag: 0, tid: '03:30', antall: 12 });
  assert.throws(() => G.vaskInnstillinger({ dag: 7 }), /ukedag/);
  assert.throws(() => G.vaskInnstillinger({ tid: '25:00' }), /TT:MM/);
  assert.throws(() => G.vaskInnstillinger({ antall: 0 }), /1 til 200/);
  const søn = new Date(2026, 11, 6, 3, 31), før = new Date(2026, 11, 6, 3, 29), man = new Date(2026, 11, 7, 4, 0);
  assert.strictEqual(søn.getDay(), 0);
  assert.strictEqual(G.planNøkkel(inn, søn), 'u2026-12-06');
  assert.strictEqual(G.planNøkkel(inn, før), null);
  assert.strictEqual(G.planNøkkel(inn, man), null);
  assert.strictEqual(G.planNøkkel({ ...inn, på: false }, søn), null);
  const n = G.nesteKjøring(inn, new Date(2026, 11, 10, 12, 0).getTime());
  assert.strictEqual(new Date(n).getDay(), 0); assert.strictEqual(new Date(n).getHours(), 3); assert.strictEqual(new Date(n).getMinutes(), 30);
});

test('velgFiler: tilfeldige filer, aldri tomme, aldri over antallet eller totalgrensen', () => {
  const l = falskLager(filer).loadSnap().entries;
  const v = G.velgFiler(l, 12);
  assert.strictEqual(v.length, 12); assert.ok(v.every(e => e[1] === 'f' && e[2] > 0));
  assert.strictEqual(new Set(v.map(e => e[0])).size, 12);
  assert.strictEqual(G.velgFiler(l, 50).length, 20);
  assert.ok(G.velgFiler(l, 50, Math.random, 100).reduce((a, e) => a + e[2], 0) <= 100);
});

test('alt i orden: filene hentes ut, sjekkes og ryddes bort; resultatet lagres med historikk', async () => {
  const lager = falskLager(filer);
  const { g, varsler } = lag(lager);
  const r = await g.kjør('manuell');
  assert.strictEqual(r.status, 'ok');
  assert.strictEqual(r.filer, 12); assert.strictEqual(r.ok, 12);
  assert.strictEqual(lager.lest.length, 12);
  const tom = r.jobber.find(j => j.job === 'tom');
  assert.strictEqual(tom.status, 'ingen', 'jobb uten versjoner teller ikke som feil');
  assert.strictEqual(varsler.length, 0);
  assert.deepStrictEqual(fs.readdirSync(path.join(TMP, 'tmp')), [], 'den midlertidige mappa er slettet');
  const s = g.sistFor('dokumenter');
  assert.strictEqual(s.status, 'ok'); assert.strictEqual(s.filer, 12); assert.ok(s.at > 0);
  await g.kjør('manuell');
  assert.strictEqual(g.visning().historikk.length, 2);
  assert.strictEqual(g.visning().historikk[0].hvorfor, 'manuell');
});

test('ødelagt eller manglende blokk: testen feiler, og det går et varsel', async () => {
  const alle = Object.keys(filer);
  const lager = falskLager(filer, { ødelagt: alle.slice(0, 10), mangler: alle.slice(10) });
  const { g, varsler, logg } = lag(lager);
  const r = await g.kjør('plan');
  assert.strictEqual(r.status, 'fail');
  const j = r.jobber.find(x => x.job === 'dokumenter');
  assert.strictEqual(j.ok, 0); assert.strictEqual(j.feil.length, 12);
  assert.ok(j.feil.some(f => /Kontrollsummen/.test(f.grunn)));
  assert.ok(j.feil.some(f => /Blokk mangler/.test(f.grunn)));
  assert.strictEqual(varsler.length, 1);
  assert.match(varsler[0][0], /gjenopprettingstesten feilet/); assert.strictEqual(varsler[0][2], 'alert');
  assert.ok(logg.some(([, k]) => k === 'fail'));
  assert.strictEqual(g.sistFor('dokumenter').status, 'fail');
});

test('mot kilden: uendrede filer sjekkes, endrede hoppes over, avvik med samme tid gir advarsel', async () => {
  const lager = falskLager(filer);
  let kall = 0;
  const kilde = async (job, valgt) => {
    kall++;
    const m = new Map();
    valgt.forEach((e, i) => {
      if (i === 0) m.set(e[0], { sha: 'f'.repeat(64), size: e[2], mtime: e[3] });              // samme tid, annet innhold
      else if (i === 1) m.set(e[0], { sha: 'e'.repeat(64), size: e[2] + 5, mtime: e[3] + 60 }); // endret etter backupen
      else if (i === 2) { /* borte i kilden */ }
      else m.set(e[0], { sha: e[6], size: e[2], mtime: e[3] });
    });
    return m;
  };
  const { g, varsler } = lag(lager, { kilde });
  const r = await g.kjør();
  const j = r.jobber.find(x => x.job === 'dokumenter');
  assert.strictEqual(kall, 1);
  assert.strictEqual(j.kildeOk, 9); assert.strictEqual(j.kildeEndret, 1); assert.strictEqual(j.kildeUkjent, 1); assert.strictEqual(j.kildeAvvik.length, 1);
  assert.strictEqual(r.status, 'warn');
  assert.strictEqual(varsler.length, 1); assert.strictEqual(varsler[0][2], 'warning');
  // Kilden nås ikke: ingen feil
  const { g: g2, varsler: v2 } = lag(falskLager(filer), { kilde: async () => { throw new Error('SSH brutt') } });
  const r2 = await g2.kjør();
  assert.strictEqual(r2.status, 'ok'); assert.strictEqual(v2.length, 0);
  assert.strictEqual(r2.jobber[0].kildeUkjent, 12);
});

test('planleggeren starter testen én gang på valgt dag, og to samtidige «Test nå» blir én', async () => {
  let t = new Date(2026, 11, 5, 12, 0).getTime();   // lørdag
  const lager = falskLager(filer);
  const { g } = lag(lager, { nå: () => t });
  assert.strictEqual(g.tikk(new Date(t)), false);
  t = new Date(2026, 11, 6, 3, 35).getTime();        // søndag 03:35
  assert.strictEqual(g.tikk(new Date(t)), true);
  assert.strictEqual(g.tikk(new Date(t)), false, 'ikke to ganger samme uke');
  while (g.kjører()) await new Promise(r => setTimeout(r, 10));
  assert.strictEqual(g.visning().historikk[0].hvorfor, 'plan');
  const a = g.kjør(), b = g.kjør();
  assert.strictEqual(a, b);
  await a;
  // Endret plan
  const v = g.settInnstillinger({ dag: 3, tid: '22:15', antall: 5 });
  assert.strictEqual(v.innstillinger.dag, 3); assert.strictEqual(new Date(v.neste).getDay(), 3);
  assert.throws(() => g.settInnstillinger({ tid: 'kl 3' }), /TT:MM/);
});

// ── I den ekte serveren: «Test nå» med lokal kilde, og en ødelagt blokk ─────
test('i serveren: «Test nå» henter filer fra arkivet, sjekker mot kilden og viser «Sist testet»', async () => {
  const { startServer, ventPå } = require('./hjelp');
  const kilde = path.join(TMP, 'kilde'), d = path.join(kilde, 'dok');
  fs.mkdirSync(d, { recursive: true });
  for (let i = 0; i < 15; i++) fs.writeFileSync(path.join(d, `fil-${i}.txt`), `Fil ${i} `.repeat(200 + i));
  const s = await startServer({ kilde });
  try {
    await s.api('/api/login', { body: { password: 'hemmelig-passord' } });
    const j = await s.api('/api/jobs', { body: { node: 'Denne serveren', path: d, id: 'dok', runNow: true } });
    assert.strictEqual(j.status, 200, JSON.stringify(j.body));
    await ventPå(async () => { const st = (await s.api('/api/state')).body; const x = st.jobs.find(y => y.id === 'dok'); return x && x.snapshots > 0 && x.status === 'ok' }, 30000, 'jobben ble ikke ferdig');
    const v0 = (await s.api('/api/gjenopprettingstest')).body;
    assert.strictEqual(v0.innstillinger.dag, 0); assert.strictEqual(v0.innstillinger.tid, '03:30'); assert.ok(v0.neste > Date.now());
    assert.strictEqual((await s.api('/api/gjenopprettingstest/kjor', { body: {} })).status, 202);
    const v = await ventPå(async () => { const x = (await s.api('/api/gjenopprettingstest')).body; return !x.kjører && x.siste && x }, 30000, 'testen ble ikke ferdig');
    assert.strictEqual(v.siste.status, 'ok', JSON.stringify(v.siste));
    const r = v.siste.jobber[0];
    assert.strictEqual(r.filer, 12); assert.strictEqual(r.ok, 12); assert.strictEqual(r.kildeOk, 12);
    const st = (await s.api('/api/state')).body;
    assert.strictEqual(st.jobs[0].testet.status, 'ok'); assert.strictEqual(st.jobs[0].testet.filer, 12);
    assert.deepStrictEqual(fs.readdirSync(path.join(s.root, 'arkiv', '.skjold-gjenopprettingstest')), []);
    // Ødelegg blokkene i arkivet: testen feiler, varselet havner i loggen, og jobben får et rødt merke
    const bdir = path.join(s.root, 'arkiv', '.hytte-store', 'blocks');
    for (const x of fs.readdirSync(bdir)) for (const f of fs.readdirSync(path.join(bdir, x))) { const p = path.join(bdir, x, f); fs.chmodSync(p, 0o644); fs.writeFileSync(p, Buffer.from('ødelagt')) }
    await s.api('/api/gjenopprettingstest/kjor', { body: { jobb: 'dok' } });
    const v2 = await ventPå(async () => { const x = (await s.api('/api/gjenopprettingstest')).body; return !x.kjører && x.historikk.length === 2 && x }, 30000, 'testen ble ikke ferdig');
    assert.strictEqual(v2.siste.status, 'fail');
    assert.strictEqual((await s.api('/api/state')).body.jobs[0].testet.status, 'fail');
    await ventPå(async () => /gjenopprettingstesten feilet/.test(s.logg()) || fs.readFileSync(path.join(s.data, 'hytte.log'), 'utf8').includes('gjenopprettingstesten feilet'), 5000, 'varselet mangler');
    assert.strictEqual((await s.api('/api/gjenopprettingstest/kjor', { body: { jobb: 'finnes-ikke' } })).status, 404);
    assert.strictEqual((await s.api('/api/gjenopprettingstest/innstillinger', { body: { tid: '9' } })).status, 400);
    assert.strictEqual((await s.api('/api/gjenopprettingstest/innstillinger', { body: { dag: 6, tid: '01:05' } })).body.innstillinger.dag, 6);
  } catch (e) { e.message += '\nServerlogg:\n' + s.logg(); throw e } finally { s.stop() }
});
