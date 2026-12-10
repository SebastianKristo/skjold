// Skjold Backup · kryss-kopi mellom boliger: Backup i bolig A sender en kryptert kopi til Backup i bolig B, og omvendt.
//
// Krypteringen skjer hos avsenderen, før noe forlater maskinen. Mottakeren lagrer bare krypterte biter med navn den
// ikke kan forstå, og har aldri nøkkelen. Trusselmodellen står i SIKKERHET.md § Kryss-kopi.
//
//   Nøkkelen    32 byte. Enten avledet med scrypt fra en passfrase (salt hos mottakeren, så den kan brukes på en ny
//               maskin), eller laget tilfeldig og vist én gang for nedskriving (55 tegn i grupper, med kontrollsum).
//               Ligger hos avsenderen i datamappa (kryss-nokkel, 0600), aldri i config.json og aldri hos mottakeren.
//   Undernøkler HKDF-SHA256: én for kryptering, én for navnene på bitene (HMAC). Da kan mottakeren ikke se hvilke
//               blokker (og dermed hvilke kjente filer) som ligger der.
//   Biter       hver blokk i arkivet (zstd, 4 MiB) krypteres med AES-256-GCM, tilfeldig nonce på 12 byte, og navnet
//               som AAD: «SKK1» | nonce | chiffertekst | tag. En bit kan ikke byttes med en annen uten at det merkes.
//   Manifest    versjonen (filtre og blokkliste) komprimeres og krypteres på samme måte.
//
// Transport: HTTP over Tailscale til den andre Backup-en (adressen fra Backupstedene, steder.js), med et token som
// mottakeren lager for hver avsender (bare hashen lagres). Som videresendingen (videresend.js) slipper mottakeren
// bare inn Tailscale-adresser og aldri forespørsler gjennom Skjold-adressen (cloudflared).
//
// Mottakeren (offentlige ruter med token):
//   GET    /api/kryss/mottak/status            kvote, brukt, antall biter og manifester, nøkkelinfo (salt og id)
//   PUT    /api/kryss/mottak/info              nøkkelinfo, skrives én gang
//   POST   /api/kryss/mottak/har {ider}        → { mangler }
//   PUT    /api/kryss/mottak/bit/<id>          en kryptert bit (507 når kvoten er full)
//   GET    /api/kryss/mottak/bit/<id>
//   GET    /api/kryss/mottak/manifester        → { manifester: [{ id, bytes, tid }] }
//   PUT|GET|DELETE /api/kryss/mottak/manifest/<id>
//   POST   /api/kryss/mottak/rydd {behold}     sletter biter som ingen manifest bruker
// Sletting hos mottakeren følger mottakerens versjonslås: ingenting yngre enn låsen kan slettes, heller ikke av en
// avsender som er tatt over.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const { fraTailscale } = require('./videresend');

