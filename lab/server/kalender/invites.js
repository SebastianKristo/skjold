// Prompt 44 (SERVER44): Kalender – deltakere og invitasjon (.ics fra egen e-post), brukerliste, adresseforslag.
// claude-code-kalender-deltakere-invitasjon.md, claude-code-kalender-sted-adresse.md.
//
//   Hendelser (POST/PATCH /api/kalender/events[/:id]) godtar attendees:[{userId|email, name?, status?}] og geo:{lat, lon, label?}.
//   Alle hendelser i svarene får attendees:[{userId?, email?, name, status:'invited'|'accepted'|'declined'|'tentative'|'pending', kind:'user'|'email', sentAt?}]
//   og geo når det finnes (lagret per eier i kv kal44_ev, nøkkel = hendelses-id uten dato-suffiks).
//   POST /api/kalender/events/:id/invite {attendees?, message?, only?:[e-post|userId]} → {ok, sent:[{to, kind, via:'app'|'smtp'|'server-smtp'|
//        'cloud'|'mock', status, mail?}], failed:[{to, error, code?, lenke, ics}], manuell:[{to, lenke, ics}], error?, attendees, from, text,
//        transport:{klar, via, melding}}. Brukere i appen: hendelsen legges i deres kalender (kilde «invites») + varsel. Andre: kalender-e-post
//        (utsending.js: egen SMTP, SMTP på serveren (SKJOLD_EPOST_SMTP_URL), ellers Skjold Post via Skjold Cloud)
//        med invite.ics (METHOD:REQUEST, stabil UID, SEQUENCE som øker når hendelsen er endret) og svarlenker (svar.js).
//        Sletting av en hendelse med deltakere, eller en gjest som fjernes, sender METHOD:CANCEL.
//        Kan e-posten ikke sendes, lagres invitasjonen likevel: gjesten får svarlenke og .ics (manuell), som eieren kan kopiere eller dele
//        selv, og error sier nøyaktig hva som er galt og hva eieren kan gjøre.
//   POST/PATCH /api/kalender/events[/:id] godtar også emailInvites:bool (bryteren «Send invitasjon på e-post»: nye gjester og endringer
//        sendes når hendelsen lagres) og emailReminder:'none'|'10m'|'1h'|'day' (påminnelse på e-post, paminnelser.js).
//   GET  /api/kalender/invitasjon-status → {klar, via, melding} (kan invitasjoner sendes på e-post nå?)
//   GET  /api/kalender/invites → {items:[{id, eventId, from:{id,name}, title, date, start, end, allDay, place, status}]}
//   POST /api/kalender/invites/:id/respond {status:'accepted'|'declined'|'tentative'} → {ok, status}
//   GET  /api/users/directory → {users:[{id, name, displayName, color, email, avatarUrl, me}]}  (alle innloggede; husstanden på serveren)
//   GET  /api/geo/address?q= → [{label, street, postcode, city, lat, lon, source:'kartverket'|'osm'}] (fra 3 tegn, maks 6, cache 30 d)
import { Hono } from 'hono';
import { createHash } from 'node:crypto';
import { parseQuick, osloTodayISO } from '../dates/quick.js'; // dato og tid fra den felles tolkeren
import { db, q, kv } from '../db.js';
import { userInfo, listUsers } from '../auth/session.js';
import { authOrToken } from '../mobile.js';
import { userCfg } from '../settings.js';
import { notifyUser } from '../notify.js';
import { addEventDecorator, addEventSource, findEvent } from './events.js';
import { NOMINATIM_UA } from '../familie/positions.js';
import { buildInviteIcs } from './ics.js'; // iCalendar (RFC 5545/5546)
import { naarTekst } from './invitasjon-epost.js';
import { sendKalenderEpost, utsendingStatus, transport, arrangor, lagSvarToken, svarLenker, lenkeBase, nyNonce, setLeveringHook, smtpReady, _setSmtp, utboks } from './utsending.js';
import { serverUrls47 } from '../system/server-urls.js';

const MOCK = () => process.env.MOCK_DATA === '1';
db.exec(`CREATE TABLE IF NOT EXISTS geo44_cache (q TEXT PRIMARY KEY, result TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS kal44_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, organizer TEXT NOT NULL, event_id TEXT NOT NULL, attendee TEXT NOT NULL, snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'invited', created INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE(organizer, event_id, attendee));
CREATE TABLE IF NOT EXISTS mail44_outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, to_addr TEXT NOT NULL, subject TEXT NOT NULL, via TEXT NOT NULL, status TEXT NOT NULL, error TEXT, ics TEXT, created INTEGER NOT NULL);`);
const baseId = (id) => String(id ?? '').split('~')[0].replace(/-\d{8}(T\d{4})?$/, '');
const EMAIL = /^[^\s@<>()",;]{1,64}@[^\s@<>()",;]{1,190}\.[a-z]{2,24}$/i;
const STATUSES = ['invited', 'accepted', 'declined', 'tentative', 'pending'];

/* ---------------- Lagring per hendelse ---------------- */

