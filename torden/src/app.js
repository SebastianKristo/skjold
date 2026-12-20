// Skjold Torden · serveren: innlogging og brukere (som i Skjold Glimt), steder, været og innstillinger.
// Bare Node 22 (node:http, node:sqlite, fetch). Ingen avhengigheter.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { åpne } = require('./db');
const { lagHenter, KildeFeil, rund4 } = require('./hent');
const { lagKilder, KREDITERING } = require('./kilder');
const { lagSteder, rensSted, stedId } = require('./steder');
const { lagBad } = require('./bad');
const { lagVær } = require('./vaer');
const { lagFalskFetch } = require('./falsk');
const { lagKiSammendrag } = require('./ki-sammendrag');
const { lagVaerappen, kjentSted } = require('./vaerappen');

const ØKT = 'torden_okt';
const ØKT_MS = 60 * 864e5;
const MAKS_JSON = 64 << 10;
const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.jpg': 'image/jpeg', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };
const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

class HttpFeil extends Error { constructor(status, melding, ekstra = {}) { super(melding); this.status = status; Object.assign(this, ekstra) } }

// ── passord (scrypt) ─────────────────────────────────────────────────────────
const lagHash = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(String(pw), salt, 64, { N: 16384 }).toString('hex') });
const passordOk = (pw, rå) => {
  if (!rå || !rå.pw_hash || !rå.pw_salt) return false;
  const h = Buffer.from(lagHash(pw, rå.pw_salt).hash, 'hex'), f = Buffer.from(rå.pw_hash, 'hex');
  return h.length === f.length && crypto.timingSafeEqual(h, f);
};

function lesCookies(req) {
  const ut = {};
  for (const del of String(req.headers.cookie || '').split(';')) {
    const i = del.indexOf('=');
    if (i > 0) { try { ut[del.slice(0, i).trim()] = decodeURIComponent(del.slice(i + 1).trim()) } catch (e) { /* ugyldig */ } }
  }
  return ut;
}
function lesJson(req, maks = MAKS_JSON) {
  return new Promise((ok, nei) => {
    const biter = []; let n = 0, forStor = false;
    req.on('data', b => { n += b.length; if (n > maks) { forStor = true; return } biter.push(b) });
    req.on('end', () => {
      if (forStor) return nei(new HttpFeil(413, 'For stor forespørsel.'));
      const b = Buffer.concat(biter);
      if (!b.length) return ok({});
      try { const j = JSON.parse(b.toString('utf8')); ok(j && typeof j === 'object' ? j : {}) } catch (e) { nei(new HttpFeil(400, 'Ugyldig JSON.')) }
    });
    req.on('error', nei);
  });
}
const send = (res, status, data, hoder = {}) => {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...hoder });
  res.end(JSON.stringify(data));
};

/** Koordinatene fra adressen, med høyst fire desimaler. */
function koordinater(url) {
  const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new HttpFeil(400, 'Ugyldige koordinater.');
  return { lat: rund4(lat), lon: rund4(lon) };
}
const gyldigTz = tz => { if (!tz || !/^[A-Za-z_]+(\/[A-Za-z_+-]+)*$/.test(tz)) return false; try { new Intl.DateTimeFormat('nb', { timeZone: tz }); return true } catch (e) { return false } };

