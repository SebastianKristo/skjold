// Skjold Backup · ukentlig gjenopprettingstest: virker backupen når du trenger den?
//
// En gang i uka (standard søndag 03:30, Innstillinger → Gjenopprettingstest) gjør Backup dette for hver jobb:
//   1. velger noen tilfeldige filer fra den nyeste versjonen (standard 12, maks 512 MB per fil og 2 GB til sammen)
//   2. henter dem ut av arkivet til en midlertidig mappe, akkurat som en gjenoppretting
//   3. sjekker sha256 for fila på disken mot kontrollsummen i versjonen
//   4. sjekker mot kilden når den kan nås og fila er uendret (samme størrelse og endringstid, når det er kjent)
//   5. sletter den midlertidige mappa
// Resultatet lagres med historikk (gjenopprettingstest.json i datamappa) og vises ved hver jobb. Feiler noe, går det
// et varsel (samme vei som andre varsler: Unraid, webhook eller loggen) og jobben får et rødt merke.
//
// Testen bare leser arkivet. Den endrer ingen versjoner, og oppryddingen venter mens den går.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const STANDARD = { på: true, dag: 0, tid: '03:30', antall: 12 };
const MAKS_FIL = 512 * 1024 * 1024, MAKS_TOTALT = 2 * 1024 * 1024 * 1024, MAKS_HISTORIKK = 200, MAKS_FEIL = 20;
const DAGER = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const p2 = n => String(n).padStart(2, '0');
const dato = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const pause = () => new Promise(r => setImmediate(r));

// Rene hjelpere (testet) ──────────────────────────────────────────────────────
function vaskInnstillinger(b, gammel = STANDARD) {
  const ut = { ...STANDARD, ...gammel };
  if ('på' in b) ut.på = !!b.på;
  if ('dag' in b) { const d = +b.dag; if (!(Number.isInteger(d) && d >= 0 && d <= 6)) throw new Error('Velg en ukedag (0 = søndag)'); ut.dag = d }
  if ('tid' in b) { const m = /^(\d\d):(\d\d)$/.exec(String(b.tid)); if (!m || +m[1] > 23 || +m[2] > 59) throw new Error('Tiden må være TT:MM'); ut.tid = String(b.tid) }
  if ('antall' in b) { const n = +b.antall; if (!(Number.isInteger(n) && n >= 1 && n <= 200)) throw new Error('Antall filer må være 1 til 200'); ut.antall = n }
  return ut;
}
// Nøkkelen for planen: én test per uke, på valgt dag etter valgt tid. null før det.
function planNøkkel(inn, d) {
  if (!inn.på) return null;
  const [h, m] = inn.tid.split(':').map(Number);
  if (d.getDay() !== inn.dag || d.getHours() < h || (d.getHours() === h && d.getMinutes() < m)) return null;
  return 'u' + dato(d);
}
function nesteKjøring(inn, nå = Date.now(), sist = null) {
  if (!inn.på) return null;
  const [h, m] = inn.tid.split(':').map(Number);
  for (let i = 0; i < 8; i++) {
    const d = new Date(nå); d.setDate(d.getDate() + i); d.setHours(h, m, 0, 0);
    if (d.getDay() === inn.dag && d.getTime() > nå && 'u' + dato(d) !== sist) return d.getTime();
  }
  return null;
}
// Trekker tilfeldige filer (uten tomme og veldig store filer), til antallet eller totalgrensen er nådd.
function velgFiler(entries, antall, tilfeldig = Math.random, maksTotalt = MAKS_TOTALT) {
  const filer = entries.filter(e => e[1] === 'f' && e[2] > 0 && e[2] <= MAKS_FIL && Array.isArray(e[5]) && e[6]);
  const valgt = []; let sum = 0;
  while (filer.length && valgt.length < antall) {
    const e = filer.splice(Math.floor(tilfeldig() * filer.length), 1)[0];
    if (sum + e[2] > maksTotalt) continue;
    valgt.push(e); sum += e[2];
  }
  return valgt;
}