const evMap = (u) => kv.get(u, 'kal44_ev', {}) ?? {};
const saveEv = (u, id, patch) => { const m = evMap(u), k = baseId(id); m[k] = { ...(m[k] ?? {}), ...patch, at: Date.now() }; if (patch === null) delete m[k]; const keys = Object.keys(m); if (keys.length > 3000) for (const x of keys.slice(0, keys.length - 3000)) delete m[x]; kv.set(u, 'kal44_ev', m); return m[k]; };
/** Det serveren eier hos en gjest og som klienten ikke kan sette: sendt, leveringsstatus, svartidspunkt og svar-nonce. */
const keepOf = (old) => Object.fromEntries(['sentAt', 'mail', 'answeredAt', 'rsvp'].filter((k) => old?.[k]).map((k) => [k, old[k]]));
/** Gyldige deltakere fra klienten. Ukjente brukere og ugyldige e-poster avvises (kaster {status:400}). */
export function attendeesInput44(list, prev = [], organizer = null) {
  if (!Array.isArray(list)) throw Object.assign(new Error('attendees må være en liste'), { status: 400 });
  const out = [], seen = new Set();
  for (const a of list.slice(0, 50)) {
    const x = typeof a === 'string' ? (EMAIL.test(a) ? { email: a } : { userId: a }) : a ?? {};
    if (x.userId) {
      const u = userInfo(String(x.userId));
      if (!u) throw Object.assign(new Error('Ukjent bruker i deltakerlisten'), { status: 400 });
      if (u.id === organizer || seen.has(`u:${u.id}`)) continue;
      seen.add(`u:${u.id}`);
      const old = prev.find((p) => p.userId === u.id);
      out.push({ kind: 'user', userId: u.id, name: u.displayName ?? u.name, status: old?.status ?? 'pending', ...keepOf(old) });
    } else {
      const email = String(x.email ?? '').trim().toLowerCase();
      if (!EMAIL.test(email)) throw Object.assign(new Error(`Ugyldig e-post: ${String(x.email ?? '').slice(0, 80)}`), { status: 400, field: 'email' });
      if (seen.has(`e:${email}`)) continue;
      seen.add(`e:${email}`);
      const old = prev.find((p) => p.email === email);
      out.push({ kind: 'email', email, name: String(x.name ?? old?.name ?? '').trim().slice(0, 80) || email.split('@')[0], status: old?.status ?? 'pending', ...keepOf(old) });
    }
  }
  return out;
}
const geoInput = (g) => {
  if (g === null) return null;
  const lat = +g?.lat, lon = +(g?.lon ?? g?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw Object.assign(new Error('geo må være {lat, lon}'), { status: 400 });
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6, ...(g.label ? { label: String(g.label).slice(0, 160) } : {}) };
};
export const EMAIL_REMINDERS = ['none', '10m', '1h', 'day'];
const statusText = { pending: 'Ikke sendt', invited: 'Venter', accepted: 'Ja', tentative: 'Kanskje', declined: 'Nei' };
const MAIL_TEXT = { sent: 'Sendt', queued: 'Venter på sending', failed: 'Feilet' };
/** Gjesten i svarene. Svar-nonce (rsvp) er hemmelig og sendes aldri ut. */
const attOut = ({ rsvp, ...a }) => ({ ...a, statusText: statusText[a.status] ?? a.status, ...(a.mail ? { mailText: MAIL_TEXT[a.mail] ?? a.mail } : {}) });

// Alle hendelser i svarene får deltakere og koordinater.
/** Prompt 44: etag for en hendelse (tittel, tid, sted, notat, gjentakelse, deltakere). PATCH med etag/If-Match → 412 ved konflikt. */
export const etagOf44 = (e) => `"${createHash('sha1').update(JSON.stringify([e.title, e.date, e.start, e.end, e.allDay, e.endDate ?? null, e.room ?? '', e.note ?? '', e.recurrence ?? null, e.calendar ?? null, e.reminder ?? null, (e.attendees ?? []).map((a) => [a.userId ?? a.email, a.status])])).digest('hex').slice(0, 16)}"`;
addEventDecorator((user, events) => {
  const m = evMap(user);
  for (const e of events) {
    e.repeat = e.recurrence ?? 'none'; e.recurring = !!e.recurrence;
    const x = m[baseId(e.id)];
    if (!x) { e.etag = etagOf44(e); continue; }
    if (!x) continue;
    if (x.attendees?.length) e.attendees = x.attendees.map(attOut);
    if (x.epost) e.emailInvites = true;
    if (x.epostVarsel) e.emailReminder = x.epostVarsel;
    e.etag = etagOf44(e);
    if (x.geo && !e.geo) { e.geo = x.geo; if (!e.map) e.map = { lat: x.geo.lat, lon: x.geo.lon, label: x.geo.label ?? e.room ?? '', appleUrl: `https://maps.apple.com/?ll=${x.geo.lat},${x.geo.lon}&q=${encodeURIComponent(x.geo.label ?? e.room ?? '')}`, googleUrl: `https://www.google.com/maps/search/?api=1&query=${x.geo.lat},${x.geo.lon}` }; }
  }
});
// Hendelser andre har invitert meg til (kilde «invites», bare lesing).
addEventSource(async (u, from, to) => {
  const rows = q("SELECT * FROM kal44_invites WHERE attendee=? AND status<>'declined' AND status<>'cancelled'").all(u);
  const events = rows.map((r) => { const s = JSON.parse(r.snapshot); return s.date >= from && s.date <= to ? { ...s, id: `inv-${r.id}`, source: 'invites', calendar: 'invites', editable: false, invite: { id: r.id, status: r.status, from: { id: r.organizer, name: userInfo(r.organizer)?.displayName ?? '' } }, origin: `Invitert av ${userInfo(r.organizer)?.displayName ?? ''}` } : null; }).filter(Boolean);
  return events.length ? { id: 'invites', name: 'Invitasjoner', events } : null;
});

