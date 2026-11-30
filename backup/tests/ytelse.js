// Måling av jobbmotoren: en falsk kilde med mange små filer, noen mellomstore tekstfiler og noen store filer som ikke
// lar seg komprimere (bilder/video). Kjører full backup, en ny kjøring uten endringer og en med 5 % endrede filer.
//
//   node tests/ytelse.js                 måler jobb.js her
//   node tests/ytelse.js <mappe>         måler jobb.js og store.js i en annen mappe (f.eks. den gamle versjonen)
//   SMÅ=20000 STORE=24 node tests/ytelse.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { spawn, execFile } = require('child_process');

function lagKilde(dir, { små = 20000, store = 24, tekst = 40 } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const ord = 'skjold backup hytta hjemme versjon blokk arkiv musikk bilder dokument notat '.split(' ');
  for (let i = 0; i < små; i++) {
    const d = path.join(dir, 'små', String(i % 200)); if (i < 200) fs.mkdirSync(d, { recursive: true });
    const n = 200 + (i * 7919) % 6000;
    const innhold = i % 3 === 0 ? crypto.randomBytes(n) : Buffer.from(Array.from({ length: Math.ceil(n / 6) }, (_, k) => ord[(i + k) % ord.length]).join(' ').slice(0, n));
    fs.writeFileSync(path.join(d, `fil-${i}.${i % 3 === 0 ? 'bin' : 'txt'}`), innhold);
  }
  fs.mkdirSync(path.join(dir, 'tekst'), { recursive: true });
  for (let i = 0; i < tekst; i++) fs.writeFileSync(path.join(dir, 'tekst', `logg-${i}.txt`), Buffer.from(`linje ${i} `.repeat(150000)));
  fs.mkdirSync(path.join(dir, 'video'), { recursive: true });
  for (let i = 0; i < store; i++) fs.writeFileSync(path.join(dir, 'video', `klipp-${i}.mp4`), crypto.randomBytes(6 * 1024 * 1024));
}

function endre(dir, andel = 0.05) {
  const filer = []; (function gå(d) { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); x.isDirectory() ? gå(p) : filer.push(p) } })(dir);
  let n = 0; for (let i = 0; i < filer.length; i += Math.round(1 / andel)) { fs.appendFileSync(filer[i], 'endret'); n++ }
  return n;
}

async function mål(motorDir, kilde, arkiv) {
  const { Store } = require(path.join(motorDir, 'store.js'));
  const motor = require(path.join(motorDir, 'jobb.js'));
  const runJob = typeof motor === 'function' ? motor : motor.kjørJobb;
  const store = new Store(arkiv);
  const nodeSpawn = (node, cmd) => spawn('sh', ['-c', cmd]);
  const ssh = (node, cmd) => new Promise((ok, no) => execFile('sh', ['-c', cmd], { maxBuffer: 1e9 }, (e, out) => e ? no(e) : ok(out)));
  const excluder = () => () => false;
  let n = 0; const snapId = () => 'snap-' + String(++n).padStart(3, '0');
  const job = { id: 'ytelse', node: 'Denne serveren', path: kilde, level: 6, excludes: [] };
  const ctx = { store, ssh, nodeSpawn, excluder, snapId, isLocal: () => true, under: () => true, SOURCE_ROOT: '/' };
  const kjør = async navn => { const t = process.hrtime.bigint(), run = {}; const r = await runJob(job, run, ctx); const ms = Number(process.hrtime.bigint() - t) / 1e6; return { navn, ms: Math.round(ms), endret: r.m ? r.m.stats.changed : (r.ventende && r.ventende.stats.changed), lagret: r.m ? r.m.stats.stored : 0 } };
  return [await kjør('full'), await kjør('uendret'), (endre(kilde), await kjør('5 % endret'))];
}

async function main() {
  const motorDir = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ytelse-'));
  try {
    const kilde = path.join(tmp, 'kilde'), t0 = Date.now();
    lagKilde(kilde, { små: +process.env.SMÅ || 20000, store: +process.env.STORE || 24 });
    console.log(`Kilde laget på ${Date.now() - t0} ms (${motorDir})`);
    for (const r of await mål(motorDir, kilde, path.join(tmp, 'arkiv'))) console.log(`${r.navn.padEnd(12)} ${String(r.ms).padStart(7)} ms   ${r.endret} filer endret   ${(r.lagret / 1e6).toFixed(1)} MB lagret`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

module.exports = { lagKilde, endre, mål };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1) });
