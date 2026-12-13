// Skjold Cloud · statussiden, varslingssenteret, oppdateringer med ett trykk og felles utlogging.
// Samme fil i stack/, backup/ og glimt/src/ (ingen avhengigheter, Node 18+). Endrer du den, kopier den til de andre.
// Kontrakten står i skjold/sky/README.md: «Statusside for alle boligene», «Varslingssenter»,
// «Oppdateringer med ett trykk» og «Felles utlogging».
//
//   diskHelse([{navn, sti}])          → helse.disk i hjerteslaget
//   lagKommandoer({fil, utfor, meld}) → «Oppdater» og «Rull tilbake» fra svaret på hjerteslaget, hver id bare én gang
//   lagVarsler({send, tjeneste})      → varsler til Skjold Cloud, samlet og begrenset her i tillegg til grensene i Cloud
//   lagUtlogging({issuer, klient, avslutt}) → back-channel og front-channel utlogging (logout_token, ES256)
//   oidcFelt({offentlig, lokal})      → oidc-adressene i hjerteslaget
//   tredjepartStart(url, issuer)      → «Åpne» fra Mine tjenester (initiate_login_uri, prompt=none)
'use strict';
const fs = require('fs'), crypto = require('crypto');

const MIN = 60e3, TIME = 60 * MIN;
const NIVÅ = { info: 0, advarsel: 1, kritisk: 2 };
const trim = u => String(u || '').replace(/\/+$/, '');
const START = '/api/auth/skjold/start';
const BACK = '/api/auth/skjold/backchannel-logout';
const FRONT = '/api/auth/skjold/frontchannel-logout';
const HENDELSE = 'http://schemas.openid.net/event/backchannel-logout';
// Svarene fra stille innlogging (prompt=none) som betyr «vis vanlig innlogging i stedet».
const STILLE_FEIL = /^(login_required|interaction_required|consent_required|account_selection_required)$/;

// ── helse.disk ───────────────────────────────────────────────────────────────

/** Diskplass for mappene: [{navn, sti}] → [{navn, brukt, total}] i byte. Samme disk telles én gang, høyst 10. */
function diskHelse(mapper, { statfs = fs.statfsSync, stat = fs.statSync } = {}) {
  const ut = [], sett = new Set();
  for (const m of mapper || []) {
    if (!m || !m.sti || ut.length >= 10) continue;
    try {
      const s = statfs(m.sti), total = s.blocks * s.bsize, ledig = s.bavail * s.bsize;
      if (!(total > 0)) continue;
      let dev = ''; try { dev = String(stat(m.sti).dev) } catch (e) { dev = m.sti }
      const id = dev + ':' + total;
      if (sett.has(id)) continue;
      sett.add(id);
      ut.push({ navn: String(m.navn || m.sti).slice(0, 60), brukt: Math.max(0, total - ledig), total });
    } catch (e) { /* mappa finnes ikke (ikke montert): hopp over */ }
  }
  return ut;
}
/** Diskene som er fullere enn grensen (prosent): [{navn, prosent}]. */
const fulleDisker = (disker, grense = 90) => (disker || []).filter(d => d.total > 0 && d.brukt / d.total * 100 >= grense)
  .map(d => ({ navn: d.navn, prosent: Math.round(d.brukt / d.total * 100) }));

// ── Kommandoene (Oppdater / Rull tilbake) ────────────────────────────────────

/**
 * Kommandoene fra svaret på hjerteslaget. Hver id kjøres bare én gang: id-ene lagres i `fil`, så de huskes etter omstart.
 * utfor(k, {husk}) gjør jobben (k.type: «oppdater» eller «rull-tilbake», k.versjon). Gi {versjon, melding} for «ok», kast
 * en feil for «feil». Starter tjenesten på nytt underveis: kall husk(ekstra) før omstarten og gi {omstart: true}.
 * Etter oppstart: ventende() gir det som ble husket, og ferdig(id, {feil?, versjon, melding}) melder resultatet.
 * meld(id, status, {versjon?, melding?}) sender POST /api/cloud/servers/<id>/kommando/<kid>.
 */