/* ---------------- .ics ---------------- */

/** Prompt 44-signaturen, beholdt for kallere og tester: organizer er en adresse. Bygger med ics.js. */
export function buildIcs44(ev, { organizer, organizerName, attendees = [], method = 'REQUEST', seq = 0, uid } = {}) {
  return buildInviteIcs(ev, { method, seq, uid: uid ?? icsUid(ev.id), organizer: { email: organizer, name: organizerName }, attendees });
}
/** Stabil UID per hendelse (samme i alle oppdateringer og avlysningen). Formatet er uendret siden prompt 44. */
export const icsUid = (id) => `${baseId(id)}@nordlys`;

/* ---------------- E-post (utsending.js) ---------------- */

/** Bare for tester: (msg) → {ok} | kaster. */
export const _setSmtp44 = (fn) => _setSmtp(fn);
const smtpConf = (u) => ({ host: userCfg(u, 'smtp_host'), port: +(userCfg(u, 'smtp_port') || 587), user: userCfg(u, 'smtp_user'), pass: userCfg(u, 'smtp_pass') });
export const smtpReady44 = (u) => smtpReady(u);
export async function testSmtp44(u) {
  const c = smtpConf(u);
  if (!c.host || !c.user || !c.pass) return { ok: false, code: 'missing', message: 'Fyll inn SMTP-server, brukernavn og app-passord.' };
  if (MOCK()) return { ok: true, mock: true, message: `✓ ${c.host}:${c.port} (demodata)` };
  const { connect: netConnect } = await import('node:net');
  const { connect: tlsConnect } = await import('node:tls');
  return new Promise((resolve) => {
    const t0 = Date.now();
    const s = c.port === 465 ? tlsConnect({ host: c.host, port: c.port, servername: c.host }) : netConnect({ host: c.host, port: c.port });
    s.setTimeout(8000, () => { s.destroy(); resolve({ ok: false, message: 'SMTP svarte ikke i tide' }); });
    s.once('data', (d) => { s.end('QUIT\r\n'); resolve(/^220/.test(d.toString()) ? { ok: true, ms: Date.now() - t0, message: `✓ ${c.host} svarte på ${Date.now() - t0} ms` } : { ok: false, message: 'Uventet svar fra SMTP' }); });
    s.on('error', (e) => resolve({ ok: false, message: `Fikk ikke kontakt med ${c.host}: ${e.message}` }));
  });
}
export const outbox44 = (u) => utboks(u);
// Levert eller feilet for godt (også etter nye forsøk i bakgrunnen): leveringsstatusen hos gjesten oppdateres.
setLeveringHook((u, eid, to, status) => {
  if (!eid) return;
  const m = evMap(u), x = m[eid], a = x?.attendees?.find((y) => y.email === to);
  if (!a) return;
  a.mail = status;
  kv.set(u, 'kal44_ev', m);
});

/* ---------------- Invitasjon ---------------- */

const snap = (ev) => ({ title: ev.title, date: ev.date, start: ev.start, end: ev.end, allDay: !!ev.allDay, endDate: ev.endDate ?? null, room: ev.room ?? ev.location ?? '', note: ev.note ?? '', geo: ev.geo ?? null, time: ev.time ?? null, inAllDayRow: !!ev.allDay, type: 'invite', color: '#2b5d8a' });
/** Det gjestene ser av hendelsen (svarsiden og påminnelsene bruker denne, siden en Google-hendelse ikke kan slås opp uten dato). */
const mailSnap = (ev, geo) => ({ id: ev.id, title: ev.title, date: ev.date, start: ev.start, end: ev.end, allDay: !!ev.allDay, room: ev.room ?? ev.location ?? '', note: ev.note ?? '',
  recurrence: ev.recurrence ?? null, reminder: ev.reminder && ev.reminder !== 'none' ? ev.reminder : null, ...(geo ? { geo } : {}) });
/** Innholdet som gjestene får (tid, sted, tekst, gjentakelse). Endres det, øker SEQUENCE og e-posten blir «Endret». */
const contentKey = (ev) => createHash('sha1').update(JSON.stringify([ev.title, ev.allDay, ev.date, ev.start, ev.end, ev.room ?? ev.location ?? '', ev.note ?? '', ev.recurrence ?? null])).digest('hex').slice(0, 16);
const isoDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d ?? '')) ? d : '');

