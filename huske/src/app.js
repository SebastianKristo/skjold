// Skjold Huske · serveren: innlogging (passord, «Logg inn med Skjold», app-token), oppsettet («Sett opp med Skjold»),
// Huske- og Gjøremål-API-et fra Skjoldlab (src/lab/), varslene, sanntid, flytting fra Skjoldlab og web-appen.
// Bare Node 22 (node:http, node:sqlite, fetch). Ingen avhengigheter.
//
// Innloggingen følger mønsteret fra Skjold Torden (torden/src/app.js). App-API-et er det samme som i Skjoldlab
// (lab/docs/huske-kontrakt.md), så appene bare trenger ny adresse:
//   POST /finans/api/login · /finans/api/auth/token {username, password, deviceName?} → {token, user}   (passord i appene)
//   GET  /api/auth/skjold/start?client=huske&redirect=huske://auth&state&cc   («Logg inn med Skjold» i appene)
//   POST /api/auth/token {code, code_verifier, client, redirect, device?} → {token, user}
//   GET  /api/discovery → {app:'huske', name, version, skjoldInnlogging, ...}
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { db, q, kv, OWNER } from './lab/db.js';
import { Hono, lagKontekst } from './hono.js';
import { mountGjoremal, actionPage } from './lab/gjoremal/index.js';
import { notifyApi } from './lab/notify.js';
import { attachRealtime, closeRealtime } from './lab/realtime.js';
import { publicUser, userInfo } from './lab/auth/session.js';
import { cfg, setCfg, fraMiljo } from './lab/settings.js';
import { lagFlytting } from './importer.js';
import { lagGoogle, klientInfo as googleKlientInfo, lagreKlient as lagreGoogleKlient } from './google.js';
import { eksterneRuter } from './eksterne.js';
import { HttpFeil } from './feil.js';
import { finnTreff } from './skjoldsok.js';

const HER = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HER, '..', 'public');
const ØKT = 'huske_okt';
const ØKT_MS = 60 * 864e5;
const TOKEN_MS = 180 * 864e5; // app-token: 180 dager glidende (som fh_-tokenene i Skjoldlab)
const KODE_MS = 60e3; // engangskoden til appen (PKCE)
const MAKS_JSON = 2 << 20; // import av en eksport kan være stor
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };
export const APP_KLIENTER = { huske: { navn: 'Huske', redirect: 'huske://auth' } };

export { HttpFeil };

// ── tabellene for innloggingen ──────────────────────────────────────────────
db.exec(`
CREATE TABLE IF NOT EXISTS okter (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, via TEXT NOT NULL DEFAULT 'passord', skjold_sid TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS okter_user ON okter(user_id);
CREATE TABLE IF NOT EXISTS app_tokens (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT 'Mobilapp', via TEXT NOT NULL DEFAULT 'passord',
  created INTEGER NOT NULL, last_used INTEGER, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS app_tokens_user ON app_tokens(user_id);
`);

// ── passord (scrypt) ────────────────────────────────────────────────────────
export const lagHash = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(String(pw), salt, 64, { N: 16384 }).toString('hex') });
const passordOk = (pw, rad) => {
  if (!rad?.pw_hash || !rad.pw_salt) return false;
  const h = Buffer.from(lagHash(pw, rad.pw_salt).hash, 'hex'), f = Buffer.from(rad.pw_hash, 'hex');
  return h.length === f.length && crypto.timingSafeEqual(h, f);
};
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const nyNokkel = (prefiks = '') => prefiks + crypto.randomBytes(32).toString('base64url');

// ── brukerne ────────────────────────────────────────────────────────────────
const rad = (id) => (id ? q('SELECT * FROM users WHERE id=?').get(String(id)) : null);
/** Brukerne i formen skjold-login.cjs og Torden-mønsteret bruker (brukernavn, navn, rolle, …). */
const tilStore = (u) => u && { id: u.id, brukernavn: u.username, navn: u.name || u.username, rolle: u.role === 'admin' ? 'admin' : 'bruker', epost: u.email || '',
  bilde: u.avatar || '', skjold: !!u.skjold_sub, harPassord: !!u.pw_hash };