function lagKommandoer({ fil = '', utfor, meld, log = () => {} }) {
  let st = { sett: [], omstart: null };
  if (fil) { try { st = { ...st, ...JSON.parse(fs.readFileSync(fil, 'utf8')) } } catch (e) { /* ny */ } }
  if (!Array.isArray(st.sett)) st.sett = [];
  const lagre = () => {
    if (!fil) return;
    try { fs.writeFileSync(fil + '.tmp', JSON.stringify(st), { mode: 0o600 }); fs.renameSync(fil + '.tmp', fil) }
    catch (e) { log('Kunne ikke lagre kommandoene: ' + e.message) }
  };
  const kjører = new Set();
  const ren = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const send = (id, status, ekstra) => Promise.resolve(meld(id, status, ren(ekstra))).catch(e => log('Fikk ikke meldt «' + status + '» til Skjold Cloud: ' + e.message));

  async function én(k) {
    if (!k || typeof k.id !== 'string' || !k.id || (k.type !== 'oppdater' && k.type !== 'rull-tilbake')) return;
    if (st.sett.includes(k.id) || kjører.has(k.id)) return;   // samme kommando kommer igjen til den er besvart
    kjører.add(k.id);
    st.sett = [...st.sett, k.id].slice(-50);
    lagre();
    try {
      await send(k.id, 'startet');
      const husk = (ekstra = {}) => { st.omstart = { id: k.id, type: k.type, versjon: String(k.versjon || ''), t: Date.now(), ...ekstra }; lagre() };
      const r = (await utfor({ id: k.id, type: k.type, versjon: String(k.versjon || '') }, { husk })) || {};
      if (r.omstart) return;
      await send(k.id, 'ok', { versjon: r.versjon, melding: r.melding && String(r.melding).slice(0, 300) });
    } catch (e) {
      if (st.omstart && st.omstart.id === k.id) { st.omstart = null; lagre() }
      await send(k.id, 'feil', { melding: String((e && e.message) || e).slice(0, 300) });
    } finally { kjører.delete(k.id) }
  }
  return {
    /** Kommandoene fra svaret på hjerteslaget. Startes i bakgrunnen. */
    håndter(liste) { for (const k of Array.isArray(liste) ? liste : []) void én(k) },
    /** Det som ble husket før en omstart: {id, type, versjon, t, …} eller null. */
    ventende: () => st.omstart,
    /** Meld resultatet etter en omstart. */
    async ferdig(id, { feil, versjon, melding } = {}) {
      if (st.omstart && st.omstart.id === id) { st.omstart = null; lagre() }
      await send(id, feil ? 'feil' : 'ok', { versjon: feil ? undefined : versjon, melding: String(feil || melding || '').slice(0, 300) });
    },
    sett: id => st.sett.includes(id),
    /** For tester: vent til kommandoene som kjører, er ferdige. */
    async vent() { while (kjører.size) await new Promise(r => setTimeout(r, 5)) }
  };
}

// ── Varsler ──────────────────────────────────────────────────────────────────

/**
 * Varsler til Skjold Cloud. send({nivå, tittel, tekst, lenke}) gjør selve kallet og gir {status}.
 * Ikke spam: samme nøkkel (eller tittel) sendes høyst én gang per `likeMs` (med mindre nivået blir verre), varsler som kommer
 * tett, samles i ett (`samleMs`), og høyst `perTime` sendes i timen. Svarer Cloud 429, venter vi en time.
 */