/** Feltene til kalender-e-posten (Skjold Post-malen og egen SMTP). */
function mailData(u, ev, atts, extra = {}) {
  const org = arrangor(u);
  return {
    fraNavn: org.name, arrangor: org.name, ...(org.kjent ? { svarTil: org.email } : {}),
    tittel: ev.title, naar: naarTekst(ev), dato: isoDate(ev.date), sted: ev.room ?? ev.location ?? '', beskrivelse: ev.note ?? '',
    gjester: atts.map((a) => ({ navn: a.name || a.email || '', status: a.status })),
    ...extra,
  };
}

/**
 * Sender invitasjonen: brukere i appen får hendelsen i sin kalender og et varsel, andre får kalender-e-post med svarlenker.
 * body: {attendees?, message?, only?:[e-post|userId] (bare disse, f.eks. «Send på nytt»), auto?:true (bare nye gjester, og alle når
 * hendelsen er endret siden sist)}. Endret hendelse → høyere SEQUENCE og e-posten «Endret» til dem som har fått den før.
 */
export async function invite44(u, id, body = {}) {
  const ev = await findEvent(u, id);
  if (!ev) throw Object.assign(new Error('Fant ikke hendelsen'), { status: 404 });
  const cur = evMap(u)[baseId(ev.id)] ?? {};
  const atts = body.attendees ? attendeesInput44(body.attendees, cur.attendees ?? [], u) : (cur.attendees ?? []).map((a) => ({ ...a }));
  if (!atts.length) throw Object.assign(new Error('Legg til deltakere først'), { status: 400 });
  const geo = cur.geo ?? ev.geo ?? null;
  const key = contentKey(ev), changed = !!cur.sentKey && cur.sentKey !== key;
  const seq = cur.seq == null ? 0 : changed ? cur.seq + 1 : cur.seq;
  const only = Array.isArray(body.only) ? new Set(body.only.map((x) => String(x).toLowerCase())) : null;
  const targets = atts.filter((a) => (only ? only.has(String(a.userId ?? '').toLowerCase()) || only.has(String(a.email ?? '').toLowerCase()) : body.auto ? !a.sentAt || changed : true));
  const org = arrangor(u), me = userInfo(u)?.displayName ?? 'Noen';
  const sent = [], failed = [];
  const now = new Date().toISOString();
  const status = utsendingStatus(u);
  const base = targets.some((a) => a.kind !== 'user') && status.klar ? await lenkeBase(transport(u)) : '';
  const snapMail = mailSnap(ev, geo);
  // Lenken eieren kan dele selv når e-posten ikke går: svarsiden og .ics. Uten offentlig adresse blir den relativ, og klienten
  // gjør den hel med adressen den selv bruker.
  const delBase = base || String(serverUrls47().publicUrl ?? '').replace(/\/+$/, '');
  const manuell = [];
  const delLenke = (a) => {
    a.rsvp ??= nyNonce();
    const t = lagSvarToken(u, baseId(ev.id), a.rsvp);
    const x = { to: a.email, lenke: `${delBase}/kalender/svar/${t}`, ics: `${delBase}/kalender/svar/${t}/invite.ics` };
    manuell.push(x);
    return x;
  };
  for (const a of targets) {
    if (a.kind === 'user') {
      q(`INSERT INTO kal44_invites(organizer, event_id, attendee, snapshot, status, created, updated) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(organizer, event_id, attendee) DO UPDATE SET snapshot=excluded.snapshot, updated=excluded.updated, status=CASE WHEN kal44_invites.status='cancelled' THEN 'invited' ELSE kal44_invites.status END`)
        .run(u, baseId(ev.id), a.userId, JSON.stringify(snap({ ...ev, geo })), 'invited', Date.now(), Date.now());
      notifyUser(a.userId, { title: `${me} ${a.sentAt && changed ? 'endret' : 'inviterte deg'}: ${ev.title}`, body: `${naarTekst(ev)}${ev.room ? ` · ${ev.room}` : ''}`, url: `/#/kalender?date=${ev.date}`, tag: `invite-${baseId(ev.id)}`, category: 'kalender', data: { kind: 'calendar-invite', eventId: baseId(ev.id), organizer: u, actions: ['accepted', 'declined'] } }).catch(() => {});
      if (a.status === 'pending') a.status = 'invited';
      a.sentAt = now;
      sent.push({ to: a.name, userId: a.userId, kind: 'user', via: 'app', status: a.status });
      continue;
    }
    if (!status.klar) { failed.push({ to: a.email, kind: 'email', error: status.melding, code: 'CLOUD_MANGLER', ...delLenke(a) }); continue; }
    a.rsvp ??= nyNonce();
    const ics = buildInviteIcs({ ...snapMail }, { method: 'REQUEST', uid: icsUid(ev.id), seq, organizer: org, attendees: atts.filter((x) => x.email) });
    const token = lagSvarToken(u, baseId(ev.id), a.rsvp), l = svarLenker(base, token);
    try {
      const r = await sendKalenderEpost(u, { type: a.sentAt && changed ? 'endring' : 'invitasjon', to: a.email, eventId: baseId(ev.id), ics, method: 'REQUEST',
        data: mailData(u, ev, atts, { melding: body.message ? String(body.message).slice(0, 1000) : '', ...(l.ja ? { svar: { ja: l.ja, kanskje: l.kanskje, nei: l.nei }, leggTil: l.legg_til } : {}) }) });
      if (r.status === 'failed') { failed.push({ to: a.email, kind: 'email', error: r.error, ...delLenke(a) }); a.mail = 'failed'; continue; }
      if (a.status === 'pending') a.status = 'invited';
      a.sentAt = now; a.mail = r.status;
      sent.push({ to: a.email, kind: 'email', via: r.via, status: a.status, mail: r.status });
    } catch (e) { failed.push({ to: a.email, kind: 'email', error: e.message, ...(e.code ? { code: e.code } : {}), ...delLenke(a) }); }
  }
  saveEv(u, ev.id, { attendees: atts, seq, sentKey: key, eventId: ev.id, snap: snapMail });
  const queued = sent.filter((x) => x.mail === 'queued').length;
  // Feilmeldingen: den samme for alle når de er like (f.eks. e-post ikke satt opp), ellers den første med mottakeren foran.
  const feil = [...new Set(failed.map((f) => f.error))];
  const error = !failed.length ? undefined : feil.length === 1 ? feil[0] : `${failed[0].to}: ${feil[0]} (og ${failed.length - 1} til)`;
  const ikke = failed.length ? `${failed.length} fikk ikke e-posten – del lenken selv` : '';
  const text = sent.length
    ? `Invitasjon sendt til ${sent.length}${queued ? ` · ${queued} venter` : ''}${ikke ? ` · ${ikke}` : ''}`
    : failed.length ? `Invitasjonen er lagret, men e-posten ble ikke sendt – del lenken selv` : 'Ingen å sende til';
  return { ok: !failed.length, sent, failed, manuell, attendees: atts.map(attOut), from: org.email, transport: status, ...(error ? { error } : {}), text };
}

