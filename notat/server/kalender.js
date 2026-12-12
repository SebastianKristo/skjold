import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { lagTryggFetch } from './trygg-tilkobling.js';

// Synk mellom Skjold Notat og Skjold Kalender (i Skjoldlab). Alt er per bruker.
//
// Notat → Kalender: Skjold Kalender leser datoene i databasene dine med en egen nøkkel som bare gjelder
// /api/kalender/notat/* (scope «kalender» i api_tokens). Endrer du tittel eller dato i Kalender, skrives det tilbake hit.
//   GET  /api/kalender/notat/status                → {ok, name}
//   GET  /api/kalender/notat/hendelser?from&to     → {events:[{id, title, date, time, database, dbId, status, updated}]}
//   POST /api/kalender/notat/rad {id, title?, date?, remove?} → {ok, event}   (remove tar bare bort datoen, ikke siden)
//
// Kalender → Notat: du kobler Notat til Skjoldlab med adressen og en nøkkel laget i Skjold Kalender. Nøkkelen lagres
// kryptert her og sendes aldri tilbake til appen. Notat viser hendelsene i Kalender og kan lage, endre og slette egne hendelser.
//   GET  /api/kalender/kobling                     → {connected, url, error, checkedAt}
//   POST /api/kalender/kobling {url, token} | {remove:true}
//   POST /api/kalender/nokkel                      → {token}   (vises én gang; erstatter en eldre nøkkel for Kalender)
//   GET  /api/kalender/skjold?from&to              → {connected, events:[…], error?}
//   POST /api/kalender/skjold {action:'create'|'update'|'delete', id?, title, date, start?, end?, allDay?, location?, note?}
//
// Adresser på lokalnettet (192.168.x, *.local, Docker-navn …) kan bare legges inn av en administrator. Når en administrator
// kobler til en slik adresse, godkjennes verten for alle (innstillingen kalender_hosts).

export const SCOPE = 'kalender';
export const SCOPED_PREFIX = '/api/kalender/notat/';
const DATE = /^\d{4}-\d{2}-\d{2}$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_RANGE_DAYS = 800, MAX_BYTES = 5 * 1024 * 1024;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const addDays = (d, n) => { const [y, m, day] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const osloToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** En nøkkel med scope «kalender» får bare bruke /api/kalender/notat/*. */
export const scopeAllows = (scope, url) => !scope || String(url || '').split('?')[0].startsWith(SCOPED_PREFIX);

/** Adressen til Skjoldlab uten skråstrek til slutt, eller null. Bare http og https, ingen brukernavn i adressen. */
export function normalizeBase(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    return (u.origin + u.pathname).replace(/\/+$/, '');
  } catch { return null; }
}

// Private, lokale og spesielle adresser (samme liste som Skjoldlab bruker for iCal). IPv4 pakket i IPv6 sjekkes som
// IPv4, også på heksform (::ffff:a9fe:a9fe = 169.254.169.254). Det som ikke er en IP-adresse, regnes som privat.
const PRIVAT = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.168.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]]) PRIVAT.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVAT.addSubnet(a, p, 'ipv6');
export function privateIp(ip) {
  const s = String(ip).toLowerCase().replace(/^\[|\]$/g, ''), f = net.isIP(s);
  return !f || PRIVAT.check(s, f === 4 ? 'ipv4' : 'ipv6');
}
const LOCAL_NAME = /^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.lan|.*\.home\.arpa)$/i;
export async function isLocalHost(host, lookup = (h) => dns.lookup(h, { all: true, verbatim: true })) {
  const h = String(host).replace(/^\[|\]$/g, '').toLowerCase();
  if (LOCAL_NAME.test(h)) return true;
  if (net.isIP(h)) return privateIp(h);
  if (!h.includes('.')) return true; // Docker-navn og lignende
  try { return (await lookup(h)).some(x => privateIp(x.address)); } catch { return false; }
}

