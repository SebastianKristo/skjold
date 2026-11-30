// Lesetilgangen på Unraid: linjen i authorized_keys og den tvungne kommandoen. Hytta skal kunne lese mappene, og
// ingenting annet: ikke slette, ikke skrive, ikke kjøre egne kommandoer. Kjør:  node --test tests/
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), os = require('os');
const { spawnSync } = require('child_process');
const L = require('../lesetilgang');
const { falskSsh, tvungenKommando } = require('./falsk-ssh');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lesetilgang-'));
const ROT = path.join(TMP, 'user'), UTENFOR = path.join(TMP, 'hemmelig');
const BIN = path.join(TMP, 'bin'), TVUNGET = path.join(TMP, 'tvunget.sh');
const PUB = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEksempelNokkelForTestBareTull hytte';
let env;

before(() => {
  fs.mkdirSync(path.join(ROT, 'Mine bilder', 'ferie æøå'), { recursive: true });
  fs.writeFileSync(path.join(ROT, 'Mine bilder', 'ferie æøå', 'strand.jpg'), 'bilde');
  fs.writeFileSync(path.join(ROT, 'dok.txt'), 'hei');
  fs.mkdirSync(UTENFOR); fs.writeFileSync(path.join(UTENFOR, 'passord.txt'), 'hemmelig');
  falskSsh(BIN);
  const linje = L.authorizedKeysLinje({ pubkey: PUB, fra: ['100.64.0.20', 'fd7a:115c:a1e0::20'], røtter: [ROT], sqliteSh: 'cat "$1"', sqliteJs: 'x' });
  fs.writeFileSync(TVUNGET, tvungenKommando(linje));
  env = { ...process.env, PATH: BIN + path.delimiter + process.env.PATH, FALSK_SSH_TVUNGET: TVUNGET };
});
after(() => fs.rmSync(TMP, { recursive: true, force: true }));

// Kjør en kommando «over SSH» (gjennom den tvungne kommandoen).
const ssh = (cmd, input) => spawnSync('ssh', ['-i', 'nøkkel', '-p', '22', 'root@unraid', cmd], { env, input });
const tekst = r => r.stdout.toString() + r.stderr.toString();