/** METHOD:CANCEL til e-postgjestene i lista (de som har fått invitasjonen). */
async function sendCancel(u, ev, list, seq) {
  const org = arrangor(u);
  let sent = 0;
  for (const a of list.filter((x) => x.email && x.sentAt)) {
    try {
      const ics = buildInviteIcs(ev, { method: 'CANCEL', uid: icsUid(ev.id), seq, organizer: org, attendees: [a] });
      const r = await sendKalenderEpost(u, { type: 'avlysning', to: a.email, eventId: baseId(ev.id), ics, method: 'CANCEL', data: mailData(u, ev, []) });
      if (r.status !== 'failed') sent++;
    } catch { /* logget i utboksen, eller ingen vei for e-post */ }
  }
  return sent;
}
/** Avlysning (METHOD:CANCEL) til eksterne og fjerning hos brukerne, når en hendelse med deltakere slettes. */
export async function cancel44(u, id, ev = null) {
  const cur = evMap(u)[baseId(id)];
  if (!cur?.attendees?.length) return { sent: 0 };
  q("UPDATE kal44_invites SET status='cancelled', updated=? WHERE organizer=? AND event_id=?").run(Date.now(), u, baseId(id));
  const sent = ev || cur.snap ? await sendCancel(u, ev ?? cur.snap, cur.attendees, (cur.seq ?? 0) + 1) : 0;
  saveEv(u, id, null);
  return { sent };
}
/** Gjester som er fjernet fra hendelsen: avlysning til dem (METHOD:CANCEL med bare dem som ATTENDEE), og bort fra kalenderen til brukerne. */
async function cancelRemoved(u, ev, prev, next) {
  const keyOf = (a) => (a.userId ? `u:${a.userId}` : `e:${a.email}`);
  const keep = new Set(next.map(keyOf));
  const removed = prev.filter((a) => a.sentAt && !keep.has(keyOf(a)));
  if (!removed.length) return 0;
  for (const a of removed.filter((x) => x.userId)) q("UPDATE kal44_invites SET status='cancelled', updated=? WHERE organizer=? AND event_id=? AND attendee=?").run(Date.now(), u, baseId(ev.id), a.userId);
  const cur = evMap(u)[baseId(ev.id)] ?? {};
  const seq = (cur.seq ?? 0) + 1;
  const n = await sendCancel(u, mailSnap(ev, cur.geo), removed, seq);
  if (removed.some((a) => a.email)) saveEv(u, ev.id, { seq });
  return n;
}

/** Svar fra svarsiden (svar.js): finn gjesten med nonce og sett status. → {ev, attendee} eller null */
export function setRsvpStatus44(org, eid, nonce, st) {
  const m = evMap(org), x = m[eid], a = x?.attendees?.find((y) => y.rsvp === nonce);
  if (!a) return null;
  if (st) {
    a.status = st; a.answeredAt = new Date().toISOString();
    x.at = Date.now();
    kv.set(org, 'kal44_ev', m);
    notifyUser(org, { title: `${a.name || a.email} svarte ${statusText[st].toLowerCase()}`, body: x.snap?.title ?? '', category: 'kalender', tag: `invite-reply-${eid}-${a.email}` }).catch(() => {});
  }
  return { ev: x.snap ?? null, attendee: attOut(a), seq: x.seq ?? 0, eventId: x.eventId ?? eid, organizer: arrangor(org) };
}
/** Lagret tilstand for hendelsene til en bruker (påminnelsene leser denne). */
export const eventStateOf44 = (u) => evMap(u);
export const saveEventState44 = (u, id, patch) => saveEv(u, id, patch);
export { baseId as baseId44 };