/** Den falske kartflisen (TORDEN_DATA=falsk): et rolig rutenett, så kartet virker uten nett. */
function falskFlis(z, x, y) {
  const f = (x * 7 + y * 13 + z) % 5;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect width="256" height="256" fill="${['#c9d3c4', '#ccd6c8', '#c6d0c1', '#d0d8cb', '#c4cfbf'][f]}"/>` +
    `<path d="M0 64H256M0 128H256M0 192H256M64 0V256M128 0V256M192 0V256" stroke="#b3bfae" stroke-width="1"/>` +
    (f === 2 ? '<path d="M0 170 C60 150 120 210 256 180 V256 H0Z" fill="#a9c3d6"/>' : '') + '</svg>';
}

function lagApp({ dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data'), env = process.env, fetch: hent = null, log = m => console.log('[Torden] ' + m),
  versjon = '', cloud = null, appvelger = null, hendelse = () => {}, nå = Date.now } = {}) {
  let skjoldLogin = null, utlogging = null;
  const meldHendelse = (type, data) => { try { hendelse(type, data) } catch (e) { /* varsler skal aldri stoppe en forespørsel */ } };
  const store = åpne(dataDir);
  const falsk = String(env.TORDEN_DATA || '').toLowerCase() === 'falsk';
  const henter = lagHenter({ store, fetch: hent || (falsk ? lagFalskFetch({ nå }) : fetch), nå, log,
    ua: String(env.TORDEN_USER_AGENT || '').trim() || undefined });
  const kilder = lagKilder({ henter, env, log });
  const steder = lagSteder({ henter, nå });
  const bad = lagBad({ henter, nå, log });
  const vær = lagVær({ kilder, nå, log });
  const ki = lagKiSammendrag({ env, nå, fetch: hent || fetch });
  const feilForsøk = new Map();
  const kartFliser = () => String(env.TORDEN_KARTFLISER || '').trim() || (falsk ? '/falsk-flis/{z}/{x}/{y}.svg' : OSM);

  // ── økter ──────────────────────────────────────────────────────────────────
  const erTunnel = req => !!(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
  const erHttps = req => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || !!(req.socket && req.socket.encrypted) || erTunnel(req);
  function startØkt(res, brukerId, via, sikker, skjoldSid = '') {
    const tok = store.okter.lag(brukerId, via, ØKT_MS, skjoldSid);
    res.setHeader('Set-Cookie', `${ØKT}=${tok}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ØKT_MS / 1000}${sikker ? '; Secure' : ''}`);
  }
  function hvem(req) {
    const ø = store.okter.finn(lesCookies(req)[ØKT]);
    if (!ø) return null;
    const b = store.brukere.hent(ø.brukerId);
    return b ? { ...b, via: ø.via } : null;
  }
  const ip = req => String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '');
  let alleFeil = { n: 0, at: 0 };
  function sjekkForsøk(req) {
    const x = feilForsøk.get(ip(req));
    if (x && x.n >= 10 && Date.now() - x.at < 10 * 60e3) throw new HttpFeil(429, 'For mange forsøk. Vent ti minutter og prøv igjen.');
    if (alleFeil.n >= 50 && Date.now() - alleFeil.at < 10 * 60e3) throw new HttpFeil(429, 'For mange feil forsøk akkurat nå. Vent ti minutter og prøv igjen.');
  }
  function feiletForsøk(req) {
    const k = ip(req), x = feilForsøk.get(k);
    const ny = x && Date.now() - x.at < 10 * 60e3 ? { n: x.n + 1, at: x.at } : { n: 1, at: Date.now() };
    feilForsøk.set(k, ny);
    alleFeil = Date.now() - alleFeil.at < 10 * 60e3 ? { n: alleFeil.n + 1, at: alleFeil.at } : { n: 1, at: Date.now() };
    if (ny.n === 10) meldHendelse('innlogging-sperret', { ip: k, tunnel: erTunnel(req) });
  }
  // Enkel teller per adresse (og samlet) for rutene uten innlogging: { navn → Map(ip → {n, at}) }.
  const tellere = new Map();
  function begrens(req, navn, maks, samletMaks, vinduMs = 10 * 60e3) {
    if (!tellere.has(navn)) tellere.set(navn, { perIp: new Map(), alle: { n: 0, at: 0 } });
    const t = tellere.get(navn), k = ip(req), tid = Date.now();
    const x = t.perIp.get(k), ny = x && tid - x.at < vinduMs ? { n: x.n + 1, at: x.at } : { n: 1, at: tid };
    t.alle = tid - t.alle.at < vinduMs ? { n: t.alle.n + 1, at: t.alle.at } : { n: 1, at: tid };
    t.perIp.set(k, ny);
    if (t.perIp.size > 1000) for (const [a, y] of t.perIp) if (tid - y.at > vinduMs) t.perIp.delete(a);
    if (ny.n > maks || t.alle.n > samletMaks) throw new HttpFeil(429, 'For mange forsøk. Vent ti minutter og prøv igjen.');
  }
  const offentligBruker = b => b && ({ id: b.id, brukernavn: b.brukernavn, navn: b.navn, rolle: b.rolle, epost: b.epost, bilde: b.bilde,
    skjold: b.skjold, harPassord: b.harPassord, valg: b.valg, via: b.via });
  function sjekkBrukernavn(v) {
    const n = String(v || '').trim();
    if (!/^[\p{L}\p{N}._-]{2,40}$/u.test(n)) throw new HttpFeil(400, 'Brukernavnet må være 2–40 tegn: bokstaver, tall, punktum, bindestrek eller understrek.');
    return n;
  }
  function sjekkPassord(v) {
    const p = String(v || '');
    if (p.length < 8) throw new HttpFeil(400, 'Passordet må ha minst 8 tegn.');
    if (p.length > 200) throw new HttpFeil(400, 'Passordet er for langt.');
    return p;
  }
  function rensValg(v) {
    const ut = {};
    if (v.tema !== undefined) ut.tema = ['auto', 'mork', 'lys'].includes(v.tema) ? v.tema : 'auto';
    if (v.varselvisning !== undefined) ut.varselvisning = v.varselvisning === 'graf' ? 'graf' : 'tabell';
    if (v.sisteSted !== undefined) ut.sisteSted = v.sisteSted ? rensSted(v.sisteSted) : null;
    return ut;
  }

  // «Sett opp med Skjold» er åpent uten innlogging bare før første bruker finnes og før serveren er koblet.
  const oppsettMedSkjoldÅpent = req => !!cloud && store.brukere.antall() === 0 && !cloud.connected() && !erTunnel(req);
  /** Det oppsettet trenger, og ikke mer: tilstanden, koden og lenken til godkjenningen. */
  function oppsettKode() {
    if (cloud.connected()) return { tilstand: 'koblet', klar: !!(skjoldLogin && skjoldLogin.klar()) };
    const c = cloud.status().code;
    if (!c) return { tilstand: 'ingen' };
    const tilstand = c.state === 'pending' && c.expires_at && Date.now() > c.expires_at ? 'expired' : c.state;
    const vent = tilstand === 'pending';
    return { tilstand, kode: vent ? c.user_code : '', lenke: vent ? c.verification_uri : '',
      lenkeMedKode: vent ? (c.verification_uri_complete || (c.verification_uri && c.user_code ? c.verification_uri + '?kode=' + encodeURIComponent(c.user_code) : '')) : '',
      utloper: vent ? c.expires_at : 0, feil: c.error || '' };
  }

  // ── steder: tidssone og høyde fylles inn før de lagres ──────────────────────
  async function fullstendig(s) {
    const r = rensSted(s);
    if (!r) throw new HttpFeil(400, 'Ugyldig sted.');
    if (!r.tz) r.tz = await kilder.tidssone(r.lat, r.lon);
    if (r.hoyde === null && (r.land === 'NO' || r.tz === 'Europe/Oslo')) r.hoyde = await steder.høyde(r.lat, r.lon);
    return r;
  }
  const vaerapp = lagVaerappen({ henter, store, steder, fullstendig, HttpFeil, nå, log });
  const tzFra = async (url, k) => { const tz = url.searchParams.get('tz'); return gyldigTz(tz) ? tz : kilder.tidssone(k.lat, k.lon) };

  function kildeStatus() {
    return [
      { id: 'met', navn: 'MET Norway', aktiv: true, om: 'Varselet, nedbør nå, farevarsler, sola, UV og luftkvalitet', ...KREDITERING.met },
      { id: 'openmeteo', navn: 'Open-Meteo', aktiv: true, om: 'ECMWF, DWD ICON og NOAA GFS til sammenligningen, og dag 11–21', ...KREDITERING.openmeteo },
      { id: 'frost', navn: 'Frost (observasjoner)', aktiv: kilder.frostAktiv(), krever: kilder.frostAktiv() ? '' : 'Sett FROST_CLIENT_ID (gratis på frost.met.no)', ...KREDITERING.frost },
      { id: 'noaa', navn: 'NOAA SWPC', aktiv: true, om: 'Kp-varselet til nordlys', ...KREDITERING.noaa },
      { id: 'kartverket', navn: 'Kartverket', aktiv: true, om: 'Stedsnavn og høyde i Norge', ...KREDITERING.kartverket },
      { id: 'nominatim', navn: 'Nominatim (OpenStreetMap)', aktiv: true, om: 'Søk i utlandet, bare når du ber om det', ...KREDITERING.osm },
      { id: 'storm', navn: 'Storm (StormGeo)', aktiv: kilder.storm.aktiv(), krever: kilder.storm.aktiv() ? '' : kilder.storm.krever, om: 'Til sammenligningen' },
    ];
  }

  // ── statiske filer ─────────────────────────────────────────────────────────
  const kartVert = () => { try { const u = kartFliser(); return u.startsWith('/') ? '' : ' ' + new URL(u.replace(/\{[a-z]\}/g, '0')).origin } catch (e) { return '' } };
  const sikkerhet = () => ({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob:${kartVert()}; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` });
  function statisk(req, res, p) {
    let rel;
    try { rel = decodeURIComponent(p) } catch (e) { return send(res, 400, { feil: 'Ugyldig adresse' }) }
    if (rel === '/' || !path.extname(rel)) rel = '/index.html';
    const fil = path.join(PUBLIC, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
    if (!fil.startsWith(PUBLIC + path.sep)) return send(res, 404, { feil: 'Fant ikke' });
    fs.stat(fil, (e, st) => {
      if (e || !st.isFile()) return send(res, 404, { feil: 'Fant ikke' });
      const ext = path.extname(fil).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size,
        'Cache-Control': /^\/(fonts|pwa)\//.test(rel) ? 'public, max-age=604800' : 'no-cache', ...sikkerhet() });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(fil).pipe(res);
    });
  }

  // ── rutene ─────────────────────────────────────────────────────────────────
  async function api(req, res, url) {
    const p = url.pathname, m = req.method;
    if (p === '/api/health' || p === '/api/helse') return send(res, 200, { ok: true, app: 'torden', version: versjon });
    if (m !== 'GET' && m !== 'HEAD') {
      if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) throw new HttpFeil(415, 'Forventet JSON.');
      const origin = req.headers.origin;
      if (origin) { let h = ''; try { h = new URL(origin).host } catch (e) { /* ugyldig */ } if (h !== req.headers.host) throw new HttpFeil(403, 'Feil opprinnelse.') }
    }

    if (p === '/api/oppstart' && m === 'GET') {
      const oppsett = store.brukere.antall() === 0;
      // skjoldOppsett: serveren er ny og ikke koblet, så «Sett opp med Skjold» kan koble den til med kode (/api/oppsett/skjold).
      return send(res, 200, { oppsett, skjold: !!(skjoldLogin && skjoldLogin.klar()), skjoldOppsett: oppsettMedSkjoldÅpent(req), skjoldApp: !!(skjoldLogin && skjoldLogin.klar()), versjon, bruker: offentligBruker(hvem(req)), kiSammendrag: ki.aktiv && !falsk,
        kart: { fliser: kartFliser(), kreditering: KREDITERING.osm }, falsk, kreditering: KREDITERING });
    }
    if (p === '/api/auth/skjold/app-token' && m === 'POST') {
      begrens(req, 'skjold-app-token', 30, 500);
      const f = skjoldLogin?.byttAppKode(await lesJson(req, 4096));
      if (!f) return send(res, 400, { feil: 'Innloggingen gikk ut eller svaret passet ikke. Prøv igjen.' });
      startØkt(res, f.brukerId, 'skjold', erHttps(req), f.sid);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/oppsett' && m === 'POST') {
      const k = await lesJson(req);
      if (store.brukere.antall() > 0) throw new HttpFeil(409, 'Oppsettet er allerede gjort.');
      if (erTunnel(req)) throw new HttpFeil(403, 'Over Skjold-adressen gjøres oppsettet med «Logg inn med Skjold».');
      const brukernavn = sjekkBrukernavn(k.brukernavn), h = lagHash(sjekkPassord(k.passord));
      const b = store.brukere.lag({ brukernavn, navn: String(k.navn || brukernavn).slice(0, 80), hash: h.hash, salt: h.salt, rolle: 'admin' });
      startØkt(res, b.id, 'passord', erHttps(req));
      log('Oppsett ferdig: administrator ' + brukernavn);
      return send(res, 200, { bruker: offentligBruker(store.brukere.hent(b.id)) });
    }
    // ── «Sett opp med Skjold»: kobling med kode før første bruker finnes ──────
    // Åpent uten innlogging bare så lenge serveren ikke har noen brukere og ikke er koblet til Skjold Cloud, og aldri
    // over Skjold-adressen. Svarene har bare koden eieren skal godkjenne og lenken dit, aldri device_code eller nøkler.
    // Når Skjold Cloud har godkjent, logger eieren inn med Skjold, og den første som gjør det blir administrator.
    if (p === '/api/oppsett/skjold') {
      if (!cloud) throw new HttpFeil(503, 'Skjold Cloud er ikke tilgjengelig i denne installasjonen.');
      if (store.brukere.antall() > 0) throw new HttpFeil(409, 'Oppsettet er allerede gjort. Logg inn.');
      if (erTunnel(req)) throw new HttpFeil(403, 'Oppsettet gjøres fra hjemmenettet.');
      if (m === 'GET') {
        begrens(req, 'oppsett-sjekk', 600, 3000);
        return send(res, 200, oppsettKode());
      }
      if (m === 'POST') {
        await lesJson(req);
        if (cloud.connected()) throw new HttpFeil(409, 'Serveren er allerede koblet til Skjold Cloud. Logg inn med Skjold.');
        const c = cloud.status().code;
        if (c && c.state === 'pending' && c.expires_at > Date.now() + 30e3) return send(res, 200, oppsettKode());
        begrens(req, 'oppsett-kode', 5, 20);
        try { await cloud.startCode() } catch (e) { throw new HttpFeil(502, e.message) }
        log('«Sett opp med Skjold»: venter på at koden blir godkjent i Skjold Cloud.');
        return send(res, 200, oppsettKode());
      }
      if (m === 'DELETE') {
        if (cloud.connected()) throw new HttpFeil(409, 'Serveren er allerede koblet til Skjold Cloud.');
        cloud.cancelCode();
        return send(res, 200, oppsettKode());
      }
    }
    if (p === '/api/logg-inn' && m === 'POST') {
      sjekkForsøk(req);
      const k = await lesJson(req);
      const rå = store.brukere.medNavn(String(k.brukernavn || '').trim());
      if (!rå || !passordOk(k.passord, rå)) { feiletForsøk(req); throw new HttpFeil(401, 'Feil brukernavn eller passord.') }
      feilForsøk.delete(ip(req));
      startØkt(res, rå.id, 'passord', erHttps(req));
      return send(res, 200, { bruker: offentligBruker(store.brukere.hent(rå.id)) });
    }
    if (p === '/api/logg-ut' && m === 'POST') {
      const tok = lesCookies(req)[ØKT];
      if (tok) store.okter.slett(tok);
      res.setHeader('Set-Cookie', `${ØKT}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
      return send(res, 200, { ok: true });
    }

    const b = hvem(req);
    if (!b) throw new HttpFeil(401, 'Logg inn først.');
    const admin = () => { if (b.rolle !== 'admin') throw new HttpFeil(403, 'Bare for administratorer.') };
    let x;

    // meg
    if (p === '/api/meg' && m === 'GET') return send(res, 200, { bruker: offentligBruker(b) });
    if (p === '/api/meg' && m === 'PATCH') {
      const k = await lesJson(req), f = {};
      if (k.navn !== undefined) f.navn = String(k.navn).trim().slice(0, 80) || b.brukernavn;
      if (k.valg !== undefined) f.valg = { ...b.valg, ...rensValg(k.valg || {}) };
      return send(res, 200, { bruker: offentligBruker({ ...store.brukere.endre(b.id, f), via: b.via }) });
    }
    if (p === '/api/meg/passord' && m === 'POST') {
      const k = await lesJson(req), rå = store.brukere.rå(b.id);
      if (rå.pw_hash && !passordOk(k.gammelt, rå)) throw new HttpFeil(400, 'Det gamle passordet er feil.');
      const h = lagHash(sjekkPassord(k.nytt));
      store.brukere.endre(b.id, { hash: h.hash, salt: h.salt });
      return send(res, 200, { ok: true });
    }

    // steder
    if (p === '/api/steder/sok' && m === 'GET') {
      const q = url.searchParams.get('q') || '';
      const verden = url.searchParams.get('verden') === '1';
      return send(res, 200, { steder: verden ? await steder.søkVerden(q) : await steder.søk(q), kilde: verden ? 'nominatim' : 'kartverket' });
    }
    if (p === '/api/steder/punkt' && m === 'GET') {
      const k = koordinater(url);
      const s = await steder.nærmeste(k.lat, k.lon);
      if (url.searchParams.get('minPosisjon') === '1' && s.kilde === 'punkt') {
        s.navn = kjentSted(k.lat, k.lon) ?? 'Min posisjon';
      }
      return send(res, 200, { sted: await fullstendig(s) });
    }
    if (p === '/api/steder/info' && m === 'GET') {
      // Stedsarket: høyden (Kartverket i Norge, ellers fra MET-svaret) og tidssonen.
      const k = koordinater(url);
      const tz = await tzFra(url, k);
      let hoyde = tz === 'Europe/Oslo' ? await steder.høyde(k.lat, k.lon) : null;
      if (hoyde === null) { try { hoyde = (await kilder.varsel(k.lat, k.lon)).høyde } catch (e) { /* ingen høyde */ } }
      return send(res, 200, { id: stedId(k.lat, k.lon), lat: k.lat, lon: k.lon, tz, hoyde, hoydeKilde: tz === 'Europe/Oslo' && hoyde !== null ? 'Kartverket' : 'MET Norway' });
    }
    if (p === '/api/steder/mine' && m === 'GET') return send(res, 200, { steder: store.steder.alle(b.id) });
    if (p === '/api/steder/mine' && m === 'POST') return send(res, 201, { sted: store.steder.lagre(b.id, await fullstendig(await lesJson(req))) });
    if (p === '/api/steder/mine/rekkefolge' && m === 'PUT') {
      const k = await lesJson(req);
      store.steder.sorter(b.id, (Array.isArray(k.ider) ? k.ider : []).map(String).slice(0, 200));
      return send(res, 200, { steder: store.steder.alle(b.id) });
    }
    if (p === '/api/steder/mine/oversikt' && m === 'GET') {
      const liste = store.steder.alle(b.id).slice(0, 30);
      const ut = await Promise.all(liste.map(async s => { try { return { sted: s, ...(await vær.treDager(s)) } } catch (e) { return { sted: s, feil: e.message, dager: [] } } }));
      return send(res, 200, { steder: ut });
    }
    if ((x = /^\/api\/steder\/mine\/([-\d.,]+)$/.exec(p))) {
      const id = x[1];
      if (m === 'PATCH') {
        const k = await lesJson(req);
        const s = store.steder.endre(b.id, id, { egetNavn: k.egetNavn });
        if (!s) throw new HttpFeil(404, 'Stedet er ikke i Mine steder.');
        return send(res, 200, { sted: s });
      }
      if (m === 'DELETE') { if (!store.steder.slett(b.id, id)) throw new HttpFeil(404, 'Stedet er ikke i Mine steder.'); return send(res, 200, { ok: true }) }
    }
    if (p === '/api/steder/nylige' && m === 'GET') return send(res, 200, { steder: store.nylige.alle(b.id) });
    if (p === '/api/steder/nylige' && m === 'POST') {
      const s = rensSted(await lesJson(req));
      if (!s) throw new HttpFeil(400, 'Ugyldig sted.');
      store.nylige.legg(b.id, s);
      store.brukere.endre(b.id, { valg: { ...b.valg, sisteSted: s } });
      return send(res, 200, { ok: true });
    }
    if (p === '/api/steder/nylige' && m === 'DELETE') { store.nylige.tøm(b.id); return send(res, 200, { ok: true }) }

    // været
    if (p === '/api/ki-sammendrag' && m === 'GET') {
      if (!ki.aktiv || falsk) throw new HttpFeil(503, 'KI-sammendrag er ikke satt opp.');
      begrens(req, 'ki-sammendrag', 12, 60);
      if (!url.searchParams.has('lat') || !url.searchParams.has('lon')) throw new HttpFeil(400, 'Mangler koordinater.');
      const k = koordinater(url);
      const tz = await tzFra(url, k);
      const prognose = await vær.oversikt(k.lat, k.lon, tz);
      try { return send(res, 200, await ki.lag(prognose)) }
      catch (_) { throw new HttpFeil(503, 'KI-sammendrag er midlertidig utilgjengelig.') }
    }
    if (p === '/api/pollen' && m === 'GET') {
      if (!url.searchParams.has('lat') || !url.searchParams.has('lon')) throw new HttpFeil(400, 'Mangler koordinater.');
      const k = koordinater(url);
      if (falsk) return send(res, 200, { pollen: null, kreditering: ['openmeteo'] });
      try { return send(res, 200, await kilder.pollen(k.lat, k.lon)) }
      catch (_) { throw new HttpFeil(502, 'Pollenprognosen er ikke tilgjengelig.') }
    }
    if (p === '/api/vaer' && m === 'GET') { const k = koordinater(url); return send(res, 200, await vær.oversikt(k.lat, k.lon, await tzFra(url, k))) }
    if (p === '/api/farevarsler' && m === 'GET') { const k = koordinater(url); return send(res, 200, { ...await vær.farevarsler(k.lat, k.lon), kreditering: ['met'] }) }
    if (p === '/api/bad' && m === 'GET') { const k = koordinater(url); return send(res, 200, await bad.vann(k.lat, k.lon)) }
    if (p === '/api/nedbor' && m === 'GET') { const k = koordinater(url); return send(res, 200, { nedbor: await vær.nedbør(k.lat, k.lon) }) }
    if (p === '/api/langtid' && m === 'GET') { const k = koordinater(url); return send(res, 200, await vær.langtid(k.lat, k.lon, await tzFra(url, k))) }
    if (p === '/api/forhold' && m === 'GET') { const k = koordinater(url); return send(res, 200, await vær.forhold(k.lat, k.lon, await tzFra(url, k))) }
    if (p === '/api/vaerside' && m === 'GET') { const k = koordinater(url); return send(res, 200, await vær.værside(k.lat, k.lon, await tzFra(url, k))) }
    if (p === '/api/sammenligning/uke' && m === 'GET') { const k = koordinater(url); return send(res, 200, await vær.ukeSammenligning(k.lat, k.lon, await tzFra(url, k))) }
    if (p === '/api/sammenligning' && m === 'GET') { const k = koordinater(url); return send(res, 200, await vær.sammenligning(k.lat, k.lon, await tzFra(url, k))) }
    if (p === '/api/kart' && m === 'GET') {
      const g = n => Number(url.searchParams.get(n));
      const boks = { nord: g('nord'), sør: g('sor'), øst: g('ost'), vest: g('vest') };
      if (Object.values(boks).some(v => !Number.isFinite(v)) || boks.nord <= boks.sør || boks.øst <= boks.vest || boks.nord - boks.sør > 30 || boks.øst - boks.vest > 60) throw new HttpFeil(400, 'Ugyldig kartutsnitt.');
      boks.timer = Number(url.searchParams.get('timer')) || 0;
      return send(res, 200, { punkter: await vær.kart(boks), kreditering: ['openmeteo', 'osm'] });
    }
    if (p === '/api/kilder' && m === 'GET') return send(res, 200, { kilder: kildeStatus(), falsk });

    // værappen i Apple-appen (samme værside og JSON som Skjoldlab, src/vaerappen.js)
    if (p.startsWith('/api/weather/') || p === '/api/me/layout') {
      const r = await vaerapp.rute(m, p, url, b.id, () => lesJson(req));
      if (r) return send(res, r.status || 200, r.data);
    }

    // appvelgeren
    if (p === '/api/apps' && m === 'GET') return send(res, 200, appvelger ? await appvelger.liste() : { cloud_url: null, apps: [] });

    // ── administrasjon ─────────────────────────────────────────────────────
    if (p === '/api/admin/status' && m === 'GET') {
      admin();
      const c = store.cache.antall();
      return send(res, 200, { kilder: kildeStatus(), cache: { adresser: c.n, byte: c.b }, kall: henter.antallKall(), userAgent: henter.ua, falsk, versjon, cloud: !!cloud });
    }
    if (p === '/api/admin/cache' && m === 'DELETE') { admin(); return send(res, 200, { slettet: store.cache.tøm() }) }
    if (p === '/api/admin/brukere' && m === 'GET') { admin(); return send(res, 200, { brukere: store.brukere.alle().map(offentligBruker) }) }
    if (p === '/api/admin/brukere' && m === 'POST') {
      admin();
      const k = await lesJson(req);
      const brukernavn = sjekkBrukernavn(k.brukernavn);
      if (store.brukere.medNavn(brukernavn)) throw new HttpFeil(409, 'Brukernavnet er tatt.');
      const h = lagHash(sjekkPassord(k.passord));
      return send(res, 201, { bruker: offentligBruker(store.brukere.lag({ brukernavn, navn: String(k.navn || brukernavn).slice(0, 80), hash: h.hash, salt: h.salt, rolle: k.rolle === 'admin' ? 'admin' : 'bruker' })) });
    }
    if ((x = /^\/api\/admin\/brukere\/([\w-]+)$/.exec(p))) {
      admin();
      const mål = store.brukere.hent(x[1]);
      if (!mål) throw new HttpFeil(404, 'Fant ikke brukeren.');
      if (m === 'PATCH') {
        const k = await lesJson(req), f = {};
        if (k.rolle !== undefined) {
          const r = k.rolle === 'admin' ? 'admin' : 'bruker';
          if (r !== 'admin' && mål.rolle === 'admin' && store.brukere.admins() <= 1) throw new HttpFeil(409, 'Det må finnes minst én administrator.');
          f.rolle = r;
        }
        if (k.passord) { const h = lagHash(sjekkPassord(k.passord)); f.hash = h.hash; f.salt = h.salt; store.okter.slettFor(mål.id) }
        return send(res, 200, { bruker: offentligBruker(store.brukere.endre(mål.id, f)) });
      }
      if (m === 'DELETE') {
        if (mål.id === b.id) throw new HttpFeil(409, 'Du kan ikke slette deg selv.');
        if (mål.rolle === 'admin' && store.brukere.admins() <= 1) throw new HttpFeil(409, 'Det må finnes minst én administrator.');
        store.brukere.slett(mål.id);
        return send(res, 200, { ok: true });
      }
    }
    // Skjold Cloud (bare admin)
    if (p === '/api/cloud' || p.startsWith('/api/cloud/')) {
      admin();
      if (!cloud) throw new HttpFeil(503, 'Skjold Cloud er ikke tilgjengelig i denne installasjonen.');
      if (p === '/api/cloud' && m === 'GET') return send(res, 200, cloud.status());
      if (p === '/api/cloud/nokkel' && m === 'PUT') { const r = await cloud.setKey((await lesJson(req)).nokkel); if (r.error) throw new HttpFeil(r.status || 400, r.error); return send(res, 200, r.status) }
      if (p === '/api/cloud/koble-til' && m === 'POST') return send(res, 200, await cloud.connect());
      if (p === '/api/cloud/kode' && m === 'POST') return send(res, 200, await cloud.startCode());
      if (p === '/api/cloud/kode/sjekk' && m === 'POST') return send(res, 200, await cloud.pollCode());
      if (p === '/api/cloud/kode' && m === 'DELETE') return send(res, 200, cloud.cancelCode());
      if (p === '/api/cloud' && m === 'DELETE') {
        if (!store.brukere.rå(b.id).pw_hash) throw new HttpFeil(409, 'Sett et passord først. Ellers kommer du ikke inn igjen etter at Skjold Cloud er koblet fra.');
        return send(res, 200, await cloud.disconnect());
      }
    }
    throw new HttpFeil(404, 'Ukjent adresse.');
  }

  async function håndter(req, res) {
    let url;
    try { url = new URL(req.url, 'http://x') } catch (e) { return send(res, 400, { feil: 'Ugyldig adresse' }) }
    const p = url.pathname;
    try {
      if (utlogging && p.startsWith('/api/auth/skjold/') && await utlogging.handle(req, res, url)) return;
      if (skjoldLogin && p.startsWith('/api/auth/skjold/') && await skjoldLogin.håndter(req, res, url)) return;
      if (p.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { feil: 'Ikke tillatt' });
      const f = falsk && /^\/falsk-flis\/(\d+)\/(\d+)\/(\d+)\.svg$/.exec(p);
      if (f) { res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' }); return res.end(falskFlis(+f[1], +f[2], +f[3])) }
      return statisk(req, res, p);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500 && !(e instanceof KildeFeil)) log('Feil på ' + req.method + ' ' + p + ': ' + (e.stack || e.message));
      if (res.headersSent) { try { res.end() } catch (y) { /* lukket */ } return }
      send(res, status, { feil: status >= 500 && !(e instanceof HttpFeil) && !(e instanceof KildeFeil) ? 'Noe gikk galt på serveren.' : e.message, ...(e.kilde ? { kilde: e.kilde } : {}) });
    }
  }

  const rydd = setInterval(() => {
    try { store.okter.rydd(); store.cache.rydd() } catch (e) { log('Opprydding: ' + e.message) }
    for (const [k, y] of feilForsøk) if (Date.now() - y.at > 10 * 60e3) feilForsøk.delete(k);
  }, 3600e3);
  rydd.unref();

  return {
    store, henter, kilder, håndter, startØkt, erTunnel, falsk,
    koble(y) { if (y.skjoldLogin) skjoldLogin = y.skjoldLogin; if (y.utlogging) utlogging = y.utlogging },
    server: () => http.createServer(håndter),
    stopp() { clearInterval(rydd); store.lukk() },
  };
}

module.exports = { lagApp, HttpFeil };
