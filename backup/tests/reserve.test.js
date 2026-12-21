// Reserve: kopiering, overtakelse og tilbakeføring med en falsk «hjem» og en falsk docker.
// SQLite testes med ekte databaser (WAL). Postgres testes mot to midlertidige klynger (hjem og hytta) hvis
// PostgreSQL finnes på maskinen (/usr/lib/postgresql/*/bin), ellers hoppes den delen over. Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync, spawnSync } = require('child_process');

process.removeAllListeners('warning');
const { DatabaseSync } = require('node:sqlite');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'reserve-test-'));
const D = (...p) => path.join(TMP, ...p);
const HJEM_DATA = D('hjem', 'drive-data'), HJEM_FILER = D('hjem', 'drive-filer'), SIKRING = D('hjem', 'sikring');
const NEDE = D('hjem-er-nede'), DOCKER_LOGG = D('docker.log');
const ARKIV = D('arkiv'), DATA = D('data');
const R = path.join(ARKIV, 'reserve');
const harRsync = spawnSync('rsync', ['--version']).status === 0;

// ── Postgres (valgfritt) ──
const PGBIN = (() => { try { const v = fs.readdirSync('/usr/lib/postgresql').sort().pop(); const b = `/usr/lib/postgresql/${v}/bin`; return fs.existsSync(b + '/initdb') ? b : '' } catch (e) { return '' } })();
const erRot = process.getuid && process.getuid() === 0;
const somPg = (cmd, args, o = {}) => erRot ? execFileSync('runuser', ['-u', 'postgres', '--', cmd, ...args], o) : execFileSync(cmd, args, o);
const pg = { på: false, klynger: [] };
function startPg(navn, port) {
  const dir = D('pg-' + navn), sock = D('pgsock-' + navn);
  fs.mkdirSync(sock, { recursive: true });
  if (erRot) { execFileSync('chown', ['postgres', TMP]); fs.chmodSync(TMP, 0o755); execFileSync('chown', ['postgres', sock]) }
  somPg(PGBIN + '/initdb', ['-D', dir, '-U', 'postgres', '--auth=trust', '-E', 'UTF8'], { stdio: 'ignore' });
  somPg(PGBIN + '/pg_ctl', ['-D', dir, '-o', `-p ${port} -k ${sock} -c listen_addresses=''`, '-l', dir + '.log', '-w', 'start'], { stdio: 'ignore' });
  pg.klynger.push(dir);
  const psql = (sql, db = 'postgres') => execFileSync(PGBIN + '/psql', ['-h', sock, '-p', String(port), '-U', 'postgres', '-d', db, '-qAtc', sql]).toString().trim();
  return { sock, port, psql };
}

// ── Falsk docker: «docker exec <container> …» kjører kommandoen her, mot riktig Postgres-klynge og med /data og /kopi
// byttet til mappene i testen. Alt annet logges. ──
function falskDocker() {
  const bin = D('bin'); fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'docker'), `#!/bin/sh
echo "$*" >> ${JSON.stringify(DOCKER_LOGG)}
case "$1" in
  exec)
    shift; while [ "\${1#-}" != "$1" ]; do shift; done; c="$1"; shift
    case "$c" in hjem-*) export PGHOST="$PG_HJEM_SOCK" PGPORT="$PG_HJEM_PORT";; *) export PGHOST="$PG_HYTTA_SOCK" PGPORT="$PG_HYTTA_PORT";; esac
    export PATH="$PGBIN:$PATH"
    n=$#; i=0
    while [ $i -lt $n ]; do a="$1"; shift
      case "$a" in /kopi/*) a="$KOPI_DIR\${a#/kopi}";; /data/*) a="$HJEM_DATA\${a#/data}";; esac
      set -- "$@" "$a"; i=$((i+1)); done
    exec "$@" ;;
  version) echo 27.0 ;;
  inspect) echo true ;;
  *) exit 0 ;;
esac
`, { mode: 0o755 });
  return bin;
}