/** Datoene i databasene (de samme som vises i Kalender i Notat). Databaser med «Vis i Skjold Kalender» av, tas ikke med. */
export function rowEvents(ws, { from, to } = {}) {
  const pages = ws?.pages || {}, out = [];
  for (const [id, r] of Object.entries(pages)) {
    const dbp = r?.rowOf && pages[r.rowOf];
    if (!dbp?.schema || r.trashed || dbp.trashed || dbp.schema.skjoldKalender === false) continue;
    const props = dbp.schema.props || [], dp = props.find(p => p.type === 'date');
    const v = dp && r.vals?.[dp.id];
    const m = typeof v === 'string' && v.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/);
    if (!m) continue;
    const date = m[1], time = m[2] && HM.test(m[2]) ? m[2] : null;
    if ((from && date < from) || (to && date > to)) continue;
    const sp = props.find(p => p.type === 'select' && /^status$/i.test(p.name)) || props.find(p => p.type === 'select');
    out.push({ id, title: String(r.title || 'Uten tittel').slice(0, 200), date, time, database: dbp.title || 'Database', dbId: r.rowOf,
      status: sp && typeof r.vals?.[sp.id] === 'string' ? r.vals[sp.id] : null, updated: r.t || null });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title, 'nb'));
}

/** Endrer en rad: ny tittel og/eller dato, eller tar bort datoen (remove). → {pages} med endringen, eller {error, status}. */
export function applyRowEdit(ws, { id, title, date, remove }) {
  const pages = ws?.pages || {}, r = pages[id], dbp = r?.rowOf && pages[r.rowOf];
  if (!dbp?.schema || r.trashed) return { error: 'Fant ikke raden', status: 404 };
  const dp = (dbp.schema.props || []).find(p => p.type === 'date');
  if (!dp) return { error: 'Databasen har ingen dato', status: 400 };
  if (dbp.locked) return { error: 'Databasen er låst i Skjold Notat', status: 403 };
  const next = { ...r, vals: { ...(r.vals || {}) }, t: Date.now() };
  if (title !== undefined) { const t = String(title ?? '').replace(/\s+/g, ' ').trim(); if (!t || t.length > 200) return { error: 'Tittelen må være 1–200 tegn', status: 400 }; next.title = t; }
  if (remove) delete next.vals[dp.id];
  else if (date !== undefined) {
    const m = String(date).match(/^(\d{4}-\d{2}-\d{2})(T([01]\d|2[0-3]):[0-5]\d)?$/);
    if (!m) return { error: 'Ugyldig dato (YYYY-MM-DD)', status: 400 };
    next.vals[dp.id] = m[0];
  }
  return { pages: { ...pages, [id]: next } };
}

const rangeOf = (q, { back = 60, ahead = 400 } = {}) => {
  const t = osloToday();
  let from = DATE.test(q.get('from') || '') ? q.get('from') : addDays(t, -back);
  let to = DATE.test(q.get('to') || '') ? q.get('to') : addDays(t, ahead);
  if (to < from) to = from;
  if (to > addDays(from, MAX_RANGE_DAYS)) to = addDays(from, MAX_RANGE_DAYS);
  return { from, to };
};

