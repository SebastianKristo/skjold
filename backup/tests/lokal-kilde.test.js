// Skjold Backup: backup og gjenoppretting fra en lokal kilde («Denne serveren»), uten SSH.
// Starter den ekte serveren med midlertidige mapper (SOURCE_ROOT, DEST_ROOT, DATA_DIR), lager en jobb,
// kjører den to ganger (full og inkrementell) og gjenoppretter mappa og én fil.
// Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), net = require('net');
const { spawn, execFileSync } = require('child_process');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'hytte-test-'));
const KILDE = path.join(ROOT, 'kilde'), ARKIV = path.join(ROOT, 'arkiv'), DATA = path.join(ROOT, 'data');
const LOCAL = 'Denne serveren';
let srv, base, cookie = '', logg = '';

const ledigPort = () => new Promise(ok => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)) }) });
const vent = ms => new Promise(r => setTimeout(r, ms));
async function api(p, { method, body } = {}) {
  const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const t = await r.text(); let j; try { j = JSON.parse(t) } catch (e) { j = t }
  return { status: r.status, body: j };
}
async function ventPå(fn, ms = 30000) {
  const slutt = Date.now() + ms;
  while (Date.now() < slutt) { const v = await fn(); if (v) return v; await vent(200) }
  throw new Error('Tidsavbrudd. Serverlogg:\n' + logg);
}
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// Alle filer, mapper og lenker under en mappe, som { relativ sti: beskrivelse }
function tre(dir) {
  const out = {};
  (function gå(d, rel) {
    for (const n of fs.readdirSync(d).sort()) {
      const f = path.join(d, n), r = rel ? rel + '/' + n : n, st = fs.lstatSync(f);
      if (st.isSymbolicLink()) out[r] = 'lenke→' + fs.readlinkSync(f);
      else if (st.isDirectory()) { out[r] = 'mappe'; gå(f, r) }
      else out[r] = 'fil ' + st.size + ' ' + sha(f);
    }
  })(dir, '');
  return out;
}
async function kjørJobb(id) {
  const før = (await api('/api/jobs/' + id + '/snapshots')).body.length;
  await ventPå(async () => { const s = (await api('/api/state')).body; const j = s.jobs.find(x => x.id === id); return j && !['running', 'queued'].includes(j.status) && (await api('/api/jobs/' + id + '/snapshots')).body.length > før && j });
  const s = (await api('/api/state')).body; return s.jobs.find(x => x.id === id);
}
async function gjenopprett(body) {
  const r = await api('/api/restore', { body }); assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  return ventPå(async () => { const R = (await api('/api/state')).body.restores[r.body.key]; return R && R.status !== 'running' && R });
}

before(async () => {
  // Testdata: vanlige filer, æøå og mellomrom i navn, en tom fil, en fil større enn én blokk (4 MiB), en undermappe og en lenke
  const d = path.join(KILDE, 'bilder');
  fs.mkdirSync(path.join(d, 'ferie 2026', 'tom mappe'), { recursive: true });
  fs.writeFileSync(path.join(d, 'notat.txt'), 'Hei fra hytta\n'.repeat(100));
  fs.writeFileSync(path.join(d, 'ferie 2026', 'blåbær og ål.txt'), 'æøå ÆØÅ\n');
  fs.writeFileSync(path.join(d, 'tom.txt'), '');
  fs.writeFileSync(path.join(d, 'ferie 2026', 'stor.bin'), crypto.randomBytes(5 * 1024 * 1024 + 123));
  fs.symlinkSync('notat.txt', path.join(d, 'lenke-til-notat'));
  fs.mkdirSync(path.join(d, 'cache')); fs.writeFileSync(path.join(d, 'cache', 'skal-ikke-med.tmp'), 'x');
  fs.mkdirSync(ARKIV); fs.mkdirSync(DATA);

  const port = await ledigPort(); base = 'http://127.0.0.1:' + port;
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(port), DATA_DIR: DATA, DEST_ROOT: ARKIV, SOURCE_ROOT: KILDE, HYTTE_DOCKER: '1', PATH: process.env.PATH },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  srv.stdout.on('data', d => logg += d); srv.stderr.on('data', d => logg += d);
  await ventPå(async () => { try { return (await fetch(base + '/api/health')).ok } catch (e) { return false } }, 15000);
  const r = await api('/api/login', { body: { password: 'hemmelig-test' } }); assert.strictEqual(r.status, 200);
});
after(() => { if (srv) srv.kill(); fs.rmSync(ROOT, { recursive: true, force: true }) });