// ── Krypto (rene funksjoner, testet) ────────────────────────────────────────
const MAGI = Buffer.from('SKK1'), NONCE = 12, TAG = 16;
const SCRYPT = { N: 1 << 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const ALFABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';          // Crockford base32: ingen I, L, O eller U
const ID_RE = /^[0-9a-f]{64}$/;

function avledNøkkel(passfrase, salt, valg = SCRYPT) {
  const p = String(passfrase || '');
  if (p.length < 12) throw new Error('Passfrasen må ha minst 12 tegn');
  return crypto.scryptSync(p.normalize('NFC'), Buffer.from(salt, 'hex'), 32, valg);
}
const hkdf = (K, info) => Buffer.from(crypto.hkdfSync('sha256', K, Buffer.alloc(0), Buffer.from(info), 32));
function underNøkler(K) {
  if (!Buffer.isBuffer(K) || K.length !== 32) throw new Error('Nøkkelen må være 32 byte');
  return { krypter: hkdf(K, 'skjold-kryss/krypter/v1'), navn: hkdf(K, 'skjold-kryss/navn/v1') };
}
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest('hex');
const nøkkelId = N => hmac(N.navn, 'nøkkel-id').slice(0, 16);
const bitId = (N, blokkHash) => hmac(N.navn, 'bit:' + blokkHash);
const manifestId = (N, job, snap) => hmac(N.navn, 'manifest:' + job + '/' + snap);
function krypter(N, data, aad) {
  const iv = crypto.randomBytes(NONCE), c = crypto.createCipheriv('aes-256-gcm', N.krypter, iv);
  c.setAAD(Buffer.from('skjold-kryss:' + aad));
  const ct = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([MAGI, iv, ct, c.getAuthTag()]);
}
function dekrypter(N, blob, aad) {
  if (!Buffer.isBuffer(blob) || blob.length < MAGI.length + NONCE + TAG || !blob.subarray(0, 4).equals(MAGI)) throw new Error('Ikke en kryss-kopi (ukjent format)');
  const iv = blob.subarray(4, 4 + NONCE), tag = blob.subarray(blob.length - TAG), ct = blob.subarray(4 + NONCE, blob.length - TAG);
  const d = crypto.createDecipheriv('aes-256-gcm', N.krypter, iv);
  d.setAAD(Buffer.from('skjold-kryss:' + aad)); d.setAuthTag(tag);
  try { return Buffer.concat([d.update(ct), d.final()]) } catch (e) { throw new Error('Feil nøkkel, eller dataene er endret') }
}
// Nøkkelen som tekst: 32 byte + 2 byte kontrollsum, base32 i grupper på fem tegn.
function b32(buf) {
  let bits = 0, v = 0, ut = '';
  for (const x of buf) { v = (v << 8) | x; bits += 8; while (bits >= 5) { ut += ALFABET[(v >>> (bits - 5)) & 31]; bits -= 5 } v &= (1 << bits) - 1 }
  if (bits) ut += ALFABET[(v << (5 - bits)) & 31];
  return ut;
}
function formaterNøkkel(K) {
  const sum = crypto.createHash('sha256').update(K).digest().subarray(0, 2);
  return b32(Buffer.concat([K, sum])).match(/.{1,5}/g).join('-');
}
function lesNøkkel(tekst) {
  const s = String(tekst || '').toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  if (!/^[0-9A-HJKMNP-TV-Z]+$/.test(s) || s.length !== 55) throw new Error('Nøkkelen skal ha 55 tegn (bokstaver og tall, bindestrekene kan sløyfes)');
  let bits = 0, v = 0; const ut = [];
  for (const ch of s) { v = (v << 5) | ALFABET.indexOf(ch); bits += 5; if (bits >= 8) { ut.push((v >>> (bits - 8)) & 255); bits -= 8 } v &= (1 << bits) - 1 }
  const b = Buffer.from(ut.slice(0, 34)), K = b.subarray(0, 32);
  if (!crypto.createHash('sha256').update(K).digest().subarray(0, 2).equals(b.subarray(32, 34))) throw new Error('Nøkkelen stemmer ikke (skrivefeil?)');
  return Buffer.from(K);
}
const lagNøkkel = () => { const K = crypto.randomBytes(32); return { K, tekst: formaterNøkkel(K) } };
const pakkManifest = m => zlib.zstdCompressSync(Buffer.from(JSON.stringify(m)));
const lesManifest = b => JSON.parse(zlib.zstdDecompressSync(b).toString());
const blokkerI = m => { const s = new Set(); for (const e of m.entries) if (e[1] === 'f') for (const b of e[5]) s.add(b[0]); return [...s] };
const nyttToken = () => 'kryss_' + crypto.randomBytes(24).toString('base64url');
const tokenHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const GB = 1e9;
const mb = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' kB';

function vaskUrl(u) {
  let x; try { x = new URL(String(u || '').trim()) } catch (e) { throw new Error('Ugyldig adresse (f.eks. http://hytta:8090)') }
  if (!/^https?:$/.test(x.protocol)) throw new Error('Adressen må begynne med http:// eller https://');
  if (x.username || x.password) throw new Error('Brukernavn eller passord i adressen er ikke lov');
  return x.origin;
}

// ── Modulen ─────────────────────────────────────────────────────────────────
//   store      arkivet her (blokkene leses og skrives som de er: zstd-komprimert)
//   rot        der mottatte kryss-kopier lagres (én mappe per avsender), utenfor arkivet
//   nøkkelFil  avsenderens nøkkel
//   sikreJobb  (m) → lager en jobb (av) for en versjon som er hentet tilbake, hvis jobben ikke finnes
module.exports = function lagKryss({ cfg, saveCfg, store, rot, nøkkelFil, log = () => {}, varsle = () => {}, emit = () => {}, navn = () => '',
  fetchImpl = (...a) => fetch(...a), nå = Date.now, låsDager = () => 7, sikreJobb = () => {}, jobber = () => cfg.jobs, scrypt = SCRYPT }) {
  const K = () => cfg.kryss = { mottakere: [], nøkkel: null, ...(cfg.kryss || {}) };
  const M = () => { const m = cfg.kryssMottak = { på: false, bareTailscale: true, avsendere: [], ...(cfg.kryssMottak || {}) }; if (!Array.isArray(m.avsendere)) m.avsendere = []; return m };
  K(); M();
  let nøkkelCache = null;
  function nøkkel() {
    if (nøkkelCache) return nøkkelCache;
    try { const h = fs.readFileSync(nøkkelFil, 'utf8').trim(); if (/^[0-9a-f]{64}$/.test(h)) nøkkelCache = underNøkler(Buffer.from(h, 'hex')) } catch (e) {}
    return nøkkelCache;
  }

  // ══ Mottakeren ══════════════════════════════════════════════════════════
  const avsDir = id => path.join(rot, id);
  const bitFil = (a, id) => path.join(avsDir(a), 'biter', id.slice(0, 2), id);
  const manFil = (a, id) => path.join(avsDir(a), 'manifester', id);
  const brukt = new Map(), sistKontakt = new Map();
  function bruktAv(a) {
    if (brukt.has(a)) return brukt.get(a);
    let n = 0;
    const gå = d => { let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }) } catch (e) {} for (const x of l) { const f = path.join(d, x.name); if (x.isDirectory()) gå(f); else if (!x.name.endsWith('.tmp')) try { n += fs.statSync(f).size } catch (e) {} } };
    gå(avsDir(a)); brukt.set(a, n); return n;
  }
  const antall = (d, dyp) => { try { return dyp ? fs.readdirSync(d).reduce((a, x) => a + antall(path.join(d, x), false), 0) : fs.readdirSync(d).filter(x => !x.endsWith('.tmp')).length } catch (e) { return 0 } };
  const lesInfo = a => { try { return JSON.parse(fs.readFileSync(path.join(avsDir(a), 'info.json'), 'utf8')) } catch (e) { return null } };
  function skriv(f, data) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const tmp = f + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    fs.writeFileSync(tmp, data, { mode: 0o600 }); fs.renameSync(tmp, f);
  }
  const låst = f => { try { return nå() - fs.statSync(f).mtimeMs < Math.max(1, +låsDager() || 7) * 864e5 } catch (e) { return false } };
  function slett(a, f) { const s = fs.statSync(f).size; fs.unlinkSync(f); brukt.set(a, Math.max(0, bruktAv(a) - s)); return s }

  const svar = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-skjold-kryss': code < 400 ? 'ok' : 'feil' }); res.end(JSON.stringify(o)); return true };
  // Leser kroppen, men aldri mer enn maks (resten leses og kastes, så svaret kommer fram).
  const lesRå = (req, maks) => new Promise((ok, no) => {
    const d = []; let n = 0, for_ = false;
    req.on('data', c => { n += c.length; if (n > maks) for_ = true; else d.push(c) });
    req.on('end', () => for_ ? no(Object.assign(new Error('For stor'), { kode: 413 })) : ok(Buffer.concat(d)));
    req.on('error', no);
  });
  function adgang(req) {
    const m = M();
    if (!m.på) return [503, 'Mottak av kryss-kopier er slått av her'];
    const tunnel = !!(req.headers['cf-connecting-ip'] || req.headers['cf-ray'] || req.headers['x-forwarded-for']);
    if (m.bareTailscale !== false && (tunnel || !fraTailscale(req.socket.remoteAddress))) return [403, 'Bare over Tailscale'];
    const t = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
    if (!t) return [401, 'Mangler token'];
    const h = Buffer.from(tokenHash(t[1]), 'hex');
    const a = m.avsendere.find(x => { const y = Buffer.from(String(x.tokenHash || ''), 'hex'); return y.length === h.length && crypto.timingSafeEqual(y, h) });
    return a ? a : [401, 'Feil token'];
  }
  function mottakStatus(a) {
    const d = avsDir(a.id);
    return { ok: true, navn: navn(), avsender: a.navn, kvote: a.kvote, brukt: bruktAv(a.id), biter: antall(path.join(d, 'biter'), true), manifester: antall(path.join(d, 'manifester')),
      info: lesInfo(a.id), låsDager: Math.max(1, +låsDager() || 7) };
  }

  async function publicRoute(p, req, res) {
    if (!p.startsWith('/api/kryss/mottak/')) return false;
    const a = adgang(req);
    if (Array.isArray(a)) return svar(res, a[0], { error: a[1] });
    sistKontakt.set(a.id, nå());
    const r = p.slice('/api/kryss/mottak/'.length), [hva, id] = r.split('/');
    try {
      if (hva === 'status' && req.method === 'GET') return svar(res, 200, mottakStatus(a));
      if (hva === 'info' && req.method === 'PUT') {
        const b = JSON.parse((await lesRå(req, 4096)).toString() || '{}'), gammel = lesInfo(a.id);
        if (!/^[0-9a-f]{16}$/.test(b.nøkkelId || '') || (b.salt && !/^[0-9a-f]{32}$/.test(b.salt))) return svar(res, 400, { error: 'Ugyldig nøkkelinfo' });
        if (gammel && gammel.nøkkelId !== b.nøkkelId) return svar(res, 409, { error: 'Her ligger det kopier laget med en annen nøkkel. Eieren av mottakeren må slette dem først.' });
        if (!gammel) skriv(path.join(avsDir(a.id), 'info.json'), JSON.stringify({ nøkkelId: b.nøkkelId, salt: b.salt || null, kilde: b.kilde === 'passfrase' ? 'passfrase' : 'generert', v: 1, laget: nå() }));
        return svar(res, 200, { ok: true, info: lesInfo(a.id) });
      }
      if (hva === 'har' && req.method === 'POST') {
        const b = JSON.parse((await lesRå(req, 8e6)).toString() || '{}'), ider = Array.isArray(b.ider) ? b.ider.slice(0, 20000) : [];
        if (ider.some(x => !ID_RE.test(x))) return svar(res, 400, { error: 'Ugyldig id' });
        return svar(res, 200, { mangler: ider.filter(x => !fs.existsSync(bitFil(a.id, x))) });
      }
      if (hva === 'bit' || hva === 'manifest') {
        if (!ID_RE.test(id || '')) return svar(res, 400, { error: 'Ugyldig id' });
        const f = hva === 'bit' ? bitFil(a.id, id) : manFil(a.id, id);
        if (req.method === 'GET') {
          if (!fs.existsSync(f)) return svar(res, 404, { error: 'Finnes ikke' });
          const buf = fs.readFileSync(f);
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': buf.length, 'cache-control': 'no-store', 'x-skjold-kryss': 'ok' }); res.end(buf); return true;
        }
        if (req.method === 'PUT') {
          const buf = await lesRå(req, hva === 'bit' ? 6 * 1024 * 1024 : 256 * 1024 * 1024);
          if (buf.length < MAGI.length + NONCE + TAG || !buf.subarray(0, 4).equals(MAGI)) return svar(res, 400, { error: 'Ikke kryptert (ukjent format)' });
          if (hva === 'bit' && fs.existsSync(f)) return svar(res, 200, { ok: true, fantes: true });
          const før = fs.existsSync(f) ? fs.statSync(f).size : 0;
          if (bruktAv(a.id) - før + buf.length > a.kvote) return svar(res, 507, { error: `Kvoten er full (${Math.round(bruktAv(a.id) / 1e6)} av ${Math.round(a.kvote / 1e6)} MB)`, kvote: a.kvote, brukt: bruktAv(a.id) });
          if (hva === 'manifest' && før && låst(f)) return svar(res, 423, { error: 'Manifestet er låst og kan ikke skrives over ennå' });
          skriv(f, buf); brukt.set(a.id, bruktAv(a.id) - før + buf.length);
          return svar(res, 200, { ok: true, brukt: bruktAv(a.id) });
        }
        if (req.method === 'DELETE' && hva === 'manifest') {
          if (!fs.existsSync(f)) return svar(res, 200, { ok: true, fantes: false });
          if (låst(f)) return svar(res, 423, { error: `Låst: kopier yngre enn ${Math.max(1, +låsDager() || 7)} dager kan ikke slettes` });
          slett(a.id, f); return svar(res, 200, { ok: true });
        }
      }
      if (hva === 'manifester' && req.method === 'GET') {
        const d = path.join(avsDir(a.id), 'manifester'); let l = [];
        try { l = fs.readdirSync(d).filter(x => ID_RE.test(x)).map(x => { const s = fs.statSync(path.join(d, x)); return { id: x, bytes: s.size, tid: Math.round(s.mtimeMs) } }) } catch (e) {}
        return svar(res, 200, { manifester: l.sort((x, y) => x.tid - y.tid) });
      }
      if (hva === 'rydd' && req.method === 'POST') {
        const b = JSON.parse((await lesRå(req, 64e6)).toString() || '{}'), behold = new Set(Array.isArray(b.behold) ? b.behold : []);
        let slettet = 0, bytes = 0, ung = 0;
        const d = path.join(avsDir(a.id), 'biter');
        let mapper = []; try { mapper = fs.readdirSync(d) } catch (e) {}
        for (const x of mapper) { let l = []; try { l = fs.readdirSync(path.join(d, x)) } catch (e) {}
          for (const id of l) { if (behold.has(id)) continue; const f = path.join(d, x, id); if (låst(f)) { ung++; continue } try { bytes += slett(a.id, f); slettet++ } catch (e) {} } }
        return svar(res, 200, { slettet, bytes, låst: ung, brukt: bruktAv(a.id) });
      }
      return svar(res, 404, { error: 'Ukjent' });
    } catch (e) { return svar(res, e.kode || 500, { error: e.kode === 413 ? 'For stor' : e.message }) }
  }

  // ══ Avsenderen ══════════════════════════════════════════════════════════
  const drift = {};          // mottaker-id → { hva, fase, ferdig, av, bytes }
  const kø = []; let aktiv = null;
  const finnMt = id => K().mottakere.find(m => m.id === id);
  async function kall(mt, metode, sti, { json, rå, ut = 'json', ms = 120000 } = {}) {
    const headers = { authorization: 'Bearer ' + mt.token };
    if (json) headers['content-type'] = 'application/json'; else if (rå) headers['content-type'] = 'application/octet-stream';
    let r;
    try { r = await fetchImpl(mt.url + sti, { method: metode, headers, body: json ? JSON.stringify(json) : rå, redirect: 'manual', signal: AbortSignal.timeout(ms) }) }
    catch (e) { throw Object.assign(new Error(`${mt.navn} svarer ikke (${(e.cause && e.cause.message) || e.message})`), { status: 0 }) }
    if (r.status < 200 || r.status >= 300) { let j = {}; try { j = await r.json() } catch (e) {} throw Object.assign(new Error(j.error || `${mt.navn} svarte ${r.status}`), { status: r.status, svar: j }) }
    return ut === 'rå' ? Buffer.from(await r.arrayBuffer()) : r.json();
  }
  async function hentStatus(mt) {
    const s = await kall(mt, 'GET', '/api/kryss/mottak/status', { ms: 15000 });
    mt.status = { at: nå(), navn: s.navn, kvote: s.kvote, brukt: s.brukt, biter: s.biter, manifester: s.manifester, låsDager: s.låsDager, nøkkelId: s.info ? s.info.nøkkelId : null };
    return s;
  }

  async function settNøkkel(b) {
    const k = K();
    if (k.nøkkel && !b.erstatt) throw new Error('Det finnes alt en nøkkel. Kopiene som er sendt, kan bare leses med den.');
    let Kb, kilde, salt = null, tekst = null;
    if (b.generer) { const n = lagNøkkel(); Kb = n.K; tekst = n.tekst; kilde = 'generert' }
    else if (b.nøkkel) { Kb = lesNøkkel(b.nøkkel); kilde = 'generert' }
    else if (b.passfrase != null) {
      // Saltet ligger hos mottakerne (ikke hemmelig), så samme passfrase gir samme nøkkel på en ny maskin.
      for (const mt of k.mottakere) { try { const s = await hentStatus(mt); if (s.info && s.info.salt) { salt = s.info.salt; break } } catch (e) {} }
      salt = salt || crypto.randomBytes(16).toString('hex');
      Kb = avledNøkkel(b.passfrase, salt, scrypt); kilde = 'passfrase';
    } else throw new Error('Velg passfrase, en nøkkel du har, eller «Lag ny nøkkel»');
    const N = underNøkler(Kb), id = nøkkelId(N);
    // Finnes det kopier hos en mottaker med en annen nøkkel, er dette feil passfrase eller nøkkel.
    for (const mt of k.mottakere) if (mt.status && mt.status.nøkkelId && mt.status.nøkkelId !== id && !b.erstatt) throw new Error(`Nøkkelen stemmer ikke med kopiene hos ${mt.navn}`);
    fs.mkdirSync(path.dirname(nøkkelFil), { recursive: true });
    fs.writeFileSync(nøkkelFil + '.tmp', Kb.toString('hex'), { mode: 0o600 }); fs.renameSync(nøkkelFil + '.tmp', nøkkelFil);
    nøkkelCache = N;
    k.nøkkel = { id, kilde, salt, laget: nå() };
    if (b.erstatt) for (const mt of k.mottakere) { mt.sendt = {}; mt.manifester = [] }
    saveCfg(); log(`Krypteringsnøkkel for kryss-kopi er ${b.erstatt ? 'byttet' : 'satt'} (${kilde}, id ${id})`, b.erstatt ? 'warn' : 'ok');
    return { id, kilde, tekst };
  }

  function velgJobber(mt) { const alle = jobber(); return mt.jobber === 'alle' || !Array.isArray(mt.jobber) ? alle : alle.filter(j => mt.jobber.includes(j.id)) }

  async function send(mt) {
    const N = nøkkel(), k = K();
    if (!N || !k.nøkkel) throw new Error('Lag en krypteringsnøkkel først');
    const d = drift[mt.id] = { hva: 'send', fase: 'kobler til', ferdig: 0, av: 0, bytes: 0, start: nå() };
    const s = await hentStatus(mt);
    if (s.info && s.info.nøkkelId && s.info.nøkkelId !== k.nøkkel.id) throw new Error(`${mt.navn} har kopier laget med en annen nøkkel. Bruk samme nøkkel, eller be eieren der slette dem.`);
    if (!s.info) await kall(mt, 'PUT', '/api/kryss/mottak/info', { json: { nøkkelId: k.nøkkel.id, salt: k.nøkkel.salt, kilde: k.nøkkel.kilde } });
    mt.sendt = mt.sendt || {}; mt.manifester = mt.manifester || [];
    let nye = 0, bytes = 0, versjoner = 0;
    for (const job of velgJobber(mt)) {
      const siste = store.listSnaps(job.id).pop();
      if (!siste || mt.sendt[job.id] === siste.id) continue;
      d.fase = job.id; d.ferdig = 0;
      const m = store.lesManifest(job.id, siste.id), blokker = blokkerI(m), ider = blokker.map(h => bitId(N, h));
      const mangler = new Set();
      for (let i = 0; i < ider.length; i += 5000) for (const x of (await kall(mt, 'POST', '/api/kryss/mottak/har', { json: { ider: ider.slice(i, i + 5000) } })).mangler) mangler.add(x);
      const jobb = blokker.map((h, i) => [h, ider[i]]).filter(([, id]) => mangler.has(id));
      d.av = jobb.length;
      let i = 0;
      const arbeider = async () => {
        while (i < jobb.length) {
          const [h, id] = jobb[i++];
          const blob = krypter(N, fs.readFileSync(store.bpath(h)), 'bit:' + id);
          await kall(mt, 'PUT', '/api/kryss/mottak/bit/' + id, { rå: blob });
          nye++; bytes += blob.length; d.ferdig++; d.bytes = bytes;
        }
      };
      await Promise.all([arbeider(), arbeider(), arbeider(), arbeider()]);
      const mid = manifestId(N, job.id, siste.id);
      const innhold = { v: 1, job: job.id, id: siste.id, createdAt: m.createdAt, level: m.level, src: m.src, stats: m.stats, warnings: m.warnings || 0, entries: m.entries };
      await kall(mt, 'PUT', '/api/kryss/mottak/manifest/' + mid, { rå: krypter(N, pakkManifest(innhold), 'manifest:' + mid) });
      mt.sendt[job.id] = siste.id;
      mt.manifester = mt.manifester.filter(x => x.id !== mid).concat({ id: mid, job: job.id, snap: siste.id, createdAt: m.createdAt, sendt: nå() });
      versjoner++; saveCfg();
    }
    // Eldre versjoner hos mottakeren: behold de nyeste for hver jobb. Mottakerens lås kan si nei ennå.
    d.fase = 'rydder';
    const behold = Math.max(1, +mt.behold || 4); let fjernet = 0;
    const perJobb = {};
    for (const x of mt.manifester) (perJobb[x.job] = perJobb[x.job] || []).push(x);
    for (const l of Object.values(perJobb)) for (const x of l.sort((a, b) => a.createdAt - b.createdAt).slice(0, -behold)) {
      try { await kall(mt, 'DELETE', '/api/kryss/mottak/manifest/' + x.id); mt.manifester = mt.manifester.filter(y => y.id !== x.id); fjernet++ } catch (e) { if (e.status !== 423) throw e }
    }
    if (fjernet) {
      const keep = new Set();
      for (const x of (await kall(mt, 'GET', '/api/kryss/mottak/manifester')).manifester) {
        const mm = lesManifest(dekrypter(N, await kall(mt, 'GET', '/api/kryss/mottak/manifest/' + x.id, { ut: 'rå' }), 'manifest:' + x.id));
        for (const h of blokkerI(mm)) keep.add(bitId(N, h));
      }
      await kall(mt, 'POST', '/api/kryss/mottak/rydd', { json: { behold: [...keep] } });
    }
    await hentStatus(mt).catch(() => {});
    return { versjoner, nye, bytes, fjernet };
  }

  function sendTil(id, hvorfor = 'manuell') {
    const mt = finnMt(id); if (!mt) return Promise.reject(new Error('Ukjent mottaker'));
    if ((aktiv && aktiv.id === id) || kø.some(x => x.id === id)) return Promise.resolve({ ok: 'alt i kø' });
    return new Promise((ok, no) => { kø.push({ id, hvorfor, ok, no }); neste() });
  }
  async function neste() {
    if (aktiv || !kø.length) return;
    aktiv = kø.shift(); const mt = finnMt(aktiv.id);
    emit('kryss', { id: aktiv.id, kjører: true });
    try {
      if (!mt) throw new Error('Mottakeren er fjernet');
      const r = await send(mt);
      mt.sist = { at: nå(), status: 'ok', melding: r.versjoner ? `${r.versjoner} ${r.versjoner === 1 ? 'versjon' : 'versjoner'} sendt · ${r.nye} nye biter (${mb(r.bytes)})` : 'Ingenting nytt å sende', ...r };
      log(`Kryss-kopi til ${mt.navn}: ${mt.sist.melding}`, 'ok'); aktiv.ok(r);
    } catch (e) {
      const full = e.status === 507;
      if (mt) mt.sist = { at: nå(), status: 'fail', melding: e.message, kvoteFull: full };
      log(`Kryss-kopi til ${mt ? mt.navn : aktiv.id} feilet: ${e.message}`, 'fail');
      if (mt) varsle(full ? `Skjold Backup: kvoten hos ${mt.navn} er full` : `Skjold Backup: kryss-kopi til ${mt.navn} feilet`, e.message + '. Se Synk → Kryss-kopi.', full ? 'warning' : 'alert');
      aktiv.no(e);
    } finally {
      saveCfg(); delete drift[aktiv.id]; emit('kryss', { id: aktiv.id, kjører: false }); aktiv = null; setImmediate(neste);
    }
  }

  // Versjonene som ligger hos en mottaker (manifestene dekrypteres her; mottakeren ser bare id og størrelse).
  const hodeCache = new Map();
  async function versjoner(mt) {
    const N = nøkkel(); if (!N) throw new Error('Skriv inn nøkkelen eller passfrasen først');
    const l = (await kall(mt, 'GET', '/api/kryss/mottak/manifester')).manifester, ut = [];
    for (const x of l) {
      let h = hodeCache.get(x.id);
      if (!h) {
        try {
          const m = lesManifest(dekrypter(N, await kall(mt, 'GET', '/api/kryss/mottak/manifest/' + x.id, { ut: 'rå' }), 'manifest:' + x.id));
          h = { id: x.id, job: m.job, snap: m.id, createdAt: m.createdAt, filer: m.stats ? m.stats.files : null, orig: m.stats ? m.stats.orig : null, bytes: x.bytes };
          hodeCache.set(x.id, h);
        } catch (e) { h = { id: x.id, feil: e.message, bytes: x.bytes } }
      }
      ut.push({ ...h, her: !!(h.job && store.listSnaps(h.job).some(s => s.id === h.snap)) });
    }
    return ut.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  // Henter en versjon tilbake fra den andre boligen til arkivet her. Etterpå kan den gjenopprettes som vanlig.
  async function hent(mt, mid) {
    const N = nøkkel(); if (!N) throw new Error('Skriv inn nøkkelen eller passfrasen først');
    if (!ID_RE.test(String(mid || ''))) throw new Error('Ugyldig versjon');
    const d = drift[mt.id] = { hva: 'hent', fase: 'manifest', ferdig: 0, av: 0, bytes: 0, start: nå() };
    try {
      const m = lesManifest(dekrypter(N, await kall(mt, 'GET', '/api/kryss/mottak/manifest/' + mid, { ut: 'rå' }), 'manifest:' + mid));
      if (!/^[\w-]+$/.test(m.job) || !/^[\w-]+$/.test(m.id)) throw new Error('Ugyldig versjon i kopien');
      const trengs = blokkerI(m).filter(h => !store.have.has(h));
      d.fase = 'biter'; d.av = trengs.length;
      for (const h of trengs) {
        const id = bitId(N, h), c = dekrypter(N, await kall(mt, 'GET', '/api/kryss/mottak/bit/' + id, { ut: 'rå' }), 'bit:' + id);
        if (crypto.createHash('sha256').update(zlib.zstdDecompressSync(c)).digest('hex') !== h) throw new Error('En bit stemmer ikke med kontrollsummen');
        if (!store.have.has(h)) store.skrivBlokk(h, c);
        d.ferdig++; d.bytes += c.length;
      }
      const finnes = store.listSnaps(m.job).some(s => s.id === m.id) || store.listPending(m.job).some(s => s.id === m.id);
      if (!finnes) store.saveSnap({ v: 2, id: m.id, job: m.job, createdAt: m.createdAt, level: m.level, src: m.src, entries: m.entries, warnings: m.warnings || 0, stats: { ...(m.stats || {}), fraKryss: mt.navn } });
      sikreJobb(m);
      log(`Hentet ${m.job} ${m.id} fra ${mt.navn} (${trengs.length} biter)`, 'ok');
      return { job: m.job, snap: m.id, biter: trengs.length, fantes: finnes };
    } finally { delete drift[mt.id] }
  }

  // Planen: hver mottaker sendes én gang i døgnet etter valgt tid (standard 04:30).
  function tikk(d = new Date(nå())) {
    let n = 0;
    for (const mt of K().mottakere) {
      if (mt.på === false) continue;
      const [h, m] = String(mt.tid || '04:30').split(':').map(Number);
      if (d.getHours() < h || (d.getHours() === h && d.getMinutes() < m)) continue;
      const key = 'd' + d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      if (mt.sistePlan === key) continue;
      mt.sistePlan = key; n++;
      sendTil(mt.id, 'plan').catch(() => {});
    }
    if (n) saveCfg();
    return n;
  }

  // ── Visning og innstillinger ──
  function visning() {
    const k = K(), m = M();
    return {
      nøkkel: k.nøkkel ? { id: k.nøkkel.id, kilde: k.nøkkel.kilde, laget: k.nøkkel.laget } : null,
      mottakere: k.mottakere.map(x => ({ id: x.id, navn: x.navn, url: x.url, jobber: x.jobber, behold: x.behold, tid: x.tid, på: x.på !== false, sist: x.sist || null, status: x.status || null,
        versjoner: (x.manifester || []).length, sendt: x.sendt || {}, drift: drift[x.id] || null, iKø: kø.some(q => q.id === x.id) })),
      mottak: { på: !!m.på, bareTailscale: m.bareTailscale !== false, låsDager: Math.max(1, +låsDager() || 7),
        avsendere: m.avsendere.map(a => ({ id: a.id, navn: a.navn, kvote: a.kvote, brukt: bruktAv(a.id), laget: a.laget, sist: sistKontakt.get(a.id) || null, nøkkel: !!lesInfo(a.id) })) },
    };
  }
  const tid = t => /^\d\d:\d\d$/.test(String(t || '')) ? String(t) : '04:30';
  const kvote = gb => { const n = +gb; if (!(n > 0 && n <= 1e6)) throw new Error('Kvoten må være et tall i GB (f.eks. 500)'); return Math.round(n * GB) };

  async function route(p, req, res, json, body, bekreft) {
    if (p !== '/api/kryss' && !p.startsWith('/api/kryss/')) return false;
    if (p.startsWith('/api/kryss/mottak/')) return false;   // maskin-til-maskin (publicRoute)
    const ok = () => json(res, 200, visning());
    try {
      if (p === '/api/kryss' && req.method === 'GET') return ok(), true;
      if (p === '/api/kryss/nokkel' && req.method === 'POST') {
        const b = await body(req);
        if (K().nøkkel && b.erstatt && bekreft && bekreft(req, res, json, b, 'kryss')) return true;
        const r = await settNøkkel(b);
        return json(res, 200, { ...visning(), ny: r }), true;
      }
      // Avsender: mottakerne
      if (p === '/api/kryss/mottakere' && req.method === 'POST') {
        const b = await body(req), url = vaskUrl(b.url), token = String(b.token || '').trim();
        if (!/^kryss_[\w-]{20,}$/.test(token)) return json(res, 400, { error: 'Lim inn tokenet fra den andre Backup-en (begynner med kryss_)' }), true;
        const mt = { id: crypto.randomBytes(4).toString('hex'), navn: String(b.navn || '').trim().slice(0, 60) || new URL(url).hostname, url, token,
          jobber: Array.isArray(b.jobber) ? b.jobber.map(String) : 'alle', behold: [1, 2, 4, 8, 12].includes(+b.behold) ? +b.behold : 4, tid: tid(b.tid), på: b.på !== false, sendt: {}, manifester: [] };
        try { await hentStatus(mt) } catch (e) { return json(res, 400, { error: 'Fikk ikke kontakt: ' + e.message }), true }
        K().mottakere.push(mt); saveCfg(); log(`Kryss-kopi: ${mt.navn} er lagt til som mottaker`, 'ok');
        return ok(), true;
      }
      const mm = /^\/api\/kryss\/mottakere\/([0-9a-f]{8})(?:\/(send|status|versjoner|hent))?$/.exec(p);
      if (mm) {
        const mt = finnMt(mm[1]); if (!mt) return json(res, 404, { error: 'Ukjent mottaker' }), true;
        if (!mm[2] && req.method === 'POST') {
          const b = await body(req);
          if ('navn' in b) mt.navn = String(b.navn || '').trim().slice(0, 60) || mt.navn;
          if ('url' in b) mt.url = vaskUrl(b.url);
          if (b.token) { if (!/^kryss_[\w-]{20,}$/.test(String(b.token).trim())) return json(res, 400, { error: 'Ugyldig token' }), true; mt.token = String(b.token).trim() }
          if ('jobber' in b) mt.jobber = Array.isArray(b.jobber) ? b.jobber.map(String) : 'alle';
          if ('behold' in b && [1, 2, 4, 8, 12].includes(+b.behold)) mt.behold = +b.behold;
          if ('tid' in b) mt.tid = tid(b.tid);
          if ('på' in b) mt.på = !!b.på;
          saveCfg(); return ok(), true;
        }
        if (!mm[2] && req.method === 'DELETE') {
          K().mottakere = K().mottakere.filter(x => x !== mt); saveCfg();
          log(`Kryss-kopi: ${mt.navn} er fjernet som mottaker (kopiene der er ikke slettet)`, 'warn'); return ok(), true;
        }
        if (mm[2] === 'send' && req.method === 'POST') { sendTil(mt.id).catch(() => {}); return json(res, 202, { ok: true }), true }
        if (mm[2] === 'status' && req.method === 'GET') { await hentStatus(mt); saveCfg(); return ok(), true }
        if (mm[2] === 'versjoner' && req.method === 'GET') return json(res, 200, { versjoner: await versjoner(mt) }), true;
        if (mm[2] === 'hent' && req.method === 'POST') return json(res, 200, await hent(mt, (await body(req)).manifest)), true;
      }
      // Mottaker: innstillinger og avsenderne
      if (p === '/api/kryss/mottak-innstillinger' && req.method === 'POST') {
        const b = await body(req), m = M();
        if ('på' in b) { m.på = !!b.på; log(`Mottak av kryss-kopier er slått ${m.på ? 'på' : 'av'}`, 'info') }
        if ('bareTailscale' in b) m.bareTailscale = !!b.bareTailscale;
        saveCfg(); return ok(), true;
      }
      if (p === '/api/kryss/avsendere' && req.method === 'POST') {
        const b = await body(req), t = nyttToken();
        const a = { id: crypto.randomBytes(4).toString('hex'), navn: String(b.navn || '').trim().slice(0, 60) || 'Avsender', kvote: kvote(b.kvoteGB), tokenHash: tokenHash(t), laget: nå() };
        M().avsendere.push(a); if (!M().på) M().på = true; saveCfg();
        log(`Kryss-kopi: ${a.navn} kan sende hit (kvote ${b.kvoteGB} GB)`, 'ok');
        return json(res, 200, { ...visning(), token: t, avsender: a.id }), true;
      }
      const ma = /^\/api\/kryss\/avsendere\/([0-9a-f]{8})(?:\/(nytt-token))?$/.exec(p);
      if (ma) {
        const a = M().avsendere.find(x => x.id === ma[1]); if (!a) return json(res, 404, { error: 'Ukjent avsender' }), true;
        if (ma[2] === 'nytt-token' && req.method === 'POST') { const t = nyttToken(); a.tokenHash = tokenHash(t); saveCfg(); log(`Kryss-kopi: nytt token for ${a.navn}`, 'warn'); return json(res, 200, { ...visning(), token: t }), true }
        if (!ma[2] && req.method === 'POST') {
          const b = await body(req);
          if ('navn' in b) a.navn = String(b.navn || '').trim().slice(0, 60) || a.navn;
          if ('kvoteGB' in b) a.kvote = kvote(b.kvoteGB);
          saveCfg(); return ok(), true;
        }
        if (!ma[2] && req.method === 'DELETE') {
          // Sletter kopiene til en annen bolig: krever slette-PIN, passkey eller passord.
          const b = await body(req);
          if (bekreft && bekreft(req, res, json, b, 'kryss')) return true;
          M().avsendere = M().avsendere.filter(x => x !== a);
          try { fs.rmSync(avsDir(a.id), { recursive: true, force: true }) } catch (e) {}
          brukt.delete(a.id); saveCfg(); log(`Kryss-kopi: ${a.navn} og kopiene derfra er slettet`, 'warn');
          return ok(), true;
        }
      }
      return json(res, 404, { error: 'Ukjent' }), true;
    } catch (e) { return json(res, e.status === 507 ? 507 : 400, { error: e.message }), true }
  }

  return { publicRoute, route, visning, settNøkkel, sendTil, send: id => sendTil(id), versjoner: id => versjoner(finnMt(id)), hent: (id, mid) => hent(finnMt(id), mid), tikk,
    opptatt: () => !!aktiv || Object.keys(drift).length > 0, hentStatus: id => hentStatus(finnMt(id)) };
};
Object.assign(module.exports, { avledNøkkel, underNøkler, nøkkelId, bitId, manifestId, krypter, dekrypter, formaterNøkkel, lesNøkkel, lagNøkkel, tokenHash, vaskUrl, SCRYPT });
