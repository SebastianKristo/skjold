// Booking-lenker for kalenderdeling: eieren lager en bookingside («Book hytta», «Book en samtale») med en offentlig lenke.
// Gjesten ser bare ledig eller opptatt, sender en forespørsel med navn og e-post, og eieren godkjenner (eller siden godkjenner
// av seg selv). Godkjent booking gir gjesten en ekte kalenderinvitasjon (utsending.js + ics.js), og bookingen vises i Kalender
// (kilden «Bookinger»). Reglene og ledigheten regnes i booking-regler.js.
//
// Eieren (innlogget, økt eller app-token):
//   GET    /api/kalender/booking/sider → {sider:[side], kalendere:[{id, name}], transport:{klar, via, melding}}
//   POST   /api/kalender/booking/sider {tittel, beskrivelse?, sted?, regler, kalendere?:[id], passord?, autoGodkjenn?, aktiv?} → {side} (201)
//   PATCH  /api/kalender/booking/sider/:id (samme felt; passord:'' fjerner passordet) → {side}
//   DELETE /api/kalender/booking/sider/:id → {ok}  (godkjente bookinger blir stående i Kalender)
//   POST   /api/kalender/booking/sider/:id/ny-lenke → {side}  (den gamle lenken slutter å virke)
//   GET    /api/kalender/booking/sider/:id/ledighet → det gjesten ser (forhåndsvisning)
//   GET    /api/kalender/booking/foresporsler[?status=venter|godkjent|avslatt|avlyst] → {foresporsler:[…], venter}
//   POST   /api/kalender/booking/foresporsler/:id/godkjenn | /avslaa {melding?} | /avlys {melding?} → {foresporsel, epost?}
//   side = {id, tittel, beskrivelse, sted, type, regler, reglerTekst, kalendere, passord:bool, autoGodkjenn, aktiv, lenke, sti, venter}
//
// Gjesten (uten innlogging, montert FØR secureHeaders med egen streng CSP: ingen skript):
//   GET  /book/:token                → siden: passordskjema, eller ledige tider/uker og skjemaet
//   POST /book/:token/passord        → riktig passord gir en signert informasjonskapsel (12 timer) for denne siden
//   POST /book/:token                → forespørselen (valg, navn, e-post, melding). Honningkrukke (feltet «nettside» skal være
//                                       tomt) og tidssjekk (skjemaet må ha vært åpent i minst 3 sekunder, høyst 2 timer).
//                                       Takstgrense: 5 forespørsler per 10 minutter per adresse, 30 per time per side.
//
// Lenken er /book/<slug>.<signatur>: slug er tilfeldig (80 bit), signaturen er HMAC-SHA256 med serverhemmeligheten over
// slug og lenkeversjonen. «Ny lenke» gir ny slug og ny versjon, så den gamle lenken og gamle passordkapsler slutter å virke.
import { Hono } from 'hono';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getCookie, setCookie } from 'hono/cookie';
import { db, q } from '../db.js';
import { userInfo, clientIp, cookieSecure } from '../auth/session.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { sessionSecret86 } from '../auth/server-secret.js';
import { authOrToken } from '../mobile.js';
import { notifyUser } from '../notify.js';
import { serverUrls47 } from '../system/server-urls.js';
import { eventsFor, addEventSource } from './events.js';
import { buildInviteIcs } from './ics.js';
import { naarTekst } from './invitasjon-epost.js';
import { sendKalenderEpost, utsendingStatus, transport, arrangor, ikkeKlarTekst } from './utsending.js';
import { normaliserRegler, reglerTekst, opptattFra, ledighet, sjekkForesporsel, leggTilDager, ukedag } from './booking-regler.js';
import { osloParts } from '../dates/oslo.js';
import { dtf } from '../intl-format.js';

db.exec(`CREATE TABLE IF NOT EXISTS kal_booking_side (id TEXT PRIMARY KEY, eier TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, versjon INTEGER NOT NULL DEFAULT 1,
  tittel TEXT NOT NULL, beskrivelse TEXT NOT NULL DEFAULT '', sted TEXT NOT NULL DEFAULT '', regler TEXT NOT NULL, kalendere TEXT NOT NULL DEFAULT '[]',
  passord TEXT, auto INTEGER NOT NULL DEFAULT 0, aktiv INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS kal_booking_side_eier ON kal_booking_side(eier);
CREATE TABLE IF NOT EXISTS kal_booking (id INTEGER PRIMARY KEY AUTOINCREMENT, side_id TEXT NOT NULL, eier TEXT NOT NULL, start INTEGER NOT NULL, slutt INTEGER NOT NULL,
  fra TEXT, til TEXT, navn TEXT NOT NULL, epost TEXT NOT NULL, melding TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'venter', seq INTEGER NOT NULL DEFAULT 0,
  epost_status TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL, avgjort INTEGER);
CREATE INDEX IF NOT EXISTS kal_booking_per_side ON kal_booking(side_id, status);
CREATE INDEX IF NOT EXISTS kal_booking_per_eier ON kal_booking(eier, status);`);

