// Skjold Backup · jobbmotoren: henter en mappe fra en node og lagrer den som en ny versjon.
//
//   1. liste   find på noden (navn, størrelse, mtime). Filer med samme størrelse og mtime som i forrige versjon leses
//              ikke i det hele tatt: de peker på de samme blokkene som før.
//   2. sync    de endrede filene kommer som én tar-strøm. Små filer (under 64 KiB) pakkes sammen i felles blokker,
//              store deles i 4 MiB-blokker. Komprimeringen går i flere tråder (libuv), og data som ikke lar seg
//              komprimere (bilder, video) får det raskeste nivået.
//   3. vakt    sjekk for løsepengevirus (utpressing.js). Ser det mistenkelig ut, lagres versjonen bare til side.
//   4. snapshot manifestet skrives én gang og kan ikke overskrives.
'use strict';
const crypto = require('crypto'), os = require('os');
const { TarReader, BLOCK } = require('./store');
const { kmd } = require('./lesetilgang');
const U = require('./utpressing');

const LITEN = 64 * 1024;                     // filer under dette pakkes sammen
const PAKKE = BLOCK;                         // en pakke fylles til 4 MiB
const SAMTIDIG = Math.max(2, Math.min(8, (os.availableParallelism ? os.availableParallelism() : os.cpus().length)));
const ENTROPI_PRØVE = 64 * 1024;             // entropien måles på starten av hver endret fil
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const TOM = sha(Buffer.alloc(0));