test('lokal kilde vises som egen node, og Docker-modus slår av selvoppdatering', async () => {
  const s = (await api('/api/state')).body;
  assert.deepStrictEqual(s.local, { name: LOCAL, root: KILDE });
  assert.strictEqual(s.docker, true);
  const n = s.nodes.find(x => x.name === LOCAL); assert.ok(n && n.local && n.online);
  const u = (await api('/api/update')).body; assert.strictEqual(u.docker, true); assert.strictEqual(u.canUpdate, false);
  assert.strictEqual((await api('/api/update', { method: 'POST' })).status, 400);
  const p = (await api('/api/nodes/' + encodeURIComponent(LOCAL) + '/ping', { method: 'POST' })).body; assert.strictEqual(p.loss, 0);
});

test('mappevelgeren virker lokalt og holder seg under kilden', async () => {
  const r = (await api('/api/browse?node=' + encodeURIComponent(LOCAL) + '&path=' + encodeURIComponent(KILDE))).body;
  assert.deepStrictEqual(r.dirs.map(d => d.name), ['bilder']);
  const ut = (await api('/api/browse?node=' + encodeURIComponent(LOCAL) + '&path=/etc')).body;
  assert.strictEqual(ut.path, KILDE, 'stier utenfor kilden peker tilbake til kilden');
  const sub = (await api('/api/browse?node=' + encodeURIComponent(LOCAL) + '&path=' + encodeURIComponent(KILDE + '/bilder'))).body;
  assert.deepStrictEqual(sub.dirs.map(d => d.name), ['cache', 'ferie 2026']);
});

test('jobb utenfor kilden blir avvist', async () => {
  const r = await api('/api/jobs', { body: { node: LOCAL, path: '/etc' } });
  assert.strictEqual(r.status, 400);
});

