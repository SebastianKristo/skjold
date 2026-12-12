import crypto from 'node:crypto';

// Google Kalender fra Skjold-kontoen. Brukeren kobler Google Kalender én gang til Skjold-kontoen i Skjold Cloud, og Notat
// bruker den koblingen uten å koble Google på nytt. Krever at Notat er koblet til Skjold Cloud (skjold.js) og at brukeren har
// en Skjold-konto (users.skjold_sub, fra «Logg inn med Skjold» eller «Koble til Skjold-konto»).
//
// Notat henter korte tilgangstokens fra Skjold Cloud for brukerens sub:
//   POST <Cloud>/api/cloud/servers/<id>/google/konto-token {sub, return_url?} (Basic server_id:server_secret)
//   → {access_token, expires_in, scope, token_type, email}, eller 403 consent_required {connected, url} (samtykkesiden).
// Tokenet holdes bare i minnet til det går ut. Det lagres aldri, logges aldri og sendes aldri til appen. Refresh-tokenet
// forlater aldri Skjold Cloud. Her lagres bare at brukeren bruker koblingen (tabellen google_konto, med e-post og feil).
//
//   GET  /api/google/konto                     → {available, reason?, connected, email, error}
//   POST /api/google/konto {app?} | {remove:true} → {ok, …status} | {consent:true, url} (samtykkesiden i Skjold Cloud)
//   GET  /api/google/konto/callback?state&app?&google_konto=ok|avvist   (åpen; Skjold Cloud sender nettleseren hit.
//        Appene (app=1) sendes tilbake til skjoldnotat://, som lukker innloggingsvinduet; nettleseren lukker fanen.)
//   GET  /api/google/hendelser?from&to         → {connected, events:[{id, title, date, allDay, startTime, endTime, location, editable}], error?}
//   POST /api/google/hendelser {action:'create'|'update'|'delete', id?, title, date, start?, end?}
// Hendelsene hentes rett fra Google Calendar API (hovedkalenderen, «primary») med tilgangstokenet. Dato og klokkeslett
// regnes om til Oslo-tid her, så appen viser det serveren sender.
//
// Automatisk: har brukeren koblet Google Kalender til Skjold-kontoen, og Notat allerede har lov, tas den i bruk første gang
// kalenderen åpnes, uten at brukeren må trykke noe her. Mangler bare samtykket for Notat, sier kalenderen det med en knapp
// (tilbud). «Slutt å bruke» huskes (google_konto.av), så den slås ikke på igjen av seg selv.