function lagVarsler({ send, tjeneste = 'Skjold', log = () => {}, samleMs = 30e3, likeMs = 6 * TIME, perTime = 6, nå = Date.now }) {
  const sist = new Map();
  let kø = [], timer = null, sendt = [], pauseTil = 0;
  function samle(liste) {
    const verst = liste.reduce((a, v) => (NIVÅ[v.nivå] > NIVÅ[a.nivå] ? v : a), liste[0]);
    const tekst = liste.map(v => '• ' + v.tittel + (v.tekst ? ': ' + v.tekst : '')).join('\n');
    return { nivå: verst.nivå, tittel: (liste.length + ' hendelser i ' + tjeneste).slice(0, 120), tekst: tekst.length > 500 ? tekst.slice(0, 499) + '…' : tekst, lenke: verst.lenke || '' };
  }
  async function tøm() {
    clearTimeout(timer); timer = null;
    const liste = kø; kø = [];
    if (!liste.length) return null;
    const t = nå();
    if (t < pauseTil) { log('Varsel ikke sendt (Skjold Cloud ba oss vente): ' + liste.map(v => v.tittel).join(', ')); return null }
    sendt = sendt.filter(x => t - x < TIME);
    if (sendt.length >= perTime && !liste.some(v => v.nivå === 'kritisk')) { log('For mange varsler siste time, sendte ikke: ' + liste.map(v => v.tittel).join(', ')); return null }
    const v = liste.length === 1 ? liste[0] : samle(liste);
    sendt.push(t);
    let r;
    try { r = (await send(v)) || { status: 0 } } catch (e) { r = { status: 0, feil: e.message } }
    if (r.status === 429) { pauseTil = t + TIME; log('Skjold Cloud tar ikke imot flere varsler nå (429). Venter en time.') }
    else if (r.status && r.status >= 400) log('Varselet ble avvist av Skjold Cloud (HTTP ' + r.status + ').');
    return r;
  }
  return {
    /** Legg et varsel i køen. Gir false når det er en gjentakelse som ikke sendes. */
    varsle({ nivå = 'info', tittel, tekst = '', lenke = '', nøkkel = '' } = {}) {
      if (!tittel) return false;
      if (!(nivå in NIVÅ)) nivå = 'info';
      const k = String(nøkkel || tittel), f = sist.get(k), t = nå();
      if (f && t - f.t < likeMs && NIVÅ[nivå] <= NIVÅ[f.nivå]) return false;
      sist.set(k, { t, nivå });
      if (sist.size > 500) for (const [n, x] of sist) if (t - x.t >= likeMs) sist.delete(n);
      kø.push({ nivå, tittel: String(tittel).slice(0, 120), tekst: String(tekst || '').slice(0, 500), lenke: String(lenke || '') });
      if (!timer) { timer = setTimeout(() => { tøm().catch(() => {}) }, samleMs); timer.unref && timer.unref() }
      return true;
    },
    /** Send det som ligger i køen nå (og for tester). */
    tøm,
    /** Glem at en nøkkel er varslet (f.eks. når disken har fått plass igjen). */
    glem: k => sist.delete(String(k)),
    stopp() { clearTimeout(timer); timer = null }
  };
}

// ── Felles utlogging (OpenID Connect Back-Channel Logout 1.0) ────────────────

const b64uJson = s => JSON.parse(Buffer.from(String(s), 'base64url').toString('utf8'));