/** Middleware på /api/kalender/events(/…): attendees og geo i POST/PATCH, avlysning ved DELETE. */
export async function kalEventsMw44(c, next) {
  const m = c.req.method;
  if (!['POST', 'PATCH', 'DELETE'].includes(m) || /\/(invite|copy)$/.test(c.req.path)) return next();
  return authOrToken(c, async () => {
    const u = c.get('user');
    let b = null, atts, geo;
    const flags = {};
    if (m !== 'DELETE') {
      b = await c.req.json().catch(() => null);
      try {
        if (b && 'attendees' in b) atts = b.attendees;
        if (b && 'geo' in b) geo = geoInput(b.geo);
        // «Send invitasjon på e-post» (nye gjester og endringer sendes når hendelsen lagres) og påminnelse på e-post.
        if (b && 'emailInvites' in b) { if (typeof b.emailInvites !== 'boolean') throw new Error('emailInvites må være true/false'); flags.epost = b.emailInvites; }
        if (b && 'emailReminder' in b) {
          if (!EMAIL_REMINDERS.includes(b.emailReminder ?? 'none')) throw new Error(`emailReminder må være ${EMAIL_REMINDERS.join(', ')}`);
          flags.epostVarsel = b.emailReminder && b.emailReminder !== 'none' ? b.emailReminder : null;
        }
      } catch (e) { c.res = c.json({ error: e.message }, 400); return; }
    }
    const id = decodeURIComponent(c.req.path.match(/\/events\/([^/]+)$/)?.[1] ?? '');
    const before = m === 'DELETE' && id ? await findEvent(u, id).catch(() => null) : null;
    if (atts !== undefined) { try { attendeesInput44(atts, [], u); } catch (e) { c.res = c.json({ error: e.message, ...(e.field ? { field: e.field } : {}) }, 400); return; } }
    // Prompt 44: konflikter. etag (kropp) eller If-Match → 412 hvis hendelsen er endret siden; scope 'this'|'following' på en gjentakende
    // hendelse → 409 (bare hele serien kan endres herfra). force:true hopper over etag-sjekken.
    if (m === 'PATCH' && id) {
      const want = b?.etag ?? c.req.header('if-match') ?? null, scope = b?.scope ?? null;
      if ((want && b?.force !== true) || (scope && scope !== 'all')) {
        const cur = await findEvent(u, id).catch(() => null);
        if (!cur) { c.res = c.json({ error: 'Fant ikke hendelsen' }, 404); return; }
        const tag = etagOf44(cur);
        if (want && b?.force !== true && want !== tag && want !== tag.replace(/"/g, '')) { c.res = c.json({ error: 'Hendelsen er endret et annet sted. Last inn på nytt, eller lagre likevel (force).', conflict: true, etag: tag, current: cur }, 412); return; }
        if (scope && scope !== 'all' && cur.recurrence) { c.res = c.json({ error: 'Bare hele serien kan endres herfra', scopes: ['all'], conflict: true }, 409); return; }
      }
    }
    await next();
    if (c.res.status >= 300) return;
    if (m === 'DELETE') { if (id) cancel44(u, id, before).catch(() => {}); return; }
    try {
      const j = await c.res.clone().json();
      const ev = j?.event;
      if (!ev?.id) return;
      const prev = evMap(u)[baseId(ev.id)] ?? {};
      // Ingenting nytt for deltakerne, og ingen invitasjoner å oppdatere: svaret står som det er.
      if (atts === undefined && geo === undefined && !Object.keys(flags).length && !prev.snap) return;
      const patch = { ...flags };
      if (atts !== undefined) patch.attendees = attendeesInput44(atts, prev.attendees ?? [], u);
      if (geo !== undefined) patch.geo = geo;
      if (prev.snap) patch.snap = mailSnap(ev, geo !== undefined ? geo : prev.geo);
      const x = saveEv(u, ev.id, patch);
      // Gjester som er fjernet, får avlysning (METHOD:CANCEL).
      if (m === 'PATCH' && atts !== undefined) await cancelRemoved(u, ev, prev.attendees ?? [], x.attendees ?? []).catch(() => {});
      // Sendes med en gang når klienten ber om det (appen: «invitasjonen sendes når du trykker Lagre»), eller når bryteren
      // «Send invitasjon på e-post» er på: nye gjester, og alle når tid, sted eller tekst er endret (høyere SEQUENCE).
      let inv = null;
      if (b?.sendInvites === true && x.attendees?.length) inv = await invite44(u, ev.id).catch((e) => ({ ok: false, error: e.message }));
      else if (x.epost && x.attendees?.some((a) => !a.sentAt || (x.sentKey && x.sentKey !== contentKey(ev)))) inv = await invite44(u, ev.id, { auto: true }).catch((e) => ({ ok: false, error: e.message }));
      const y = evMap(u)[baseId(ev.id)] ?? x;
      const out0 = { ...ev, ...(y.attendees ? { attendees: (inv?.attendees ?? y.attendees.map(attOut)) } : {}), ...(y.geo ? { geo: y.geo } : {}), ...(y.epost ? { emailInvites: true } : {}), ...(y.epostVarsel ? { emailReminder: y.epostVarsel } : {}) };
      const out = { ...out0, etag: etagOf44(out0) };
      c.res = c.json({ ...j, event: out, ...(inv ? { invite: inv } : {}) }, c.res.status);
    } catch { /* lar svaret stå */ }
  });
}

/* ---------------- Glimt-tid i /api/assist ---------------- */

/** Prompt 44: lokal tolkning (dato, tid, tittel) før Ollama, også i /api/assist. Svaret får local:{ok, title, date, start, end, allDay, place, type, confidence}. */
export async function assistLocalMw44(c, next) {
  let text = null;
  if (c.req.method === 'POST') { const b = await c.req.json().catch(() => null); text = b?.text ?? b?.q ?? b?.prompt ?? b?.query ?? null; }
  await next();
  if (typeof text !== 'string' || !text.trim() || c.res.status >= 300 || !(c.res.headers.get('content-type') ?? '').includes('json')) return;
  try {
    const pq = parseQuick(text.slice(0, 500), osloTodayISO());
    if (!pq.date && !pq.start) return;
    const j = await c.res.clone().json();
    if (!j || typeof j !== 'object' || Array.isArray(j) || j.local) return;
    // Prompt 45: bare når svaret faktisk er en ny avtale (ikke på spørsmål som «hva har jeg i morgen?», og ikke når motoren har svart).
    if (j.intent && !/^(appointment\.create|calendar\.create)$/.test(j.intent)) return;
    c.res = c.json({ ...j, local: { ok: !!pq.ok, title: pq.title, date: pq.date, start: pq.start, end: pq.end, allDay: !!pq.allDay, place: pq.place ?? null, type: pq.type, confidence: pq.confidence, engine: 'local' } }, c.res.status);
  } catch { /* lar svaret stå */ }
}

/* ---------------- Adresseforslag ---------------- */

let geoFetch = null;
export const _setGeoFetch44 = (fn) => { geoFetch = fn; };
const MOCK_ADDR = [
  ['Storgata 1', '0155', 'Oslo', 59.9127, 10.7497], ['Storgata 10', '0155', 'Oslo', 59.9131, 10.7514], ['Karl Johans gate 22', '0159', 'Oslo', 59.9133, 10.7406], ['Hoffsveien 4', '0275', 'Oslo', 59.9269, 10.6929],
  ['Kirkegata 15', '0153', 'Oslo', 59.9101, 10.7445], ['Torggata 5', '0181', 'Oslo', 59.9152, 10.7517], ['Bogstadveien 30', '0355', 'Oslo', 59.9283, 10.7199], ['Storgata 1', '3044', 'Drammen', 59.7441, 10.2045],
];
const nb = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const cap = (s) => String(s ?? '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
async function kartverket(qs) {
  const u = `https://ws.geonorge.no/adresser/v1/sok?sok=${encodeURIComponent(qs)}&fuzzy=true&treffPerSide=6&utkoordsys=4258&asciiKompatibel=true`;
  const r = await (geoFetch ?? fetch)(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`Kartverket ${r.status}`);
  const j = await r.json();
  return (j.adresser ?? []).slice(0, 6).map((a) => ({ street: a.adressetekst, postcode: a.postnummer, city: cap(a.poststed), lat: a.representasjonspunkt?.lat, lon: a.representasjonspunkt?.lon, source: 'kartverket' })).filter((x) => Number.isFinite(x.lat));
}
let lastNom = 0;
async function nominatim(qs) {
  const wait = 1000 - (Date.now() - lastNom); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNom = Date.now();
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&addressdetails=1&countrycodes=no&accept-language=nb&q=${encodeURIComponent(qs)}`;
  const r = await (geoFetch ?? fetch)(u, { headers: { 'User-Agent': NOMINATIM_UA, Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`Nominatim ${r.status}`);
  return (await r.json()).slice(0, 6).map((x) => { const a = x.address ?? {}; const street = [a.road ?? x.name, a.house_number].filter(Boolean).join(' ') || x.name || x.display_name.split(',')[0]; return { street, postcode: a.postcode ?? '', city: a.city ?? a.town ?? a.village ?? a.municipality ?? '', lat: +x.lat, lon: +x.lon, source: 'osm' }; });
}
/** Adresseforslag (Kartverket, ellers OSM). Cache 30 dager. */
export async function addressSearch44(qRaw) {
  const qs = String(qRaw ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (qs.length < 3) return [];
  const key = nb(qs);
  const hit = q('SELECT * FROM geo44_cache WHERE q=?').get(key);
  if (hit && Date.now() - hit.ts < 30 * 86400_000) return JSON.parse(hit.result);
  let list = [];
  if (MOCK() && !geoFetch) list = MOCK_ADDR.filter(([s, p, c]) => nb(`${s} ${p} ${c}`).includes(key) || key.split(' ').every((w) => nb(`${s} ${p} ${c}`).includes(w))).slice(0, 6).map(([street, postcode, city, lat, lon]) => ({ street, postcode, city, lat, lon, source: 'kartverket' }));
  else {
    try { list = await kartverket(qs); } catch (e) { console.warn('[geo] kartverket:', e.message); }
    if (!list.length) { try { list = await nominatim(qs); } catch (e) { console.warn('[geo] nominatim:', e.message); } }
  }
  const out = list.map((x) => ({ label: `${x.street}${x.postcode || x.city ? `, ${[x.postcode, x.city].filter(Boolean).join(' ')}` : ''}`, street: x.street, postcode: x.postcode ?? '', city: x.city ?? '', lat: Math.round(x.lat * 1e6) / 1e6, lon: Math.round(x.lon * 1e6) / 1e6, source: x.source }));
  if (out.length) q('INSERT OR REPLACE INTO geo44_cache(q, result, ts) VALUES(?,?,?)').run(key, JSON.stringify(out), Date.now());
  return out;
}

/* ---------------- Ruter ---------------- */

const fail = (c, e) => c.json({ error: e.message, ...(e.field ? { field: e.field } : {}) }, e.status && e.status < 500 ? e.status : 502);
const COLORS = ['#b23a2a', '#2b5d8a', '#2f6b4a', '#a0671a', '#6b3b5a', '#3f5a6b', '#7a4a2a'];
export const kal44Api = new Hono();
kal44Api.post('/kalender/events/:id/invite', authOrToken, async (c) => {
  try { return c.json(await invite44(c.get('user'), decodeURIComponent(c.req.param('id')), (await c.req.json().catch(() => ({}))) ?? {})); } catch (e) { return fail(c, e); }
});
kal44Api.get('/kalender/invites', authOrToken, (c) => c.json({ items: q("SELECT * FROM kal44_invites WHERE attendee=? AND status<>'cancelled' ORDER BY id DESC LIMIT 100").all(c.get('user')).map((r) => { const s = JSON.parse(r.snapshot); return { id: r.id, eventId: r.event_id, from: { id: r.organizer, name: userInfo(r.organizer)?.displayName ?? '' }, title: s.title, date: s.date, start: s.start, end: s.end, allDay: s.allDay, place: s.room || null, geo: s.geo ?? null, status: r.status, statusText: statusText[r.status] ?? r.status }; }) }));
kal44Api.post('/kalender/invites/:id{[0-9]+}/respond', authOrToken, async (c) => {
  const u = c.get('user'), b = await c.req.json().catch(() => ({}));
  const st = String(b?.status ?? '');
  if (!['accepted', 'declined', 'tentative'].includes(st)) return c.json({ error: "status må være 'accepted', 'declined' eller 'tentative'" }, 400);
  const r = q('SELECT * FROM kal44_invites WHERE id=? AND attendee=?').get(+c.req.param('id'), u);
  if (!r) return c.json({ error: 'Fant ikke invitasjonen' }, 404);
  q('UPDATE kal44_invites SET status=?, updated=? WHERE id=?').run(st, Date.now(), r.id);
  const m = evMap(r.organizer), x = m[r.event_id];
  if (x?.attendees) { for (const a of x.attendees) if (a.userId === u) a.status = st; kv.set(r.organizer, 'kal44_ev', m); }
  const me = userInfo(u)?.displayName ?? '';
  notifyUser(r.organizer, { title: `${me} svarte ${statusText[st].toLowerCase()}`, body: JSON.parse(r.snapshot).title, category: 'kalender', tag: `invite-reply-${r.id}` }).catch(() => {});
  return c.json({ ok: true, status: st, statusText: statusText[st] });
});
kal44Api.get('/users/directory', authOrToken, (c) => {
  const me = c.get('user');
  return c.json({ users: listUsers().map((u, i) => ({ id: u.id, name: u.displayName, displayName: u.displayName, color: kv.get(u.id, 'layout', {})?.color ?? COLORS[i % COLORS.length], email: userCfg(u.id, 'smtp_from')?.match(/<([^>]+)>/)?.[1] ?? (EMAIL.test(userCfg(u.id, 'smtp_user') ?? '') ? userCfg(u.id, 'smtp_user') : null), avatarUrl: u.avatarUrl, me: u.id === me, self: u.id === me })), me });
});
kal44Api.get('/geo/address', authOrToken, async (c) => {
  try { return c.json(await addressSearch44(c.req.query('q'))); } catch (e) { return fail(c, e); }
});
kal44Api.get('/kalender/outbox', authOrToken, (c) => c.json({ items: outbox44(c.get('user')) }));
kal44Api.get('/kalender/invitasjon-status', authOrToken, (c) => c.json(utsendingStatus(c.get('user'))));