test('backup og gjenoppretting av en mappe uten SSH', async () => {
  const kilde = path.join(KILDE, 'bilder');
  const r = await api('/api/jobs', { body: { node: LOCAL, path: kilde, id: 'lokal-bilder', excludes: ['cache/'], runNow: true } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const j = await kjørJobb('lokal-bilder');
  assert.strictEqual(j.status, 'ok', j.last && j.last.message);
  assert.match(j.last.message, /sjekksummer OK/);
  const snaps = (await api('/api/jobs/lokal-bilder/snapshots')).body;
  assert.strictEqual(snaps.length, 1); assert.strictEqual(snaps[0].stats.files, 4); assert.strictEqual(snaps[0].stats.full, true);
  assert.ok(fs.readdirSync(path.join(ARKIV, '.hytte-store', 'blocks')).length > 0, 'blokkene ligger i arkivet');

  // Bla i arkivet
  const ls = (await api(`/api/archive/lokal-bilder/${snaps[0].id}/ls?path=`)).body;
  assert.deepStrictEqual(ls.items.map(i => i.name).sort(), ['ferie 2026', 'lenke-til-notat', 'notat.txt', 'tom.txt']);
  assert.strictEqual(ls.src.node, LOCAL);

  // Hele mappa tilbake til arkivdisken
  const mål = path.join(ARKIV, 'gjenopprettet', 'alt');
  const R = await gjenopprett({ job: 'lokal-bilder', snap: snaps[0].id, path: '', node: LOCAL, targetPath: mål });
  assert.strictEqual(R.status, 'ok', R.error);
  const forventet = tre(kilde); delete forventet['cache']; delete forventet['cache/skal-ikke-med.tmp'];
  assert.deepStrictEqual(tre(mål), forventet);

  // Én fil, med sjekksum
  const enFil = path.join(ARKIV, 'gjenopprettet', 'en', 'stor.bin');
  const R2 = await gjenopprett({ job: 'lokal-bilder', snap: snaps[0].id, path: 'ferie 2026/stor.bin', node: LOCAL, targetPath: enFil });
  assert.strictEqual(R2.status, 'ok', R2.error); assert.strictEqual(R2.check, 'sjekksum OK');
  assert.strictEqual(sha(enFil), sha(path.join(kilde, 'ferie 2026', 'stor.bin')));

  // Gjenoppretting utenfor arkivet og kilden blir avvist
  assert.strictEqual((await api('/api/restore', { body: { job: 'lokal-bilder', snap: snaps[0].id, path: '', node: LOCAL, targetPath: '/tmp/annet' } })).status, 400);
  // … og aldri i arkivet, rundt det eller i datamappa (en stjålet økt skal ikke kunne skrive over versjonene)
  for (const mål of [ARKIV, path.join(ARKIV, '.hytte-store'), path.join(ARKIV, '.hytte-store', 'snaps', 'x'), path.join(ARKIV, '.skjold-kryss', 'a')]) {
    const r = await api('/api/restore', { body: { job: 'lokal-bilder', snap: snaps[0].id, path: '', node: LOCAL, targetPath: mål } });
    assert.strictEqual(r.status, 400, mål + ': ' + JSON.stringify(r.body));
  }
});

test('neste kjøring henter bare endrede filer', async () => {
  const kilde = path.join(KILDE, 'bilder');
  await vent(1100);   // mtime har sekundoppløsning
  fs.writeFileSync(path.join(kilde, 'notat.txt'), 'endret\n');
  assert.strictEqual((await api('/api/jobs/lokal-bilder/run', { method: 'POST' })).status, 200);
  const j = await kjørJobb('lokal-bilder'); assert.strictEqual(j.status, 'ok', j.last && j.last.message);
  const snaps = (await api('/api/jobs/lokal-bilder/snapshots')).body;
  assert.strictEqual(snaps.length, 2); assert.strictEqual(snaps[0].stats.changed, 1); assert.strictEqual(snaps[0].stats.full, false);
  const tekst = (await fetch(`${base}/api/archive/lokal-bilder/${snaps[0].id}/file?path=notat.txt`, { headers: { cookie } }).then(r => r.text()));
  assert.strictEqual(tekst, 'endret\n');
});

test('speil fra lokal kilde (rsync uten SSH)', { skip: (() => { try { execFileSync('rsync', ['--version'], { stdio: 'ignore' }); return false } catch (e) { return 'rsync er ikke installert' } })() }, async () => {
  const r = await api('/api/mirrors', { body: { node: LOCAL, path: path.join(KILDE, 'bilder'), id: 'bilder-speil', runNow: true } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const m = await ventPå(async () => { const x = ((await api('/api/state')).body.mirrors || []).find(y => y.id === 'bilder-speil'); return x && x.last && x });
  assert.strictEqual(m.last.status, 'ok', m.last.message);
  assert.strictEqual(fs.readFileSync(path.join(ARKIV, 'speil', 'bilder-speil', 'notat.txt'), 'utf8'), 'endret\n');
});

test('Skjoldlab: data-mappa uten de levende databasene, men med nattkopien og filene', async () => {
  const { KATALOG } = require('../tjenester');
  const lab = path.join(KILDE, 'appdata', 'homelab-os');
  const skriv = (rel, innhold) => { const f = path.join(lab, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, innhold) };
  skriv('homelab.db', 'levende'); skriv('homelab.db-wal', 'wal'); skriv('brreg51.sqlite', 'stor');
  skriv('hytte/db/homelab.db', 'kopi'); skriv('hytte/sist.json', '{}'); skriv('hytte/.ny-ab12/homelab.db', 'halv');
  skriv('receipts/kvittering.jpg', 'jpg'); skriv('uploads/bakgrunn.webp', 'webp'); skriv('session-secret', 'x');
  skriv('cache/media-bilder/a.jpg', 'c'); skriv('system-backups/gammel.tar.zst', 's'); skriv('update/staging51/x', 'u');
  const r = await api('/api/jobs', { body: { node: LOCAL, path: lab, id: 'nattkopi-lab', excludes: KATALOG['skjold-lab'].unntak, runNow: true } });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const j = await kjørJobb('nattkopi-lab');
  assert.strictEqual(j.status, 'ok', j.last && j.last.message);
  const snap = (await api('/api/jobs/nattkopi-lab/snapshots')).body[0];
  const ls = async p => (await api(`/api/archive/nattkopi-lab/${snap.id}/ls?path=${encodeURIComponent(p)}`)).body.items.map(i => i.name).sort();
  assert.deepStrictEqual(await ls(''), ['hytte', 'receipts', 'session-secret', 'uploads']);
  assert.deepStrictEqual(await ls('hytte'), ['db', 'sist.json']);
  assert.deepStrictEqual(await ls('hytte/db'), ['homelab.db']);
});
