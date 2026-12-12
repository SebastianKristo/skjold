// Skjold Backup · arkivsjekken: er hver blokk i arkivet fortsatt hel, og finnes alle blokkene versjonene trenger?
//
// Gjenopprettingstesten (gjenopprettingstest.js) henter noen få tilfeldige filer hver uke. Arkivsjekken går gjennom
// HELE arkivet, litt hver natt (standard 04:10, 50 GB per natt), og begynner på nytt når den er rundt:
//   1. Hver blokk leses fra disken, pakkes ut og sjekkes mot sha256 (navnet på blokka er sha256 av innholdet). En blokk
//      som er endret (bitråte, en disk som svikter, eller noen som har tuklet med arkivet), merkes som skadet.
//   2. Hver versjon (også de som venter på godkjenning) sjekkes mot lista over blokker: mangler en blokk, kan filen ikke
//      hentes tilbake.
// Feiler noe, går det et varsel (samme vei som andre varsler) og et rødt merke i Synk → Gjenopprettingstest.
//
// Sjekken bare leser. Den endrer og sletter ingenting. Oppryddingen venter mens den går.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');

const STANDARD = { på: true, tid: '04:10', gbPerNatt: 50 };
const MAKS_FEIL = 50, MAKS_HISTORIKK = 60;
const p2 = n => String(n).padStart(2, '0');
const dato = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const pause = () => new Promise(r => setImmediate(r));
const pakkUt = b => new Promise((ok, no) => zlib.zstdDecompress(b, (e, r) => e ? no(e) : ok(r)));

function vaskInnstillinger(b, gammel = STANDARD) {
  const ut = { ...STANDARD, ...gammel };
  if ('på' in b) ut.på = !!b.på;
  if ('tid' in b) { const m = /^(\d\d):(\d\d)$/.exec(String(b.tid)); if (!m || +m[1] > 23 || +m[2] > 59) throw new Error('Tiden må være TT:MM'); ut.tid = String(b.tid) }
  if ('gbPerNatt' in b) { const n = +b.gbPerNatt; if (!(Number.isFinite(n) && n >= 1 && n <= 100000)) throw new Error('GB per natt må være 1 til 100000'); ut.gbPerNatt = Math.round(n) }
  return ut;
}
// Én sjekk per døgn, etter valgt tid. null før det.
function planNøkkel(inn, d) {
  if (!inn.på) return null;
  const [h, m] = inn.tid.split(':').map(Number);
  if (d.getHours() < h || (d.getHours() === h && d.getMinutes() < m)) return null;
  return 'd' + dato(d);
}

// Blokkene versjonene trenger, men som ikke finnes i arkivet. Gir [{ job, snap, sti, blokk }] (høyst MAKS_FEIL).
function manglendeBlokker(store) {
  const ut = []; let versjoner = 0;
  for (const j of store.jobsWithSnaps()) for (const vent of [false, true]) for (const s of store.listSnaps(j, { vent })) {
    let m; try { m = store.lesManifest(j, s.id, vent) } catch (e) { ut.push({ job: j, snap: s.id, sti: '', blokk: '', grunn: 'Versjonen kan ikke leses: ' + e.message }); continue }
    versjoner++;
    for (const e of m.entries || []) if (e[1] === 'f') for (const b of e[5] || []) {
      if (!store.have.has(b[0]) && ut.length < MAKS_FEIL) ut.push({ job: j, snap: s.id, sti: e[0], blokk: b[0], grunn: 'Blokken mangler' });
    }
  }
  return { mangler: ut, versjoner };
}

