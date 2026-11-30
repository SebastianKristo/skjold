// Sikkerheten i Skjold Backup, med den ekte serveren: lesetilgang hjemme hele veien (jobb, gjenoppretting, speil),
// vakten mot løsepengevirus med bekreftelse, versjonslåsen, gjetting av passord, andre sider (Origin) og
// ssh-valg fra GUI-et. Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { startServer, falskTailscale, ventPå } = require('./hjelp');
const { falskSsh, tvungenKommando } = require('./falsk-ssh');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sikkerhet-test-'));
const HJEM = path.join(TMP, 'unraid', 'user'), TVUNGET = path.join(TMP, 'tvunget.sh'), SSHLOGG = path.join(TMP, 'ssh.log');
const STATUS = { BackendState: 'Running', Version: '1.80.0-t', MagicDNSSuffix: 'eksempel.ts.net',
  Self: { DNSName: 'hytta.eksempel.ts.net.', HostName: 'hytta', TailscaleIPs: ['100.64.0.20', 'fd7a:115c:a1e0::20'], OS: 'linux' }, Peer: {} };
let s;
const PASSORD = 'hemmelig-passord';

before(async () => {
  fs.mkdirSync(path.join(HJEM, 'dokumenter', 'jobb'), { recursive: true });
  for (let i = 0; i < 80; i++) fs.writeFileSync(path.join(HJEM, 'dokumenter', 'jobb', `notat-${i}.txt`), `Notat nummer ${i}. `.repeat(100));
  fs.symlinkSync('/etc', path.join(HJEM, 'dokumenter', 'lenke'));
  const bin = falskSsh(path.join(TMP, 'bin'));
  falskTailscale(bin, STATUS);
  s = await startServer({ env: { PATH: bin + path.delimiter + process.env.PATH, FALSK_SSH_TVUNGET: TVUNGET, FALSK_SSH_LOGG: SSHLOGG } });
  assert.strictEqual((await s.api('/api/login', { body: { password: PASSORD } })).status, 200);
  // Unraid som maskin uten Tailscale (127.0.0.1), og røttene hytta kan lese
  assert.strictEqual((await s.api('/api/nodes/unraid', { method: 'PATCH', body: { host: '127.0.0.1', user: 'root', port: 22 } })).status, 200);
  assert.strictEqual((await s.api('/api/settings', { body: { leseRøtter: [HJEM] } })).status, 200);
});
after(() => { if (process.env.VIS_LOGG && s) console.log(s.logg()); s && s.stop(); fs.rmSync(TMP, { recursive: true, force: true }) });

async function kjørJobb(id) {
  await s.api(`/api/jobs/${id}/run`, { method: 'POST' });
  return ventPå(async () => { const j = (await s.api('/api/state')).body.jobs.find(x => x.id === id); return j && !['running', 'queued'].includes(j.status) && j.last && j.last.end > Date.now() - 60000 ? j : null }, 30000, 'jobben ble ikke ferdig');
}

