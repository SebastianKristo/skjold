// Oppdateringen i LXC-en: finner riktig commit også når GitHub-API-et er sperret, henter fra en kjent commit (aldri
// «main»), bytter filene, sjekker at den nye versjonen svarer, og ruller tilbake hvis ikke. Kjør:  node --test tests/
'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os');
const O = require('../oppdater');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'oppdater-test-'));
after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40);
const svar = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => body, arrayBuffer: async () => Buffer.from(body) });

// Falsk GitHub: api kan sperres (403), feed og git-refs kan slås av, raw gir filene for en bestemt commit.
function falskGitHub({ api = true, feed = true, git = true, filer = {} } = {}) {
  const kall = [];
  const f = async url => {
    kall.push(url); const u = new URL(url);
    if (u.host === 'api.github.com') return api ? svar(200, JSON.stringify([{ sha: B, commit: { message: 'Backup: ny ting\n\nmer', committer: { date: '2026-11-29T10:00:00Z' } } }, { sha: A, commit: { message: 'Backup: gammel', committer: { date: '2026-11-20T10:00:00Z' } } }])) : svar(403, 'rate limit');
    if (u.pathname.endsWith('/backup.atom')) return feed ? svar(200, `<feed><entry><id>tag:github.com,2008:Grit::Commit/${B}</id><updated>2026-11-29T10:00:00Z</updated><title>Backup: ny ting &amp; mer</title></entry><entry><id>tag:github.com,2008:Grit::Commit/${A}</id><updated>2026-11-20T10:00:00Z</updated><title>gammel</title></entry></feed>`) : svar(429, 'nei');
    if (u.pathname.endsWith('/info/refs')) return git ? svar(200, `001e# service=git-upload-pack\n0000015b${C} HEAD\0multi_ack\n003f${C} refs/heads/main\n0000`) : svar(500, 'nei');
    if (u.host === 'raw.githubusercontent.com') {
      const m = /\/skjold\/([0-9a-f]{40}|main)\/backup\/(.+)$/.exec(u.pathname); if (!m) return svar(404, '');
      if (m[1] === 'main') throw new Error('skal aldri hente fra main');
      const innhold = (filer[m[1]] || {})[m[2]]; return innhold == null ? svar(404, '') : svar(200, innhold);
    }
    return svar(404, '');
  };
  f.kall = kall; return f;
}

test('finnCommit: API, så commit-feeden, så git-refs', async () => {
  let c = await O.finnCommit({ fetchFn: falskGitHub() });
  assert.deepStrictEqual([c.sha, c.kilde, c.melding, c.dato], [B, 'api', 'Backup: ny ting', '2026-11-29T10:00:00Z']);
  c = await O.finnCommit({ fetchFn: falskGitHub({ api: false }) });
  assert.deepStrictEqual([c.sha, c.kilde, c.melding, c.commits.length], [B, 'feed', 'Backup: ny ting & mer', 2]);
  c = await O.finnCommit({ fetchFn: falskGitHub({ api: false, feed: false }) });
  assert.deepStrictEqual([c.sha, c.kilde], [C, 'git']);
  await assert.rejects(O.finnCommit({ fetchFn: falskGitHub({ api: false, feed: false, git: false }) }), /Fant ikke siste commit på GitHub \(API: .*403/);
});

test('lesVersjon forstår både ny (JSON) og gammel VERSION', () => {
  const d = path.join(TMP, 'v'); fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'VERSION'), A + '\n'); assert.strictEqual(O.lesVersjon(d).sha, A);
  fs.writeFileSync(path.join(d, 'VERSION'), JSON.stringify({ sha: B, dato: '2026-11-29T10:00:00Z', melding: 'x' }));
  assert.deepStrictEqual([O.lesVersjon(d).sha, O.lesVersjon(d).dato], [B, '2026-11-29T10:00:00Z']);
  fs.writeFileSync(path.join(d, 'VERSION'), 'tull'); assert.strictEqual(O.lesVersjon(d).sha, '');
});