//   store   arkivet (have, bpath, jobsWithSnaps, listSnaps, lesManifest)
//   fil     der innstillingene, markøren og historikken lagres
//   varsle  (tittel, tekst, nivå) → varsel som andre varsler
module.exports = function lagArkivsjekk({ store, fil, varsle = () => {}, log = () => {}, emit = () => {}, nå = Date.now, navn = () => '' }) {
  const les = () => { try { return JSON.parse(fs.readFileSync(fil, 'utf8')) } catch (e) { return {} } };
  const D = les();
  D.innstillinger = vaskInnstillinger({}, D.innstillinger || {});
  D.historikk = Array.isArray(D.historikk) ? D.historikk : [];
  D.markør = typeof D.markør === 'string' ? D.markør : '';
  D.runde = D.runde || { start: null, blokker: 0, bytes: 0 };
  D.skadet = Array.isArray(D.skadet) ? D.skadet : [];   // skadede blokker som ikke er ryddet bort, på tvers av nettene
  const lagre = () => {
    D.historikk = D.historikk.slice(-MAKS_HISTORIKK);
    fs.mkdirSync(path.dirname(fil), { recursive: true });
    fs.writeFileSync(fil + '.tmp', JSON.stringify(D, null, 1)); fs.renameSync(fil + '.tmp', fil);
  };
  if (D.sistePlan === undefined) { D.sistePlan = planNøkkel(D.innstillinger, new Date(nå())); lagre() }
  let pågår = null, status = null;

  // Sjekker én blokk fra disken. Gir null når den er hel (eller borte fordi oppryddingen tok den), ellers grunnen.
  async function sjekkBlokk(h) {
    let c;
    try { c = await fs.promises.readFile(store.bpath(h)) } catch (e) { return store.have.has(h) ? 'Kan ikke leses: ' + e.code : null }
    let b; try { b = await pakkUt(c) } catch (e) { return 'Kan ikke pakkes ut (zstd): ' + e.message }
    return crypto.createHash('sha256').update(b).digest('hex') === h ? null : 'Innholdet stemmer ikke med sha256';
  }

  async function utfør(hvorfor, { alt = false } = {}) {
    const start = nå(), maks = alt ? Infinity : D.innstillinger.gbPerNatt * 1e9;
    status = { start, hvorfor, blokker: 0, bytes: 0 };
    emit('arkivsjekk', { kjører: true });
    // 1. Versjonene mot blokklista (rask: bare i minnet og manifestene)
    const { mangler, versjoner } = manglendeBlokker(store);
    await pause();
    // 2. Blokkene, i sortert rekkefølge fra markøren
    if (alt || !D.runde.start) { D.runde = { start, blokker: 0, bytes: 0 }; if (alt) D.markør = '' }
    const alle = [...store.have.keys()].sort();
    let i = D.markør ? alle.findIndex(h => h > D.markør) : 0; if (i < 0) i = alle.length;
    const nye = []; let bytes = 0, blokker = 0;
    for (; i < alle.length && bytes < maks; i++) {
      const h = alle[i], grunn = await sjekkBlokk(h);
      if (grunn && nye.length < MAKS_FEIL) nye.push({ blokk: h, grunn, at: nå() });
      bytes += store.have.get(h) || 0; blokker++; D.markør = h;
      status.blokker = blokker; status.bytes = bytes;
      if (blokker % 64 === 0) await pause();
    }
    const rundt = i >= alle.length;
    D.runde.blokker += blokker; D.runde.bytes += bytes;
    // Skadede blokker: de nye, pluss de gamle som fortsatt finnes i arkivet
    const kjent = new Set(nye.map(x => x.blokk));
    D.skadet = [...nye, ...D.skadet.filter(x => !kjent.has(x.blokk) && store.have.has(x.blokk))].slice(0, MAKS_FEIL);
    const rec = { start, slutt: nå(), hvorfor, blokker, bytes, versjoner, mangler: mangler.length, skadet: nye.length, rundt,
      status: mangler.length || nye.length ? 'fail' : 'ok' };
    if (rundt) { D.sisteRunde = { start: D.runde.start, slutt: rec.slutt, blokker: D.runde.blokker, bytes: D.runde.bytes, skadet: D.skadet.length }; D.markør = ''; D.runde = { start: null, blokker: 0, bytes: 0 } }
    D.mangler = mangler;
    D.historikk.push(rec); D.siste = rec;
    lagre();
    const sted = navn() ? ` (${navn()})` : '';
    if (rec.status === 'fail') {
      const deler = [];
      if (nye.length) deler.push(`${nye.length} ${nye.length === 1 ? 'blokk er skadet' : 'blokker er skadet'} (${nye[0].grunn})`);
      if (mangler.length) deler.push(`${mangler.length >= MAKS_FEIL ? 'minst ' : ''}${mangler.length} ${mangler.length === 1 ? 'blokk mangler' : 'blokker mangler'} i versjonene (f.eks. ${mangler[0].job}/${mangler[0].snap}: ${mangler[0].sti || mangler[0].grunn})`);
      const tekst = deler.join('. ') + '. Filene som bruker dem, kan ikke hentes tilbake fra denne kopien. Hent dem fra et ZFS-snapshot på verten, den kalde kopien eller kryss-kopien, og se Synk → Gjenopprettingstest.';
      log('Arkivsjekken fant feil: ' + tekst, 'fail');
      varsle('Skjold Backup: arkivsjekken fant feil' + sted, tekst, 'alert');
    } else log(`Arkivsjekk OK: ${blokker} blokker og ${versjoner} versjoner sjekket${rundt ? ' (hele arkivet er sjekket)' : ''}`, 'ok');
    emit('arkivsjekk', { kjører: false, status: rec.status });
    return rec;
  }

  function kjør(hvorfor = 'manuell', valg = {}) {
    if (pågår) return pågår;
    pågår = utfør(hvorfor, valg).finally(() => { pågår = null; status = null });
    return pågår;
  }
  // Kalles hvert halve minutt fra planleggeren. Gir true hvis sjekken ble startet.
  function tikk(d = new Date(nå()), opptatt = false) {
    const k = planNøkkel(D.innstillinger, d);
    if (!k || k === D.sistePlan || pågår || opptatt) return false;
    D.sistePlan = k; lagre();
    kjør('plan').catch(e => log('Arkivsjekken stoppet: ' + e.message, 'fail'));
    return true;
  }
  function settInnstillinger(b) {
    D.innstillinger = vaskInnstillinger(b || {}, D.innstillinger);
    D.sistePlan = planNøkkel(D.innstillinger, new Date(nå())) || D.sistePlan;
    lagre(); return visning();
  }
  function visning() {
    const totalt = store.have.size;
    return { innstillinger: D.innstillinger, kjører: status ? { ...status } : null, siste: D.siste || null, sisteRunde: D.sisteRunde || null,
      runde: { ...D.runde, totalt }, skadet: D.skadet.slice(0, 20), mangler: (D.mangler || []).slice(0, 20), historikk: D.historikk.slice(-14).reverse() };
  }
  return { kjør, tikk, visning, settInnstillinger, kjører: () => !!pågår, sjekkBlokk };
};
module.exports.vaskInnstillinger = vaskInnstillinger;
module.exports.planNøkkel = planNøkkel;
module.exports.manglendeBlokker = manglendeBlokker;
module.exports.STANDARD = STANDARD;