/** Henter JWKS fra Skjold Cloud (/.well-known/jwks.json, ellers /oauth/jwks). Huskes en time; ukjent kid henter på nytt. */
function lagNøkler({ issuer, hent = fetch, nå = Date.now }) {
  let cache = { iss: '', t: 0, keys: [] }, sistForsøk = 0;
  async function last(iss) {
    for (const sti of ['/.well-known/jwks.json', '/oauth/jwks']) {
      try {
        const r = await hent(iss + sti, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
        if (!r.ok) continue;
        const j = await r.json();
        if (j && Array.isArray(j.keys)) return j.keys;
      } catch (e) { /* prøv neste */ }
    }
    throw new Error('fant ikke nøklene til Skjold Cloud');
  }
  return async function nøkler(kid) {
    const iss = trim(issuer());
    const ferske = cache.iss === iss && nå() - cache.t < TIME;
    const kjent = !kid || cache.keys.some(k => k.kid === kid);
    if (ferske && (kjent || nå() - sistForsøk < 30e3)) return cache.keys;
    sistForsøk = nå();
    try { cache = { iss, t: nå(), keys: await last(iss) } } catch (e) { if (cache.iss !== iss || !cache.keys.length) throw e }
    return cache.keys;
  };
}

/**
 * Sjekker en logout_token. Gir {sub, sid, jti} eller kaster en feil.
 * Signaturen (ES256 mot JWKS), typ «logout+jwt», iss, aud, hendelsen, iat/exp, ingen nonce, og at jti ikke er brukt før.
 */
async function sjekkLogoutToken(token, { issuer, klient, nøkler, brukt = new Map(), nå = Date.now(), slingringS = 120 }) {
  const deler = String(token || '').split('.');
  if (deler.length !== 3 || deler.some(d => !/^[\w-]*$/.test(d))) throw new Error('ugyldig token');
  let hode, inn;
  try { hode = b64uJson(deler[0]); inn = b64uJson(deler[1]) } catch (e) { throw new Error('ugyldig token') }
  if (!hode || hode.alg !== 'ES256') throw new Error('feil algoritme');
  if (hode.typ !== 'logout+jwt') throw new Error('feil type');
  const keys = (await nøkler(hode.kid)).filter(k => k && k.kty === 'EC' && k.crv === 'P-256' && (!hode.kid || !k.kid || k.kid === hode.kid));
  const data = Buffer.from(deler[0] + '.' + deler[1]), sig = Buffer.from(deler[2], 'base64url');
  const gyldig = keys.some(k => {
    try { return crypto.verify('sha256', data, { key: crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: k.x, y: k.y }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, sig) }
    catch (e) { return false }
  });
  if (!gyldig) throw new Error('feil signatur');
  if (!inn || typeof inn !== 'object') throw new Error('ugyldig innhold');
  if (trim(inn.iss) !== trim(issuer)) throw new Error('feil utsteder');
  const aud = Array.isArray(inn.aud) ? inn.aud : [inn.aud];
  if (!klient || !aud.includes(klient)) throw new Error('feil mottaker');
  if (!inn.events || typeof inn.events !== 'object' || typeof inn.events[HENDELSE] !== 'object' || inn.events[HENDELSE] === null) throw new Error('mangler hendelsen');
  if ('nonce' in inn) throw new Error('nonce er ikke lov');
  if (!inn.sub && !inn.sid) throw new Error('mangler sub og sid');
  const s = Math.floor(nå / 1000);
  if (typeof inn.iat !== 'number' || inn.iat > s + slingringS) throw new Error('ugyldig iat');
  if (typeof inn.exp === 'number' ? inn.exp + slingringS < s : inn.iat + 600 < s) throw new Error('tokenet er utløpt');
  if (inn.jti) {
    for (const [j, t] of brukt) if (t < nå) brukt.delete(j);
    if (brukt.has(inn.jti)) throw new Error('tokenet er brukt før');
    brukt.set(inn.jti, nå + 15 * MIN);
  }
  return { sub: inn.sub ? String(inn.sub) : '', sid: inn.sid ? String(inn.sid) : '', jti: inn.jti || '' };
}

/**
 * Rutene for felles utlogging. avslutt({sub, sid}) sletter øktene: med sid bare de med samme sid, ellers alle for sub.
 * Gir antallet. handle(req, res, url) gir true når ruten er tatt hånd om.
 *   POST /api/auth/skjold/backchannel-logout   logout_token=<JWT> (fra Skjold Cloud)
 *   GET  /api/auth/skjold/frontchannel-logout  ?iss=<Cloud>&sid=<sid> (usynlig ramme på utloggingssiden i Cloud)
 */
function lagUtlogging({ issuer, klient, avslutt, log = () => {}, hent = fetch, nøkler, nå = Date.now }) {
  const brukt = new Map();
  const n = nøkler || lagNøkler({ issuer, hent });
  const svar = (res, kode, o) => { res.writeHead(kode, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)) };
  const les = req => new Promise((ok, nei) => {
    const c = []; let len = 0;
    req.on('data', d => { len += d.length; if (len > 16384) { nei(new Error('for stor')); req.destroy() } else c.push(d) });
    req.on('end', () => ok(Buffer.concat(c).toString('utf8')));
    req.on('error', nei);
  });
  async function handle(req, res, url) {
    const p = url.pathname;
    if (p === BACK) {
      if (req.method !== 'POST') return svar(res, 405, { error: 'invalid_request' }), true;
      if (!issuer() || !klient()) return svar(res, 400, { error: 'invalid_request', error_description: 'ikke koblet til Skjold Cloud' }), true;
      try {
        const raw = await les(req);
        const tok = new URLSearchParams(raw).get('logout_token');
        if (!tok) throw new Error('mangler logout_token');
        const t = await sjekkLogoutToken(tok, { issuer: issuer(), klient: klient(), nøkler: n, brukt, nå: nå() });
        const antall = await avslutt({ sub: t.sub, sid: t.sid });
        log('Felles utlogging fra Skjold Cloud: ' + (antall || 0) + ' ' + (antall === 1 ? 'økt' : 'økter') + ' avsluttet.');
        return svar(res, 200, { ok: true }), true;
      } catch (e) {
        log('Avviste utlogging fra Skjold Cloud: ' + e.message);
        return svar(res, 400, { error: 'invalid_request', error_description: e.message }), true;
      }
    }
    if (p === FRONT && (req.method === 'GET' || req.method === 'HEAD')) {
      const iss = url.searchParams.get('iss') || '', sid = url.searchParams.get('sid') || '';
      if (sid && issuer() && trim(iss) === trim(issuer())) {
        try { const antall = await avslutt({ sid }); if (antall) log('Felles utlogging (front-channel): ' + antall + ' ' + (antall === 1 ? 'økt' : 'økter') + ' avsluttet.') }
        catch (e) { log('Utlogging feilet: ' + e.message) }
      }
      let opphav = "'none'"; try { opphav = new URL(issuer()).origin } catch (e) { /* ikke koblet */ }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; frame-ancestors " + opphav });
      return res.end('<!doctype html><meta charset="utf-8"><title>Logget ut</title>'), true;
    }
    return false;
  }
  return { handle };
}