const nede = () => fs.existsSync(NEDE);
let svarOffentlig = { status: 530 }, tsOnline = false;
const falskFetch = async (url) => {
  if (String(url).includes('/api/health')) { if (svarOffentlig.feil) throw new Error(svarOffentlig.feil); return { status: svarOffentlig.status, headers: { get: k => k === 'x-skjold-sted' ? svarOffentlig.sted || '' : null }, arrayBuffer: async () => new ArrayBuffer(0) } }
  return { status: 200, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) };   // internett
};

let res, cfg, hendelser = [];
function lagReserve() {
  const reserve = require('../reserve');
  return reserve({ cfg, saveCfg() {}, DEST_ROOT: ARKIV, DATA, log: (n, m, k) => hendelser.push(m), fetch: falskFetch,
    isLocal: n => n === 'hjem' && !nede(),
    nodeCmd: () => ['sh', ['-c', 'echo "ssh: connect to host hjem: No route to host" >&2; exit 255']],
    tailnet: () => ({ ok: true, peers: [{ name: 'hjem', online: tsOnline }] }) });
}
let hjemPg, hyttaPg;
before(() => {
  for (const d of [HJEM_DATA, HJEM_FILER, SIKRING, ARKIV, DATA]) fs.mkdirSync(d, { recursive: true });
  // Drive hjemme: SQLite i WAL-modus der de siste radene bare ligger i WAL-fila
  const db = new DatabaseSync(path.join(HJEM_DATA, 'drive.db'));
  db.exec("PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT); CREATE TABLE filer(navn TEXT)");
  db.exec("INSERT INTO settings VALUES ('cloud_instance_id','Abc123Abc123Abc123Abc123Abc123Ab'), ('cloud','{\"server_id\":\"srv_1\",\"remote\":{\"tunnel_token\":\"t\"}}')");
  for (let i = 0; i < 50; i++) db.exec(`INSERT INTO filer VALUES ('fil-${i}.txt')`);
  globalThis.hjemDb = db;   // holdes åpen, så WAL-fila står
  fs.mkdirSync(path.join(HJEM_DATA, 'cache'), { recursive: true }); fs.writeFileSync(path.join(HJEM_DATA, 'cache', 'mini.jpg'), 'x');
  fs.mkdirSync(path.join(HJEM_FILER, 'ola'), { recursive: true }); fs.writeFileSync(path.join(HJEM_FILER, 'ola', 'rapport.txt'), 'hei fra hjem');
  const bin = falskDocker();
  process.env.PATH = bin + path.delimiter + process.env.PATH;
  Object.assign(process.env, { DOCKER_LOGG, HJEM_DATA, KOPI_DIR: path.join(R, 'notat', '.kopi'), PGBIN: PGBIN || '/finnes/ikke' });
  if (PGBIN) {
    try {
      hjemPg = startPg('hjem', 55431); hyttaPg = startPg('hytta', 55432);
      for (const k of [hjemPg, hyttaPg]) k.psql('CREATE ROLE marg SUPERUSER LOGIN');
      hjemPg.psql('CREATE DATABASE marg OWNER marg');
      hjemPg.psql("CREATE TABLE sider(id serial primary key, tittel text); INSERT INTO sider(tittel) VALUES ('Handleliste'), ('Ferie')", 'marg');
      Object.assign(process.env, { PG_HJEM_SOCK: hjemPg.sock, PG_HJEM_PORT: '55431', PG_HYTTA_SOCK: hyttaPg.sock, PG_HYTTA_PORT: '55432' });
      pg.på = true;
    } catch (e) { console.log('# Postgres hoppes over: ' + e.message) }
  }
  cfg = { reserve: { på: true, hjemNode: 'hjem', dockerNode: '', composeMappe: TMP, sikringMappe: SIKRING, ventMin: 5,
    tjenester: {
      drive: { på: true, adresse: 'https://drive.eksempel.no', stier: { data: HJEM_DATA, filer: HJEM_FILER }, hjemContainere: ['hjem-drive'], dbContainer: 'hjem-drive' },
      ...(pg.på ? { notat: { på: true, adresse: '', stier: { filer: '' }, dbContainer: 'hjem-notat', hjemContainere: ['hjem-notat'] } } : {}),
    } } };
  res = lagReserve();
});
after(() => {
  try { globalThis.hjemDb && globalThis.hjemDb.close() } catch (e) {}
  for (const d of pg.klynger) try { somPg(PGBIN + '/pg_ctl', ['-D', d, '-m', 'immediate', 'stop'], { stdio: 'ignore' }) } catch (e) {}
  res && res.stop();
  fs.rmSync(TMP, { recursive: true, force: true });
});