const GCAL = 'https://www.googleapis.com/calendar/v3';
const TZ = 'Europe/Oslo';
const DATE = /^\d{4}-\d{2}-\d{2}$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_RANGE_DAYS = 400;
const addDays = (d, n) => { const [y, m, day] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10); };
const osloToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const OSLO = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Et tidspunkt som Oslo-dato og -klokkeslett. */
export function osloParts(iso) {
  const p = Object.fromEntries(OSLO.formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
/** Midnatt i Oslo for en dato, som ISO-tid med riktig forskyvning (sommertid og vintertid). */
export function osloMidnight(date) {
  const guess = new Date(date + 'T00:00:00Z');
  const { date: d, time } = osloParts(guess.toISOString());
  const [h, m] = time.split(':').map(Number);
  const offsetMin = (d === date ? 0 : d > date ? 24 * 60 : -24 * 60) + h * 60 + m;
  return new Date(guess.getTime() - offsetMin * 60000).toISOString();
}

/** En hendelse fra Google som det appen viser. Heldagshendelser over flere dager vises på første dag. Gjentakende hendelser
 *  og andres invitasjoner kan bare leses her. */
export function fromGoogle(e) {
  if (!e?.id || e.status === 'cancelled') return null;
  const allDay = !!e.start?.date;
  let date, startTime = null, endTime = null;
  if (allDay) date = e.start.date;
  else if (e.start?.dateTime) {
    const s = osloParts(e.start.dateTime);
    date = s.date; startTime = s.time;
    if (e.end?.dateTime) { const en = osloParts(e.end.dateTime); endTime = en.date === s.date ? en.time : null; }
  } else return null;
  return { id: String(e.id), title: String(e.summary || 'Uten tittel').slice(0, 200), date, allDay, startTime, endTime,
    location: e.location ? String(e.location).slice(0, 200) : null, editable: !e.recurringEventId && (!e.organizer || e.organizer.self === true || e.guestsCanModify === true) };
}

/** Feltene til Google for en ny eller endret hendelse. → {body} eller {error}. */
export function toGoogle({ title, date, start, end, allDay }, { partial = false } = {}) {
  const body = {};
  if (title !== undefined || !partial) {
    const t = String(title ?? '').replace(/\s+/g, ' ').trim();
    if (!t || t.length > 200) return { error: 'Tittelen må være 1–200 tegn' };
    body.summary = t;
  }
  if (date !== undefined || !partial) {
    if (!DATE.test(String(date || ''))) return { error: 'Ugyldig dato (YYYY-MM-DD)' };
    for (const x of [start, end]) if (x != null && x !== '' && !HM.test(String(x))) return { error: 'Ugyldig klokkeslett (HH:MM)' };
    if (allDay || !start) { body.start = { date }; body.end = { date: addDays(date, 1) }; }
    else {
      let stop = end && end > start ? end : null;
      if (!stop) { const [h, m] = start.split(':').map(Number); stop = h >= 23 ? '23:59' : `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
      body.start = { dateTime: `${date}T${start}:00`, timeZone: TZ };
      body.end = { dateTime: `${date}T${stop}:00`, timeZone: TZ };
    }
  }
  return { body };
}

const err = (message, status, extra = {}) => Object.assign(new Error(message), { status, ...extra });

export function createGoogle({ db, send, readJson, audit = () => {}, skjold, publicBase = () => '', fetchImpl = (u, i) => fetch(u, i), log = console }) {
  const cache = new Map();     // user_id → { token, exp } (bare i minnet)
  const pending = new Map();   // state → { uid, exp }
  const sweep = () => { const t = Date.now(); for (const [k, v] of pending) if (v.exp < t) pending.delete(k); };

  const subOf = async uid => (await db.query('SELECT skjold_sub FROM users WHERE id=$1', [uid])).rows[0]?.skjold_sub || null;
  // En rad med av=true betyr at brukeren har valgt «Slutt å bruke»: da er koblingen ikke i bruk, og den slås ikke på automatisk.
  const rowOf = async uid => { const r = (await db.query('SELECT email, error, av FROM google_konto WHERE user_id=$1', [uid])).rows[0]; return r && !r.av ? r : null; };
  const avOf = async uid => !!(await db.query('SELECT email, error, av FROM google_konto WHERE user_id=$1', [uid])).rows[0]?.av;
  const save = (uid, email) => db.query(`INSERT INTO google_konto(user_id, email, error, av, updated_at) VALUES ($1,$2,NULL,false,now())
    ON CONFLICT (user_id) DO UPDATE SET email=coalesce($2, google_konto.email), error=NULL, av=false, updated_at=now()`, [uid, email || null]);
  const drop = async (uid, error) => { cache.delete(uid); await db.query('DELETE FROM google_konto WHERE user_id=$1', [uid]); if (error) log.warn(`Google Kalender (bruker ${uid}): ${error}`); };

  // «Slutt å bruke»: raden blir stående med av=true, så den automatiske koblingen ikke slår den på igjen.
  const skruAv = async uid => { cache.delete(uid); auto.delete(uid);
    await db.query(`INSERT INTO google_konto(user_id, email, error, av, updated_at) VALUES ($1,NULL,NULL,true,now())
      ON CONFLICT (user_id) DO UPDATE SET email=NULL, error=NULL, av=true, updated_at=now()`, [uid]); };

  // Automatisk bruk når Google Kalender alt er koblet til Skjold-kontoen. Svaret huskes en stund, så Skjold Cloud ikke spørres
  // hver gang kalenderen åpnes. → {koblet:true} | {tilbud:true} (koblet i Skjold Cloud, men Notat mangler samtykke) | {}
  const auto = new Map();   // user_id → { svar, exp }
  async function autoKobling(uid) {
    const hit = auto.get(uid);
    if (hit && hit.exp > Date.now()) return hit.svar;
    const husk = (svar, ms) => { auto.set(uid, { svar, exp: Date.now() + ms }); return svar; };
    if (!skjold?.kobling() || (await avOf(uid))) return husk({}, 10 * 60000);
    const sub = await subOf(uid);
    if (!sub) return husk({}, 10 * 60000);
    try {
      const t = await kontoToken(sub);
      cache.set(uid, { token: t.token, exp: Date.now() + t.expiresIn * 1000 });
      await save(uid, t.email);
      audit(uid, 'google_konto_auto', t.email || '');
      auto.delete(uid);
      return { koblet: true };
    } catch (e) {
      if (e.code === 'consent_required') return husk(e.connected ? { tilbud: true } : {}, 10 * 60000);
      return husk({}, 2 * 60000);
    }
  }

  /** Hvorfor knappen ikke kan brukes, eller null. */
  async function hinder(uid) {
    if (!skjold?.kobling()) return 'Notat er ikke koblet til Skjold Cloud. En administrator kobler den til under Innstillinger → Skjold Cloud.';
    if (!(await subOf(uid))) return 'Logg inn med Skjold (eller koble kontoen din til Skjold-kontoen) for å bruke Google Kalender fra Skjold-kontoen.';
    return null;
  }

  // Kall til Skjold Cloud med Notats egen nøkkel. Tokenet går aldri videre til appen.
  async function kontoToken(sub, returnUrl) {
    const k = skjold.kobling();
    if (!k) throw err('Notat er ikke koblet til Skjold Cloud', 409);
    let r;
    try {
      r = await fetchImpl(`${k.url}/api/cloud/servers/${encodeURIComponent(k.server_id)}/google/konto-token`, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15000),
        headers: { Authorization: 'Basic ' + Buffer.from(`${k.server_id}:${k.server_secret}`).toString('base64'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ sub, ...(returnUrl ? { return_url: returnUrl } : {}) })
      });
    } catch { throw err('Fikk ikke kontakt med Skjold Cloud', 502); }
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.access_token) return { token: String(j.access_token), expiresIn: Math.max(60, Number(j.expires_in) || 3600), email: j.email ? String(j.email) : null };
    if (r.status === 403 && j.error === 'consent_required') {
      // Bare samtykkesiden i Skjold Cloud: nettleseren sendes aldri til en annen adresse.
      let url = null;
      try { const u = new URL(String(j.url || '')); if (u.origin === new URL(k.url).origin && u.protocol === 'https:') url = u.toString(); } catch {}
      throw err(j.connected ? 'Gi Notat tilgang til Google Kalender fra Skjold-kontoen.' : 'Koble Google Kalender til Skjold-kontoen først.', 409, { code: 'consent_required', connected: !!j.connected, url });
    }
    if (r.status === 400 && j.error === 'invalid_grant') throw err('Google-tilgangen er trukket tilbake. Trykk «Bruk Google Kalender fra Skjold-kontoen» igjen.', 409, { code: 'invalid_grant' });
    if (r.status === 401) throw err('Skjold Cloud avviste Notat. Koble Notat til Skjold Cloud på nytt.', 502);
    throw err(`Skjold Cloud svarte ${r.status}`, 502);
  }

  // Tilgangstoken for en bruker som bruker koblingen. Mister Notat tilgangen, slutter bruken her med en norsk melding.
  async function accessToken(uid) {
    const hit = cache.get(uid);
    if (hit && hit.exp > Date.now() + 30000) return hit.token;
    if (!(await rowOf(uid))) throw err('Google Kalender fra Skjold-kontoen er ikke i bruk', 409);
    const sub = await subOf(uid);
    if (!sub) { await drop(uid, 'ingen Skjold-konto'); throw err('Kontoen din er ikke lenger koblet til Skjold-kontoen', 409); }
    try {
      const t = await kontoToken(sub);
      cache.set(uid, { token: t.token, exp: Date.now() + t.expiresIn * 1000 });
      return t.token;
    } catch (e) {
      if (e.code === 'consent_required' || e.code === 'invalid_grant') {
        cache.delete(uid);
        const msg = e.code === 'invalid_grant' ? e.message : 'Notat har ikke lenger tilgang til Google Kalender fra Skjold-kontoen. Trykk «Bruk Google Kalender fra Skjold-kontoen» igjen.';
        await db.query('UPDATE google_konto SET error=$2, updated_at=now() WHERE user_id=$1', [uid, msg]);
        throw err(msg, 409, { code: e.code });
      }
      throw e;
    }
  }

  // Kall mot Google Calendar API. 401 → nytt token én gang.
  async function gcal(uid, path, { method = 'GET', body, query } = {}) {
    for (let i = 0; i < 2; i++) {
      const token = await accessToken(uid);
      const u = new URL(GCAL + path);
      for (const [k, v] of Object.entries(query || {})) u.searchParams.set(k, v);
      let r;
      try {
        r = await fetchImpl(u.toString(), { method, signal: AbortSignal.timeout(15000),
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      } catch { throw err('Fikk ikke kontakt med Google Kalender', 502); }
      if (r.status === 401 && i === 0) { cache.delete(uid); continue; }
      if (r.status === 204) return {};
      const j = await r.json().catch(() => ({}));
      if (r.status === 403) throw err('Google Kalender sa nei. Har Skjold-kontoen tilgang til å endre kalenderen?', 403);
      if (r.status === 404 || r.status === 410) throw err('Fant ikke hendelsen i Google Kalender', 404);
      if (!r.ok) throw err(`Google Kalender svarte ${r.status}`, 502);
      return j;
    }
    throw err('Google Kalender avviste tilgangen', 409);
  }

  async function status(uid) {
    const why = await hinder(uid), row = await rowOf(uid);
    return { available: !why, ...(why ? { reason: why } : {}), connected: !why && !!row && !row.error, email: row?.email || null, error: row?.error || null };
  }
  // Adressen Skjold Cloud sender tilbake til. Den må være en adresse Notat har meldt (den offentlige, ellers den vi ble nådd på).
  const callbackBase = req => (skjold.publicUrl?.() || publicBase(req) || '').replace(/\/$/, '');
  const fail = (res, e) => send(res, e.status && e.status < 600 ? e.status : 500, { error: e.message });
  const APP_RETURN = 'skjoldnotat://innlogget';
  const page = (res, code, msg, app = false) => {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Skjold Notat</title><body style="font:16px Sora,-apple-system,system-ui,sans-serif;background:#0b0b0c;color:#f2f2ee;display:grid;place-items:center;height:100vh;margin:0;text-align:center;padding:0 20px"><div><div style="font-size:40px">${code === 200 ? '✓' : 'ⓘ'}</div><p>${String(msg).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</p>${app ? `<p><a href="${APP_RETURN}" style="display:inline-block;margin-top:8px;padding:12px 22px;border-radius:22px;background:#f2f2ee;color:#0b0b0c;text-decoration:none;font-weight:600">Tilbake til Skjold Notat</a></p>` : '<p style="color:#9a9a94;font-size:14px">Gå tilbake til Skjold Notat.</p>'}</div><script>${app ? `setTimeout(()=>{location.href='${APP_RETURN}'},400)` : 'setTimeout(()=>window.close(),1500)'}</script>`);
  };
  const rangeOf = q => {
    const t = osloToday();
    const from = DATE.test(q.get('from') || '') ? q.get('from') : addDays(t, -60);
    let to = DATE.test(q.get('to') || '') ? q.get('to') : addDays(t, 300);
    if (to < from) to = from;
    if (to > addDays(from, MAX_RANGE_DAYS)) to = addDays(from, MAX_RANGE_DAYS);
    return { from, to };
  };

  const routes = {
    'GET /api/google/konto': async (req, res, uid) => send(res, 200, await status(uid)),
    'POST /api/google/konto': async (req, res, uid) => {
      const b = await readJson(req);
      if (b.remove) { await skruAv(uid); audit(uid, 'google_konto_av', ''); return send(res, 200, { ok: true, ...(await status(uid)) }); }
      const why = await hinder(uid);
      if (why) return send(res, 409, { error: why });
      sweep();
      const base = callbackBase(req), state = crypto.randomBytes(18).toString('base64url');
      if (base) pending.set(state, { uid, exp: Date.now() + 10 * 60000 });
      try {
        const t = await kontoToken(await subOf(uid), base ? `${base}/api/google/konto/callback?state=${state}${b.app ? '&app=1' : ''}` : undefined);
        pending.delete(state);
        cache.set(uid, { token: t.token, exp: Date.now() + t.expiresIn * 1000 });
        await save(uid, t.email);
        audit(uid, 'google_konto_på', t.email || '');
        send(res, 200, { ok: true, ...(await status(uid)) });
      } catch (e) {
        if (e.code === 'consent_required' && e.url && base) return send(res, 200, { consent: true, connected: !!e.connected, url: e.url });
        pending.delete(state);
        fail(res, e);
      }
    },
    // Skjold Cloud sender nettleseren hit etter samtykkesiden. Tilstanden binder svaret til brukeren som startet, og tokenet
    // hentes på nytt med Notats egen nøkkel, aldri fra adressen.
    'GET /api/google/konto/callback': async (req, res) => {
      sweep();
      const q = new URL(req.url, 'http://x').searchParams, st = pending.get(q.get('state') || ''), app = q.get('app') === '1';
      if (!st) return page(res, 400, 'Lenken er utløpt. Prøv igjen fra Skjold Notat.', app);
      pending.delete(q.get('state'));
      if (q.get('google_konto') !== 'ok') return page(res, 400, 'Du ga ikke Notat tilgang til Google Kalender. Ingenting er endret.', app);
      try {
        const sub = await subOf(st.uid);
        if (!sub) return page(res, 400, 'Kontoen din i Notat er ikke koblet til Skjold-kontoen.', app);
        const t = await kontoToken(sub);
        cache.set(st.uid, { token: t.token, exp: Date.now() + t.expiresIn * 1000 });
        await save(st.uid, t.email);
        audit(st.uid, 'google_konto_på', t.email || '');
        page(res, 200, 'Notat bruker nå Google Kalender fra Skjold-kontoen.', app);
      } catch (e) { page(res, 400, e.message, app); }
    },
    'GET /api/google/hendelser': async (req, res, uid) => {
      let row = await rowOf(uid);
      if (!row) {
        const a = await autoKobling(uid);
        if (a.koblet) row = await rowOf(uid);
        if (!row) return send(res, 200, { connected: false, events: [], ...(a.tilbud ? { tilbud: true } : {}) });
      }
      // Brukeren har valgt Google Kalender, men det virker ikke nå: si hvorfor, i stedet for en tom kalender uten forklaring.
      // (Før kom feilen bare med det første kallet; etter det ble kalenderen tom i det stille.)
      const why = row.error || (await hinder(uid));
      if (why) return send(res, 200, { connected: false, events: [], error: why });
      const { from, to } = rangeOf(new URL(req.url, 'http://x').searchParams);
      try {
        const events = [];
        let pageToken = '';
        for (let n = 0; n < 5; n++) {
          const j = await gcal(uid, '/calendars/primary/events', { query: { timeMin: osloMidnight(from), timeMax: osloMidnight(addDays(to, 1)), singleEvents: 'true',
            orderBy: 'startTime', maxResults: '250', timeZone: TZ, ...(pageToken ? { pageToken } : {}) } });
          for (const e of j.items || []) { const x = fromGoogle(e); if (x && x.date >= from && x.date <= to) events.push(x); }
          if (!j.nextPageToken) break;
          pageToken = j.nextPageToken;
        }
        send(res, 200, { connected: true, from, to, email: row.email || null, events });
      } catch (e) { send(res, 200, { connected: !(e.code === 'consent_required' || e.code === 'invalid_grant'), events: [], error: e.message }); }
    },
    'POST /api/google/hendelser': async (req, res, uid) => {
      const b = await readJson(req);
      const id = typeof b.id === 'string' && /^[\w-]{1,1024}$/.test(b.id) ? b.id : '';
      try {
        let j;
        if (b.action === 'create' || b.action === 'update') {
          if (b.action === 'update' && !id) return send(res, 400, { error: 'id mangler' });
          const g = toGoogle(b, { partial: b.action === 'update' });
          if (g.error) return send(res, 400, { error: g.error });
          j = b.action === 'create' ? await gcal(uid, '/calendars/primary/events', { method: 'POST', body: g.body })
            : await gcal(uid, `/calendars/primary/events/${encodeURIComponent(id)}`, { method: 'PATCH', body: g.body });
        } else if (b.action === 'delete' && id) j = await gcal(uid, `/calendars/primary/events/${encodeURIComponent(id)}`, { method: 'DELETE' });
        else return send(res, 400, { error: 'Ukjent handling' });
        audit(uid, 'google_' + b.action, id);
        send(res, 200, { ok: true, event: b.action === 'delete' ? null : fromGoogle(j) });
      } catch (e) { fail(res, e); }
    }
  };
  return { routes, publicKeys: ['GET /api/google/konto/callback'] };
}