export const brukere = {
  antall: () => Number(q('SELECT count(*) AS n FROM users').get().n),
  admins: () => Number(q("SELECT count(*) AS n FROM users WHERE role='admin'").get().n),
  hent: (id) => tilStore(rad(id)),
  rå: (id) => rad(id),
  medNavn: (n) => tilStore(q('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(String(n ?? ''))),
  medSub: (sub) => tilStore(sub ? q('SELECT * FROM users WHERE skjold_sub=?').get(String(sub)) : null),
  alle: () => q("SELECT * FROM users ORDER BY role='admin' DESC, created").all().map(tilStore),
  /** Den første brukeren får id «owner» og blir hovedadministrator (standardlistene eies av «owner», som i lab). */
  lag({ brukernavn, navn = '', hash = null, salt = null, sub = null, epost = '', bilde = '', rolle = 'bruker' }) {
    const første = brukere.antall() === 0;
    const id = første ? OWNER : crypto.randomUUID();
    q('INSERT INTO users(id, username, name, pw_hash, pw_salt, role, is_main_admin, skjold_sub, email, avatar, created) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(id, brukernavn, String(navn || brukernavn).slice(0, 80), hash, salt, første || rolle === 'admin' ? 'admin' : 'bruker', første ? 1 : 0, sub, epost || '', bilde || '', Date.now());
    return brukere.hent(id);
  },
  endre(id, f) {
    const map = { navn: 'name', epost: 'email', bilde: 'avatar', hash: 'pw_hash', salt: 'pw_salt', sub: 'skjold_sub' };
    for (const [k, v] of Object.entries(f)) {
      if (k === 'rolle') q('UPDATE users SET role=? WHERE id=?').run(v === 'admin' ? 'admin' : 'bruker', id);
      else if (map[k]) q(`UPDATE users SET ${map[k]}=? WHERE id=?`).run(v ?? (k === 'hash' || k === 'salt' || k === 'sub' ? null : ''), id);
    }
    return brukere.hent(id);
  },
  slett(id) {
    q('DELETE FROM okter WHERE user_id=?').run(id);
    q('DELETE FROM app_tokens WHERE user_id=?').run(id);
    q('DELETE FROM users WHERE id=?').run(id);
  },
};

// ── økter (nettleseren) og app-token (appene) ───────────────────────────────
export const okter = {
  lag(userId, via, ms = ØKT_MS, skjoldSid = '') {
    const tok = nyNokkel();
    q('INSERT INTO okter(id, user_id, via, skjold_sid, created, expires) VALUES(?,?,?,?,?,?)').run(sha(tok), userId, via, skjoldSid || '', Date.now(), Date.now() + ms);
    q('UPDATE users SET last_login=? WHERE id=?').run(Date.now(), userId);
    return tok;
  },
  finn(tok) {
    if (!tok) return null;
    const r = q('SELECT * FROM okter WHERE id=?').get(sha(tok));
    if (!r || r.expires < Date.now()) return null;
    return { userId: r.user_id, via: r.via };
  },
  slett: (tok) => { if (tok) q('DELETE FROM okter WHERE id=?').run(sha(tok)); },
  slettFor: (userId) => { q('DELETE FROM okter WHERE user_id=?').run(userId); },
  slettSkjold({ sub = '', sid = '' } = {}) {
    const b = sub ? q('SELECT id FROM users WHERE skjold_sub=?').get(String(sub)) : null;
    if (sid) return Number(b ? q('DELETE FROM okter WHERE skjold_sid=? AND user_id=?').run(String(sid), b.id).changes
      : sub ? 0 : q('DELETE FROM okter WHERE skjold_sid=?').run(String(sid)).changes);
    return b ? Number(q("DELETE FROM okter WHERE user_id=? AND via='skjold'").run(b.id).changes) : 0;
  },
  rydd: () => { q('DELETE FROM okter WHERE expires<?').run(Date.now()); q('DELETE FROM app_tokens WHERE expires<?').run(Date.now()); },
};
export const appTokens = {
  lag(userId, navn = 'Mobilapp', via = 'passord') {
    const tok = nyNokkel('hk_');
    const nå = Date.now();
    q('INSERT INTO app_tokens(id, user_id, name, via, created, last_used, expires) VALUES(?,?,?,?,?,?,?)').run(sha(tok), userId, String(navn).slice(0, 60) || 'Mobilapp', via, nå, nå, nå + TOKEN_MS);
    q('UPDATE users SET last_login=? WHERE id=?').run(nå, userId);
    return { token: tok, expires: nå + TOKEN_MS };
  },
  /** → bruker-id, eller null. Utløpet forlenges ved bruk (høyst én skriving i minuttet). */
  finn(tok) {
    if (!tok) return null;
    const id = sha(tok), r = q('SELECT * FROM app_tokens WHERE id=?').get(id);
    if (!r || r.expires < Date.now()) return null;
    if (Date.now() - (r.last_used ?? 0) > 60e3) q('UPDATE app_tokens SET last_used=?, expires=? WHERE id=?').run(Date.now(), Date.now() + TOKEN_MS, id);
    return r.user_id;
  },
  slett: (tok) => { if (tok) q('DELETE FROM app_tokens WHERE id=?').run(sha(tok)); },
  forBruker: (userId) => q('SELECT id, name, via, created, last_used FROM app_tokens WHERE user_id=? ORDER BY last_used DESC').all(userId)
    .map((r) => ({ id: r.id.slice(0, 12), navn: r.name, via: r.via, laget: r.created, sistBrukt: r.last_used })),
  slettId: (userId, kort) => Number(q("DELETE FROM app_tokens WHERE user_id=? AND substr(id,1,12)=?").run(userId, String(kort)).changes),
};

// ── hjelpere for HTTP ───────────────────────────────────────────────────────
export function lesCookies(req) {
  const ut = {};
  for (const del of String(req.headers.cookie || '').split(';')) {
    const i = del.indexOf('=');
    if (i > 0) { try { ut[del.slice(0, i).trim()] = decodeURIComponent(del.slice(i + 1).trim()); } catch { /* ugyldig */ } }
  }
  return ut;
}
function lesKropp(req, maks = MAKS_JSON) {
  return new Promise((ok, nei) => {
    const biter = []; let n = 0, forStor = false;
    req.on('data', (b) => { n += b.length; if (n > maks) { forStor = true; return; } biter.push(b); });
    req.on('end', () => (forStor ? nei(new HttpFeil(413, 'For stor forespørsel.')) : ok(Buffer.concat(biter))));
    req.on('error', nei);
  });
}
const json = (kropp) => { if (!kropp.length) return {}; try { const j = JSON.parse(kropp.toString('utf8')); return j && typeof j === 'object' ? j : {}; } catch { throw new HttpFeil(400, 'Ugyldig JSON.'); } };
const send = (res, status, data, hoder = {}) => {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...hoder });
  res.end(JSON.stringify(data));
};
const bearer = (req) => /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''))?.[1] ?? null;
const STATE_RE = /^[\w.~-]{8,256}$/;
const CC_RE = /^[A-Za-z0-9_-]{43,128}$/;