const radAntall = f => { const d = new DatabaseSync(f, { readOnly: true }); try { return d.prepare('SELECT count(*) AS n FROM filer').get().n } finally { d.close() } };
const vakt = async (tjeneste, sted) => {
  let kode, svar; const req = { headers: { 'x-skjold-reserve': cfg.reserve.nokkel } };
  await res.publicRoute('/api/reserve/vakt', req, {}, (r, k, o) => { kode = k; svar = o }, new URL(`http://x/api/reserve/vakt?tjeneste=${tjeneste}&sted=${sted}`));
  return { kode, ...svar };
};

test('kopiering: konsistent SQLite-kopi (med radene som bare ligger i WAL) og Postgres-dump', async () => {
  assert.ok(fs.existsSync(path.join(HJEM_DATA, 'drive.db-wal')) && fs.statSync(path.join(HJEM_DATA, 'drive.db-wal')).size > 0, 'WAL-fila skal ha data');
  const r = await res.kopierDb(res.tj('drive'));
  assert.strictEqual(r.ok, true, r.feil);
  assert.strictEqual(radAntall(path.join(R, 'drive', '.kopi', 'drive.db')), 50);
  if (pg.på) {
    const p = await res.kopierDb(res.tj('notat'));
    assert.strictEqual(p.ok, true, p.feil);
    assert.strictEqual(fs.readFileSync(path.join(R, 'notat', '.kopi', 'notat.pgdump')).subarray(0, 5).toString(), 'PGDMP');
  }
});

test('kopiering: en ødelagt kopi godtas ikke, og den forrige blir stående', async () => {
  const t = { ...res.tj('drive'), sqlite: [{ container: 'hjem-drive', fil: '/data/finnes-ikke.db', mappe: 'data', navn: 'drive.db' }] };
  const r = await res.kopierDb(t);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(radAntall(path.join(R, 'drive', '.kopi', 'drive.db')), 50);
});

test('en tom SQLite-database godtas aldri som kopi', () => {
  const f = D('tom.db'); const d = new DatabaseSync(f); d.exec('PRAGMA user_version=1'); d.close();
  assert.throws(() => require('../reserve').sjekkSqlite(f), /tom/);
});

test('kopiering av mappene (rsync): filene, men ikke databasen eller cache', { skip: !harRsync && 'rsync mangler' }, async () => {
  const r = await res.kopierFiler(res.tj('drive'));
  assert.strictEqual(r.ok, true, r.feil);
  assert.strictEqual(fs.readFileSync(path.join(R, 'drive', 'filer', 'ola', 'rapport.txt'), 'utf8'), 'hei fra hjem');
  assert.ok(!fs.existsSync(path.join(R, 'drive', 'data', 'drive.db')), 'databasen kommer som kopi, ikke med rsync');
  assert.ok(!fs.existsSync(path.join(R, 'drive', 'data', 'cache')));
});

test('hjem lever: ingen overtakelse, og vakten lar hjem lede', async () => {
  const v = await res.vurderNå();
  assert.strictEqual(v.stemmer.direkte, 'lever'); assert.strictEqual(v.kanTaOver, false);
  const r = await res.taOver();
  assert.strictEqual(r.ok, false); assert.match(r.feil, /tar ikke over/);
  assert.strictEqual((await vakt('drive', 'hjem')).svar, 'leder');
  assert.strictEqual((await vakt('drive', 'hytta')).svar, 'hvile');
});