const EMAIL = /^[^\s@<>()",;]{1,64}@[^\s@<>()",;]{1,190}\.[a-z]{2,24}$/i;
const STATUS = ['venter', 'godkjent', 'avslatt', 'avlyst'];
const STATUS_TEKST = { venter: 'Venter', godkjent: 'Godkjent', avslatt: 'Avslått', avlyst: 'Avlyst' };
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, n);
const enLinje = (v, n) => clean(v, n).replace(/[\r\n]+/g, ' ');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/* ---------------- Signering ---------------- */

const nokkel = () => createHmac('sha256', sessionSecret86('homelab-kalender-booking')).update('skjold-kalender-booking-v1').digest();
const sign = (s, n = 22) => createHmac('sha256', nokkel()).update(s).digest('base64url').slice(0, n);
const likt = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

/** Lenketokenet for en side: «slug.signatur». */
export const lagLenkeToken = (side) => `${side.slug}.${sign(`lenke:${side.slug}:${side.versjon}`)}`;
/** Siden for et lenketoken, eller null (feil form, feil signatur, gammel lenke, slettet). */
export function lesLenkeToken(token) {
  const m = /^([A-Za-z0-9_-]{10,40})\.([A-Za-z0-9_-]{22})$/.exec(String(token ?? ''));
  if (!m) return null;
  const side = q('SELECT * FROM kal_booking_side WHERE slug=?').get(m[1]);
  if (!side || !likt(m[2], sign(`lenke:${side.slug}:${side.versjon}`))) return null;
  return side;
}
/** Tidsstempelet i skjemaet (tidssjekken mot roboter): «ms.signatur». */
export const lagSkjemaTid = (sideId, now = Date.now()) => `${now}.${sign(`tid:${sideId}:${now}`, 16)}`;
/** → ms skjemaet ble vist, eller null når signaturen ikke stemmer. */
export function lesSkjemaTid(sideId, t) {
  const m = /^(\d{10,16})\.([A-Za-z0-9_-]{16})$/.exec(String(t ?? ''));
  return m && likt(m[2], sign(`tid:${sideId}:${m[1]}`, 16)) ? +m[1] : null;
}
export const MIN_SKJEMA_MS = 3_000, MAKS_SKJEMA_MS = 2 * 3_600_000;
/** Tidssjekken: for raskt er en robot, for gammelt må lastes på nytt. → null eller grunnen. */
export function sjekkSkjemaTid(sideId, t, now = Date.now()) {
  const vist = lesSkjemaTid(sideId, t);
  if (vist === null) return 'Last inn siden på nytt og prøv igjen.';
  if (now - vist < MIN_SKJEMA_MS) return 'Det gikk litt for fort. Vent et øyeblikk og send igjen.';
  if (now - vist > MAKS_SKJEMA_MS) return 'Siden har vært åpen lenge. Last den inn på nytt og prøv igjen.';
  return null;
}
const PASSORD_MS = 12 * 3_600_000;
const passordKapsel = (side, now = Date.now()) => { const exp = now + PASSORD_MS; return `${exp}.${sign(`passord:${side.id}:${side.versjon}:${exp}`)}`; };
function passordOk(c, side, now = Date.now()) {
  if (!side.passord) return true;
  const m = /^(\d{10,16})\.([A-Za-z0-9_-]{22})$/.exec(getCookie(c, `kb_${side.id}`) ?? '');
  return !!m && +m[1] > now && likt(m[2], sign(`passord:${side.id}:${side.versjon}:${m[1]}`));
}

/* ---------------- Takstgrense ---------------- */

const treff = new Map();
/** Glidende vindu i minnet. → true når grensen er nådd (og forsøket ikke telles). */
export function takstgrense(nokkelNavn, maks, vinduMs, now = Date.now()) {
  const liste = (treff.get(nokkelNavn) ?? []).filter((t) => t > now - vinduMs);
  if (liste.length >= maks) { treff.set(nokkelNavn, liste); return true; }
  liste.push(now);
  treff.set(nokkelNavn, liste);
  if (treff.size > 5000) for (const k of [...treff.keys()].slice(0, 1000)) treff.delete(k);
  return false;
}
export const _nullstillTakst = () => treff.clear();

/* ---------------- Sider ---------------- */

const parse = (s, std) => { try { return JSON.parse(s); } catch { return std; } };
const sideRad = (id) => q('SELECT * FROM kal_booking_side WHERE id=?').get(String(id ?? ''));
const venterPaa = (sideId) => q("SELECT count(*) FROM kal_booking WHERE side_id=? AND status='venter'").pluck().get(sideId);
const lenkeBase = () => String(serverUrls47().publicUrl ?? '').replace(/\/+$/, '');