export function createKalender({ db, send, readJson, audit = () => {}, isAdmin, saveWs, workspace, encrypt, decrypt, settings, saveSetting, fetchImpl, offentligFetchImpl, lookup }) {
  const vanligFetch = fetchImpl || ((u, i) => fetch(u, i));
  // Verter som ikke er godkjent, ble sjekket med et oppslag. Navnet kan peke et annet sted når det kobles til
  // (DNS-rebinding), så for dem sjekkes IP-adressen også ved selve tilkoblingen. Godkjente verter hentes som før.
  const vernetFetch = offentligFetchImpl || fetchImpl || lagTryggFetch({ forbudt: privateIp,
    slåOpp: lookup ? async h => (await lookup(h)).map(x => x.address) : undefined });
  const approvedHosts = () => String(settings.kalender_hosts || '').split(/[\s,]+/).filter(Boolean).map(s => s.toLowerCase());
  /** 'godkjent' (eieren har godkjent verten), 'offentlig' (verten peker ut på nettet) eller false. */
  async function hostOk(uid, base) {
    const host = new URL(base).hostname.toLowerCase();
    if (approvedHosts().includes(host)) return 'godkjent';
    if (!(await isLocalHost(host, lookup))) return 'offentlig';
    if (!(await isAdmin(uid))) return false;
    await saveSetting('kalender_hosts', [...approvedHosts(), host].join(' '));
    return 'godkjent';
  }
  const koblingOf = async uid => (await db.query('SELECT url, token, checked_at, error FROM kalender_kobling WHERE user_id=$1', [uid])).rows[0] || null;

  // Kall mot Skjoldlab med brukerens nøkkel. Omdirigeringer følges ikke (nøkkelen skal bare til verten brukeren la inn).
  async function skjold(uid, path, { method = 'GET', body, kob } = {}) {
    kob = kob || await koblingOf(uid);
    if (!kob) throw Object.assign(new Error('Skjold Kalender er ikke koblet til'), { status: 409 });
    const vert = await hostOk(uid, kob.url);
    if (!vert) throw Object.assign(new Error('Adresser på lokalnettet må godkjennes av en administrator i Skjold Notat.'), { status: 403 });
    let r;
    try {
      r = await (vert === 'offentlig' ? vernetFetch : vanligFetch)(kob.url + path, { method, redirect: 'manual', signal: AbortSignal.timeout(10000),
        headers: { Accept: 'application/json', Authorization: `Bearer ${decrypt(kob.token)}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      if (e?.code === 'EFORBUDT') throw Object.assign(new Error('Adresser på lokalnettet må godkjennes av en administrator i Skjold Notat.'), { status: 403 });
      throw Object.assign(new Error(`Fikk ikke kontakt med Skjoldlab (${e.cause?.code || e.name})`), { status: 502 });
    }
    if (r.status >= 300 && r.status < 400) throw Object.assign(new Error('Skjoldlab svarte med en omdirigering. Bruk den fulle adressen (https://…).'), { status: 502 });
    const text = await r.text();
    if (text.length > MAX_BYTES) throw Object.assign(new Error('Svaret fra Skjoldlab er for stort'), { status: 502 });
    let j = {}; try { j = text ? JSON.parse(text) : {}; } catch { throw Object.assign(new Error('Skjoldlab svarte ikke med JSON. Er adressen riktig?'), { status: 502 }); }
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Skjoldlab avviste nøkkelen. Lag en ny i Skjold Kalender og koble til på nytt.'), { status: 409 });
    if (!r.ok) throw Object.assign(new Error(String(j.error || `Skjoldlab svarte ${r.status}`).slice(0, 300)), { status: r.status === 404 ? 404 : 502 });
    return j;
  }
  const mark = (uid, error) => db.query('UPDATE kalender_kobling SET checked_at=now(), error=$2 WHERE user_id=$1', [uid, error]).catch(() => {});
  const fail = (res, e) => send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });

  const routes = {
    // ----- For Skjold Kalender (nøkkel med scope «kalender», eller vanlig innlogging) -----
    'GET /api/kalender/notat/status': async (req, res) => send(res, 200, { ok: true, name: settings.workspace_name || 'Skjold Notat' }),
    'GET /api/kalender/notat/hendelser': async (req, res, uid) => {
      const { from, to } = rangeOf(new URL(req.url, 'http://x').searchParams);
      send(res, 200, { from, to, events: rowEvents(await workspace(uid), { from, to }) });
    },
    'POST /api/kalender/notat/rad': async (req, res, uid) => {
      const b = await readJson(req);
      if (typeof b.id !== 'string' || !b.id) return send(res, 400, { error: 'id mangler' });
      const pre = applyRowEdit(await workspace(uid), b);
      if (pre.error) return send(res, pre.status, { error: pre.error });
      let err = null;
      await saveWs(uid, d => { const r = applyRowEdit(d, b); if (r.error) { err = r; return d; } return { ...d, pages: r.pages }; });
      if (err) return send(res, err.status, { error: err.error });
      audit(uid, 'kalender_rad', b.id);
      send(res, 200, { ok: true, event: rowEvents(await workspace(uid)).find(e => e.id === b.id) || null });
    },

    // ----- For brukeren i Notat -----
    'GET /api/kalender/kobling': async (req, res, uid) => {
      const k = await koblingOf(uid);
      send(res, 200, k ? { connected: true, url: k.url, checkedAt: k.checked_at, error: k.error || null } : { connected: false });
    },
    'POST /api/kalender/kobling': async (req, res, uid) => {
      const b = await readJson(req);
      if (b.remove) { await db.query('DELETE FROM kalender_kobling WHERE user_id=$1', [uid]); audit(uid, 'kalender_frakoblet', ''); return send(res, 200, { connected: false }); }
      const url = normalizeBase(b.url), token = String(b.token || '').trim();
      if (!url) return send(res, 400, { error: 'Skriv adressen til Skjoldlab, for eksempel https://lab.eksempel.no' });
      if (!/^fh_[A-Za-z0-9_-]{20,}$/.test(token)) return send(res, 400, { error: 'Lim inn nøkkelen fra Skjold Kalender (den starter med fh_)' });
      const kob = { url, token: encrypt(token) };
      try { await skjold(uid, '/api/kalender/notat/hendelser?from=' + osloToday() + '&to=' + osloToday(), { kob }); }
      catch (e) { return send(res, e.status === 403 ? 403 : 400, { error: e.message }); }
      await db.query(`INSERT INTO kalender_kobling(user_id, url, token, checked_at, error) VALUES ($1,$2,$3,now(),NULL)
        ON CONFLICT (user_id) DO UPDATE SET url=$2, token=$3, checked_at=now(), error=NULL`, [uid, url, kob.token]);
      audit(uid, 'kalender_koblet', url);
      send(res, 200, { connected: true, url, error: null });
    },
    'POST /api/kalender/nokkel': async (req, res, uid) => {
      if (String(req.headers.authorization || '').replace(/^Bearer /, '').startsWith('marg_')) return send(res, 403, { error: 'Logg inn i appen for å lage en nøkkel' });
      await db.query('DELETE FROM api_tokens WHERE user_id=$1 AND scope=$2', [uid, SCOPE]);
      const token = 'marg_' + crypto.randomBytes(24).toString('base64url');
      await db.query('INSERT INTO api_tokens(token_hash, user_id, name, scope) VALUES ($1,$2,$3,$4)', [sha(token), uid, 'Skjold Kalender', SCOPE]);
      audit(uid, 'kalender_nokkel', '');
      send(res, 200, { token });
    },
    'GET /api/kalender/skjold': async (req, res, uid) => {
      const kob = await koblingOf(uid);
      if (!kob) return send(res, 200, { connected: false, events: [] });
      const { from, to } = rangeOf(new URL(req.url, 'http://x').searchParams);
      try {
        const j = await skjold(uid, `/api/kalender/notat/hendelser?from=${from}&to=${to}`, { kob });
        mark(uid, null);
        send(res, 200, { connected: true, from, to, events: (Array.isArray(j.events) ? j.events : []).map(e => ({ ...e, source: 'skjold' })) });
      } catch (e) { mark(uid, e.message); send(res, 200, { connected: true, events: [], error: e.message }); }
    },
    'POST /api/kalender/skjold': async (req, res, uid) => {
      const b = await readJson(req);
      const fields = {};
      for (const k of ['title', 'date', 'start', 'end', 'allDay', 'location', 'note']) if (b[k] !== undefined) fields[k] = b[k];
      if (fields.date !== undefined && !DATE.test(String(fields.date))) return send(res, 400, { error: 'Ugyldig dato (YYYY-MM-DD)' });
      for (const k of ['start', 'end']) if (fields[k] != null && fields[k] !== '' && !HM.test(String(fields[k]))) return send(res, 400, { error: 'Ugyldig klokkeslett (HH:MM)' });
      const id = typeof b.id === 'string' ? b.id : '';
      try {
        let j;
        if (b.action === 'create') j = await skjold(uid, '/api/kalender/notat/hendelser', { method: 'POST', body: fields });
        else if (b.action === 'update' && id) j = await skjold(uid, `/api/kalender/notat/hendelser/${encodeURIComponent(id)}`, { method: 'PATCH', body: fields });
        else if (b.action === 'delete' && id) j = await skjold(uid, `/api/kalender/notat/hendelser/${encodeURIComponent(id)}`, { method: 'DELETE' });
        else return send(res, 400, { error: 'Ukjent handling' });
        audit(uid, 'kalender_skjold_' + b.action, id);
        send(res, 200, { ok: true, event: j.event ? { ...j.event, source: 'skjold' } : null });
      } catch (e) { fail(res, e); }
    }
  };
  return { routes };
}