test('nettverksdeling uten flertall: hytta når ikke hjem, men hjem er på nett – ingen tar over', async () => {
  fs.writeFileSync(NEDE, '1'); tsOnline = true; svarOffentlig = { status: 200, sted: 'hjem' };
  const r = await res.taOver();
  assert.strictEqual(r.ok, false);
  assert.strictEqual(res.tilstand().leder, 'hjem');
  // Bare én stemme sier borte (resten ukjent): heller ikke
  tsOnline = true; svarOffentlig = { feil: 'ENOTFOUND' };
  const v = await res.vurderNå(); assert.strictEqual(v.kanTaOver, false);
});

test('«Test overtakelse» endrer ingenting', async () => {
  const r = await res.taOver({ prøve: true });
  assert.strictEqual(r.ok, true); assert.ok(r.steg.some(s => /Tørrkjøring/.test(s.tekst)));
  assert.strictEqual(res.tilstand().leder, 'hjem');
});

test('hjem nede: hytta tar over med siste kopi og starter containerne', async () => {
  fs.writeFileSync(NEDE, '1'); tsOnline = false; svarOffentlig = { status: 530 };
  fs.writeFileSync(DOCKER_LOGG, '');
  const r = await res.taOver();
  assert.strictEqual(r.ok, true, JSON.stringify(r.steg, null, 1));
  const t = res.tilstand(); assert.strictEqual(t.leder, 'hytta'); assert.strictEqual(t.fase, 'leder'); assert.strictEqual(t.epoke, 1);
  assert.strictEqual(radAntall(path.join(R, 'drive', 'data', 'drive.db')), 50);
  const logg = fs.readFileSync(DOCKER_LOGG, 'utf8');
  assert.match(logg, /compose -f docker-compose.reserve.yml up -d drive$/m);
  assert.strictEqual((await vakt('drive', 'hytta')).svar, 'leder');
  assert.strictEqual((await vakt('drive', 'hjem')).svar, 'hvile');
  if (pg.på) {
    // Notat er én container: den startes, får databasen og startes på nytt.
    assert.match(logg, /up -d notat$/m);
    assert.match(logg, /restart notat$/m);
    assert.strictEqual(hyttaPg.psql('SELECT count(*) FROM sider', 'marg'), '2');
  }
  // Samme identitet i Skjold Cloud: instance_id og tunnel-tokenet er med i kopien
  const d = new DatabaseSync(path.join(R, 'drive', 'data', 'drive.db'), { readOnly: true });
  assert.strictEqual(d.prepare("SELECT value FROM settings WHERE key='cloud_instance_id'").get().value, 'Abc123Abc123Abc123Abc123Abc123Ab'); d.close();
  assert.strictEqual(res.lederNå(), 'hytta');
});

test('mens hytta leder: ingen kopiering fra hjem, og «Ta over» igjen avvises', async () => {
  const r = await res.taOver();
  assert.strictEqual(r.ok, false); assert.match(r.feil, /leder allerede/);
});

test('hjem kommer tilbake: «Gi tilbake» sender endringene hjem og gjør hjem til leder', { skip: !harRsync && 'rsync mangler' }, async () => {
  // Endringer på hytta mens den ledet
  const d = new DatabaseSync(path.join(R, 'drive', 'data', 'drive.db')); d.exec("PRAGMA journal_mode=WAL; INSERT INTO filer VALUES ('ny-på-hytta.txt')"); d.close();
  fs.writeFileSync(path.join(R, 'drive', 'filer', 'ola', 'hytte-notat.txt'), 'skrevet på hytta');
  if (pg.på) hyttaPg.psql("INSERT INTO sider(tittel) VALUES ('Skrevet på hytta')", 'marg');
  // Hjem kommer tilbake (og noe skrev hjemme rett før strømmen gikk – det tas vare på i sikringen)
  globalThis.hjemDb.close(); globalThis.hjemDb = null;
  fs.rmSync(NEDE); tsOnline = true; svarOffentlig = { status: 200, sted: 'hytta' };
  fs.writeFileSync(DOCKER_LOGG, '');
  const r = await res.giTilbake();
  assert.strictEqual(r.ok, true, JSON.stringify(r.steg, null, 1));
  assert.strictEqual(radAntall(path.join(HJEM_DATA, 'drive.db')), 51);
  assert.ok(!fs.existsSync(path.join(HJEM_DATA, 'drive.db-wal')));
  assert.ok(fs.readdirSync(SIKRING).some(f => /^drive-drive\.db\.før-tilbakeføring-/.test(f)), 'den gamle databasen skal tas vare på');
  assert.strictEqual(fs.readFileSync(path.join(HJEM_FILER, 'ola', 'hytte-notat.txt'), 'utf8'), 'skrevet på hytta');
  const t = res.tilstand(); assert.strictEqual(t.leder, 'hjem'); assert.strictEqual(t.fase, 'reserve'); assert.strictEqual(t.epoke, 2);
  const logg = fs.readFileSync(DOCKER_LOGG, 'utf8');
  assert.match(logg, /compose -f docker-compose\.reserve\.yml stop drive(?: |$)/m);
  assert.match(logg, /^start hjem-drive$/m);
  if (pg.på) {
    assert.strictEqual(hjemPg.psql('SELECT count(*) FROM sider', 'marg'), '3');
    assert.ok(fs.readdirSync(SIKRING).some(f => /^notat-før-tilbakeføring-.*\.pgdump$/.test(f)));
    assert.match(logg, /^restart hjem-notat$/m);
  }
  assert.strictEqual((await vakt('drive', 'hjem')).svar, 'leder');
});

