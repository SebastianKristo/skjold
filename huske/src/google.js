// Skjold Huske · toveis synk med Google Tasks (på serveren, per bruker).
//
// Oppsett (docs/google-tasks.md):
//   - Administratoren legger inn Google-klienten (client ID og secret) i Innstillinger, eller med miljøvariablene
//     HUSKE_GOOGLE_CLIENT_ID og HUSKE_GOOGLE_CLIENT_SECRET (de går foran). Secret lagres kryptert (src/hemmelig.js).
//   - Hver bruker kobler sin egen Google-konto: OAuth 2.0 med Authorization Code og PKCE (S256), offline-tilgang og bare
//     scopet https://www.googleapis.com/auth/tasks. Refresh-tokenet lagres kryptert per bruker. Tilgangstokenet ligger bare i minnet.
//   - Redirect: <offentlig adresse>/api/google/callback (PUBLIC_URL, ellers Skjold-adressen, ellers adressen nettleseren brukte).
//
// Synken (sist endret vinner):
//   - Tittel ↔ title, notat ↔ notes, dato ↔ due (Google har bare dato; klokkeslettet i Huske beholdes), ferdig ↔ status,
//     rekkefølgen på åpne oppgaver ↔ position, deloppgaver i Huske ↔ underoppgaver (parent) i Google.
//   - Felt Google ikke har (klokkeslett, prioritet, flagg, tagger, gjentakelse, sted, ansvarlig …) blir stående i Huske.
//   - Endringer i Google hentes med updatedMin (og hele lista én gang i timen), og etag sier om en oppgave er endret.
//     Endringer i Huske kjennes igjen på en sjekksum av feltene som synkes. Er begge endret, vinner den som er nyest.
//   - Slettinger går begge veier, med koblingstabellen google_map (Google-id ↔ oppgave og deloppgave).
//   - Synk hvert 5. minutt, og et par sekunder etter hver endring i Huske. 429 og 5xx fra Google: nye forsøk med økende
//     ventetid (Retry-After når Google sier det), og pause for brukeren hvis kvoten er brukt opp.
//   Ingen hemmeligheter eller tokens skrives til loggen.
import { createHash, randomBytes } from 'node:crypto';
import { db, q, kv, OWNER } from './lab/db.js';
import { påEndring } from './lab/realtime.js';
import { registerJob } from './lab/jobs/index.js';
import { serverUrls47 } from './lab/system/server-urls.js';
import { forsegl, apne } from './hemmelig.js';
import { HttpFeil } from './feil.js';

export const SCOPE = 'https://www.googleapis.com/auth/tasks';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API = 'https://tasks.googleapis.com/tasks/v1';
const MIN = 60_000;
const HELT_HVER_MS = 60 * MIN; // hele lista hentes minst én gang i timen (fanger opp oppgaver Google har glemt)
const DEBOUNCE_MS = Number(process.env.HUSKE_GOOGLE_DEBOUNCE_MS) || 3000;
const FORSØK = 4;

db.exec(`
CREATE TABLE IF NOT EXISTS google_konto (user_id TEXT PRIMARY KEY, refresh TEXT NOT NULL, created INTEGER NOT NULL, sist_synket INTEGER,
  sist_feil TEXT, feil_at INTEGER, pause_til INTEGER, helt_at INTEGER);
CREATE TABLE IF NOT EXISTS google_kobling (user_id TEXT NOT NULL, google_id TEXT NOT NULL, google_navn TEXT NOT NULL DEFAULT '', list_id TEXT NOT NULL,
  updated_min TEXT, rekkefolge TEXT, PRIMARY KEY (user_id, google_id));
CREATE UNIQUE INDEX IF NOT EXISTS google_kobling_liste ON google_kobling(user_id, list_id);
CREATE TABLE IF NOT EXISTS google_map (user_id TEXT NOT NULL, google_liste TEXT NOT NULL, google_id TEXT NOT NULL, task_id INTEGER NOT NULL, sub_id TEXT,
  etag TEXT, g_updated INTEGER, posisjon TEXT, hash TEXT, slettet INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, google_id));
CREATE INDEX IF NOT EXISTS google_map_task ON google_map(user_id, task_id);
`);

export class GoogleFeil extends Error { constructor(msg, status = 0, kode = '') { super(msg); this.name = 'GoogleFeil'; this.status = status; this.kode = kode; } }

/* ---------------- Google-klienten (administratoren) ---------------- */

const miljo = () => ({ id: String(process.env.HUSKE_GOOGLE_CLIENT_ID ?? '').trim(), secret: String(process.env.HUSKE_GOOGLE_CLIENT_SECRET ?? '').trim() });
/** → {id, secret} eller null. Miljøvariablene går foran det som er lagret. */
export function googleKlient() {
  const e = miljo();
  if (e.id && e.secret) return e;
  const k = kv.get(OWNER, 'google_klient', null);
  const secret = k?.secret ? apne(k.secret) : null;
  return k?.id && secret ? { id: k.id, secret } : null;
}
export function klientInfo() {
  const e = miljo(), k = kv.get(OWNER, 'google_klient', null) ?? {};
  return { clientId: e.id || k.id || '', harSecret: !!(e.secret || k.secret), fraMiljo: !!(e.id && e.secret), klar: !!googleKlient() };
}
export function lagreKlient({ clientId, clientSecret }) {
  if (miljo().id && miljo().secret) throw new HttpFeil(409, 'Google-klienten er satt med miljøvariablene HUSKE_GOOGLE_CLIENT_ID og HUSKE_GOOGLE_CLIENT_SECRET.');
  const cur = kv.get(OWNER, 'google_klient', null) ?? {};
  const id = clientId === undefined ? cur.id : String(clientId ?? '').trim();
  if (id && !/^[\w.-]{8,200}$/.test(id)) throw new HttpFeil(400, 'Client ID ser ikke riktig ut. Den slutter som regel på .apps.googleusercontent.com.');
  const neste = { id: id || '' };
  if (clientSecret !== undefined && String(clientSecret).trim()) {
    const s = String(clientSecret).trim();
    if (s.length > 200 || /\s/.test(s)) throw new HttpFeil(400, 'Client secret ser ikke riktig ut.');
    neste.secret = forsegl(s);
  } else if (cur.secret && id) neste.secret = cur.secret;
  if (!neste.id) kv.del(OWNER, 'google_klient'); else kv.set(OWNER, 'google_klient', neste);
  return klientInfo();
}

