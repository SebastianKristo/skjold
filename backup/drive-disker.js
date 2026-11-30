// Skjold Backup · Eksterne disker i Skjold Drive (Skjold Drive Lager).
//
// Et medlem kan koble en disk hjemme hos seg (f.eks. et datasett på TrueNAS bak NAT) til Skjold Drive hos eieren.
// Slår medlemmet på «Ta med i backup» i Drive, kan Skjold Backup (her på hytta) ta backup av disken:
//
//   Backup ──(Tailscale/hjemmenett/Skjold-adressen)──► Skjold Drive ──(Lagers egen forbindelse UT fra TrueNAS)──► disken
//
// Backup når aldri TrueNAS direkte, og medlemmet trenger verken tailnet eller åpne porter. Tilgangen er et
// tjenestetoken fra Skjold Cloud med scope backup.les (Backup og Drive er på eierens konto). Drive godtar det bare for
// disker der bryteren er på, og bare for lesing: GET /api/skjold/lager, /api/skjold/lager/<id>/tre og /fil.
//
// Jobben er som de andre: versjonerte snapshots med deduplisering (4 MiB-blokker, zstd). I tillegg:
//   - Fartsgrense (kilde.mbit, standard 20 Mbit/s), så medlemmets linje ikke fylles. Planen er om natten (01:30).
//   - Fortsetter etter brudd: ferdige filer skrives til <DATA>/delvis/<jobb>.json underveis, og neste kjøring
//     henter ikke de filene på nytt (så lenge blokkene fortsatt finnes i arkivet).
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const STANDARD_MBIT = 20;
const enc = encodeURIComponent;
const sov = ms => new Promise(r => setTimeout(r, ms));

/** Er dette en jobb for en ekstern disk? */
const erDisk = job => !!(job && job.kilde && job.kilde.type === 'drive-disk');

/** Kilden fra veiviseren eller jobbdialogen, sjekket. Gir null når den er ugyldig. */
function vaskKilde(k) {
  if (!k || k.type !== 'drive-disk') return null;
  const id = v => (typeof v === 'string' && /^[\w-]{1,80}$/.test(v) ? v : null);
  if (!id(k.server_id) || !id(k.disk_id)) return null;
  const mbit = Number(k.mbit);
  return { type: 'drive-disk', server_id: k.server_id, disk_id: k.disk_id, navn: String(k.navn || 'Disk').slice(0, 60), eier: String(k.eier || '').slice(0, 60),
    mbit: Number.isFinite(mbit) && mbit >= 0 && mbit <= 10000 ? mbit : STANDARD_MBIT };
}

/**
 * ctx: { store, BLOCK, DATA, excluder, tilgang(server_id) → {url, token}, fetch? }
 * tilgang gir adressen til Drive og et ferskt tjenestetoken (tjenester.js).
 */