test('vakten krever reservenøkkelen', async () => {
  let kode; await res.publicRoute('/api/reserve/vakt', { headers: { 'x-skjold-reserve': 'feil' } }, {}, (r, k) => { kode = k }, new URL('http://x/api/reserve/vakt?tjeneste=drive&sted=hjem'));
  assert.strictEqual(kode, 401);
});

// ── Med lesetilgang hjemme: kopiering gjennom den tvungne kommandoen, og «Gi tilbake» der hjem henter selv ──
test('lesetilgang: kopier gjennom skjold-les, og «Gi tilbake» lar hjem hente (skjold-hent-tilbake.sh)', { skip: !harRsync && 'rsync mangler' }, async () => {
  const LT = require('../lesetilgang'), { falskSsh, tvungenKommando } = require('./falsk-ssh'), http = require('http');
  const R2 = require('../reserve');
  const HJEM2 = D('hjem2'), DATA2 = D('data2'), ARKIV2 = D('arkiv2'), TVUNGET = D('tvunget2.sh');
  const data = path.join(HJEM2, 'drive-data'), filer = path.join(HJEM2, 'drive-filer');
  for (const d of [data, filer, DATA2, ARKIV2]) fs.mkdirSync(d, { recursive: true });
  const db = new DatabaseSync(path.join(data, 'drive.db')); db.exec("CREATE TABLE filer(navn TEXT)"); for (let i = 0; i < 10; i++) db.exec(`INSERT INTO filer VALUES ('a${i}')`); db.close();
  fs.writeFileSync(path.join(filer, 'hjemme.txt'), 'hjemme');
  const linje = LT.authorizedKeysLinje({ pubkey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEksempel hytte', røtter: [HJEM2], sqliteSh: R2.SQLITE_SH, sqliteJs: R2.SQLITE_JS });
  fs.writeFileSync(TVUNGET, tvungenKommando(linje));
  const bin = falskSsh(D('bin2')); process.env.PATH = bin + path.delimiter + process.env.PATH; process.env.FALSK_SSH_TVUNGET = TVUNGET;
  const før = process.env.HJEM_DATA; process.env.HJEM_DATA = data;   // falsk docker: /data i containeren = data her
  const cfg2 = { reserve: { på: true, hjemNode: 'hjem', dockerNode: '', composeMappe: TMP, sikringMappe: D('sikring2'), ventMin: 5,
    tjenester: { drive: { på: true, adresse: '', stier: { data, filer }, hjemContainere: ['skjold-drive'], dbContainer: 'skjold-drive' } } } };
  const r2 = R2({ cfg: cfg2, saveCfg() {}, DEST_ROOT: ARKIV2, DATA: DATA2, log: () => {}, fetch: falskFetch, isLocal: () => false, port: 0, vaktPort: () => 8091,
    nodeCmd: (n, c) => ['ssh', ['root@hjem', c]], sshTarget: () => ({ addr: 'root@hjem', port: '22' }), sshArgs: t => ['-p', t.port, t.addr],
    tailnet: () => ({ ok: true, self: { ip: '127.0.0.1' }, peers: [{ name: 'hjem', online: true }] }) });
  try {
    const k = await r2.kopierDb(r2.tj('drive')); assert.strictEqual(k.ok, true, k.feil);
    const f = await r2.kopierFiler(r2.tj('drive')); assert.strictEqual(f.ok, true, f.feil);
    const o = await r2.taOver({ tving: true }); assert.strictEqual(o.ok, true, JSON.stringify(o.steg));
    assert.ok(o.steg.some(s => /bare lesetilgang/.test(s.tekst)), 'gjerdet avvises, og det sies tydelig');
    // Endringer på hytta mens den leder
    const her = new DatabaseSync(path.join(ARKIV2, 'reserve', 'drive', 'data', 'drive.db')); her.exec("INSERT INTO filer VALUES ('fra-hytta')"); her.close();
    fs.writeFileSync(path.join(ARKIV2, 'reserve', 'drive', 'filer', 'ny-paa-hytta.txt'), 'hei fra hytta');
    fs.writeFileSync(path.join(filer, 'hjemme.txt'), 'nyere hjemme');   // nyere hjemme: skal ikke overskrives
    fs.utimesSync(path.join(filer, 'hjemme.txt'), new Date(Date.now() + 60e3), new Date(Date.now() + 60e3));
    const g = await r2.giTilbake();
    assert.strictEqual(g.venter, true, JSON.stringify(g.steg)); assert.match(g.kommando, /skjold-hent-tilbake\.sh \| bash -s -- http:\/\/127\.0\.0\.1:8091 \S+$/);
    assert.strictEqual(r2.lederNå(), 'ingen');
    const kode = g.kommando.split(' ').pop();
    // Hjem henter: en liten server med de offentlige rutene, og skriptet på «Unraid»
    const srv = http.createServer(async (req, res) => { const url = new URL(req.url, 'http://x'); const json = (rs, c, o) => { rs.writeHead(c, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)) }; if (!(await r2.publicRoute(url.pathname, req, res, json, url))) json(res, 404, {}) }).listen(0);
    await new Promise(r => srv.once('listening', r));
    try {
      const feil = await fetch(`http://127.0.0.1:${srv.address().port}/api/reserve/tilbake/plan?kode=feil`); assert.strictEqual(feil.status, 401);
      // Asynkront: serveren over må kunne svare mens skriptet kjører.
      const ut = await new Promise(ok => { const p = require('child_process').spawn('bash', [path.join(__dirname, '..', '..', 'install', 'backup', 'skjold-hent-tilbake.sh'), `http://127.0.0.1:${srv.address().port}`, kode],
        { env: { ...process.env, SKJOLD_TILLAT_ROT: HJEM2 + '/', SIKRING: D('sikring2') } }); let t = ''; p.stdout.on('data', d => t += d); p.stderr.on('data', d => t += d); p.on('close', c => ok({ status: c, t })) });
      assert.strictEqual(ut.status, 0, ut.t);
    } finally { srv.close() }
    assert.strictEqual(radAntall(path.join(data, 'drive.db')), 11, 'endringen fra hytta er hjemme');
    assert.strictEqual(fs.readFileSync(path.join(filer, 'ny-paa-hytta.txt'), 'utf8'), 'hei fra hytta');
    assert.strictEqual(fs.readFileSync(path.join(filer, 'hjemme.txt'), 'utf8'), 'nyere hjemme');
    const sikret = fs.readdirSync(D('sikring2')); assert.strictEqual(sikret.length, 1);
    assert.strictEqual(radAntall(path.join(D('sikring2'), sikret[0], 'drive.db')), 10, 'den gamle databasen er tatt vare på');
    assert.strictEqual(r2.lederNå(), 'hjem');
  } finally { process.env.HJEM_DATA = før; delete process.env.FALSK_SSH_TVUNGET; r2.stop() }
});