/* ---------------- Hjelpere ---------------- */

const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
const b64u = (n) => randomBytes(n).toString('base64url');
const parseArr = (v) => { try { const a = JSON.parse(v ?? '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const subsAv = (row) => parseArr(row.subs).map((x, i) => ({ id: String(x?.id ?? `s${i + 1}`), n: String(x?.n ?? ''), done: !!x?.done }));
export const hashOppgave = (r) => sha(JSON.stringify([r.title, r.note ?? '', r.due ?? null, !!r.done]));
export const hashSub = (s) => sha(JSON.stringify([s.n, !!s.done]));
const ms = (iso) => { const t = Date.parse(iso ?? ''); return Number.isFinite(t) ? t : 0; };
/** Rekkefølgen i Google: position er en tekst med like mange sifre, så den kan sammenlignes direkte. */
const etterPosisjon = (a, b) => String(a.posisjon ?? a.position ?? '').localeCompare(String(b.posisjon ?? b.position ?? ''));
const like = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Feltene som synkes, fra en Google-oppgave. */
export function fraGoogle(g) {
  return { title: String(g.title ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200) || '(uten tittel)', note: String(g.notes ?? '').slice(0, 2000),
    due: typeof g.due === 'string' && /^\d{4}-\d{2}-\d{2}/.test(g.due) ? g.due.slice(0, 10) : null, done: g.status === 'completed' };
}
/** Det som sendes til Google for en oppgave i Huske. */
export function tilGoogle(r) {
  const done = !!r.done;
  return { title: r.title, notes: r.note ?? '', due: r.due ? `${r.due}T00:00:00.000Z` : null, status: done ? 'completed' : 'needsAction', ...(done ? {} : { completed: null }) };
}
const subTilGoogle = (s) => ({ title: s.n, status: s.done ? 'completed' : 'needsAction', ...(s.done ? {} : { completed: null }) });

/* ---------------- Modulen ---------------- */

/**
 * kall(userId, metode, sti, kropp) kjører en API-rute i Huske som brukeren (samme regler, sanntid og HA-synk som appene).
 * hent: fetch (testene gir en falsk Google). vent(ms): pausen mellom nye forsøk.
 */
export function lagGoogle({ kall, hent = fetch, log = () => {}, vent = (t) => new Promise((r) => setTimeout(r, t)), ventMs = 1000 } = {}) {
  const tokens = new Map(); // user → {token, exp}   (bare i minnet)
  const tilstander = new Map(); // sha(state) → {u, verifier, redirect, retur, exp}
  const kjører = new Map(), igjen = new Set(), timere = new Map();
  const kontoer = new Set(q('SELECT user_id FROM google_konto').pluck().all());
  let bruker = 0; // > 0 mens synken selv endrer Huske (de endringene skal ikke starte en ny synk)

  const konto = (u) => q('SELECT * FROM google_konto WHERE user_id=?').get(u);
  const koblinger = (u) => q('SELECT * FROM google_kobling WHERE user_id=? ORDER BY rowid').all(u);

  /* --- HTTP mot Google, med nye forsøk på 429 og 5xx --- */
  async function medForsøk(gjør) {
    let sist = null;
    for (let i = 0; i < FORSØK; i++) {
      let res;
      try { res = await gjør(); } catch (e) { sist = new GoogleFeil(`Fikk ikke kontakt med Google (${e.cause?.code ?? e.name ?? 'nettverk'})`, 0, 'nett'); }
      if (res) {
        if (res.status !== 429 && res.status < 500) return res;
        sist = new GoogleFeil(res.status === 429 ? 'Google sier at kvoten er brukt opp for nå. Prøver igjen senere.' : `Google svarte ${res.status}. Prøver igjen senere.`, res.status, res.status === 429 ? 'kvote' : 'google');
        const etter = Number(res.headers?.get?.('retry-after'));
        if (i < FORSØK - 1) { await vent(Number.isFinite(etter) && etter > 0 ? Math.min(etter, 60) * 1000 : ventMs * 2 ** i); continue; }
      } else if (i < FORSØK - 1) { await vent(ventMs * 2 ** i); continue; }
    }
    throw sist;
  }
  async function tokenKall(felt) {
    const res = await medForsøk(() => hent(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(felt).toString(), signal: AbortSignal.timeout(15000) }));
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (j.error === 'invalid_grant') throw new GoogleFeil('Google-tilgangen er trukket tilbake eller utløpt. Koble til Google Tasks på nytt.', 400, 'tilbakekalt');
      if (j.error === 'invalid_client' || j.error === 'unauthorized_client') throw new GoogleFeil('Google godtar ikke klienten (client ID eller secret). Sjekk dem under Server → Google Tasks.', 400, 'klient');
      throw new GoogleFeil(`Google svarte ${res.status} på innloggingen.`, res.status, 'token');
    }
    return j;
  }
  async function tilgang(u, nytt = false) {
    const c = tokens.get(u);
    if (!nytt && c && c.exp > Date.now() + MIN) return c.token;
    const k = konto(u), refresh = k ? apne(k.refresh) : null;
    if (!refresh) throw new GoogleFeil('Google-kontoen er ikke koblet til. Koble til Google Tasks på nytt.', 401, 'tilbakekalt');
    const kl = googleKlient();
    if (!kl) throw new GoogleFeil('Google-klienten er ikke satt opp. Be administratoren legge inn client ID og secret.', 0, 'klient');
    const j = await tokenKall({ grant_type: 'refresh_token', refresh_token: refresh, client_id: kl.id, client_secret: kl.secret });
    if (!j.access_token) throw new GoogleFeil('Google ga ikke noe tilgangstoken.', 0, 'token');
    tokens.set(u, { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
    if (j.refresh_token) q('UPDATE google_konto SET refresh=? WHERE user_id=?').run(forsegl(j.refresh_token), u);
    return j.access_token;
  }
  /** Ett kall til Tasks API. → JSON eller null (204). 404 gir GoogleFeil med status 404. */
  async function g(u, metode, sti, { query = null, body } = {}) {
    const url = `${API}${sti}${query ? `?${new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')).toString()}` : ''}`;
    for (let i = 0; i < 2; i++) {
      const token = await tilgang(u, i > 0);
      const res = await medForsøk(() => hent(url, { method: metode, headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) }));
      if (res.status === 401 && i === 0) { tokens.delete(u); continue; }
      if (res.status === 204) return null;
      const tekst = await res.text();
      let j = null; try { j = tekst ? JSON.parse(tekst) : null; } catch { j = null; }
      if (res.status === 401 || res.status === 403) throw new GoogleFeil(res.status === 403 ? 'Google nekter tilgang. Er Google Tasks API slått på i Google Cloud Console?' : 'Google godtar ikke tilgangen. Koble til Google Tasks på nytt.', res.status, res.status === 403 ? 'nektet' : 'tilbakekalt');
      if (res.status === 404 || res.status === 410) throw new GoogleFeil('Fant ikke dette hos Google.', 404, 'borte');
      if (!res.ok) throw new GoogleFeil(`Google svarte ${res.status}${j?.error?.message ? `: ${String(j.error.message).slice(0, 160)}` : ''}`, res.status, 'google');
      return j;
    }
    throw new GoogleFeil('Google godtar ikke tilgangen. Koble til Google Tasks på nytt.', 401, 'tilbakekalt');
  }
  async function alleSider(u, sti, query) {
    const ut = [];
    let side = null, n = 0;
    do {
      const j = await g(u, 'GET', sti, { query: { ...query, maxResults: '100', ...(side ? { pageToken: side } : {}) } });
      ut.push(...(j?.items ?? []));
      side = j?.nextPageToken ?? null;
    } while (side && ++n < 200);
    return ut;
  }
  const googleLister = (u) => alleSider(u, '/users/@me/lists', {});

  /* --- Huske, som brukeren --- */
  async function hk(u, metode, sti, kropp, { tillat = [] } = {}) {
    bruker++;
    try {
      const r = await kall(u, metode, sti, kropp);
      if (r.status >= 400 && !tillat.includes(r.status)) throw new GoogleFeil(`Huske: ${r.data?.error ?? r.status}`, r.status, 'huske');
      return r;
    } finally { bruker--; }
  }
  const huskeLister = async (u) => (await hk(u, 'GET', '/api/tasks/lists')).data.lists ?? [];

  /* --- Innlogging hos Google (PKCE) --- */
  function redirectFor(req) {
    const pub = serverUrls47().publicUrl;
    if (pub) return `${pub.replace(/\/$/, '')}/api/google/callback`;
    const tunnel = !!(req?.headers?.['cf-connecting-ip'] || req?.headers?.['cf-ray']);
    const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim() || (req?.socket?.encrypted || tunnel ? 'https' : 'http');
    const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || 'localhost:8383').split(',')[0].trim();
    return `${proto}://${host}/api/google/callback`;
  }
  function start(u, req, { retur = 'web' } = {}) {
    const kl = googleKlient();
    if (!kl) throw new HttpFeil(409, 'Google Tasks er ikke satt opp på serveren ennå. Be administratoren legge inn Google-klienten (Innstillinger → Server → Google Tasks).');
    for (const [k, v] of tilstander) if (v.exp < Date.now()) tilstander.delete(k);
    while (tilstander.size >= 200) tilstander.delete(tilstander.keys().next().value);
    const state = b64u(24), verifier = b64u(48), redirect = redirectFor(req);
    tilstander.set(sha(state), { u, verifier, redirect, retur: retur === 'app' ? 'app' : 'web', exp: Date.now() + 10 * MIN });
    const p = new URLSearchParams({ client_id: kl.id, redirect_uri: redirect, response_type: 'code', scope: SCOPE, access_type: 'offline', prompt: 'consent',
      include_granted_scopes: 'true', state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
    return `${AUTH_URL}?${p}`;
  }
  /** Svaret fra Google. → {u, retur} eller kaster GoogleFeil/HttpFeil. */
  async function callback(query) {
    const s = tilstander.get(sha(String(query.state ?? '')));
    if (!s || s.exp < Date.now()) throw new HttpFeil(400, 'Innloggingen hos Google er utløpt eller ugyldig. Prøv igjen fra Huske.');
    tilstander.delete(sha(String(query.state)));
    if (query.error) throw Object.assign(new HttpFeil(400, query.error === 'access_denied' ? 'Du sa nei til tilgangen hos Google.' : 'Google avbrøt innloggingen.'), { retur: s.retur });
    const kl = googleKlient();
    if (!kl) throw new HttpFeil(409, 'Google-klienten er ikke satt opp.');
    const j = await tokenKall({ grant_type: 'authorization_code', code: String(query.code ?? ''), client_id: kl.id, client_secret: kl.secret, redirect_uri: s.redirect, code_verifier: s.verifier });
    const scopes = String(j.scope ?? SCOPE).split(/\s+/);
    if (!scopes.includes(SCOPE)) throw Object.assign(new HttpFeil(400, 'Huske fikk ikke tilgang til Google Tasks. Kryss av for tilgangen og prøv igjen.'), { retur: s.retur });
    const gammel = konto(s.u);
    if (!j.refresh_token && !gammel) throw Object.assign(new HttpFeil(400, 'Google ga ikke offline-tilgang. Fjern Huske under myaccount.google.com → Sikkerhet → Tredjepartsapper, og prøv igjen.'), { retur: s.retur });
    if (gammel) { if (j.refresh_token) q('UPDATE google_konto SET refresh=?, sist_feil=NULL, pause_til=NULL WHERE user_id=?').run(forsegl(j.refresh_token), s.u); }
    else q('INSERT INTO google_konto(user_id, refresh, created) VALUES(?,?,?)').run(s.u, forsegl(j.refresh_token), Date.now());
    kontoer.add(s.u);
    if (j.access_token) tokens.set(s.u, { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
    log(`Google Tasks er koblet til for ${s.u}`);
    try { if (!koblinger(s.u).length) await standardKoblinger(s.u); } catch (e) { settFeil(s.u, e); }
    planlegg(s.u, 0);
    return { u: s.u, retur: s.retur };
  }

  /* --- Koblingene mellom listene --- */
  /** Standard: alle lister. Like navn kobles, Googles standardliste går til «Mine», og resten lages på den andre siden. */
  async function standardKoblinger(u) {
    const gl = await googleLister(u), hl = await huskeLister(u);
    let std = null; try { std = (await g(u, 'GET', '/users/@me/lists/@default'))?.id ?? null; } catch { std = gl[0]?.id ?? null; }
    const brukt = new Set(), par = [];
    const navn = (s) => String(s ?? '').trim().toLowerCase();
    for (const x of gl) { const h = hl.find((l) => !brukt.has(l.id) && navn(l.name) === navn(x.title)); if (h) { brukt.add(h.id); par.push({ google: x.id, liste: h.id }); } }
    for (const x of gl) {
      if (par.some((p) => p.google === x.id)) continue;
      const mine = x.id === std ? hl.find((l) => !brukt.has(l.id) && l.kind === 'mine' && l.owner === u) : null;
      if (mine) { brukt.add(mine.id); par.push({ google: x.id, liste: mine.id }); } else par.push({ google: x.id, liste: 'ny' });
    }
    for (const h of hl) if (!brukt.has(h.id)) par.push({ google: 'ny', liste: h.id });
    return settKoblinger(u, par, { gl, hl });
  }
  /** Erstatter koblingene. par: [{google: id | 'ny', liste: id | 'ny'}]. */
  async function settKoblinger(u, par, { gl = null, hl = null } = {}) {
    if (!Array.isArray(par) || par.length > 100) throw new HttpFeil(400, 'Forventet {koblinger:[{google, liste}]}');
    gl ??= await googleLister(u); hl ??= await huskeLister(u);
    const gNavn = new Map(gl.map((x) => [x.id, x.title])), hNavn = new Map(hl.map((l) => [l.id, l.name]));
    const ut = [], seenG = new Set(), seenH = new Set();
    for (const p of par) {
      let gid = String(p?.google ?? ''), lid = String(p?.liste ?? '');
      if (gid === 'ny' && lid === 'ny') continue;
      if (gid !== 'ny' && !gNavn.has(gid)) throw new HttpFeil(400, 'Ukjent Google-liste');
      if (lid !== 'ny' && !hNavn.has(lid)) throw new HttpFeil(400, 'Ukjent liste i Huske');
      if (lid === 'ny') {
        const r = await hk(u, 'POST', '/api/tasks/lists', { name: String(gNavn.get(gid)).slice(0, 40) || 'Google' });
        lid = r.data.list.id; hNavn.set(lid, r.data.list.name);
      }
      if (gid === 'ny') {
        const x = await g(u, 'POST', '/users/@me/lists', { body: { title: hNavn.get(lid) } });
        gid = x.id; gNavn.set(gid, x.title);
      }
      if (seenG.has(gid) || seenH.has(lid)) throw new HttpFeil(400, 'En liste kan bare kobles én gang');
      seenG.add(gid); seenH.add(lid);
      ut.push({ gid, lid, navn: gNavn.get(gid) ?? '' });
    }
    const før = new Map(koblinger(u).map((k) => [k.google_id, k]));
    db.transaction(() => {
      for (const k of før.values()) {
        const ny = ut.find((x) => x.gid === k.google_id);
        if (!ny || ny.lid !== k.list_id) { q('DELETE FROM google_map WHERE user_id=? AND google_liste=?').run(u, k.google_id); q('DELETE FROM google_kobling WHERE user_id=? AND google_id=?').run(u, k.google_id); }
      }
      for (const x of ut) {
        if (før.get(x.gid)?.list_id === x.lid) { q('UPDATE google_kobling SET google_navn=? WHERE user_id=? AND google_id=?').run(x.navn, u, x.gid); continue; }
        q('INSERT INTO google_kobling(user_id, google_id, google_navn, list_id) VALUES(?,?,?,?)').run(u, x.gid, x.navn, x.lid);
      }
    })();
    planlegg(u, 0);
    return koblingerUt(u, hNavn);
  }
  function koblingerUt(u, hNavn = null) {
    const navn = (id) => hNavn?.get(id) ?? q('SELECT name FROM hl_task_lists WHERE id=?').pluck().get(id) ?? null;
    return koblinger(u).map((k) => ({ google: k.google_id, googleNavn: k.google_navn, liste: k.list_id, listeNavn: navn(k.list_id) }));
  }

  /* --- Koblingstabellen --- */
  const mapRader = (u, tl) => q('SELECT * FROM google_map WHERE user_id=? AND google_liste=?').all(u, tl);
  function lagreMap(u, tl, gid, f) {
    q(`INSERT INTO google_map(user_id, google_liste, google_id, task_id, sub_id, etag, g_updated, posisjon, hash, slettet) VALUES(@u,@tl,@gid,@task,@sub,@etag,@gu,@pos,@hash,@slettet)
      ON CONFLICT(user_id, google_id) DO UPDATE SET task_id=excluded.task_id, sub_id=excluded.sub_id, etag=excluded.etag, g_updated=excluded.g_updated,
      posisjon=COALESCE(excluded.posisjon, google_map.posisjon), hash=excluded.hash, slettet=excluded.slettet`)
      .run({ u, tl, gid, task: f.task, sub: f.sub ?? null, etag: f.etag ?? null, gu: f.gu ?? null, pos: f.pos ?? null, hash: f.hash ?? null, slettet: f.slettet ? 1 : 0 });
  }
  const fjernMap = (u, gid) => q('DELETE FROM google_map WHERE user_id=? AND google_id=?').run(u, gid);
  const fjernOppgaveMap = (u, tl, taskId) => q('DELETE FROM google_map WHERE user_id=? AND google_liste=? AND task_id=?').run(u, tl, taskId);

  /* --- Selve synken for én liste --- */
  async function synkListe(u, k, helt) {
    const tl = k.google_id, L = k.list_id;
    const fraStart = new Date(Date.now() - MIN).toISOString(); // litt margin for klokkene
    let gt;
    try { gt = await alleSider(u, `/lists/${encodeURIComponent(tl)}/tasks`, { showCompleted: 'true', showHidden: 'true', showDeleted: 'true', ...(!helt && k.updated_min ? { updatedMin: k.updated_min } : {}) }); }
    catch (e) {
      if (e.status !== 404) throw e;
      q('DELETE FROM google_map WHERE user_id=? AND google_liste=?').run(u, tl); q('DELETE FROM google_kobling WHERE user_id=? AND google_id=?').run(u, tl);
      throw new GoogleFeil(`Google-listen «${k.google_navn}» finnes ikke lenger. Koblingen er fjernet.`, 404, 'liste');
    }
    const radene = () => new Map(q('SELECT * FROM hl_tasks WHERE list=?').all(L).map((r) => [r.id, r]));
    let rader = radene();
    const byGid = new Map(mapRader(u, tl).map((m) => [m.google_id, m]));
    const topp = (taskId) => [...byGid.values()].find((m) => m.task_id === taskId && !m.sub_id);
    const endretIHuske = (row) => { const m = topp(row.id); return !!m && m.hash !== hashOppgave(row); };
    const settMap = (gid, f) => { lagreMap(u, tl, gid, f); byGid.set(gid, { ...(byGid.get(gid) ?? {}), google_id: gid, task_id: f.task, sub_id: f.sub ?? null, etag: f.etag ?? null, g_updated: f.gu ?? null, posisjon: f.pos ?? byGid.get(gid)?.posisjon ?? null, hash: f.hash ?? null, slettet: f.slettet ? 1 : 0 }); };
    const taBort = (gid) => { fjernMap(u, gid); byGid.delete(gid); };
    const taBortOppgave = (taskId) => { fjernOppgaveMap(u, tl, taskId); for (const [gid, m] of byGid) if (m.task_id === taskId) byGid.delete(gid); };
    const oppdaterRad = (id) => { const r = q('SELECT * FROM hl_tasks WHERE id=?').get(id); if (r && r.list === L) rader.set(id, r); else rader.delete(id); return r; };
    let endringer = 0;

    async function slettIHuske(m) {
      const row = rader.get(m.task_id);
      if (!row) { taBortOppgave(m.task_id); return; }
      if (endretIHuske(row)) { taBortOppgave(m.task_id); return; } // endret i Huske etterpå: lages på nytt i Google
      const r = await hk(u, 'DELETE', `/api/tasks/${row.id}`, undefined, { tillat: [403, 404] });
      if (r.status === 403) { settMap(m.google_id, { ...m, task: m.task_id, sub: null, slettet: true, hash: hashOppgave(row) }); return; } // ikke lov: ligger igjen i Huske, men sendes ikke tilbake
      rader.delete(row.id); taBortOppgave(row.id); endringer++;
    }

    // 1. Fra Google til Huske. Hovedoppgavene først, så underoppgavene (i Googles rekkefølge).
    const sett = new Set(gt.map((x) => x.id));
    const hoved = gt.filter((x) => !x.parent).sort(etterPosisjon), under = gt.filter((x) => x.parent).sort(etterPosisjon);
    for (const x of hoved) {
      const m = byGid.get(x.id);
      if (x.deleted) { if (m && !m.sub_id) await slettIHuske(m); continue; }
      if (m && !m.sub_id) {
        const row = rader.get(m.task_id);
        if (!row) continue; // slettet eller flyttet i Huske: tas under
        if (m.etag === x.etag) { if (x.position && x.position !== m.posisjon) settMap(x.id, { ...m, task: m.task_id, gu: m.g_updated, pos: x.position }); continue; }
        if (endretIHuske(row) && row.updated_at > ms(x.updated)) { settMap(x.id, { task: row.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: m.hash }); continue; } // Huske er nyest
        const f = fraGoogle(x), patch = {};
        for (const key of ['title', 'note', 'due']) if ((row[key] ?? (key === 'note' ? '' : null)) !== f[key]) patch[key] = f[key];
        if (!!row.done !== f.done) patch.done = f.done;
        let ny = row;
        if (Object.keys(patch).length) { await hk(u, 'PATCH', `/api/tasks/${row.id}`, patch); ny = oppdaterRad(row.id) ?? row; endringer++; }
        settMap(x.id, { task: row.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: hashOppgave(ny) });
        continue;
      }
      if (m) continue;
      const f = fraGoogle(x);
      if ((x.hidden && f.done) || !String(x.title ?? '').trim()) continue; // gamle, fjernede ferdige og tomme oppgaver hentes ikke
      // Første gang: samme tittel i lista (uten kobling) blir samme oppgave.
      const koblet = new Set([...byGid.values()].map((y) => y.task_id));
      const lik = [...rader.values()].find((r) => !koblet.has(r.id) && !r.archived_at && r.title.trim().toLowerCase() === f.title.toLowerCase());
      if (lik) {
        if (ms(x.updated) > lik.updated_at) {
          const patch = {}; for (const key of ['note', 'due']) if ((lik[key] ?? (key === 'note' ? '' : null)) !== f[key]) patch[key] = f[key];
          if (!!lik.done !== f.done) patch.done = f.done;
          if (Object.keys(patch).length) { await hk(u, 'PATCH', `/api/tasks/${lik.id}`, patch); endringer++; }
          settMap(x.id, { task: lik.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: hashOppgave(oppdaterRad(lik.id) ?? lik) });
        } else settMap(x.id, { task: lik.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: '' }); // Huske er nyest: sendes under
        continue;
      }
      const r = await hk(u, 'POST', '/api/tasks', { title: f.title, note: f.note, due: f.due, done: f.done, list: L });
      endringer++;
      const ny = oppdaterRad(r.data.item.id);
      settMap(x.id, { task: r.data.item.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: ny ? hashOppgave(ny) : '' });
    }
    const nyeSubs = new Map(); // task_id → subs (lagres samlet)
    const subsFor = (taskId) => { if (!nyeSubs.has(taskId)) nyeSubs.set(taskId, subsAv(rader.get(taskId))); return nyeSubs.get(taskId); };
    for (const x of under) {
      const pm = byGid.get(x.parent), m = byGid.get(x.id);
      if (x.deleted) {
        if (m?.sub_id && rader.has(m.task_id)) { const subs = subsFor(m.task_id), i = subs.findIndex((s) => s.id === m.sub_id); if (i >= 0 && hashSub(subs[i]) === m.hash) subs.splice(i, 1); }
        if (m) taBort(x.id);
        continue;
      }
      if (!pm || pm.sub_id || !rader.has(pm.task_id)) continue;
      const subs = subsFor(pm.task_id), f = fraGoogle(x);
      if (m && m.sub_id && m.task_id === pm.task_id) {
        const s = subs.find((y) => y.id === m.sub_id);
        if (!s || m.etag === x.etag) continue;
        const row = rader.get(pm.task_id);
        if (hashSub(s) !== m.hash && row.updated_at > ms(x.updated)) continue; // Huske er nyest
        s.n = f.title; s.done = f.done;
        settMap(x.id, { task: pm.task_id, sub: s.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: hashSub(s) });
        continue;
      }
      if (m && m.task_id !== pm.task_id && rader.has(m.task_id)) { const gs = subsFor(m.task_id), i = gs.findIndex((s) => s.id === m.sub_id); if (i >= 0) gs.splice(i, 1); taBort(x.id); }
      if ((x.hidden && f.done) || !String(x.title ?? '').trim()) continue;
      const koblet = new Set([...byGid.values()].filter((y) => y.task_id === pm.task_id && y.sub_id).map((y) => y.sub_id));
      let s = subs.find((y) => !koblet.has(y.id) && y.n.trim().toLowerCase() === f.title.toLowerCase());
      if (!s) { s = { id: `s${randomBytes(4).toString('hex')}`, n: f.title, done: f.done }; subs.push(s); } else { s.done = f.done; }
      settMap(x.id, { task: pm.task_id, sub: s.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: hashSub(s) });
    }
    for (const [taskId, subs] of nyeSubs) {
      const row = rader.get(taskId);
      if (!row || JSON.stringify(subsAv(row)) === JSON.stringify(subs)) continue;
      await hk(u, 'PATCH', `/api/tasks/${taskId}`, { subs: subs.slice(0, 50) });
      oppdaterRad(taskId); endringer++;
    }
    // Hele lista hentet: det Google ikke kjenner lenger, er slettet der.
    if (helt) {
      for (const m of [...byGid.values()]) {
        if (sett.has(m.google_id) || m.slettet) continue;
        if (!m.sub_id) await slettIHuske(m);
        else if (rader.has(m.task_id)) {
          const subs = subsAv(rader.get(m.task_id)), s = subs.find((y) => y.id === m.sub_id);
          if (s && hashSub(s) === m.hash) { await hk(u, 'PATCH', `/api/tasks/${m.task_id}`, { subs: subs.filter((y) => y.id !== m.sub_id) }); oppdaterRad(m.task_id); endringer++; }
          taBort(m.google_id);
        } else taBort(m.google_id);
      }
    }

    // 2. Fra Huske til Google. Lest på nytt: en gjentakelse som ble gjort ferdig i Google, har fått neste forekomst.
    rader = radene();
    const base = `/lists/${encodeURIComponent(tl)}/tasks`;
    let nyFraHuske = false;
    const nyIGoogle = async (body, query = null) => g(u, 'POST', base, { body, query });
    for (const row of [...rader.values()].sort((a, b) => (a.pos ?? Infinity) - (b.pos ?? Infinity) || a.created_at - b.created_at || a.id - b.id)) {
      let m = topp(row.id);
      if (m?.slettet) continue;
      if (!m) {
        if (row.archived_at) continue;
        const x = await nyIGoogle(tilGoogle(row));
        settMap(x.id, { task: row.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: hashOppgave(row) });
        m = byGid.get(x.id); nyFraHuske = true;
      } else if (m.hash !== hashOppgave(row)) {
        let x;
        try { x = await g(u, 'PATCH', `${base}/${encodeURIComponent(m.google_id)}`, { body: tilGoogle(row) }); }
        catch (e) { if (e.status !== 404) throw e; taBortOppgave(row.id); x = await nyIGoogle(tilGoogle(row)); }
        settMap(x.id, { task: row.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: hashOppgave(row) });
        m = byGid.get(x.id);
      }
      // Deloppgavene
      const subs = subsAv(row), ids = new Set(subs.map((s) => s.id));
      let forrige = null;
      for (const s of subs) {
        const sm = [...byGid.values()].find((y) => y.task_id === row.id && y.sub_id === s.id);
        if (!sm) {
          if (row.archived_at) continue;
          const x = await nyIGoogle(subTilGoogle(s), { parent: m.google_id, ...(forrige ? { previous: forrige } : {}) });
          settMap(x.id, { task: row.id, sub: s.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: hashSub(s) });
          forrige = x.id; continue;
        }
        if (sm.hash !== hashSub(s)) {
          try {
            const x = await g(u, 'PATCH', `${base}/${encodeURIComponent(sm.google_id)}`, { body: subTilGoogle(s) });
            settMap(x.id, { task: row.id, sub: s.id, etag: x.etag, gu: ms(x.updated), pos: x.position, hash: hashSub(s) });
          } catch (e) { if (e.status !== 404) throw e; taBort(sm.google_id); }
        }
        forrige = sm.google_id;
      }
      for (const sm of [...byGid.values()].filter((y) => y.task_id === row.id && y.sub_id && !ids.has(y.sub_id))) {
        try { await g(u, 'DELETE', `${base}/${encodeURIComponent(sm.google_id)}`); } catch (e) { if (e.status !== 404) throw e; }
        taBort(sm.google_id);
      }
    }
    // Slettet i Huske, eller flyttet til en annen liste: slettes i Google (underoppgavene følger med).
    for (const m of [...byGid.values()].filter((y) => !y.sub_id && !rader.has(y.task_id))) {
      try { await g(u, 'DELETE', `${base}/${encodeURIComponent(m.google_id)}`); } catch (e) { if (e.status !== 404) throw e; }
      taBortOppgave(m.task_id);
    }

    // 3. Rekkefølgen på de åpne oppgavene.
    const åpne = [...rader.values()].filter((r) => !r.done && !r.archived_at && topp(r.id) && !topp(r.id).slettet);
    const huske = åpne.sort((a, b) => (a.pos ?? Infinity) - (b.pos ?? Infinity) || a.created_at - b.created_at || a.id - b.id).map((r) => topp(r.id).google_id);
    const google = huske.map((gid) => byGid.get(gid)).sort(etterPosisjon).map((m) => m.google_id);
    const sist = parseArr(k.rekkefolge);
    let endelig = huske;
    if (!like(huske, google)) {
      const iSist = new Set(sist), iH = new Set(huske);
      const huskeFlyttet = nyFraHuske || !like(huske.filter((x) => iSist.has(x)), sist.filter((x) => iH.has(x)));
      if (!huskeFlyttet) {
        // Flyttet eller lagt til i Google: samme rekkefølge i Huske.
        await hk(u, 'PUT', `/api/huske/lists/${encodeURIComponent(L)}/order`, { ids: google.map((gid) => byGid.get(gid).task_id) });
        endringer++; endelig = google;
      } else {
        // Flyttet eller lagt til i Huske: flytt i Google.
        const cur = [...google];
        for (let i = 0; i < huske.length; i++) {
          if (cur[i] === huske[i]) continue;
          const x = await g(u, 'POST', `${base}/${encodeURIComponent(huske[i])}/move`, { query: i ? { previous: huske[i - 1] } : {} });
          const m = byGid.get(huske[i]);
          settMap(huske[i], { task: m.task_id, etag: x?.etag ?? m.etag, gu: x ? ms(x.updated) : m.g_updated, pos: x?.position ?? m.posisjon, hash: m.hash });
          cur.splice(cur.indexOf(huske[i]), 1); cur.splice(i, 0, huske[i]);
        }
      }
    }
    q('UPDATE google_kobling SET updated_min=?, rekkefolge=? WHERE user_id=? AND google_id=?').run(fraStart, JSON.stringify(endelig), u, tl);
    return endringer;
  }

  /* --- Én bruker --- */
  function settFeil(u, e) {
    const tekst = e instanceof GoogleFeil || e instanceof HttpFeil ? e.message : 'Synken feilet. Se loggen på serveren.';
    const pause = e.kode === 'kvote' ? Date.now() + 15 * MIN : e.kode === 'tilbakekalt' || e.kode === 'klient' ? Date.now() + 6 * 60 * MIN : null;
    q('UPDATE google_konto SET sist_feil=?, feil_at=?, pause_til=? WHERE user_id=?').run(tekst, Date.now(), pause, u);
    if (!(e instanceof GoogleFeil || e instanceof HttpFeil)) log(`Google Tasks for ${u}: ${e.stack || e.message}`);
    else log(`Google Tasks for ${u}: ${e.message}`);
  }
  /** Synker alle koblede lister for brukeren. Kjører aldri to ganger samtidig for samme bruker. */
  function synkBruker(u, { manuell = false, helt = false } = {}) {
    if (kjører.has(u)) { igjen.add(u); return kjører.get(u); }
    const p = (async () => {
      const k = konto(u);
      if (!k) return { ok: false, feil: 'Ikke koblet til' };
      if (!manuell && k.pause_til && k.pause_til > Date.now()) return { ok: false, feil: k.sist_feil, pause: true };
      const start = Date.now(), heltNå = helt || manuell || !k.helt_at || start - k.helt_at > HELT_HVER_MS;
      let endringer = 0;
      try {
        for (const kob of koblinger(u)) {
          if (!q('SELECT 1 FROM hl_task_lists WHERE id=?').get(kob.list_id)) { q('DELETE FROM google_map WHERE user_id=? AND google_liste=?').run(u, kob.google_id); q('DELETE FROM google_kobling WHERE user_id=? AND google_id=?').run(u, kob.google_id); continue; }
          endringer += await synkListe(u, kob, heltNå);
        }
        q(`UPDATE google_konto SET sist_synket=?, sist_feil=NULL, feil_at=NULL, pause_til=NULL${heltNå ? ', helt_at=?' : ''} WHERE user_id=?`).run(...(heltNå ? [start, start, u] : [start, u]));
        return { ok: true, endringer };
      } catch (e) { settFeil(u, e); return { ok: false, feil: konto(u)?.sist_feil ?? e.message }; }
    })().finally(() => { kjører.delete(u); if (igjen.delete(u)) planlegg(u, 500); });
    kjører.set(u, p);
    return p;
  }
  function planlegg(u, vente = DEBOUNCE_MS) {
    if (!kontoer.has(u)) return;
    clearTimeout(timere.get(u));
    const t = setTimeout(() => { timere.delete(u); synkBruker(u).catch(() => {}); }, vente);
    t.unref?.();
    timere.set(u, t);
  }
  async function synkAlle() { for (const u of [...kontoer]) await synkBruker(u).catch(() => {}); }

  // Endringer i Huske: synk et par sekunder etter (debounce). Endringene synken selv gjør, teller ikke.
  const fjernLytter = påEndring((payload, ids) => {
    if (bruker > 0 || !kontoer.size || !Array.isArray(ids)) return;
    if (!['created', 'updated', 'deleted', 'cleared', 'order'].includes(payload?.action)) return;
    for (const u of ids) if (kontoer.has(u)) planlegg(u);
  });
  registerJob('huske.google', 5 * MIN, () => synkAlle(), { note: 'Skjold Huske: synk med Google Tasks', firstRunAfterMs: 30_000 });

  async function kobleFra(u) {
    const k = konto(u), refresh = k ? apne(k.refresh) : null;
    if (refresh) { try { await hent(REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: refresh }).toString(), signal: AbortSignal.timeout(8000) }); } catch { /* fjernes uansett her */ } }
    db.transaction(() => { for (const t of ['google_map', 'google_kobling', 'google_konto']) q(`DELETE FROM ${t} WHERE user_id=?`).run(u); })();
    tokens.delete(u); kontoer.delete(u); clearTimeout(timere.get(u)); timere.delete(u);
    return { ok: true };
  }

  function status(u, req) {
    const k = konto(u), iso = (t) => (t ? new Date(t).toISOString() : null);
    return { klientKlar: !!googleKlient(), redirectUri: redirectFor(req), koblet: !!k, synker: kjører.has(u), sistSynket: iso(k?.sist_synket), feil: k?.sist_feil ?? null,
      feilAt: iso(k?.feil_at), pauseTil: k?.pause_til && k.pause_til > Date.now() ? iso(k.pause_til) : null, koblinger: k ? koblingerUt(u) : [] };
  }
  async function lister(u) {
    const [gl, hl] = await Promise.all([googleLister(u), huskeLister(u)]);
    return { google: gl.map((x) => ({ id: x.id, navn: x.title })), huske: hl.map((l) => ({ id: l.id, navn: l.name })), koblinger: koblingerUt(u) };
  }

  return { start, callback, status, lister, settKoblinger, standardKoblinger, synkBruker, synkAlle, kobleFra, redirectFor, planlegg,
    stopp() { fjernLytter(); for (const t of timere.values()) clearTimeout(t); timere.clear(); } };
}