export function sideUt(s) {
  const regler = parse(s.regler, {});
  const sti = `/book/${lagLenkeToken(s)}`;
  return { id: s.id, tittel: s.tittel, beskrivelse: s.beskrivelse, sted: s.sted, type: regler.type, regler, reglerTekst: reglerTekst(regler), kalendere: parse(s.kalendere, []),
    passord: !!s.passord, autoGodkjenn: !!s.auto, aktiv: !!s.aktiv, sti, lenke: `${lenkeBase()}${sti}`, venter: venterPaa(s.id), opprettet: new Date(s.created).toISOString() };
}

function sideInn(b, gammel = null) {
  const o = {};
  if (b.tittel !== undefined || !gammel) { const t = enLinje(b.tittel, 80); if (!t) return { error: 'Gi bookingsiden et navn' }; o.tittel = t; }
  if (b.beskrivelse !== undefined) o.beskrivelse = clean(b.beskrivelse, 1000);
  if (b.sted !== undefined) o.sted = enLinje(b.sted, 160);
  if (b.regler !== undefined || !gammel) {
    const r = normaliserRegler(b.regler ?? {}, gammel ? parse(gammel.regler, null) : null);
    if (r.error) return { error: r.error };
    o.regler = JSON.stringify(r.regler);
  }
  if (b.kalendere !== undefined) {
    if (!Array.isArray(b.kalendere)) return { error: 'kalendere må være en liste' };
    o.kalendere = JSON.stringify([...new Set(b.kalendere.map((x) => enLinje(x, 80)).filter(Boolean))].slice(0, 20));
  }
  if (b.passord !== undefined) {
    if (b.passord === null || b.passord === '') o.passord = null;
    else { const p = String(b.passord); if (p.length < 4 || p.length > 200) return { error: 'Passordet må være 4–200 tegn' }; o.passord = hashPassword(p); }
  }
  if (b.autoGodkjenn !== undefined) o.auto = b.autoGodkjenn ? 1 : 0;
  if (b.aktiv !== undefined) o.aktiv = b.aktiv ? 1 : 0;
  return { o };
}

export function lagSide(eier, b, now = Date.now()) {
  if (q('SELECT count(*) FROM kal_booking_side WHERE eier=?').pluck().get(eier) >= 20) return { error: 'Du kan ha høyst 20 bookingsider' };
  const r = sideInn(b ?? {});
  if (r.error) return r;
  const id = randomBytes(6).toString('base64url'), slug = randomBytes(10).toString('base64url');
  q(`INSERT INTO kal_booking_side(id, eier, slug, versjon, tittel, beskrivelse, sted, regler, kalendere, passord, auto, aktiv, created, updated)
     VALUES(@id, @eier, @slug, 1, @tittel, @beskrivelse, @sted, @regler, @kalendere, @passord, @auto, @aktiv, @now, @now)`)
    .run({ beskrivelse: '', sted: '', kalendere: '[]', passord: null, auto: 0, aktiv: 1, ...r.o, id, eier, slug, now });
  return { side: sideUt(sideRad(id)) };
}
function egenSide(eier, id) {
  const s = sideRad(id);
  return s && s.eier === eier ? s : null;
}
export function endreSide(eier, id, b, now = Date.now()) {
  const s = egenSide(eier, id);
  if (!s) return { error: 'Fant ikke bookingsiden', status: 404 };
  const r = sideInn(b ?? {}, s);
  if (r.error) return r;
  const keys = Object.keys(r.o);
  if (keys.length) q(`UPDATE kal_booking_side SET ${keys.map((k) => `${k}=@${k}`).join(', ')}, updated=@now WHERE id=@id`).run({ ...r.o, now, id: s.id });
  return { side: sideUt(sideRad(s.id)) };
}
export function nyLenke(eier, id, now = Date.now()) {
  const s = egenSide(eier, id);
  if (!s) return { error: 'Fant ikke bookingsiden', status: 404 };
  q('UPDATE kal_booking_side SET slug=?, versjon=versjon+1, updated=? WHERE id=?').run(randomBytes(10).toString('base64url'), now, s.id);
  return { side: sideUt(sideRad(s.id)) };
}
export function slettSide(eier, id) {
  const s = egenSide(eier, id);
  if (!s) return { error: 'Fant ikke bookingsiden', status: 404 };
  q("UPDATE kal_booking SET status='avslatt', avgjort=?, updated=? WHERE side_id=? AND status='venter'").run(Date.now(), Date.now(), s.id);
  q('DELETE FROM kal_booking_side WHERE id=?').run(s.id);
  return { ok: true };
}

/* ---------------- Ledighet ---------------- */