// Adressen er på hjemmenettet (http godtas der).
function lokalAdresse(u) {
  let h = ''; try { h = new URL(u).hostname.replace(/^\[|\]$/g, '') } catch (e) { return false }
  return h === 'localhost' || h === '::1' || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h);
}
/**
 * oidc-feltet i hjerteslaget. offentlig: Skjold-adressen (https); lokal: adressen på hjemmenettet.
 * Back-channel bare via Skjold-adressen (Cloud når ikke hjemmenettet). Gir undefined når ingen adresse passer.
 */
function oidcFelt({ offentlig = '', lokal = '' } = {}) {
  const off = /^https:\/\//i.test(offentlig || '') ? trim(offentlig) : '';
  const base = off || (/^https?:\/\//i.test(lokal || '') && (/^https:/i.test(lokal) || lokalAdresse(lokal)) ? trim(lokal) : '');
  if (!base) return undefined;
  return { backchannel_logout_uri: off ? off + BACK : '', frontchannel_logout_uri: base + FRONT,
    post_logout_redirect_uris: [base + '/'], initiate_login_uri: base + START };
}

/**
 * Innlogging startet fra Skjold Cloud («Åpne» i Mine tjenester): ?iss=<Cloud>&target_link_uri=<adressen>.
 * Gir {stille, til}: stille = prøv prompt=none først; til = stien å gå til etterpå (bare stien, aldri en annen vert).
 */
function tredjepartStart(url, issuer) {
  const iss = url.searchParams.get('iss');
  if (!iss) return { stille: url.searchParams.get('prompt') === 'none', til: null };
  if (!issuer || trim(iss) !== trim(issuer)) return { stille: false, til: null };
  let til = null;
  const t = url.searchParams.get('target_link_uri');
  if (t) { try { const u = new URL(t, 'http://x'); til = u.pathname + u.search } catch (e) { /* ugyldig */ } }
  return { stille: true, til };
}

/** Innholdet i id_token fra token-svaret (hentet rett fra Skjold Cloud over TLS). Bare sid og de faste feltene. */
function idTokenInnhold(idToken) {
  try { const x = b64uJson(String(idToken || '').split('.')[1]); return x && typeof x === 'object' ? x : {} } catch (e) { return {} }
}
/** Familiefeltene fra Skjold Cloud (OIDC-claims): {rolle, barn, grenser, tilgang, tjenester}. */
function skjoldClaims(u = {}) {
  const g = u.skjold_grenser && typeof u.skjold_grenser === 'object' ? u.skjold_grenser : null;
  return { rolle: u.skjold_rolle === 'barn' || u.barn === true ? 'barn' : String(u.skjold_rolle || 'voksen'), barn: u.barn === true || u.skjold_rolle === 'barn',
    grenser: g && Number.isFinite(+g.alder) ? { alder: +g.alder } : null, tilgang: u.skjold_tilgang || null,
    tjenester: Array.isArray(u.skjold_tjenester) ? u.skjold_tjenester.slice(0, 30).map(String) : [] };
}

module.exports = { diskHelse, fulleDisker, lagKommandoer, lagVarsler, lagNøkler, sjekkLogoutToken, lagUtlogging, oidcFelt, lokalAdresse,
  tredjepartStart, idTokenInnhold, skjoldClaims, STILLE_FEIL, START, BACK, FRONT, HENDELSE };