test('«Kopier til Unraid»: linjen er låst til hyttas Tailscale-adresser og bare lesing', async () => {
  const l = await ventPå(async () => { const b = (await s.api('/api/lesetilgang')).body; return b.låst ? b : null }, 40000, 'tailnet');
  assert.match(l.linje, /^restrict,no-pty,from="100\.64\.0\.20,fd7a:115c:a1e0::20",command="/);
  assert.match(l.linje, /ssh-ed25519 \S+ hytte$/);
  assert.deepStrictEqual(l.røtter, [HJEM]);
  fs.writeFileSync(TVUNGET, tvungenKommando(l.linje));   // nå er «Unraid» satt opp med linjen
});

test('jobb, mappevelger og Test tilkobling går gjennom lesetilgangen', async () => {
  const t = (await s.api('/api/nodes/unraid/test', { method: 'POST' })).body;
  assert.strictEqual(t.ok, true, JSON.stringify(t)); assert.strictEqual(t.lesetilgang, 1);
  const b = (await s.api('/api/browse?node=unraid&path=' + encodeURIComponent(HJEM))).body;
  assert.deepStrictEqual(b.dirs.map(d => d.name), ['dokumenter']);
  const r = await s.api('/api/jobs', { body: { node: 'unraid', path: path.join(HJEM, 'dokumenter'), id: 'dok', retentionDays: 30 } });
  assert.strictEqual(r.status, 200);
  const j = await kjørJobb('dok');
  assert.strictEqual(j.last.status, 'ok', j.last.message);
  // Hver kommando hytta sendte var lesing
  const sendt = fs.readFileSync(SSHLOGG, 'utf8').trim().split('\n');
  assert.ok(sendt.every(c => c.startsWith(': skjold-les ')), sendt.filter(c => !c.startsWith(': skjold-les ')).join('\n'));
});

test('gjenoppretting til Unraid avvises (hytta kan ikke skrive hjemme), men tar-nedlasting virker', async () => {
  const snap = (await s.api('/api/jobs/dok/snapshots')).body[0];
  const r = await s.api('/api/restore', { body: { job: 'dok', snap: snap.id, path: 'jobb', node: 'unraid', targetPath: path.join(HJEM, 'gjenopprettet') } });
  assert.strictEqual(r.status, 200);
  await ventPå(async () => { const st = (await s.api('/api/state')).body.restores[r.body.key]; return st && st.status !== 'running' ? st : null }, 15000);
  const st = (await s.api('/api/state')).body.restores[r.body.key];
  assert.strictEqual(st.status, 'fail'); assert.match(st.error, /bare lesetilgang/);
  assert.ok(!fs.existsSync(path.join(HJEM, 'gjenopprettet')));
  const tar = await fetch(s.base + `/api/archive/dok/${snap.id}/tar?path=jobb`, { headers: { cookie: 'bsid=' + s.jar[new URL(s.base).host].bsid } });
  assert.strictEqual(tar.status, 200); const buf = Buffer.from(await tar.arrayBuffer());
  assert.ok(buf.includes(Buffer.from('jobb/notat-7.txt')) && buf.includes(Buffer.from('Notat nummer 7.')));
});

test('vakten stopper jobben ved kryptering, og godkjenning krever slette-PIN', async () => {
  const dir = path.join(HJEM, 'dokumenter', 'jobb');
  for (let i = 0; i < 70; i++) { const f = path.join(dir, `notat-${i}.txt`); fs.writeFileSync(f + '.encrypted', crypto.randomBytes(1800)); fs.unlinkSync(f) }
  fs.writeFileSync(path.join(dir, 'HOW_TO_DECRYPT_FILES.txt'), 'betal');
  const j = await kjørJobb('dok');
  assert.strictEqual(j.status, 'blokkert', JSON.stringify(j.last));
  assert.ok(j.blokkert.grunner.length >= 2);
  assert.strictEqual((await s.api('/api/jobs/dok/snapshots')).body.length, 1, 'ingen ny versjon');
  const sik = (await s.api('/api/sikkerhet')).body;
  assert.strictEqual(sik.vakt.find(x => x.id === 'dok').venter.length, 1);
  // Planlagt eller manuell kjøring står mens den er blokkert
  assert.strictEqual((await s.api('/api/jobs/dok/run', { method: 'POST' })).body.ok, 'blokkert');
  // Godkjenn uten bekreftelse: avvist. Uten PIN: må settes først
  let g = await s.api('/api/jobs/dok/vakt', { body: { handling: 'godkjenn' } });
  assert.strictEqual(g.status, 403); assert.strictEqual(g.body.bekreft, 'godkjenn');
  assert.strictEqual((await s.api('/api/bekreft/pin', { body: { pin: '12' } })).status, 400);
  assert.strictEqual((await s.api('/api/bekreft/pin', { body: { pin: '246810' } })).status, 200);
  // Bytte PIN krever bekreftelse
  assert.strictEqual((await s.api('/api/bekreft/pin', { body: { pin: '999999' } })).status, 403);
  assert.strictEqual((await s.api('/api/bekreft', { body: { handling: 'godkjenn', pin: '000000' } })).status, 401);
  const b = await s.api('/api/bekreft', { body: { handling: 'godkjenn', pin: '246810' } });
  assert.strictEqual(b.status, 200);
  // En bekreftelse for en annen handling virker ikke
  assert.strictEqual((await s.api('/api/jobs', { body: { orig: 'dok', node: 'unraid', path: path.join(HJEM, 'dokumenter'), id: 'dok', retentionDays: 7, bekreftelse: b.body.bekreftelse } })).status, 403);
  g = await s.api('/api/jobs/dok/vakt', { body: { handling: 'godkjenn', bekreftelse: b.body.bekreftelse } });
  assert.strictEqual(g.status, 200);
  assert.strictEqual((await s.api('/api/jobs/dok/snapshots')).body.length, 2);
  // Engangs: samme bekreftelse kan ikke brukes igjen
  assert.strictEqual((await s.api('/api/jobs/dok/vakt', { body: { handling: 'godkjenn', bekreftelse: b.body.bekreftelse } })).status, 403);
});

test('kortere lagring og kortere versjonslås krever bekreftelse; passord virker også', async () => {
  const jobb = { orig: 'dok', node: 'unraid', path: path.join(HJEM, 'dokumenter'), id: 'dok' };
  assert.strictEqual((await s.api('/api/jobs', { body: { ...jobb, retentionDays: 7 } })).status, 403);
  assert.strictEqual((await s.api('/api/jobs', { body: { ...jobb, retentionDays: 90 } })).status, 200);   // lengre: ok
  assert.strictEqual((await s.api('/api/settings', { body: { låsDager: 1 } })).status, 403);
  assert.strictEqual((await s.api('/api/settings', { body: { låsDager: 30 } })).status, 200);
  const b = await s.api('/api/bekreft', { body: { handling: 'las', passord: PASSORD } });
  assert.strictEqual(b.status, 200);
  assert.strictEqual((await s.api('/api/settings', { body: { låsDager: 7, bekreftelse: b.body.bekreftelse } })).status, 200);
  assert.strictEqual((await s.api('/api/jobs', { body: { ...jobb, vakt: false } })).status, 403);
});

test('ssh-valg fra GUI-et blir aldri valg til ssh', async () => {
  const merke = path.join(TMP, 'pwned');
  await s.api('/api/nodes/ond', { method: 'PATCH', body: { host: '127.0.0.1', user: `-oProxyCommand=touch ${merke}` } });
  let t = (await s.api('/api/nodes/ond/test', { method: 'POST' })).body;
  assert.strictEqual(t.ok, false); assert.match(t.error, /Ugyldig brukernavn/);
  await s.api('/api/nodes/ond2', { method: 'PATCH', body: { host: `-oProxyCommand=touch ${merke}`, user: 'root' } });
  t = (await s.api('/api/nodes/ond2/test', { method: 'POST' })).body;
  assert.strictEqual(t.ok, false); assert.match(t.error, /Ugyldig adresse/);
  assert.ok(!fs.existsSync(merke));
  assert.strictEqual((await s.api('/api/jobs', { body: { node: 'unraid', path: 'relativ/sti' } })).status, 400);
  assert.strictEqual((await s.api('/api/jobs', { body: { node: 'unraid', path: '/mnt/a\nrm' } })).status, 400);
});

test('andre sider kan ikke sende endringer (Origin), og statiske filer holder seg i public/', async () => {
  const r = await s.api('/api/settings', { body: { stagger: true }, headers: { origin: 'http://192.168.1.20:4747' } });
  assert.strictEqual(r.status, 403);
  assert.strictEqual((await s.api('/api/settings', { body: { stagger: true }, headers: { origin: s.base } })).status, 200);
  for (const p of ['/../server.js', '/%2e%2e/server.js', '/..%2fserver.js']) assert.strictEqual((await fetch(s.base + p)).status, 404, p);
  assert.strictEqual((await s.api('/api/settings', { body: { varselUrl: 'http://169.254.169.254/latest' } })).status, 400);
  assert.strictEqual((await s.api('/api/settings', { body: { varselUrl: 'file:///etc/passwd' } })).status, 400);
  assert.strictEqual((await s.api('/api/settings', { body: { varselUrl: 'https://ntfy.eksempel.no/backup' } })).status, 200);
});

test('nytt passord krever det gamle, og gjetting bremses', async () => {
  assert.strictEqual((await s.api('/api/password', { body: { password: 'nytt-passord' } })).status, 401);
  assert.strictEqual((await s.api('/api/password', { body: { password: 'nytt-passord', current: PASSORD } })).status, 200);
  assert.strictEqual((await s.api('/api/password', { body: { password: PASSORD, current: 'nytt-passord' } })).status, 200);
  const ny = require('./hjelp').lagKlient(s.base);
  let siste;
  for (let i = 0; i < 11; i++) siste = await ny.api('/api/login', { body: { password: 'feil-feil-' + i } });
  assert.strictEqual(siste.status, 429);
  assert.strictEqual((await ny.api('/api/login', { body: { password: PASSORD } })).status, 429, 'låst også med riktig passord en stund');
});

test('reservemappa og speil kan ikke legges i arkivet', async () => {
  const st = path.join(s.root, 'arkiv', '.hytte-store');
  assert.strictEqual((await s.api('/api/reserve/innstillinger', { body: { mappe: st } })).status, 400);
  assert.strictEqual((await s.api('/api/reserve/innstillinger', { body: { mappe: path.join(s.root, 'arkiv') } })).status, 400);
  assert.strictEqual((await s.api('/api/mirrors', { body: { node: 'unraid', path: HJEM, dest: path.join(st, 'blocks') } })).status, 400);
});

test('vakt-porten slipper bare inn vakten, «Gi tilbake» og Skjold Musikk', async () => {
  const vp = await require('./hjelp').ledigPort();
  const v = await startServer({ env: { VAKT_PORT: String(vp) } });
  try {
    const base = 'http://127.0.0.1:' + vp;
    await ventPå(async () => { try { return (await fetch(base + '/api/health')).ok } catch (e) { return false } }, 10000, 'vakt-porten svarte ikke');
    assert.strictEqual((await fetch(base + '/api/reserve/vakt?tjeneste=drive')).status, 401);   // finnes, men krever nøkkelen
    assert.strictEqual((await fetch(base + '/api/skjold/status')).status, 401);
    assert.strictEqual((await fetch(base + '/api/reserve/tilbake/plan?kode=x')).status, 401);
    for (const p of ['/api/whoami', '/api/login', '/api/state', '/', '/index.html']) assert.strictEqual((await fetch(base + p, { method: p === '/api/login' ? 'POST' : 'GET' })).status, 404, p);
  } finally { v.stop() }
});