// Hendelsene i eierens kalender som teller som opptatt: alle, eller bare de valgte kalenderne (appCalendar eller calendar).
// Bookingenes egne hendelser (kilden «Bookinger») tas ikke med her; bookingene leses rett fra tabellen.
export async function opptattFor(s, now = Date.now()) {
  const regler = parse(s.regler, {}), valgt = new Set(parse(s.kalendere, []));
  const idag = osloParts(now).date;
  let hendelser = [];
  try {
    const r = await eventsFor(s.eier, leggTilDager(idag, -1), leggTilDager(idag, (regler.maksDagerFrem ?? 60) + 1));
    hendelser = r.events.filter((e) => e.source !== 'booking' && (!valgt.size || valgt.has(e.appCalendar) || valgt.has(e.calendar) || valgt.has(e.source)));
  } catch (e) { console.warn('[booking] kalenderen:', String(e?.message ?? e).slice(0, 120)); }
  const bookinger = q("SELECT start, slutt FROM kal_booking WHERE eier=? AND status IN ('venter','godkjent') AND slutt>?").all(s.eier, now - 86_400_000);
  return opptattFra(hendelser, bookinger);
}
export async function ledighetFor(s, now = Date.now()) {
  return ledighet(parse(s.regler, {}), await opptattFor(s, now), now);
}

/* ---------------- Forespørsler ---------------- */