function installasjon(navn) {
  const d = path.join(TMP, navn); fs.mkdirSync(path.join(d, 'data'), { recursive: true });
  fs.writeFileSync(path.join(d, 'server.js'), 'gammel'); fs.writeFileSync(path.join(d, 'VERSION'), A);
  fs.writeFileSync(path.join(d, 'data', 'config.json'), '{"viktig":true}');
  return d;
}
const nyeFiler = { [B]: { 'files.txt': 'server.js\npublic/index.html\n', 'server.js': '"use strict"; // ny', 'public/index.html': '<p>ny</p>' } };

test('oppdater: henter fra sha-en (med API sperret), bytter filene og sjekker at den nye svarer', async () => {
  const d = installasjon('ok'), gh = falskGitHub({ api: false, filer: nyeFiler }); let startet = 0;
  const r = await O.oppdater({ dir: d, fetchFn: gh, restart: async () => { startet++ }, helse: async () => ({ ok: true, version: '3.7.0', build: B.slice(0, 7) }), logg: () => {}, vent: async () => {} });
  assert.deepStrictEqual(r, { endret: true, sha: B });
  assert.strictEqual(fs.readFileSync(path.join(d, 'server.js'), 'utf8'), '"use strict"; // ny');
  assert.strictEqual(fs.readFileSync(path.join(d, 'public/index.html'), 'utf8'), '<p>ny</p>');
  assert.strictEqual(O.lesVersjon(d).sha, B); assert.strictEqual(O.lesVersjon(d).dato, '2026-11-29T10:00:00Z');
  assert.strictEqual(fs.readFileSync(path.join(d, 'data', 'config.json'), 'utf8'), '{"viktig":true}', 'data røres ikke');
  assert.strictEqual(startet, 1);
  assert.ok(gh.kall.every(u => !u.includes('/main/backup/')), 'aldri raw fra main');
  // Kjøres igjen: ingenting å gjøre
  assert.deepStrictEqual(await O.oppdater({ dir: d, fetchFn: gh, restart: async () => { startet++ }, helse: async () => null, logg: () => {}, vent: async () => {} }), { endret: false, sha: B });
});

test('oppdater: ruller tilbake når den nye versjonen ikke svarer, og endrer ingenting når nedlastingen feiler', async () => {
  const d = installasjon('feil'); let startet = 0;
  await assert.rejects(O.oppdater({ dir: d, fetchFn: falskGitHub({ filer: nyeFiler }), restart: async () => { startet++ }, helse: async () => ({ ok: true, build: 'aaaaaaa' }), logg: () => {}, vent: async () => {} }), /rullet tilbake/);
  assert.strictEqual(fs.readFileSync(path.join(d, 'server.js'), 'utf8'), 'gammel');
  assert.strictEqual(O.lesVersjon(d).sha, A); assert.strictEqual(startet, 2);
  const d2 = installasjon('mangler');
  await assert.rejects(O.oppdater({ dir: d2, fetchFn: falskGitHub({ filer: { [B]: { 'files.txt': 'server.js\nmangler.js\n', 'server.js': '1' } } }), restart: async () => { throw new Error('skal ikke startes') }, helse: async () => null, logg: () => {} }), /Ingenting er endret/);
  assert.strictEqual(fs.readFileSync(path.join(d2, 'server.js'), 'utf8'), 'gammel');
  // Ugyldig server.js stoppes før noe byttes
  await assert.rejects(O.oppdater({ dir: d2, fetchFn: falskGitHub({ filer: { [B]: { 'files.txt': 'server.js\n', 'server.js': 'function (' } } }), restart: async () => {}, helse: async () => null, logg: () => {} }), /kan ikke leses/);
  // Farlige filnavn i files.txt
  await assert.rejects(O.oppdater({ dir: d2, fetchFn: falskGitHub({ filer: { [B]: { 'files.txt': '../../etc/cron.d/x\n' } } }), restart: async () => {}, helse: async () => null, logg: () => {} }), /Ugyldig filnavn/);
  assert.strictEqual(fs.readFileSync(path.join(d2, 'server.js'), 'utf8'), 'gammel');
});

test('skallet i /usr/local/bin peker på oppdater.js i skjold-repoet', () => {
  assert.match(O.SKALL, /^#!\/bin\/sh\n/); assert.match(O.SKALL, /exec \/usr\/bin\/env node \/opt\/backup-gui\/oppdater\.js "\$@"/);
  assert.strictEqual(O.REPO, 'SebastianKristo/skjold');
});
