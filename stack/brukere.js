// Flere brukere i Skjold Stack: hver Skjold-konto får sine egne sider, og sider kan deles med andre.
// Eieren (kontoen Stack er koblet til Skjold Cloud med) bruker det vanlige oppsettet (config.json) som før.
// Andre får en egen fil i <data>/brukere/. Delinger ligger i <data>/deling.json:
//   { <eier-id>: { <fane>: { <e-post>: 'se' | 'endre' } } }
// Eieren har id «eier». Delte faner vises hos mottakeren som «Fane · Navn».
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const BOARDS = 'labdeck-v4', SEC_KEY = 'labdeck-secrets';
const EIER = 'eier';
const SKILLE = ' · ';
const RETTER = ['se', 'endre'];
// Nye brukere starter med én side, uten Proxmox- og Docker-oppdagelse (det er eierens maskiner).
const START = {
  'labdeck-dns-v': '1', 'labdeck-tabs-v': '1', 'labdeck-hjem-v': '2',
  'labdeck-discover': JSON.stringify({ auto: false })
};
const startSider = () => ({ 'Hjem': [[], [{ id: 'w' + crypto.randomBytes(4).toString('hex'), type: 'search', title: 'Search' }], []] });

const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) { return d } };
const wr = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o, null, 2), { mode: 0o600 }); fs.renameSync(f + '.tmp', f) };
const parse = (s, d) => { try { const v = JSON.parse(s); return v && typeof v === 'object' && !Array.isArray(v) ? v : d } catch (e) { return d } };
const epost = s => String(s || '').trim().toLowerCase();
const gyldigEpost = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 200;
const brukerId = sub => crypto.createHash('sha256').update(String(sub)).digest('hex').slice(0, 24);
const navnPå = s => String(s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60);
// Profilbildet fra Skjold Cloud (bare https-adresser).
const bildePå = s => (/^https:\/\/[^\s"'<>]+$/.test(String(s || '')) ? String(s).slice(0, 300) : '');
const plassholdere = s => new Set((String(s).match(/\$\{(\w+)\}/g) || []).map(x => x.slice(2, -1)));

// eierKv(): det globale oppsettet. lagreEierKv(k, v): skriv en nøkkel i det. eier(): { sub, email, name } fra Skjold Cloud.
// standardValg: { widgettype: { felt: '${NAVN}' } } fra index.html, så vi vet hvilke hemmeligheter en widget bruker.
function createBrukere({ dataDir, eierKv, lagreEierKv, eier = () => null, standardValg = {} } = {}) {
  const DIR = path.join(dataDir, 'brukere'), DELING = path.join(dataDir, 'deling.json');
  fs.mkdirSync(DIR, { recursive: true });
  let deling = rd(DELING, {});
  const lagreDeling = () => wr(DELING, deling);
  const fil = id => path.join(DIR, id + '.json');

  /** Hvem er dette? sess: innloggingen (eller null). lanEier: uten innlogging på hjemmenettet = eieren. */
  function hvem(sess, lanEier) {
    const e = eier();
    if (sess) {
      if (!e || (e.sub && e.sub === sess.sub) || (e.email && epost(e.email) === epost(sess.email))) return { id: EIER, eier: true, sub: sess.sub, email: epost(sess.email), navn: navnPå(sess.name) || (e && e.name) || '', bilde: bildePå(sess.picture) || bildePå(e && e.picture) };
      return { id: brukerId(sess.sub), eier: false, sub: sess.sub, email: epost(sess.email), navn: navnPå(sess.name) || sess.email || 'Bruker', bilde: bildePå(sess.picture) };
    }
    if (lanEier) return { id: EIER, eier: true, sub: e ? e.sub : '', email: epost(e && e.email), navn: (e && e.name) || '', bilde: bildePå(e && e.picture) };
    return null;
  }

  // Brukerens egne verdier (uten delte faner).
  function last(u) {
    if (u.id === EIER) return { kv: eierKv() };
    const d = rd(fil(u.id), null);
    if (d) {
      if (u.email && d.email !== u.email || u.navn && d.navn !== u.navn) { d.email = u.email || d.email; d.navn = u.navn || d.navn; d.sist = Date.now(); wr(fil(u.id), d) }
      return d;
    }
    const ny = { sub: u.sub, email: u.email, navn: u.navn, laget: Date.now(), sist: Date.now(), kv: { ...START, [BOARDS]: JSON.stringify(startSider()) } };
    wr(fil(u.id), ny);
    return ny;
  }
  const sider = id => parse(id === EIER ? eierKv()[BOARDS] : (rd(fil(id), {}).kv || {})[BOARDS], {});
  function lagreSider(id, b) {
    const s = JSON.stringify(b);
    if (id === EIER) return lagreEierKv(BOARDS, s);
    const d = rd(fil(id), null); if (!d) return;
    d.kv = { ...(d.kv || {}), [BOARDS]: s }; wr(fil(id), d);
  }
  function settKv(u, k, v) {
    if (u.id === EIER) return lagreEierKv(k, v);
    const d = last(u); d.kv = { ...(d.kv || {}), [k]: v }; if (v === undefined) delete d.kv[k]; wr(fil(u.id), d);
  }
  const navnFor = id => {
    if (id === EIER) { const e = eier(); return (e && (e.name || e.email)) || 'Eieren' }
    const d = rd(fil(id), {}); return d.navn || d.email || 'Bruker';
  };
  const epostFor = id => (id === EIER ? epost((eier() || {}).email) : epost(rd(fil(id), {}).email));

  /** Faner andre har delt med u: [{ etikett, fra, fane, rett }]. */
  function innkommende(u) {
    if (!u.email) return [];
    const ut = [];
    for (const fra of Object.keys(deling)) {
      if (fra === u.id) continue;
      const egne = sider(fra);
      for (const [fane, til] of Object.entries(deling[fra] || {})) {
        const rett = til && til[u.email];
        if (!RETTER.includes(rett) || !egne[fane]) continue;
        ut.push({ etikett: fane + SKILLE + navnFor(fra), fra, fane, rett });
      }
    }
    return ut;
  }

  // Hemmeligheter (${NAVN}) brukeren får bruke: bare dem som står i faner eieren har delt med brukeren.
  function tillatte(u) {
    if (u.eier) return null;                                   // null = alle
    const ok = new Set();
    for (const d of innkommende(u)) {
      if (d.fra !== EIER) continue;
      for (const n of fanensHemmeligheter(sider(EIER)[d.fane] || [])) ok.add(n);
    }
    return ok;
  }
  /**
   * Vertene (host, med port) u kan nå gjennom proxyen. null for eieren (alle).
   * hemmelig: der eierens hemmeligheter kan sendes. Vertene i hemmelighetene u får bruke (navn som slutter på _URL,
   * _HOST eller _IP, eller verdier som er adresser), og vertene i faner som er delt med «kan se». Faner med «kan endre»
   * teller ikke her: der kunne mottakeren lagt inn sin egen adresse og sendt hemmelighetene dit.
   * alle: i tillegg vertene i faner delt med «kan endre» (adresser på hjemmenettet uten hemmeligheter).
   * sub: bytter ${NAVN} med verdien.
   */
  function verter(u, sub) {
    if (u.eier) return null;
    const hemmelig = new Set(), alle = new Set();
    const vert = a => { try { return new URL(/^[a-z][\w+.-]*:\/\//i.test(a) ? a : 'http://' + a).host.toLowerCase() } catch (e) { return '' } };
    for (const d of innkommende(u)) {
      if (d.fra !== EIER) continue;
      const tekst = sub(JSON.stringify(sider(EIER)[d.fane] || []));
      for (const a of tekst.match(/https?:\/\/[^\s"'\\<>]+/gi) || []) { const h = vert(a); if (!h) continue; alle.add(h); if (d.rett === 'se') hemmelig.add(h) }
    }
    for (const n of tillatte(u)) {
      const v = String(sub('${' + n + '}') || '').trim();
      if (!v || !(/(_URL|_HOST|_IP)$/.test(n) || /^https?:\/\//i.test(v))) continue;
      const h = vert(v); if (h) { hemmelig.add(h); alle.add(h) }
    }
    return { hemmelig, alle };
  }
  // Hemmelighetene en fane bruker: ${NAVN} i fanen og standardverdiene til widgetene i den.
  function fanensHemmeligheter(fane) {
    const ok = plassholdere(JSON.stringify(fane || []));
    for (const w of (Array.isArray(fane) ? fane.flat() : [])) if (w && standardValg[w.type]) for (const n of plassholdere(JSON.stringify(standardValg[w.type]))) ok.add(n);
    return ok;
  }
  /** Får u bruke alle ${NAVN} i disse tekstene? */
  function kanBruke(u, ...tekster) {
    const ok = tillatte(u);
    if (!ok) return true;
    for (const t of tekster) for (const n of plassholdere(t || '')) if (!ok.has(n)) return false;
    return true;
  }

  /** Oppsettet slik nettleseren til u ser det. masked: eierens hemmeligheter som ${NAVN}. */
  function kvFor(u, masked) {
    const d = last(u), kv = { ...(d.kv || {}) };
    const b = parse(kv[BOARDS], u.eier ? null : {});
    const inn = innkommende(u);
    if (b && inn.length) {
      for (const x of inn) b[x.etikett] = sider(x.fra)[x.fane];
      kv[BOARDS] = JSON.stringify(b);
    }
    const ok = tillatte(u), m = masked();
    kv[SEC_KEY] = JSON.stringify(ok ? Object.fromEntries(Object.entries(m).filter(([n]) => ok.has(n))) : m);
    return kv;
  }

  /** Lagre en nøkkel fra nettleseren. Gir { ok, ignorert? }. */
  function lagre(u, k, v) {
    if (k === SEC_KEY) return { ok: u.eier, eier: u.eier };
    if (!u.eier) last(u);                                       // første lagring: lag filen
    if (k !== BOARDS) { settKv(u, k, v); return { ok: true } }
    const nye = parse(v, null);
    if (!nye) return { ok: false };
    const inn = innkommende(u), ignorert = [];
    for (const x of inn) {
      if (!(x.etikett in nye)) continue;
      const ny = nye[x.etikett]; delete nye[x.etikett];
      const kilde = sider(x.fra);
      if (JSON.stringify(kilde[x.fane]) === JSON.stringify(ny)) continue;
      if (x.rett !== 'endre' || !Array.isArray(ny)) { ignorert.push(x.etikett); continue }
      // «Kan endre» gir ikke flere av eierens hemmeligheter: en endring som tar i bruk en ny ${NAVN} (eller en widget
      // med en ny standardhemmelighet) lagres ikke.
      const før = fanensHemmeligheter(kilde[x.fane]);
      if ([...fanensHemmeligheter(ny)].some(n => !før.has(n))) { ignorert.push(x.etikett); continue }
      kilde[x.fane] = ny; lagreSider(x.fra, kilde);
    }
    const gamle = sider(u.id), mine = deling[u.id] || {};
    // Omdøpt fane: én delt fane forsvant og én ny dukket opp → flytt delingen til det nye navnet.
    const borte = Object.keys(mine).filter(f => !(f in nye) && f in gamle), nyeNavn = Object.keys(nye).filter(f => !(f in gamle));
    if (borte.length === 1 && nyeNavn.length === 1 && JSON.stringify(gamle[borte[0]]) === JSON.stringify(nye[nyeNavn[0]])) {
      mine[nyeNavn[0]] = mine[borte[0]]; delete mine[borte[0]]; deling[u.id] = mine; lagreDeling();
    } else if (borte.length) { for (const f of borte) delete mine[f]; deling[u.id] = mine; lagreDeling() }
    lagreSider(u.id, nye);
    return ignorert.length ? { ok: true, ignorert } : { ok: true };
  }

  /** Del en av fanene til u. til: { epost: 'se' | 'endre' | '' }. */
  function del(u, fane, til) {
    if (!(fane in sider(u.id))) return { ok: false, feil: 'Fanen finnes ikke.' };
    const n = { ...((deling[u.id] || {})[fane] || {}) };
    for (const [e0, r] of Object.entries(til || {})) {
      const e = epost(e0);
      if (!gyldigEpost(e) || e === u.email) continue;
      if (RETTER.includes(r)) n[e] = r; else delete n[e];
    }
    deling[u.id] = { ...(deling[u.id] || {}) };
    if (Object.keys(n).length) deling[u.id][fane] = n; else delete deling[u.id][fane];
    if (!Object.keys(deling[u.id]).length) delete deling[u.id];
    lagreDeling();
    return { ok: true, deling: n };
  }

  /** Lag en ny fane hos u og del den med en gang. */
  function nyDelt(u, navn, til) {
    const f = navnPå(navn);
    if (!f || f.includes(SKILLE)) return { ok: false, feil: 'Gi siden et navn.' };
    last(u);
    const b = sider(u.id);
    if (b[f]) return { ok: false, feil: 'Du har allerede en side som heter det.' };
    b[f] = [[], [], []]; lagreSider(u.id, b);
    return del(u, f, til);
  }

  /** Alt nettleseren trenger om u og delingen. */
  function meg(u) {
    return {
      navn: u.navn, epost: u.email, eier: u.eier, bilde: u.bilde || '',
      delt: deling[u.id] || {},
      innkommende: innkommende(u).map(x => ({ etikett: x.etikett, fane: x.fane, fra: navnFor(x.fra), rett: x.rett }))
    };
  }

  /** Folk som kan deles med: alle som har logget inn her, eieren og medlemmene i Skjold Cloud. */
  function personer(u, medlemmer = []) {
    const m = new Map();
    const legg = (e, navn) => { e = epost(e); if (gyldigEpost(e) && e !== u.email && !m.has(e)) m.set(e, { epost: e, navn: navnPå(navn) }) };
    if (!u.eier) legg(epostFor(EIER), navnFor(EIER));
    for (const f of fs.readdirSync(DIR).filter(f => f.endsWith('.json'))) { const d = rd(path.join(DIR, f), {}); legg(d.email, d.navn) }
    for (const x of medlemmer) legg(x.email || x.epost, x.name || x.navn);
    return [...m.values()];
  }

  return { hvem, kvFor, lagre, del, nyDelt, meg, personer, kanBruke, verter, innkommende };
}

/** Standardverdiene for widgetene (DEFOPT i index.html). Tomt objekt hvis de ikke finnes. */
function lesStandardValg(html) {
  const m = /const DEFOPT=(\{.*?\});\s*$/m.exec(String(html));
  if (!m) return {};
  try { return Function('"use strict";return (' + m[1] + ')')() || {} } catch (e) { return {} }
}

module.exports = { createBrukere, lesStandardValg, brukerId, BOARDS, EIER, SKILLE };