function lagDiskJobb(ctx) {
  const fetchFn = ctx.fetch || fetch;
  const { store, BLOCK } = ctx;
  const delvisDir = path.join(ctx.DATA, 'delvis');
  const delvisFil = id => path.join(delvisDir, id + '.json');

  async function hent(k, sti, opts = {}) {
    const t = await ctx.tilgang(k.server_id);
    const r = await fetchFn(t.url + sti, { headers: { authorization: 'Bearer ' + t.token, ...(opts.headers || {}) }, signal: opts.signal || AbortSignal.timeout(120000) });
    if (r.status === 404 && !opts.tåler404) throw new Error(`Disken «${k.navn}» er ikke med i backup lenger (bryteren er slått av i Drive, eller disken er fjernet)`);
    if (r.status === 503) throw new Error(`Disken «${k.navn}» er ikke tilkoblet (TrueNAS eller Lager er av). Prøver igjen ved neste kjøring.`);
    if (r.status === 401) throw new Error('Skjold Drive godtok ikke tjenestetokenet (er Backup og Drive på samme Skjold-konto?)');
    return r;
  }

  async function tre(k, signal) {
    const ut = []; let etter = '';
    for (;;) {
      const r = await hent(k, `/api/skjold/lager/${enc(k.disk_id)}/tre?etter=${enc(etter)}`, { signal });
      if (!r.ok) throw new Error('Skjold Drive svarte ' + r.status + ' på listen over filer');
      const j = await r.json();
      ut.push(...(j.entries || []));
      if (!j.neste) return ut;
      etter = j.neste;
    }
  }

  async function kjør(job, run) {
    const k = job.kilde, exc = ctx.excluder(job.excludes);
    const stopp = new AbortController();
    run.proc = { kill: () => stopp.abort() };
    // 1. Treet på disken
    run.phase = 'liste';
    const alle = await tre(k, stopp.signal);
    const prev = store.listSnaps(job.id).pop(), prevM = prev ? store.loadSnap(job.id, prev.id) : null;
    let delvis = new Map();
    try { delvis = new Map(JSON.parse(fs.readFileSync(delvisFil(job.id), 'utf8')).map(e => [e[0], e])) } catch (e) { /* ingen */ }
    // Blokkene må fortsatt finnes (opprydding kan ha fjernet blokker fra en avbrutt kjøring).
    const helt = e => e && e[1] === 'f' && Array.isArray(e[5]) && e[5].every(b => store.have.has(b[0]));
    const entries = [], changed = []; let total = 0;
    for (const [p, t, size, mtime] of alle) {
      if (!p || exc(p)) continue;
      if (t === 'd') { entries.push([p, 'd', 0, mtime, 0o755]); continue }
      const gammel = [prevM && prevM.byPath.get(p), delvis.get(p)].find(x => helt(x) && x[2] === size && x[3] === mtime);
      if (gammel) entries.push([p, 'f', size, mtime, 0o644, gammel[5], gammel[6]]);
      else { const e = [p, 'f', size, mtime, 0o644, [], null]; entries.push(e); changed.push(e); total += size }
    }
    // 2. Hent de endrede filene én og én, med fartsgrense
    run.phase = 'sync'; run.total = total; run.done = 0;
    let newBytes = 0, newBlocks = 0, vanished = 0, sistLagret = Date.now();
    const ferdige = [...delvis.values()].filter(helt);
    const lagreDelvis = () => {
      fs.mkdirSync(delvisDir, { recursive: true });
      fs.writeFileSync(delvisFil(job.id) + '.tmp', JSON.stringify(ferdige)); fs.renameSync(delvisFil(job.id) + '.tmp', delvisFil(job.id));
      sistLagret = Date.now();
    };
    const rate = (Number(k.mbit) || 0) * 125000;   // byte per sekund, 0 = ingen grense
    const t0 = Date.now(); let sendt = 0;
    try { for (const e of changed) {
      if (stopp.signal.aborted) throw new Error('Stoppet manuelt');
      const r = await hent(k, `/api/skjold/lager/${enc(k.disk_id)}/fil?path=${enc('/' + e[0])}`, { signal: stopp.signal, tåler404: true });
      if (r.status === 404) { vanished++; await r.arrayBuffer().catch(() => {}); continue }   // slettet siden listen
      if (!r.ok || !r.body) throw new Error('Skjold Drive svarte ' + r.status + ' for ' + e[0]);
      const sha = crypto.createHash('sha256'), blocks = []; let buf = [], blen = 0, lest = 0;
      const flush = () => { if (!blen) return; const b = buf.length === 1 ? buf[0] : Buffer.concat(buf, blen); buf = []; blen = 0;
        const x = store.put(b, job.level || 6); blocks.push([x[0], x[1], x[2]]); if (x[3]) { newBytes += x[1]; newBlocks++ } };
      try {
        for await (const c of r.body) {
          const d = Buffer.from(c); sha.update(d); lest += d.length; run.done += d.length; sendt += d.length;
          let o = 0;
          while (o < d.length) { const n = Math.min(BLOCK - blen, d.length - o); buf.push(d.subarray(o, o + n)); blen += n; o += n; if (blen === BLOCK) flush() }
          run.pct = total ? Math.min(99, Math.floor(run.done / total * 100)) : 99;
          if (rate) { const foran = sendt / rate * 1000 - (Date.now() - t0); if (foran > 20) await sov(Math.min(foran, 5000)) }
        }
      } catch (err) {
        if (stopp.signal.aborted) throw new Error('Stoppet manuelt');
        throw new Error('Mistet forbindelsen midt i ' + e[0] + ' (fortsetter der ved neste kjøring): ' + err.message);
      }
      flush();
      e[5] = blocks; e[6] = sha.digest('hex'); e[2] = lest;
      ferdige.push(e);
      if (Date.now() - sistLagret > 30000) lagreDelvis();
    } } catch (err) {
      // Det som er ferdig, tas vare på, så neste kjøring fortsetter der (også når disken ble frakoblet underveis).
      if (ferdige.length) try { lagreDelvis() } catch (x) { /* ikke viktig */ }
      throw err;
    }
    // 3. Snapshot
    run.phase = 'snapshot';
    const final = entries.filter(e => e[1] !== 'f' || e[6] != null);
    const uniq = new Map(); let orig = 0, files = 0;
    for (const e of final) if (e[1] === 'f') { files++; orig += e[2]; for (const b of e[5]) uniq.set(b[0], b[1]) }
    const stored = [...uniq.values()].reduce((a, b) => a + b, 0), now = new Date();
    const m = { v: 1, id: ctx.snapId(now), job: job.id, createdAt: now.getTime(), level: job.level || 6,
      src: { node: job.node, path: job.path, disk: { server_id: k.server_id, disk_id: k.disk_id, navn: k.navn, eier: k.eier } }, entries: final, warnings: vanished,
      stats: { files, orig, stored, blocks: uniq.size, newBytes, newBlocks, changed: changed.length, full: !prev } };
    store.saveSnap(m);
    fs.rmSync(delvisFil(job.id), { force: true });
    return { m, vanished };
  }

  return { kjør };
}

module.exports = { lagDiskJobb, erDisk, vaskKilde, STANDARD_MBIT };