test('linjen har restrict, no-pty, from= og command=, og nøkkelen til slutt', () => {
  const linje = L.authorizedKeysLinje({ pubkey: PUB, fra: ['100.64.0.20'] });
  assert.match(linje, /^restrict,no-pty,from="100\.64\.0\.20",command="/);
  assert.ok(linje.endsWith('" ' + PUB));
  assert.ok(!linje.includes('\n'), 'én linje');
  assert.throws(() => L.authorizedKeysLinje({ pubkey: 'tull' }), /SSH-nøkkelen/);
  assert.throws(() => L.skript({ røtter: ["/mnt/user'; rm -rf /"] }), /Ugyldig rotmappe/);
  assert.throws(() => L.skript({ røtter: ['/mnt/../etc'] }), /Ugyldig rotmappe/);
  // Uten kjent adresse: ingen from=, men fortsatt restrict og command=
  assert.match(L.authorizedKeysLinje({ pubkey: PUB }), /^restrict,no-pty,command="/);
  // Ugyldige adresser hoppes over
  assert.match(L.authorizedKeysLinje({ pubkey: PUB, fra: ['100.64.0.20"; evil', '100.64.0.21'] }), /from="100\.64\.0\.21"/);
});

test('skriptet er gyldig sh', () => {
  const r = spawnSync('bash', ['-n', '-c', fs.readFileSync(TVUNGET, 'utf8')]);
  assert.strictEqual(r.status, 0, r.stderr.toString());
});

test('lesing virker: info, liste, mapper, tar og sjekksum', () => {
  assert.match(tekst(ssh(L.kmd.info())), /skjold-les 1/);
  assert.strictEqual(ssh(L.kmd.ping()).status, 0);
  const liste = ssh(L.kmd.liste(ROT)).stdout.toString().split('\0').filter(Boolean).map(x => x.split('\t').slice(5).join('\t')).sort();
  assert.deepStrictEqual(liste, ['Mine bilder', 'Mine bilder/ferie æøå', 'Mine bilder/ferie æøå/strand.jpg', 'dok.txt']);
  assert.deepStrictEqual(ssh(L.kmd.mapper(ROT)).stdout.toString().trim().split('\n'), ['Mine bilder']);
  const tar = ssh(L.kmd.tar(ROT), 'dok.txt\0Mine bilder/ferie æøå/strand.jpg\0');
  assert.strictEqual(tar.status, 0); assert.ok(tar.stdout.includes(Buffer.from('bilde')) && tar.stdout.includes(Buffer.from('hei')));
  assert.match(ssh(L.kmd.sjekksum(ROT), 'dok.txt\0').stdout.toString(), /^[0-9a-f]{64}\s+dok\.txt/);
});

test('tar og sjekksum leser ikke utenfor mappa (../ og absolutte stier filtreres bort)', () => {
  const rel = path.relative(ROT, path.join(UTENFOR, 'passord.txt'));
  const t = ssh(L.kmd.tar(ROT), rel + '\0' + path.join(UTENFOR, 'passord.txt') + '\0');
  assert.ok(!t.stdout.includes(Buffer.from('hemmelig')));
  assert.strictEqual(ssh(L.kmd.sjekksum(ROT), rel + '\0').stdout.toString(), '');
});

test('mapper utenfor røttene, og stier med .., avvises', () => {
  for (const cmd of [L.kmd.liste(UTENFOR), L.kmd.liste(ROT + '/../hemmelig'), L.kmd.liste('/'), L.kmd.mapper('relativ')]) {
    const r = ssh(cmd); assert.strictEqual(r.status, 3, cmd); assert.match(tekst(r), /bare lesetilgang/);
  }
});

test('skriving, sletting og vilkårlige kommandoer avvises', () => {
  const mål = path.join(ROT, 'dok.txt');
  const forsøk = [
    `rm -f ${mål}`,
    `: skjold-les liste ${L.b64(ROT)}; rm -f ${mål}`.replace(': skjold-les liste', 'rm -f ' + mål + ';'),
    `mkdir -p ${ROT}/x && tar -xf - -C ${ROT}/x`,
    `docker stop skjold-drive`,
    `: skjold-les liste $(rm${'${IFS}'}-f${'${IFS}'}${mål})`,
    `: skjold-les liste ${L.b64(ROT)}\nrm -f ${mål}`,
    `: skjold-les sqlite plex ${L.b64('/config/db')}`,
    `: skjold-les pgdump skjold-db 'u;rm' db`,
    `: skjold-les varsel ${L.b64('a')} ${L.b64('b')} 'alert;id'`,
    `: skjold-les ukjent`,
    `bash -i`,
  ];
  for (const cmd of forsøk) { const r = ssh(cmd); assert.notStrictEqual(r.status, 0, cmd); }
  assert.strictEqual(fs.readFileSync(mål, 'utf8'), 'hei', 'fila finnes fortsatt');
  // Et forsøk med ; etter skjold-les kjører bare lesingen, aldri resten
  const r = ssh(`: skjold-les ping; rm -f ${mål}`); assert.strictEqual(r.status, 0);
  assert.ok(fs.existsSync(mål));
});

test('rsync kan hente (også stier med mellomrom og æøå), men ikke sende, slette eller bruke -s', () => {
  const mål = path.join(TMP, 'speil');
  const e = 'ssh -i nøkkel -p 22';
  const hent = spawnSync('rsync', ['-a', '-e', e, `root@unraid:${ROT}/Mine bilder/`, mål + '/'], { env, encoding: 'utf8' });
  assert.strictEqual(hent.status, 0, hent.stderr);
  assert.strictEqual(fs.readFileSync(path.join(mål, 'ferie æøå', 'strand.jpg'), 'utf8'), 'bilde');
  // Sende til Unraid (som «Gi tilbake» gjorde før): avvist
  const send = spawnSync('rsync', ['-a', '-e', e, mål + '/', `root@unraid:${ROT}/ny/`], { env, encoding: 'utf8' });
  assert.notStrictEqual(send.status, 0); assert.ok(!fs.existsSync(path.join(ROT, 'ny')));
  // --remove-source-files ville slettet originalene hjemme
  const fjern = spawnSync('rsync', ['-a', '--remove-source-files', '-e', e, `root@unraid:${ROT}/dok.txt`, mål + '/'], { env, encoding: 'utf8' });
  assert.notStrictEqual(fjern.status, 0); assert.ok(fs.existsSync(path.join(ROT, 'dok.txt')));
  // -s (valgene kommer utenom kommandolinja) avvises
  const s = spawnSync('rsync', ['-a', '-s', '-e', e, `root@unraid:${ROT}/dok.txt`, mål + '/'], { env, encoding: 'utf8' });
  assert.notStrictEqual(s.status, 0);
  // Utenfor røttene
  const ut = spawnSync('rsync', ['-a', '-e', e, `root@unraid:${UTENFOR}/`, path.join(TMP, 'stjålet') + '/'], { env, encoding: 'utf8' });
  assert.notStrictEqual(ut.status, 0); assert.ok(!fs.existsSync(path.join(TMP, 'stjålet', 'passord.txt')));
});

test('avvist() kjenner igjen svaret fra den tvungne kommandoen', () => {
  assert.ok(L.avvist(tekst(ssh('rm -rf /'))));
  assert.ok(!L.avvist('Permission denied (publickey)'));
});