async function kjørJobb(job, run, ctx) {
  const { store, ssh, nodeSpawn, excluder, snapId } = ctx;
  const exc = excluder(job.excludes), src = job.path.replace(/\/+$/, '') || '/';
  if (ctx.isLocal && ctx.isLocal(job.node) && !ctx.under(src, ctx.SOURCE_ROOT)) throw new Error(`Mappa må ligge under ${ctx.SOURCE_ROOT}`);
  const level = job.level || 6;
  // 1. Liste over filer på noden
  run.phase = 'liste';
  const out = await ssh(job.node, kmd.liste(src), 900000);
  const prev = store.listSnaps(job.id).pop(), prevM = prev ? store.loadSnap(job.id, prev.id) : null;
  const entries = [], changed = []; let total = 0;
  for (const rec of out.split('\0')) {
    if (!rec) continue; const parts = rec.split('\t'); if (parts.length < 6) continue;
    const [y, s, t, m, l] = parts, p = parts.slice(5).join('\t'); if (!p || exc(p)) continue;
    if (p.startsWith('/') || p.split('/').includes('..')) continue;           // aldri stier ut av mappa
    const mtime = Math.floor(+t), mode = parseInt(m, 8), size = +s;
    if (y === 'd') entries.push([p, 'd', 0, mtime, mode]);
    else if (y === 'l') entries.push([p, 'l', 0, mtime, mode, l]);
    else { const pe = prevM && prevM.byPath.get(p);
      // Rask vei: samme størrelse og mtime → samme innhold, ingen lesing.
      if (pe && pe[1] === 'f' && pe[2] === size && pe[3] === mtime) entries.push(pe.length > 7 ? [p, 'f', size, mtime, mode, pe[5], pe[6], pe[7]] : [p, 'f', size, mtime, mode, pe[5], pe[6]]);
      else { const e = [p, 'f', size, mtime, mode, [], null]; entries.push(e); changed.push(e); total += size } }
  }

  // 2. Hent endrede filer som én tar-strøm
  run.phase = 'sync'; run.total = total; run.done = 0; let newBytes = 0, newBlocks = 0;
  const byName = new Map(changed.map(e => [e[0], e])), got = new Set();
  const ventende = new Set(); let feil = null;
  const lagre = (buf, hash) => {
    const pr = store.putAsync(buf, level, hash).then(r => { if (r[3]) { newBytes += r[1]; newBlocks++ } return r });
    ventende.add(pr); pr.then(() => ventende.delete(pr), e => { ventende.delete(pr); feil = feil || e });
    return pr;
  };
  // Pakken for små filer: innholdet samles, og hver fil får [hash, clen, len, start, pakkelengde] når pakken lagres.
  let pakke = [], pakkeLen = 0, pakkeFiler = [];
  const tømPakke = () => {
    if (!pakkeLen) return;
    const buf = pakke.length === 1 ? pakke[0] : Buffer.concat(pakke, pakkeLen), filer = pakkeFiler, plen = pakkeLen;
    pakke = []; pakkeLen = 0; pakkeFiler = [];
    lagre(buf).then(r => { for (const [e, start, len] of filer) e[5] = [[r[0], r[1], len, start, plen]] }).catch(() => {});
  };
  if (changed.length) await new Promise((resolve, reject) => {
    const p = nodeSpawn(job.node, kmd.tar(src)); run.proc = p;
    let pauset = false;
    const strupe = () => {
      if (!pauset && ventende.size >= SAMTIDIG * 2) { pauset = true; p.stdout.pause(); Promise.race(ventende).finally(() => { pauset = false; strupe(); if (!pauset) p.stdout.resume() }) }
    };
    const tr = new TarReader((name, size) => {
      const e = byName.get(name);
      if (!e) return { data() {}, end() {} };
      const liten = size < LITEN, start = pakkeLen;
      // Filhashen: små filer og filer over én blokk hashes mens de strømmer inn. For én blokk er blokkhashen filhashen.
      let buf = [], blen = 0, prøve = null, hasher = (liten || size > BLOCK) ? crypto.createHash('sha256') : null;
      const blokker = [];
      const flush = () => {
        if (!blen) return; const b = buf.length === 1 ? buf[0] : Buffer.concat(buf, blen); buf = []; blen = 0;
        const i = blokker.length; blokker.push(null);
        // Én blokk = hele fila: blokkhashen er også filhashen, så fila hashes bare én gang.
        const h = sha(b); if (!hasher && i === 0) e[6] = h;
        lagre(b, h).then(r => { blokker[i] = [r[0], r[1], r[2]] }).catch(() => {});
        strupe();
      };
      return {
        data(d) {
          run.done += d.length;
          if (!prøve || prøve.length < ENTROPI_PRØVE) prøve = prøve ? Buffer.concat([prøve, d.subarray(0, ENTROPI_PRØVE - prøve.length)]) : Buffer.from(d.subarray(0, ENTROPI_PRØVE));
          if (hasher) hasher.update(d);
          if (liten) { pakke.push(d); pakkeLen += d.length; return }
          let o = 0;
          while (o < d.length) { const n = Math.min(BLOCK - blen, d.length - o); buf.push(d.subarray(o, o + n)); blen += n; o += n; if (blen === BLOCK) flush() }
          run.pct = total ? Math.min(99, Math.floor(run.done / total * 100)) : 99;
        },
        end() {
          e[7] = U.entropi(prøve);
          if (liten) {
            const len = pakkeLen - start;
            if (!len) { e[5] = []; e[6] = TOM; e[2] = 0 }
            else { e[6] = hasher.digest('hex'); e[2] = len; pakkeFiler.push([e, start, len]); e[5] = null }
            if (pakkeLen >= PAKKE) tømPakke();
          } else {
            flush(); if (hasher) e[6] = hasher.digest('hex'); if (!blokker.length) e[6] = TOM;
            e[5] = blokker;      // fylles inn etter hvert som blokkene er lagret
          }
          got.add(name); strupe();
        },
      };
    });
    p.stdout.on('data', d => { try { tr.write(d) } catch (x) { p.kill(); reject(x) } });
    let err = ''; p.stderr.on('data', d => { err += d; if (err.length > 1e5) err = err.slice(-2e4) });
    p.on('close', c => run.stopped ? reject(new Error('Stoppet manuelt')) : c === 0 ? resolve() : reject(new Error(err.trim().split('\n').pop() || 'SSH brutt (kode ' + c + ')')));
    p.on('error', reject);
    p.stdin.on('error', () => {});
    p.stdin.end(changed.map(e => e[0]).join('\0') + '\0');
  });
  tømPakke();
  while (ventende.size) await Promise.allSettled([...ventende]);
  if (feil) throw feil;
  for (const e of changed) if (got.has(e[0])) {
    if (!Array.isArray(e[5]) || e[5].some(b => !b)) throw new Error('Intern feil: blokk mangler for ' + e[0]);
    e[2] = e[5].reduce((a, b) => a + b[2], 0);
  }
  const vanished = changed.filter(e => !got.has(e[0])).length;
  const final = entries.filter(e => e[1] !== 'f' || e[6] != null);

  // 3. Vakten mot løsepengevirus (av for denne kjøringen hvis eieren har godtatt endringen)
  let vurdering = null;
  if (job.vakt !== false) {
    vurdering = U.vurder({ forrige: prevM ? prevM.byPath : null, nye: final, endrede: changed.filter(e => got.has(e[0])), terskler: job.vaktTerskler || {} });
  }

  // 4. Snapshot-manifest
  run.phase = 'snapshot';
  const uniq = new Map(); let orig = 0, files = 0;
  for (const e of final) if (e[1] === 'f') { files++; orig += e[2]; for (const b of e[5]) uniq.set(b[0], b[1]) }
  const stored = [...uniq.values()].reduce((a, b) => a + b, 0), now = new Date();
  // To kjøringer i samme sekund får hver sin id (en versjon kan aldri overskrives).
  const fs = require('fs'), base = snapId(now); let id = base;
  for (let k = 2; fs.existsSync(store.snapFile(job.id, id)) || fs.existsSync(store.snapFile(job.id, id, true)); k++) id = base + '-' + k;
  const m = { v: 2, id, job: job.id, createdAt: now.getTime(), level, src: { node: job.node, path: src }, entries: final, warnings: vanished,
    stats: { files, orig, stored, blocks: uniq.size, newBytes, newBlocks, changed: changed.length, full: !prev } };
  if (vurdering && vurdering.mistenkelig && !job.godkjennNeste) {
    m.vurdering = { grunner: vurdering.grunner, tall: vurdering.tall };
    store.savePending(m);
    return { ventende: m, vurdering, vanished };
  }
  store.saveSnap(m);
  return { m, vanished, vurdering };
}

module.exports = { kjørJobb, LITEN, SAMTIDIG };