/** Er forespørselen fra appen gyldig for «Logg inn med Skjold»? → {client, redirect, state, challenge} | {error}. Som i lab. */
export function appForesporsel(b = {}) {
  const client = String(b.client ?? '').toLowerCase(), redirect = String(b.redirect ?? ''), state = String(b.state ?? ''), challenge = String(b.cc ?? b.code_challenge ?? '');
  const k = APP_KLIENTER[client];
  if (!k) return { error: 'Ukjent app (client)' };
  if (redirect !== k.redirect) return { error: 'Omdirigeringen er ikke godkjent (redirect)' };
  if (!STATE_RE.test(state)) return { error: 'Ugyldig state' };
  if (!CC_RE.test(challenge)) return { error: 'Ugyldig code_challenge (PKCE S256, base64url)' };
  if ((b.cc_method ?? b.code_challenge_method ?? 'S256') !== 'S256') return { error: 'Bare code_challenge_method S256 er støttet' };
  return { client, redirect, state, challenge };
}

export function lagApp({ versjon = '', cloud = null, appvelger = null, log = (m) => console.log('[Huske] ' + m), hendelse = () => {}, hent = fetch, googleHent = hent, googleVent } = {}) {
  let skjoldLogin = null, utlogging = null;
  const meldHendelse = (type, data) => { try { hendelse(type, data); } catch { /* varsler stopper aldri en forespørsel */ } };
  const koder = new Map(); // engangskoder til appene: sha(kode) → {userId, client, redirect, challenge, exp}

  const h = new Hono();
  mountGjoremal(h);
  h.route('/api', notifyApi);

  /** Kjører en API-rute som brukeren (importen går gjennom de vanlige rutene). → {status, data} */
  function kall(userId, metode, sti, kropp) {
    const url = new URL(sti, 'http://huske.lokal');
    const req = { method: metode, headers: { 'content-type': 'application/json' } };
    const c = lagKontekst(req, url, Buffer.from(kropp === undefined ? '' : JSON.stringify(kropp)), { okt: userId, token: null });
    return h.kjor(c).then((s) => ({ status: s?.status ?? 404, data: s ? JSON.parse(String(s.body || 'null')) : { error: 'Fant ikke' } }));
  }
  const flytting = lagFlytting({ kall, hent, log });
  const google = lagGoogle({ kall, hent: googleHent, log: (m) => log('[Google Tasks] ' + m), ...(googleVent ? { vent: googleVent } : {}) });

  // ── økter ─────────────────────────────────────────────────────────────────
  const erTunnel = (req) => !!(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
  const erHttps = (req) => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || !!req.socket?.encrypted || erTunnel(req);
  function startØkt(res, brukerId, via, sikker, skjoldSid = '') {
    const tok = okter.lag(brukerId, via, ØKT_MS, skjoldSid);
    res.setHeader('Set-Cookie', `${ØKT}=${tok}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ØKT_MS / 1000}${sikker ? '; Secure' : ''}`);
  }
  const fraØkt = (req) => { const ø = okter.finn(lesCookies(req)[ØKT]); return ø && rad(ø.userId) ? ø : null; };
  /** Hvem spør: økt (nettleseren) eller app-token (appene). → {id, via, token?} | null */
  function hvem(req) {
    const ø = fraØkt(req);
    if (ø) return { id: ø.userId, via: ø.via };
    const t = bearer(req);
    const id = t ? appTokens.finn(t) : null;
    return id && rad(id) ? { id, via: 'token', token: t } : null;
  }

  // ── begrensning av forsøk (som i Torden) ──────────────────────────────────
  const ip = (req) => String(req.headers['cf-connecting-ip'] || req.socket?.remoteAddress || '');
  const feilForsøk = new Map();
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
  const meg = (id, via) => ({ ...publicUser(rad(id)), via });

  // ── «Sett opp med Skjold» ─────────────────────────────────────────────────
  const oppsettMedSkjoldÅpent = (req) => !!cloud && brukere.antall() === 0 && !cloud.connected() && !erTunnel(req);
  function oppsettKode() {
    if (cloud.connected()) return { tilstand: 'koblet', klar: !!skjoldLogin?.klar() };
    const c = cloud.status().code;
    if (!c) return { tilstand: 'ingen' };
    const tilstand = c.state === 'pending' && c.expires_at && Date.now() > c.expires_at ? 'expired' : c.state;
    const vent = tilstand === 'pending';
    return { tilstand, kode: vent ? c.user_code : '', lenke: vent ? c.verification_uri : '',
      lenkeMedKode: vent ? (c.verification_uri_complete || (c.verification_uri && c.user_code ? c.verification_uri + '?kode=' + encodeURIComponent(c.user_code) : '')) : '',
      utloper: vent ? c.expires_at : 0, feil: c.error || '' };
  }

  // ── engangskoder til appene (PKCE) ────────────────────────────────────────
  function appKode(userId, app) {
    for (const [k, v] of koder) if (v.exp < Date.now()) koder.delete(k);
    while (koder.size >= 500) koder.delete(koder.keys().next().value);
    const kode = nyNokkel();
    koder.set(sha(kode), { userId, client: app.client, redirect: app.redirect, challenge: app.challenge, exp: Date.now() + KODE_MS });
    return `${app.redirect}${app.redirect.includes('?') ? '&' : '?'}code=${encodeURIComponent(kode)}&state=${encodeURIComponent(app.state)}`;
  }
  function byttKode(b) {
    const code = String(b.code ?? ''), verifier = String(b.code_verifier ?? '');
    const k = code ? sha(code) : '', r = k ? koder.get(k) : null;
    if (!r) throw new HttpFeil(400, 'Ugyldig kode', { code: 'invalid_grant' });
    koder.delete(k); // engangs, også ved feil under
    if (r.exp < Date.now()) throw new HttpFeil(400, 'Koden er utløpt (60 s). Prøv igjen.', { code: 'expired' });
    if (r.client !== String(b.client ?? '').toLowerCase() || r.redirect !== String(b.redirect ?? '')) throw new HttpFeil(400, 'client eller redirect stemmer ikke', { code: 'invalid_grant' });
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || crypto.createHash('sha256').update(verifier).digest('base64url') !== r.challenge) throw new HttpFeil(400, 'code_verifier stemmer ikke (PKCE)', { code: 'invalid_grant' });
    if (!rad(r.userId)) throw new HttpFeil(401, 'Brukeren finnes ikke lenger');
    return r;
  }
  const enhetsnavn = (b) => String(b.deviceName ?? b.device ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) || 'Mobilapp';
  const tokenSvar = (userId, t, ekstra = {}) => {
    const u = userInfo(userId);
    return { token: t.token, scopes: ['finance:read', 'finance:write'], expires: t.expires, expiresAt: new Date(t.expires).toISOString(), sliding: true,
      user: { id: u.id, username: u.username, role: u.role, name: u.name }, ...ekstra };
  };

  // ── statiske filer ────────────────────────────────────────────────────────
  const sikkerhet = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" };
  function fil(req, res, rel, { status = 200, cache } = {}) {
    const f = path.join(PUBLIC, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
    if (!f.startsWith(PUBLIC + path.sep)) return send(res, 404, { error: 'Fant ikke' });
    fs.stat(f, (e, st) => {
      if (e || !st.isFile()) return send(res, 404, { error: 'Fant ikke' });
      const ext = path.extname(f).toLowerCase();
      res.writeHead(status, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size,
        'Cache-Control': cache ?? (/^\/assets\/(fonts|huske\/icons)\//.test(rel) ? 'public, max-age=604800' : 'no-cache'), ...sikkerhet,
        ...(rel === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {}) });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(f).pipe(res);
    });
  }
  function statisk(req, res, p) {
    let rel;
    try { rel = decodeURIComponent(p); } catch { return send(res, 400, { error: 'Ugyldig adresse' }); }
    const inne = !!fraØkt(req);
    const oppsett = brukere.antall() === 0;
    if (rel === '/' ) { res.writeHead(302, { Location: inne ? '/huske/' : oppsett ? '/login' : '/login', 'Cache-Control': 'no-store' }); return res.end(); }
    if (rel === '/huske') { res.writeHead(302, { Location: '/huske/' }); return res.end(); }
    if (rel === '/huske/') {
      if (!inne) { res.writeHead(302, { Location: '/login?next=%2Fhuske%2F', 'Cache-Control': 'no-store' }); return res.end(); }
      return fil(req, res, '/index.html', { cache: 'no-store' });
    }
    if (rel === '/huske/manifest.webmanifest') return fil(req, res, '/manifest.webmanifest');
    if (rel === '/login' || rel === '/login/') {
      if (inne) { res.writeHead(302, { Location: '/huske/', 'Cache-Control': 'no-store' }); return res.end(); }
      return fil(req, res, '/login.html', { cache: 'no-store' });
    }
    if (rel === '/index.html' || rel === '/login.html') return send(res, 404, { error: 'Fant ikke' });
    if (!path.extname(rel)) return send(res, 404, { error: 'Fant ikke' });
    return fil(req, res, rel);
  }

  // ── Hono-rutene fra lab (Huske, Gjøremål, varsler) ────────────────────────
  async function viaHono(req, res, url, kropp) {
    const w = hvem(req);
    const c = lagKontekst(req, url, kropp, { okt: w && w.via !== 'token' ? w.id : null, token: w?.via === 'token' ? { user: w.id } : null });
    const svar = await h.kjor(c);
    if (!svar) return false;
    const hoder = { 'Cache-Control': 'no-store', ...svar.headers };
    res.writeHead(svar.status, hoder);
    if (req.method === 'HEAD' || svar.body == null) return res.end(), true;
    res.end(typeof svar.body === 'string' || Buffer.isBuffer(svar.body) || svar.body instanceof Uint8Array ? svar.body : String(svar.body));
    return true;
  }

  // ── Google Tasks ──────────────────────────────────────────────────────────
  /** Feil fra Google blir 502 med norsk tekst (ikke «Noe gikk galt»). */
  async function googleKall(fn) {
    try { return await fn(); } catch (e) { if (e instanceof HttpFeil) throw e; if (e?.name === 'GoogleFeil') throw new HttpFeil(502, e.message); throw e; }
  }
  async function googleSvar(req, res, url) {
    const query = Object.fromEntries(url.searchParams);
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let retur = 'web', feil = null;
    try { ({ retur } = await google.callback(query)); } catch (e) { retur = e.retur ?? (fraØkt(req) ? 'web' : 'app'); feil = e instanceof HttpFeil || e?.name === 'GoogleFeil' ? e.message : 'Noe gikk galt under koblingen til Google.'; if (!(e instanceof HttpFeil)) log('Google Tasks: ' + (e.message || e)); }
    if (retur === 'web' && fraØkt(req)) {
      res.writeHead(302, { Location: `/huske/?google=${feil ? 'feil&melding=' + encodeURIComponent(feil) : 'ok'}`, 'Cache-Control': 'no-store' });
      return res.end();
    }
    const tittel = feil ? 'Det gikk ikke' : 'Google Tasks er koblet til';
    const tekst = feil ?? 'Skjold Huske synker nå med Google Tasks. Du kan lukke dette vinduet og gå tilbake til appen.';
    res.writeHead(feil ? 400 : 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" });
    res.end(`<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(tittel)} · Skjold Huske</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#f4f1ea;font:16px/1.5 system-ui,sans-serif}main{max-width:420px;padding:32px;text-align:center}h1{font-size:26px;margin:0 0 8px}a{color:#f0c46a}</style>
</head><body><main><h1>${esc(tittel)}</h1><p>${esc(tekst)}</p><p><a href="/huske/">Åpne Skjold Huske</a></p></main></body></html>`);
  }

  // ── rutene ────────────────────────────────────────────────────────────────
  async function api(req, res, url) {
    const p = url.pathname, m = req.method;
    if (p === '/api/health' || p === '/api/helse') return send(res, 200, { ok: true, app: 'huske', version: versjon });
    if (m !== 'GET' && m !== 'HEAD') {
      const origin = req.headers.origin;
      if (origin && origin !== 'null') { let o = ''; try { o = new URL(origin).host; } catch { /* ugyldig */ } if (o !== req.headers.host) throw new HttpFeil(403, 'Feil opprinnelse.'); }
    }
    const kropp = m === 'GET' || m === 'HEAD' ? Buffer.alloc(0) : await lesKropp(req);

    if (p === '/api/discovery' && m === 'GET') {
      return send(res, 200, { name: 'Skjold Huske', app: 'huske', version: versjon, api: 41, oppsett: brukere.antall() === 0,
        skjoldInnlogging: !!skjoldLogin?.klar(), skjoldOppsett: oppsettMedSkjoldÅpent(req), external: cloud?.publicUrl?.() || process.env.PUBLIC_URL || null, local: [] },
      { 'Access-Control-Allow-Origin': '*' });
    }
    if (p === '/api/oppstart' && m === 'GET') {
      const w = fraØkt(req);
      return send(res, 200, { oppsett: brukere.antall() === 0, skjold: !!skjoldLogin?.klar(), skjoldOppsett: oppsettMedSkjoldÅpent(req), versjon,
        bruker: w ? meg(w.userId, w.via) : null });
    }
    if (p === '/api/oppsett' && m === 'POST') {
      const k = json(kropp);
      if (brukere.antall() > 0) throw new HttpFeil(409, 'Oppsettet er allerede gjort.');
      if (erTunnel(req)) throw new HttpFeil(403, 'Over Skjold-adressen gjøres oppsettet med «Logg inn med Skjold».');
      const brukernavn = sjekkBrukernavn(k.brukernavn ?? k.username), hs = lagHash(sjekkPassord(k.passord ?? k.password));
      const b = brukere.lag({ brukernavn, navn: String(k.navn ?? k.name ?? brukernavn).slice(0, 80), hash: hs.hash, salt: hs.salt, rolle: 'admin' });
      startØkt(res, b.id, 'passord', erHttps(req));
      log('Oppsett ferdig: administrator ' + brukernavn);
      return send(res, 200, { bruker: meg(b.id, 'passord') });
    }
    // «Sett opp med Skjold»: kobling med kode før første bruker finnes (som i Torden). Åpent uten innlogging bare så lenge
    // serveren ikke har brukere og ikke er koblet, og aldri over Skjold-adressen. Svarene har bare koden og lenken.
    if (p === '/api/oppsett/skjold') {
      if (!cloud) throw new HttpFeil(503, 'Skjold Cloud er ikke tilgjengelig i denne installasjonen.');
      if (brukere.antall() > 0) throw new HttpFeil(409, 'Oppsettet er allerede gjort. Logg inn.');
      if (erTunnel(req)) throw new HttpFeil(403, 'Oppsettet gjøres fra hjemmenettet.');
      if (m === 'GET') { begrens(req, 'oppsett-sjekk', 600, 3000); return send(res, 200, oppsettKode()); }
      if (m === 'POST') {
        if (cloud.connected()) throw new HttpFeil(409, 'Serveren er allerede koblet til Skjold Cloud. Logg inn med Skjold.');
        const c = cloud.status().code;
        if (c && c.state === 'pending' && c.expires_at > Date.now() + 30e3) return send(res, 200, oppsettKode());
        begrens(req, 'oppsett-kode', 5, 20);
        try { await cloud.startCode(); } catch (e) { throw new HttpFeil(502, e.message); }
        log('«Sett opp med Skjold»: venter på at koden blir godkjent i Skjold Cloud.');
        return send(res, 200, oppsettKode());
      }
      if (m === 'DELETE') {
        if (cloud.connected()) throw new HttpFeil(409, 'Serveren er allerede koblet til Skjold Cloud.');
        cloud.cancelCode();
        return send(res, 200, oppsettKode());
      }
    }
    // Innlogging med passord: nettleseren (økt) og appene (token, samme adresser og svar som i Skjoldlab).
    const passordInn = (k) => {
      sjekkForsøk(req);
      const r = q('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(String(k.brukernavn ?? k.username ?? '').trim());
      if (!r || !passordOk(k.passord ?? k.password, r)) { feiletForsøk(req); throw new HttpFeil(401, 'Feil brukernavn eller passord.'); }
      feilForsøk.delete(ip(req));
      return r;
    };
    if ((p === '/api/logg-inn' || p === '/api/login') && m === 'POST') {
      const r = passordInn(json(kropp));
      startØkt(res, r.id, 'passord', erHttps(req));
      return send(res, 200, { bruker: meg(r.id, 'passord') });
    }
    if ((p === '/finans/api/login' || p === '/finans/api/auth/token') && m === 'POST') {
      const k = json(kropp), r = passordInn(k);
      return send(res, 200, tokenSvar(r.id, appTokens.lag(r.id, enhetsnavn(k), 'passord')));
    }
    if ((p === '/finans/api/auth/logout' || p === '/finans/api/logout') && m === 'POST') { appTokens.slett(bearer(req)); return send(res, 200, { ok: true }); }
    if (p === '/api/auth/token' && m === 'POST') {
      const k = json(kropp), r = byttKode(k), navn = enhetsnavn(k);
      return send(res, 200, tokenSvar(r.userId, appTokens.lag(r.userId, `${navn} (Huske)`, 'skjold'), { app: r.client, device: navn, refresh: null }));
    }
    if ((p === '/api/logg-ut' || p === '/api/logout') && m === 'POST') {
      okter.slett(lesCookies(req)[ØKT]);
      const t = bearer(req); if (t) appTokens.slett(t);
      res.setHeader('Set-Cookie', `${ØKT}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
      return send(res, 200, { ok: true });
    }
    // Svaret fra Google etter «Koble til Google Tasks» (state binder det til brukeren, så økt trengs ikke: appene åpner nettleseren).
    if (p === '/api/google/callback' && m === 'GET') return googleSvar(req, res, url);
    // «Utsett» og «Ferdig» fra varselet med signert lenke (uten innlogging) går rett til Hono-rutene.
    if (p === '/api/huske/action') { if (await viaHono(req, res, url, kropp)) return; }

    const w = hvem(req);
    if (!w) {
      if (await viaHono(req, res, url, kropp)) return; // rutene svarer selv 401 (samme tekst som i lab)
      throw new HttpFeil(401, 'Ikke innlogget');
    }
    const b = rad(w.id);
    const admin = () => { if (b.role !== 'admin') throw new HttpFeil(403, 'Bare for administratorer.'); };
    let x;

    // Søket i Skjold OS (docs/KONTRAKT.md)
    if (p === '/api/skjold/search' && m === 'GET') {
      const sok = url.searchParams.get('q') ?? '';
      if (!sok.trim()) return send(res, 200, { items: [] });
      const r = await kall(b.id, 'GET', '/api/tasks');
      if (r.status !== 200) throw new HttpFeil(502, 'Kunne ikke lese oppgavene.');
      return send(res, 200, { items: finnTreff(r.data.items, r.data.lists, sok, url.searchParams.get('limit')) });
    }

    // meg
    if ((p === '/api/meg' || p === '/api/me') && m === 'GET') return send(res, 200, { bruker: meg(b.id, w.via), user: meg(b.id, w.via) });
    if (p === '/api/meg' && m === 'PATCH') {
      const k = json(kropp);
      if (k.navn !== undefined) brukere.endre(b.id, { navn: String(k.navn).trim().slice(0, 80) || b.username });
      return send(res, 200, { bruker: meg(b.id, w.via) });
    }
    if (p === '/api/meg/passord' && m === 'POST') {
      const k = json(kropp);
      if (b.pw_hash && !passordOk(k.gammelt, b)) throw new HttpFeil(400, 'Det gamle passordet er feil.');
      const hs = lagHash(sjekkPassord(k.nytt));
      brukere.endre(b.id, { hash: hs.hash, salt: hs.salt });
      return send(res, 200, { ok: true });
    }
    if (p === '/api/meg/enheter' && m === 'GET') return send(res, 200, { enheter: appTokens.forBruker(b.id) });
    if ((x = /^\/api\/meg\/enheter\/([0-9a-f]{12})$/.exec(p)) && m === 'DELETE') return send(res, 200, { ok: appTokens.slettId(b.id, x[1]) > 0 });

    // Google Tasks (per bruker): status, kobling, listene, «Synk nå» og «Koble fra»
    if (p === '/api/google' && m === 'GET') return send(res, 200, google.status(b.id, req));
    if (p === '/api/google/start' && m === 'GET') { res.writeHead(302, { Location: google.start(b.id, req, { retur: 'web' }), 'Cache-Control': 'no-store' }); return res.end(); }
    if (p === '/api/google/start' && m === 'POST') { begrens(req, 'google-start', 30, 300); return send(res, 200, { url: google.start(b.id, req, { retur: json(kropp).retur === 'web' ? 'web' : 'app' }) }); }
    if (p === '/api/google/lister' && m === 'GET') return send(res, 200, await googleKall(() => google.lister(b.id)));
    if (p === '/api/google/koblinger' && m === 'PUT') return send(res, 200, { koblinger: await googleKall(() => google.settKoblinger(b.id, json(kropp).koblinger)) });
    if (p === '/api/google/synk' && m === 'POST') { begrens(req, 'google-synk', 30, 300); const r = await google.synkBruker(b.id, { manuell: true }); return send(res, 200, { ...google.status(b.id, req), resultat: r }); }
    if (p === '/api/google' && m === 'DELETE') { await google.kobleFra(b.id); return send(res, 200, google.status(b.id, req)); }
    // Koblinger til Påminnelser i Apple-appen (og andre kilder) per bruker
    if (p.startsWith('/api/huske/eksterne')) { const r = eksterneRuter(b.id, m, p, url.searchParams, m === 'GET' ? {} : json(kropp)); if (r) return send(res, 200, r); }

    // appvelgeren
    if (p === '/api/apps' && m === 'GET') return send(res, 200, appvelger ? await appvelger.liste() : { cloud_url: null, apps: [] });

    // flytting: eksport, import og «Hent fra Skjoldlab» (for brukeren som spør)
    if (p === '/api/huske/eksport' && m === 'GET') {
      const d = await flytting.eksport(b.id);
      return send(res, 200, d, { 'Content-Disposition': `attachment; filename="skjold-huske-${new Date().toISOString().slice(0, 10)}.json"` });
    }
    if (p === '/api/huske/import' && m === 'POST') return send(res, 200, await flytting.importer(b.id, json(kropp)));
    if (p === '/api/huske/hent-fra-lab' && m === 'POST') {
      begrens(req, 'hent-fra-lab', 20, 100);
      return send(res, 200, await flytting.hentFraLab(b.id, json(kropp)));
    }

    // administrasjon
    if (p === '/api/admin/brukere' && m === 'GET') { admin(); return send(res, 200, { brukere: brukere.alle() }); }
    if (p === '/api/admin/brukere' && m === 'POST') {
      admin();
      const k = json(kropp);
      const brukernavn = sjekkBrukernavn(k.brukernavn);
      if (brukere.medNavn(brukernavn)) throw new HttpFeil(409, 'Brukernavnet er tatt.');
      const hs = lagHash(sjekkPassord(k.passord));
      return send(res, 201, { bruker: brukere.lag({ brukernavn, navn: String(k.navn || brukernavn).slice(0, 80), hash: hs.hash, salt: hs.salt, rolle: k.rolle === 'admin' ? 'admin' : 'bruker' }) });
    }
    if ((x = /^\/api\/admin\/brukere\/([\w-]+)$/.exec(p))) {
      admin();
      const mål = brukere.hent(x[1]);
      if (!mål) throw new HttpFeil(404, 'Fant ikke brukeren.');
      if (m === 'PATCH') {
        const k = json(kropp), f = {};
        if (k.rolle !== undefined) {
          const r = k.rolle === 'admin' ? 'admin' : 'bruker';
          if (r !== 'admin' && mål.rolle === 'admin' && brukere.admins() <= 1) throw new HttpFeil(409, 'Det må finnes minst én administrator.');
          f.rolle = r;
        }
        if (k.passord) { const hs = lagHash(sjekkPassord(k.passord)); f.hash = hs.hash; f.salt = hs.salt; okter.slettFor(mål.id); }
        return send(res, 200, { bruker: brukere.endre(mål.id, f) });
      }
      if (m === 'DELETE') {
        if (mål.id === b.id) throw new HttpFeil(409, 'Du kan ikke slette deg selv.');
        if (mål.id === OWNER) throw new HttpFeil(409, 'Hovedadministratoren kan ikke slettes.');
        if (mål.rolle === 'admin' && brukere.admins() <= 1) throw new HttpFeil(409, 'Det må finnes minst én administrator.');
        brukere.slett(mål.id);
        return send(res, 200, { ok: true });
      }
    }
    // Home Assistant (adressen og tokenet; synken selv slås på under /api/tasks/ha). Tokenet sendes aldri tilbake.
    if (p === '/api/admin/ha') {
      admin();
      if (m === 'PUT') {
        const k = json(kropp), patch = {};
        if (k.url !== undefined && !fraMiljo('ha_url')) {
          const u = String(k.url || '').trim();
          if (u && !/^https?:\/\/[^\s]+$/i.test(u)) throw new HttpFeil(400, 'Adressen må begynne med http:// eller https://');
          patch.ha_url = u.replace(/\/+$/, '') || null;
        }
        if (k.token !== undefined && !fraMiljo('ha_token')) patch.ha_token = String(k.token || '').trim() || null;
        setCfg(patch);
      } else if (m !== 'GET') throw new HttpFeil(405, 'Ikke tillatt');
      return send(res, 200, { url: cfg('ha_url'), harToken: !!cfg('ha_token'), fraMiljo: { url: fraMiljo('ha_url'), token: fraMiljo('ha_token') } });
    }
    // Google-klienten for Google Tasks (bare admin). Secret sendes aldri tilbake.
    if (p === '/api/admin/google') {
      admin();
      if (m === 'PUT') { const k = json(kropp); lagreGoogleKlient({ clientId: k.clientId, clientSecret: k.clientSecret }); }
      else if (m !== 'GET') throw new HttpFeil(405, 'Ikke tillatt');
      return send(res, 200, { ...googleKlientInfo(), redirectUri: google.redirectFor(req) });
    }
    // Skjold Cloud (bare admin)
    if (p === '/api/cloud' || p.startsWith('/api/cloud/')) {
      admin();
      if (!cloud) throw new HttpFeil(503, 'Skjold Cloud er ikke tilgjengelig i denne installasjonen.');
      if (p === '/api/cloud' && m === 'GET') return send(res, 200, cloud.status());
      if (p === '/api/cloud/nokkel' && m === 'PUT') { const r = await cloud.setKey(json(kropp).nokkel); if (r.error) throw new HttpFeil(r.status || 400, r.error); return send(res, 200, r.status); }
      if (p === '/api/cloud/koble-til' && m === 'POST') return send(res, 200, await cloud.connect());
      if (p === '/api/cloud/kode' && m === 'POST') return send(res, 200, await cloud.startCode());
      if (p === '/api/cloud/kode/sjekk' && m === 'POST') return send(res, 200, await cloud.pollCode());
      if (p === '/api/cloud/kode' && m === 'DELETE') return send(res, 200, cloud.cancelCode());
      if (p === '/api/cloud' && m === 'DELETE') {
        if (!b.pw_hash) throw new HttpFeil(409, 'Sett et passord først. Ellers kommer du ikke inn igjen etter at Skjold Cloud er koblet fra.');
        return send(res, 200, await cloud.disconnect());
      }
    }
    if (await viaHono(req, res, url, kropp)) return;
    throw new HttpFeil(404, 'Ukjent adresse.');
  }

  async function håndter(req, res) {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { return send(res, 400, { error: 'Ugyldig adresse' }); }
    const p = url.pathname;
    try {
      if (utlogging && p.startsWith('/api/auth/skjold/') && await utlogging.handle(req, res, url)) return;
      if (skjoldLogin && p.startsWith('/api/auth/skjold/') && await skjoldLogin.håndter(req, res, url)) return;
      if (p.startsWith('/api/') || p.startsWith('/finans/api/')) return await api(req, res, url);
      if (p === '/huske/handling' && (req.method === 'GET' || req.method === 'HEAD')) { if (await viaHono(req, res, url, Buffer.alloc(0))) return; }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Ikke tillatt' });
      return statisk(req, res, p);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500 && !(e instanceof HttpFeil)) log('Feil på ' + req.method + ' ' + p + ': ' + (e.stack || e.message));
      if (res.headersSent) { try { res.end(); } catch { /* lukket */ } return; }
      const tekst = status >= 500 && !(e instanceof HttpFeil) ? 'Noe gikk galt på serveren.' : e.message;
      send(res, status, { error: tekst, ...(e instanceof HttpFeil && e.code ? { code: e.code } : {}), ...(e.needsTotp ? { needsTotp: true } : {}) });
    }
  }
  // /huske/handling kjøres av Hono (actionPage), som i lab.
  h.get('/huske/handling', (c) => actionPage(c));

  const rydd = setInterval(() => {
    try { okter.rydd(); } catch (e) { log('Opprydding: ' + e.message); }
    for (const [k, y] of feilForsøk) if (Date.now() - y.at > 10 * 60e3) feilForsøk.delete(k);
  }, 3600e3);
  rydd.unref();

  return {
    håndter, startØkt, erTunnel, appKode, flytting, google,
    store: { brukere, okter },
    koble(y) { if (y.skjoldLogin) skjoldLogin = y.skjoldLogin; if (y.utlogging) utlogging = y.utlogging; },
    server() {
      const s = http.createServer(håndter);
      attachRealtime(s, (req, token) => {
        const ø = fraØkt(req);
        if (ø) return ø.userId;
        const t = bearer(req) || token;
        return t ? appTokens.finn(t) : null;
      });
      return s;
    },
    stopp() { clearInterval(rydd); google.stopp(); closeRealtime(); },
  };
}