// Testen ──────────────────────────────────────────────────────────────────────
//   store     arkivet (listSnaps, loadSnap, readFile)
//   jobber    () → jobbene i oppsettet
//   fil       der innstillingene og historikken lagres
//   tmpRot    mappa de midlertidige filene legges i (en undermappe per test, slettes etterpå)
//   kilde     async (job, filer) → Map(sti → { sha, size?, mtime? }) eller null når kilden ikke kan nås
//   varsle    (tittel, tekst, nivå) → varsel som andre varsler
module.exports = function lagGjenopprettingstest({ store, jobber, fil, tmpRot, kilde = async () => null, varsle = () => {}, log = () => {}, emit = () => {},
  nå = Date.now, tilfeldig = Math.random, navn = () => '' }) {
  const les = () => { try { return JSON.parse(fs.readFileSync(fil, 'utf8')) } catch (e) { return {} } };
  const D = les();
  D.innstillinger = vaskInnstillinger({}, D.innstillinger || {});
  D.historikk = Array.isArray(D.historikk) ? D.historikk : [];
  const lagre = () => {
    D.historikk = D.historikk.slice(-MAKS_HISTORIKK);
    fs.mkdirSync(path.dirname(fil), { recursive: true });
    fs.writeFileSync(fil + '.tmp', JSON.stringify(D, null, 1)); fs.renameSync(fil + '.tmp', fil);
  };
  // Første gang: ikke kjør med en gang selv om det er søndag natt
  if (D.sistePlan === undefined) { D.sistePlan = planNøkkel(D.innstillinger, new Date(nå())); lagre() }
  let pågår = null, status = null;

  // Henter én fil ut av arkivet til disk, og gir sha256 for det som faktisk ble skrevet.
  async function hentUt(e, mål) {
    // Arkivet husker den siste blokken i minnet. Testen skal lese fra disken, ellers merkes ikke en skadet blokk.
    if (store.siste !== undefined) store.siste = null;
    const fd = fs.openSync(mål, 'w', 0o600); let n = 0;
    try { for (const b of store.readFile(e)) { fs.writeSync(fd, b); n += b.length } } finally { fs.closeSync(fd) }
    await pause();
    const h = crypto.createHash('sha256');
    await new Promise((ok, no) => fs.createReadStream(mål).on('data', d => h.update(d)).on('end', ok).on('error', no));
    return { sha: h.digest('hex'), bytes: n };
  }

  async function testJobb(job, mappe) {
    const r = { job: job.id, status: 'ok', snap: null, filer: 0, ok: 0, bytes: 0, feil: [], kildeOk: 0, kildeEndret: 0, kildeUkjent: 0, kildeAvvik: [], ms: 0 };
    const t0 = nå();
    const siste = store.listSnaps(job.id).pop();
    if (!siste) { r.status = 'ingen'; r.melding = 'Ingen versjoner ennå'; return r }
    r.snap = siste.id;
    let m; try { m = store.loadSnap(job.id, siste.id) } catch (e) { r.status = 'fail'; r.feil.push({ sti: '', grunn: 'Versjonen kan ikke leses: ' + e.message }); return r }
    const valgt = velgFiler(m.entries, D.innstillinger.antall, tilfeldig);
    r.filer = valgt.length;
    const dir = path.join(mappe, job.id.replace(/[^\w-]/g, '_'));
    fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i < valgt.length; i++) {
      const e = valgt[i];
      if (status) status.fil = e[0];
      try {
        const x = await hentUt(e, path.join(dir, String(i)));
        r.bytes += x.bytes;
        if (x.bytes !== e[2]) r.feil.push({ sti: e[0], grunn: `Feil lengde (${x.bytes} av ${e[2]} byte)` });
        else if (x.sha !== e[6]) r.feil.push({ sti: e[0], grunn: 'Kontrollsummen stemmer ikke med versjonen' });
        else r.ok++;
      } catch (err) { r.feil.push({ sti: e[0], grunn: 'Blokk mangler eller er skadet: ' + err.message }) }
      try { fs.unlinkSync(path.join(dir, String(i))) } catch (err) {}
    }
    // Mot kilden: bare filer som er uendret siden versjonen ble laget. Kan ikke kilden nås, er det ingen feil.
    if (valgt.length) {
      let k = null; try { k = await kilde(job, valgt, m) } catch (err) { k = null }
      for (const e of valgt) {
        const s = k && k.get(e[0]);
        if (!s || !s.sha) { r.kildeUkjent++; continue }
        const statKjent = s.size != null && s.mtime != null;
        if (statKjent && (s.size !== e[2] || s.mtime !== e[3])) r.kildeEndret++;
        else if (s.sha === e[6]) r.kildeOk++;
        else if (statKjent) r.kildeAvvik.push(e[0]);     // samme størrelse og tid, men annet innhold
        else r.kildeEndret++;                             // tiden er ukjent (SSH): antar at fila er endret
      }
    }
    if (r.feil.length) r.status = 'fail'; else if (r.kildeAvvik.length) r.status = 'warn';
    r.feil = r.feil.slice(0, MAKS_FEIL); r.kildeAvvik = r.kildeAvvik.slice(0, MAKS_FEIL);
    r.ms = nå() - t0;
    return r;
  }

  async function utfør(hvorfor, jobbId) {
    const start = nå(), id = crypto.randomBytes(4).toString('hex');
    const liste = jobber().filter(j => !jobbId || j.id === jobbId);
    const mappe = path.join(tmpRot, 'test-' + id);
    status = { id, start, hvorfor, jobb: null, fil: null, ferdig: 0, av: liste.length };
    emit('gjenopprettingstest', { kjører: true });
    log(`Gjenopprettingstest startet (${liste.length} ${liste.length === 1 ? 'jobb' : 'jobber'})`, 'run');
    const res = [];
    try {
      fs.mkdirSync(mappe, { recursive: true, mode: 0o700 });
      for (const j of liste) {
        status.jobb = j.id;
        let r; try { r = await testJobb(j, mappe) } catch (e) { r = { job: j.id, status: 'fail', filer: 0, ok: 0, bytes: 0, feil: [{ sti: '', grunn: e.message }], kildeOk: 0, kildeEndret: 0, kildeUkjent: 0, kildeAvvik: [] } }
        res.push(r); status.ferdig++;
        await pause();
      }
    } finally { try { fs.rmSync(mappe, { recursive: true, force: true }) } catch (e) {} }
    const testet = res.filter(r => r.status !== 'ingen');
    const st = testet.some(r => r.status === 'fail') ? 'fail' : testet.some(r => r.status === 'warn') ? 'warn' : 'ok';
    const rec = { id, start, slutt: nå(), hvorfor, status: st, filer: testet.reduce((a, r) => a + r.filer, 0), ok: testet.reduce((a, r) => a + r.ok, 0),
      bytes: testet.reduce((a, r) => a + r.bytes, 0), jobber: res };
    D.historikk.push(rec);
    // Per jobb: siste resultat (vises ved jobben), også når testen bare gjaldt én jobb
    D.siste = D.siste || {};
    for (const r of res) D.siste[r.job] = { at: rec.slutt, test: id, status: r.status, filer: r.filer, ok: r.ok, feil: r.feil.length, kildeOk: r.kildeOk, kildeAvvik: r.kildeAvvik.length, melding: r.melding || (r.feil[0] ? r.feil[0].grunn : '') };
    lagre();
    const sted = navn() ? ` (${navn()})` : '';
    if (st === 'fail') {
      const dårlige = testet.filter(r => r.status === 'fail');
      const tekst = dårlige.map(r => `${r.job}: ${r.feil.length} av ${r.filer} filer kunne ikke hentes riktig${r.feil[0] ? ` (${r.feil[0].sti || 'versjonen'}: ${r.feil[0].grunn})` : ''}`).join('. ');
      log('Gjenopprettingstesten feilet: ' + tekst, 'fail');
      varsle('Skjold Backup: gjenopprettingstesten feilet' + sted, tekst + '. Se Synk → Gjenopprettingstest i Skjold Backup.', 'alert');
    } else if (st === 'warn') {
      const tekst = testet.filter(r => r.status === 'warn').map(r => `${r.job}: ${r.kildeAvvik.length} ${r.kildeAvvik.length === 1 ? 'fil' : 'filer'} har annet innhold i kilden enn i backupen, men samme størrelse og tid (${r.kildeAvvik[0]})`).join('. ');
      log('Gjenopprettingstesten: ' + tekst, 'warn');
      varsle('Skjold Backup: avvik i kilden' + sted, tekst + '. Backupen er hel, men kilden kan være skadet.', 'warning');
    } else log(`Gjenopprettingstest OK: ${rec.ok} filer hentet og sjekket`, 'ok');
    emit('gjenopprettingstest', { kjører: false, status: st });
    return rec;
  }

  function kjør(hvorfor = 'manuell', jobbId = null) {
    if (pågår) return pågår;
    pågår = utfør(hvorfor, jobbId).finally(() => { pågår = null; status = null });
    return pågår;
  }

  // Kalles hvert halve minutt fra planleggeren. Gir true hvis testen ble startet.
  function tikk(d = new Date(nå())) {
    const k = planNøkkel(D.innstillinger, d);
    if (!k || k === D.sistePlan || pågår) return false;
    D.sistePlan = k; lagre();
    kjør('plan').catch(e => log('Gjenopprettingstesten stoppet: ' + e.message, 'fail'));
    return true;
  }

  function settInnstillinger(b) {
    D.innstillinger = vaskInnstillinger(b || {}, D.innstillinger);
    D.sistePlan = planNøkkel(D.innstillinger, new Date(nå())) || D.sistePlan;
    lagre();
    return visning();
  }

  const sistFor = id => (D.siste && D.siste[id]) || null;
  function visning() {
    return { innstillinger: D.innstillinger, dager: DAGER, neste: nesteKjøring(D.innstillinger, nå(), D.sistePlan), kjører: status ? { ...status } : null,
      siste: D.historikk.length ? D.historikk[D.historikk.length - 1] : null, historikk: D.historikk.slice(-30).reverse().map(h => ({ ...h, jobber: h.jobber.map(j => ({ ...j })) })),
      perJobb: D.siste || {} };
  }

  return { kjør, tikk, testJobb, sistFor, visning, settInnstillinger, kjører: () => !!pågår, innstillinger: () => D.innstillinger };
};
module.exports.vaskInnstillinger = vaskInnstillinger;
module.exports.planNøkkel = planNøkkel;
module.exports.nesteKjøring = nesteKjøring;
module.exports.velgFiler = velgFiler;
module.exports.STANDARD = STANDARD;