const dagTekst = (d) => dtf('nb-NO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d}T12:00:00Z`));
/** Bookingen som hendelse (for ics.js og naarTekst): heldag fra–til for dager, ellers start/slutt. */
export function bookingHendelse(b, s) {
  const tittel = s ? `${s.tittel} · ${b.navn}` : b.navn;
  return b.fra
    ? { id: `booking-${b.id}`, title: tittel, allDay: true, date: b.fra, end: b.til, room: s?.sted ?? '', note: b.melding ?? '' }
    : { id: `booking-${b.id}`, title: tittel, allDay: false, date: osloParts(b.start).date, start: new Date(b.start).toISOString(), end: new Date(b.slutt).toISOString(), room: s?.sted ?? '', note: b.melding ?? '' };
}
const bookingUid = (b) => `booking-${b.id}@skjold-kalender`;

export function foresporselUt(b, s = sideRad(b.side_id)) {
  const ev = bookingHendelse(b, s);
  return { id: b.id, sideId: b.side_id, side: s?.tittel ?? 'Slettet bookingside', navn: b.navn, epost: b.epost, melding: b.melding, status: b.status, statusTekst: STATUS_TEKST[b.status],
    start: new Date(b.start).toISOString(), slutt: new Date(b.slutt).toISOString(), fra: b.fra, til: b.til, netter: b.fra ? Math.round((Date.parse(b.til) - Date.parse(b.fra)) / 86_400_000) : null,
    naar: naarTekst(ev), epostStatus: b.epost_status ?? null, opprettet: new Date(b.created).toISOString(), avgjort: b.avgjort ? new Date(b.avgjort).toISOString() : null };
}

/** Sender gjesten kalender-e-posten for en booking. → {status, via, error?} | null når e-post ikke kan sendes. */
async function sendTilGjest(b, s, type, melding = '') {
  if (!transport(b.eier)) { q('UPDATE kal_booking SET epost_status=? WHERE id=?').run('ikke_klar', b.id); return { status: 'ikke_klar', error: ikkeKlarTekst(b.eier) }; }
  const ev = bookingHendelse(b, s), org = arrangor(b.eier);
  const method = type === 'invitasjon' ? 'REQUEST' : 'CANCEL';
  const ics = type === 'invitasjon' || (type === 'avlysning' && b.seq > 0)
    ? buildInviteIcs({ ...ev, title: s?.tittel ?? ev.title }, { method, uid: bookingUid(b), seq: b.seq, organizer: org, attendees: [{ email: b.epost, name: b.navn, status: 'accepted' }] })
    : null;
  try {
    const r = await sendKalenderEpost(b.eier, { type, to: b.epost, eventId: `booking-${b.id}`, ics, method: ics ? method : null,
      data: { fraNavn: org.name, arrangor: org.name, tittel: s?.tittel ?? ev.title, naar: naarTekst(ev), sted: s?.sted ?? '', melding } });
    q('UPDATE kal_booking SET epost_status=? WHERE id=?').run(r.status, b.id);
    return r;
  } catch (e) {
    q('UPDATE kal_booking SET epost_status=? WHERE id=?').run('failed', b.id);
    return { status: 'failed', error: String(e?.message ?? e).slice(0, 200) };
  }
}

/** Gjestens forespørsel (etter takstgrense og robotsjekk). → {foresporsel} | {error} */
export async function sendForesporsel(s, f, now = Date.now()) {
  if (!s.aktiv) return { error: 'Bookingsiden er stengt.' };
  const navn = enLinje(f.navn, 80), epost = String(f.epost ?? '').trim().toLowerCase(), melding = clean(f.melding, 1000);
  if (!navn) return { error: 'Skriv navnet ditt.' };
  if (!EMAIL.test(epost)) return { error: 'Skriv en gyldig e-postadresse.' };
  const regler = parse(s.regler, {});
  const valg = regler.type === 'tid' ? { start: f.valg } : regler.heleUker ? { fra: f.valg, netter: 7 * (+f.uker || 1) } : { fra: f.valg, netter: +f.netter };
  const r = sjekkForesporsel(regler, await opptattFor(s, now), valg, now);
  if (r.error) return { error: r.error };
  if (q("SELECT count(*) FROM kal_booking WHERE side_id=? AND epost=? AND status='venter'").pluck().get(s.id, epost) >= 3) return { error: 'Du har allerede tre forespørsler som venter på svar.' };
  const id = q(`INSERT INTO kal_booking(side_id, eier, start, slutt, fra, til, navn, epost, melding, status, created, updated) VALUES(?,?,?,?,?,?,?,?,?,'venter',?,?)`)
    .run(s.id, s.eier, r.start, r.slutt, r.fra ?? null, r.til ?? null, navn, epost, melding, now, now).lastInsertRowid;
  let b = q('SELECT * FROM kal_booking WHERE id=?').get(id);
  if (s.auto) { await avgjor(s.eier, id, 'godkjenn', {}, now); b = q('SELECT * FROM kal_booking WHERE id=?').get(id); }
  const ut = foresporselUt(b, s);
  notifyUser(s.eier, { title: s.auto ? `Ny booking: ${s.tittel}` : `Ny forespørsel: ${s.tittel}`, body: s.auto ? `${navn} har booket ${ut.naar}.` : `${navn} vil booke ${ut.naar}.`,
    url: '/#/kalender/booking', tag: `booking-${id}`, category: 'familie', data: { kind: 'booking', id } }).catch(() => {});
  return { foresporsel: ut };
}

/** Eieren godkjenner, avslår eller avlyser. → {foresporsel, epost?} | {error, status?} */
export async function avgjor(eier, id, handling, { melding = '' } = {}, now = Date.now()) {
  const b = q('SELECT * FROM kal_booking WHERE id=?').get(+id);
  if (!b || b.eier !== eier) return { error: 'Fant ikke forespørselen', status: 404 };
  const s = sideRad(b.side_id);
  const tekst = clean(melding, 1000);
  if (handling === 'godkjenn') {
    if (b.status === 'godkjent') return { foresporsel: foresporselUt(b, s) };
    if (b.status !== 'venter') return { error: 'Bare forespørsler som venter, kan godkjennes', status: 409 };
    q("UPDATE kal_booking SET status='godkjent', seq=seq+1, avgjort=?, updated=? WHERE id=?").run(now, now, b.id);
    const ny = q('SELECT * FROM kal_booking WHERE id=?').get(b.id);
    const epost = await sendTilGjest(ny, s, 'invitasjon', tekst || 'Bookingen er godkjent. Invitasjonen ligger ved, så du kan legge den i kalenderen din.');
    return { foresporsel: foresporselUt(q('SELECT * FROM kal_booking WHERE id=?').get(b.id), s), epost };
  }
  if (handling === 'avslaa' || handling === 'avlys') {
    const ny = handling === 'avslaa' ? 'avslatt' : 'avlyst';
    if (handling === 'avslaa' && b.status !== 'venter') return { error: 'Bare forespørsler som venter, kan avslås', status: 409 };
    if (handling === 'avlys' && b.status !== 'godkjent') return { error: 'Bare godkjente bookinger kan avlyses', status: 409 };
    q('UPDATE kal_booking SET status=?, seq=seq+1, avgjort=?, updated=? WHERE id=?').run(ny, now, now, b.id);
    const oppdatert = q('SELECT * FROM kal_booking WHERE id=?').get(b.id);
    const std = handling === 'avslaa' ? 'Forespørselen din ble dessverre ikke godkjent.' : 'Bookingen er avlyst.';
    const epost = await sendTilGjest(handling === 'avslaa' ? { ...oppdatert, seq: 0 } : oppdatert, s, 'avlysning', tekst || std);
    return { foresporsel: foresporselUt(q('SELECT * FROM kal_booking WHERE id=?').get(b.id), s), epost };
  }
  return { error: 'Ukjent handling', status: 400 };
}

/* ---------------- Kalenderkilden «Bookinger» ---------------- */

addEventSource(async (u, fromDate, toDate) => {
  const fra = Date.parse(`${leggTilDager(fromDate, -1)}T00:00:00Z`), til = Date.parse(`${leggTilDager(toDate, 2)}T00:00:00Z`);
  const rader = q("SELECT * FROM kal_booking WHERE eier=? AND status='godkjent' AND start<? AND slutt>?").all(u, til, fra);
  if (!rader.length) return null;
  const sider = new Map();
  return {
    id: 'booking', name: 'Bookinger',
    events: rader.map((b) => {
      if (!sider.has(b.side_id)) sider.set(b.side_id, sideRad(b.side_id));
      const s = sider.get(b.side_id), ev = bookingHendelse(b, s);
      const title = ev.title, date = ev.allDay ? ev.date : osloParts(b.start).date;
      const hm = (ms) => { const p = osloParts(ms); return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`; };
      return { id: `booking-${b.id}`, title, short: title.length > 18 ? `${title.slice(0, 17)}…` : title, subject: null, room: s?.sted ?? '', teacher: '',
        note: [`Booket av ${b.navn} (${b.epost})`, b.melding].filter(Boolean).join('\n'), start: ev.allDay ? ev.date : ev.start, end: ev.allDay ? ev.end : ev.end, allDay: ev.allDay, date,
        time: ev.allDay ? null : `${hm(b.start)}–${hm(b.slutt)}`, inAllDayRow: ev.allDay, type: 'booking', source: 'booking', calendar: 'booking', editable: false,
        url: '/#/kalender/booking', openLabel: 'Åpne bookingene ›', origin: 'Booking-lenke', appCalendar: 'booking' };
    }),
  };
});

/* ---------------- API for eieren ---------------- */

const svar = (c, r, ok = 200) => (r.error ? c.json({ error: r.error }, r.status ?? 400) : c.json(r, ok));
const jsonInn = async (c) => { const b = await c.req.json().catch(() => ({})); return b && typeof b === 'object' && !Array.isArray(b) ? b : {}; };

export const bookingApi = new Hono();
bookingApi.use('*', authOrToken);
bookingApi.get('/sider', async (c) => {
  const u = c.get('user');
  let kalendere = [];
  try {
    const { events } = await eventsFor(u, osloParts().date, leggTilDager(osloParts().date, 30));
    const sett = new Map();
    for (const e of events) { const id = e.appCalendar ?? e.calendar ?? e.source; if (id && id !== 'booking' && !sett.has(id)) sett.set(id, { id, name: e.origin ?? id }); }
    kalendere = [...sett.values()];
  } catch { /* lista er bare en hjelp */ }
  return c.json({ sider: q('SELECT * FROM kal_booking_side WHERE eier=? ORDER BY created').all(u).map(sideUt), kalendere, transport: utsendingStatus(u) });
});
bookingApi.post('/sider', async (c) => svar(c, lagSide(c.get('user'), await jsonInn(c)), 201));
bookingApi.patch('/sider/:id', async (c) => svar(c, endreSide(c.get('user'), c.req.param('id'), await jsonInn(c))));
bookingApi.delete('/sider/:id', (c) => svar(c, slettSide(c.get('user'), c.req.param('id'))));
bookingApi.post('/sider/:id/ny-lenke', (c) => svar(c, nyLenke(c.get('user'), c.req.param('id'))));
bookingApi.get('/sider/:id/ledighet', async (c) => {
  const s = egenSide(c.get('user'), c.req.param('id'));
  return s ? c.json(await ledighetFor(s)) : c.json({ error: 'Fant ikke bookingsiden' }, 404);
});
bookingApi.get('/foresporsler', (c) => {
  const u = c.get('user'), st = c.req.query('status');
  const rader = STATUS.includes(st) ? q('SELECT * FROM kal_booking WHERE eier=? AND status=? ORDER BY start').all(u, st)
    : q("SELECT * FROM kal_booking WHERE eier=? AND (status='venter' OR slutt>?) ORDER BY status<>'venter', start LIMIT 200").all(u, Date.now() - 86_400_000);
  return c.json({ foresporsler: rader.map((b) => foresporselUt(b)), venter: q("SELECT count(*) FROM kal_booking WHERE eier=? AND status='venter'").pluck().get(u) });
});
for (const h of ['godkjenn', 'avslaa', 'avlys']) bookingApi.post(`/foresporsler/:id/${h}`, async (c) => svar(c, await avgjor(c.get('user'), c.req.param('id'), h, await jsonInn(c))));

/* ---------------- Siden for gjesten ---------------- */

export const BOOKING_CSP = ["default-src 'none'", "style-src 'self' https://fonts.googleapis.com", 'font-src https://fonts.gstatic.com', "img-src 'self'", "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'"].join('; ');
const HODER = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': BOOKING_CSP, 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'X-Robots-Tag': 'noindex' };

function side({ tittel, innhold }) {
  return `<!doctype html>
<html lang="nb" data-kal-app>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<title>${esc(tittel)} · Skjold Kalender</title>
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@500;600;700&family=IBM+Plex+Mono:wght@500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/css/tokens.css">
<link rel="stylesheet" href="/assets/css/pages/booking.css">
</head>
<body class="kb-body">
<main class="kb-kort">
  <span class="kb-merke">SKJOLD</span>
  ${innhold}
</main>
</body>
</html>`;
}
const feilside = (c, tittel, tekst, status = 404) => c.body(side({ tittel, innhold: `<span class="kb-kick">Booking</span><h1 class="kb-tittel">${esc(tittel)}</h1><p class="kb-tekst">${esc(tekst)}</p>` }), status, HODER);
const UGYLDIG = ['Lenken virker ikke', 'Bookingsiden finnes ikke, eller eieren har laget en ny lenke. Be om en ny lenke.'];
const topp = (s) => `<span class="kb-kick">Booking · ${esc(reglerTekst(parse(s.regler, {})))}</span><h1 class="kb-tittel">${esc(s.tittel)}</h1>
  ${s.beskrivelse ? `<p class="kb-tekst">${esc(s.beskrivelse)}</p>` : ''}${s.sted ? `<p class="kb-sted">${esc(s.sted)}</p>` : ''}`;

function passordSkjema(token, s, feil = '') {
  return side({ tittel: s.tittel, innhold: `${topp(s)}
  <form class="kb-skjema" method="post" action="/book/${esc(token)}/passord">
    <label class="kb-felt"><span>Passord</span><input type="password" name="passord" autocomplete="current-password" required maxlength="200"${feil ? ' aria-invalid="true" aria-describedby="kb-feil"' : ''}></label>
    ${feil ? `<p class="kb-feil" id="kb-feil" role="alert">${esc(feil)}</p>` : ''}
    <button class="kb-knapp kb-hoved" type="submit">Åpne</button>
  </form>` });
}

const MND = (d) => dtf('nb-NO', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00Z`));
/** Månedsrutenett med ledig/opptatt per natt (dager-typen). Bare farge og tekst, ingen detaljer. */
function maaneder(led) {
  const per = new Map();
  for (const d of led.dager) { const k = d.dato.slice(0, 7); if (!per.has(k)) per.set(k, []); per.get(k).push(d); }
  return [...per.values()].slice(0, 13).map((dager) => {
    const tomme = ukedag(dager[0].dato) - 1;
    return `<section class="kb-mnd" aria-label="${esc(MND(dager[0].dato))}"><h3>${esc(MND(dager[0].dato))}</h3>
      <div class="kb-rute" role="list">${['ma', 'ti', 'on', 'to', 'fr', 'lø', 'sø'].map((x) => `<span class="kb-ukedag" aria-hidden="true">${x}</span>`).join('')}${'<span></span>'.repeat(tomme)}${dager.map((d) =>
        `<span role="listitem" class="kb-dag ${d.ledig ? 'kb-ledig' : 'kb-opptatt'}" title="${d.ledig ? 'Ledig' : 'Opptatt'}">${+d.dato.slice(8)}<span class="kb-sr"> ${esc(dagTekst(d.dato))}: ${d.ledig ? 'ledig' : 'opptatt'}</span></span>`).join('')}</div></section>`;
  }).join('');
}

function bookingSkjema(token, s, led, { feil = '', verdi = {}, now = Date.now() } = {}) {
  const r = parse(s.regler, {});
  let valg = '';
  if (r.type === 'tid') {
    valg = led.dager.length ? `<fieldset class="kb-valg"><legend>Velg en tid</legend>${led.dager.slice(0, 40).map((d) => `<div class="kb-dagtider"><h3>${esc(dagTekst(d.dato))}</h3><div class="kb-tider">${d.tider.map((t) =>
      `<label class="kb-tid"><input type="radio" name="valg" value="${esc(t.start)}" required${verdi.valg === t.start ? ' checked' : ''}><span>${esc(t.tid.replace(':', '.'))}</span></label>`).join('')}</div></div>`).join('')}</fieldset>`
      : '<p class="kb-tekst">Ingen ledige tider akkurat nå. Prøv igjen senere.</p>';
  } else if (r.heleUker) {
    const ledige = (led.uker ?? []).filter((u) => u.ledig);
    valg = `${maaneder(led)}${ledige.length ? `<fieldset class="kb-valg"><legend>Velg uke</legend><div class="kb-uker">${ledige.map((u) =>
      `<label class="kb-tid kb-uke"><input type="radio" name="valg" value="${esc(u.start)}" required${verdi.valg === u.start ? ' checked' : ''}><span>Uke ${u.uke}<small>${esc(dagTekst(u.start))} – ${esc(dagTekst(u.slutt))}</small></span></label>`).join('')}</div></fieldset>
      ${r.maksNetter > 7 ? `<label class="kb-felt"><span>Antall uker</span><select name="uker">${Array.from({ length: r.maksNetter / 7 - r.minNetter / 7 + 1 }, (_, i) => r.minNetter / 7 + i).map((n) => `<option value="${n}"${+verdi.uker === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}`
      : '<p class="kb-tekst">Ingen ledige uker akkurat nå.</p>'}`;
  } else {
    valg = `${maaneder(led)}${led.starter.length ? `<div class="kb-rad2"><label class="kb-felt"><span>Første natt</span><select name="valg" required>${led.starter.map((d) => `<option value="${esc(d)}"${verdi.valg === d ? ' selected' : ''}>${esc(dagTekst(d))}</option>`).join('')}</select></label>
      <label class="kb-felt"><span>Netter</span><select name="netter">${Array.from({ length: r.maksNetter - r.minNetter + 1 }, (_, i) => r.minNetter + i).slice(0, 60).map((n) => `<option value="${n}"${+verdi.netter === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>`
      : '<p class="kb-tekst">Ingen ledige datoer akkurat nå.</p>'}`;
  }
  const kanSende = r.type === 'tid' ? led.dager.length > 0 : r.heleUker ? (led.uker ?? []).some((u) => u.ledig) : led.starter.length > 0;
  return side({ tittel: s.tittel, innhold: `${topp(s)}
  <form class="kb-skjema" method="post" action="/book/${esc(token)}">
    ${valg}
    ${kanSende ? `<label class="kb-felt"><span>Navn</span><input name="navn" autocomplete="name" required maxlength="80" value="${esc(verdi.navn ?? '')}"></label>
    <label class="kb-felt"><span>E-post</span><input type="email" name="epost" autocomplete="email" required maxlength="254" value="${esc(verdi.epost ?? '')}"></label>
    <label class="kb-felt"><span>Melding (valgfritt)</span><textarea name="melding" rows="3" maxlength="1000">${esc(verdi.melding ?? '')}</textarea></label>
    <label class="kb-honning" aria-hidden="true">Nettside <input name="nettside" tabindex="-1" autocomplete="off"></label>
    <input type="hidden" name="t" value="${esc(lagSkjemaTid(s.id, now))}">
    ${feil ? `<p class="kb-feil" role="alert">${esc(feil)}</p>` : ''}
    <button class="kb-knapp kb-hoved" type="submit">${s.auto ? 'Book' : 'Send forespørsel'}</button>
    <p class="kb-liten">${s.auto ? 'Du får en kalenderinvitasjon på e-post med en gang.' : 'Eieren svarer på forespørselen. Blir den godkjent, får du en kalenderinvitasjon på e-post.'} Du ser bare om tidene er ledige eller opptatt.</p>` : ''}
  </form>` });
}

export function mountBookingSide(app) {
  app.get('/book/:token', async (c) => {
    const token = c.req.param('token'), s = lesLenkeToken(token);
    if (!s) return feilside(c, ...UGYLDIG);
    if (!s.aktiv) return feilside(c, s.tittel, 'Bookingsiden er stengt akkurat nå.', 200);
    if (!passordOk(c, s)) return c.body(passordSkjema(token, s), 200, HODER);
    return c.body(bookingSkjema(token, s, await ledighetFor(s)), 200, HODER);
  });
  app.post('/book/:token/passord', async (c) => {
    const token = c.req.param('token'), s = lesLenkeToken(token);
    if (!s) return feilside(c, ...UGYLDIG);
    if (takstgrense(`pw:${clientIp(c)}`, 10, 10 * 60_000)) return c.body(passordSkjema(token, s, 'For mange forsøk. Vent litt og prøv igjen.'), 429, HODER);
    const b = await c.req.parseBody().catch(() => ({}));
    if (!s.passord || !verifyPassword(String(b?.passord ?? ''), s.passord)) return c.body(passordSkjema(token, s, 'Feil passord.'), s.passord ? 401 : 200, HODER);
    setCookie(c, `kb_${s.id}`, passordKapsel(s), { path: '/book', httpOnly: true, sameSite: 'Lax', secure: cookieSecure(c), maxAge: PASSORD_MS / 1000 });
    return c.redirect(`/book/${token}`, 303);
  });
  app.post('/book/:token', async (c) => {
    const token = c.req.param('token'), s = lesLenkeToken(token), now = Date.now();
    if (!s) return feilside(c, ...UGYLDIG);
    if (!s.aktiv) return feilside(c, s.tittel, 'Bookingsiden er stengt akkurat nå.', 410);
    if (!passordOk(c, s, now)) return c.body(passordSkjema(token, s), 401, HODER);
    const b = await c.req.parseBody().catch(() => ({}));
    const verdi = { valg: String(b?.valg ?? ''), netter: b?.netter, uker: b?.uker, navn: String(b?.navn ?? ''), epost: String(b?.epost ?? ''), melding: String(b?.melding ?? '') };
    const igjen = async (feil, status = 400) => c.body(bookingSkjema(token, s, await ledighetFor(s, now), { feil, verdi, now }), status, HODER);
    // Honningkrukka: et menneske ser ikke feltet. Roboten får samme kvittering som et menneske, men ingenting lagres.
    if (String(b?.nettside ?? '').trim()) return c.body(side({ tittel: s.tittel, innhold: `${topp(s)}<p class="kb-tekst kb-ok">Takk! Forespørselen er sendt.</p>` }), 200, HODER);
    const tidFeil = sjekkSkjemaTid(s.id, b?.t, now);
    if (tidFeil) return igjen(tidFeil);
    if (takstgrense(`ip:${clientIp(c)}`, 5, 10 * 60_000, now) || takstgrense(`side:${s.id}`, 30, 3_600_000, now)) return igjen('For mange forespørsler. Vent litt og prøv igjen.', 429);
    const r = await sendForesporsel(s, verdi, now);
    if (r.error) return igjen(r.error);
    const f = r.foresporsel;
    const kvittering = f.status === 'godkjent'
      ? `Bookingen er bekreftet: ${f.naar}. Du får en kalenderinvitasjon på ${f.epost}.`
      : `Forespørselen er sendt: ${f.naar}. Du får svar på ${f.epost} når eieren har sett på den.`;
    return c.body(side({ tittel: s.tittel, innhold: `${topp(s)}<p class="kb-tekst kb-ok" role="status">${esc(kvittering)}</p><a class="kb-lenke" href="/book/${esc(token)}">Book en gang til</a>` }), 200, HODER);
  });
}

