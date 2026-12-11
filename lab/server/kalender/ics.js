// Kalenderinvitasjoner som iCalendar (RFC 5545) med iTIP-metodene REQUEST og CANCEL (RFC 5546), og PUBLISH for
// «Legg til i kalender» (samme UID, uten gjester).
//
//   buildInviteIcs(ev, {method, uid, seq, organizer, attendees, now}) → tekst med CRLF, linjer brettet ved 75 oktetter
//
// - Tider med TZID=Europe/Oslo og VTIMEZONE for Europe/Oslo (sommertid siste søndag i mars og oktober). Heldag: VALUE=DATE,
//   DTEND er dagen etter siste dag (eksklusiv, som i RFC 5545).
// - UID er stabil per hendelse (samme UID i alle oppdateringer og avlysningen), SEQUENCE øker ved hver endring.
// - Gjentakelse (daily/weekly/monthly) blir RRULE, varselet (15m/1h/day) blir VALARM (ikke i CANCEL).
// - ORGANIZER og ATTENDEE med CN i anførselstegn (parameterverdi), ROLE, PARTSTAT og RSVP=TRUE.
// - Tekst escapes (\\ ; , og linjeskift), og brettingen deler aldri et UTF-8-tegn.
import { dtf } from '../intl-format.js';

export const TZID = 'Europe/Oslo';
export const PRODID = '-//Skjoldlab//Skjold Kalender//NO';
const VTIMEZONE = ['BEGIN:VTIMEZONE', `TZID:${TZID}`, 'X-LIC-LOCATION:Europe/Oslo',
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE'];
const RRULE = { daily: 'FREQ=DAILY', weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY' };
const ALARM = { '15m': '-PT15M', '1h': '-PT1H', day: '-P1D' };
const PARTSTAT = { accepted: 'ACCEPTED', declined: 'DECLINED', tentative: 'TENTATIVE' };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** TEXT-verdi (RFC 5545 3.3.11): \ ; , og linjeskift escapes, andre kontrolltegn fjernes. */
export const escText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n')
  .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
/** Parameterverdi (f.eks. CN): i anførselstegn når den har : ; eller , – anførselstegn og kontrolltegn fjernes. */
export const paramValue = (s) => { const v = String(s ?? '').replace(/["\x00-\x1f\x7f]/g, '').trim(); return /[:;,]/.test(v) ? `"${v}"` : v; };

/** Bretter én linje ved 75 oktetter (RFC 5545 3.1): fortsettelseslinjer starter med ett mellomrom. Deler aldri et tegn. */
export function foldLine(line) {
  const out = [];
  let cur = '', n = 0, max = 75;
  for (const ch of String(line)) {
    const b = Buffer.byteLength(ch);
    if (n + b > max) { out.push(cur); cur = ' '; n = 1; max = 75; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n');
}

const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const osloParts = (ms) => Object.fromEntries(dtf('en-GB', { timeZone: TZID, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  .formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
/** Lokal Oslo-tid «YYYYMMDDTHHMMSS» for et tidspunkt. */
export const osloLocal = (ms) => { const p = osloParts(ms); return `${p.year}${p.month}${p.day}T${p.hour === '24' ? '00' : p.hour}${p.minute}${p.second}`; };
const compactDate = (d) => String(d).replace(/-/g, '');
const addDay = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)).toISOString().slice(0, 10);

/**
 * iCalendar-fila for en invitasjon.
 * @param {object} ev hendelsen fra API-et ({title, allDay, date, start, end, room|location, note, recurrence, reminder, geo})
 * @param {{method?:'REQUEST'|'CANCEL'|'PUBLISH', uid:string, seq?:number, organizer:{email:string, name?:string},
 *          attendees?:{email:string, name?:string, status?:string}[], now?:number, url?:string}} o
 */
export function buildInviteIcs(ev, { method = 'REQUEST', uid, seq = 0, organizer, attendees = [], now = Date.now(), url = '' } = {}) {
  if (!['REQUEST', 'CANCEL', 'PUBLISH'].includes(method)) throw new Error('method må være REQUEST, CANCEL eller PUBLISH');
  if (!uid) throw new Error('uid mangler');
  const L = ['BEGIN:VCALENDAR', `PRODID:${PRODID}`, 'VERSION:2.0', 'CALSCALE:GREGORIAN', `METHOD:${method}`];
  const timed = !ev.allDay;
  if (timed) L.push(...VTIMEZONE);
  L.push('BEGIN:VEVENT', `UID:${uid}`, `SEQUENCE:${Math.max(0, Math.floor(+seq || 0))}`, `DTSTAMP:${utcStamp(now)}`);
  if (timed) {
    const s = Date.parse(ev.start), e = Date.parse(ev.end ?? ev.start);
    if (!Number.isFinite(s)) throw new Error('hendelsen mangler starttid');
    L.push(`DTSTART;TZID=${TZID}:${osloLocal(s)}`, `DTEND;TZID=${TZID}:${osloLocal(Number.isFinite(e) && e >= s ? e : s)}`);
  } else {
    const end = DATE.test(String(ev.end ?? '')) && ev.end > ev.date ? ev.end : addDay(ev.date, 1);
    L.push(`DTSTART;VALUE=DATE:${compactDate(ev.date)}`, `DTEND;VALUE=DATE:${compactDate(end)}`);
  }
  const rr = RRULE[ev.recurrence];
  if (rr) L.push(`RRULE:${rr}`);
  L.push(`SUMMARY:${escText(ev.title)}`);
  const place = ev.room || ev.location;
  if (place) L.push(`LOCATION:${escText(place)}`);
  if (ev.geo && Number.isFinite(+ev.geo.lat) && Number.isFinite(+ev.geo.lon)) L.push(`GEO:${+ev.geo.lat};${+ev.geo.lon}`);
  if (ev.note) L.push(`DESCRIPTION:${escText(ev.note)}`);
  if (url) L.push(`URL:${String(url).replace(/[\s"<>]/g, '')}`);
  L.push(`ORGANIZER;CN=${paramValue(organizer?.name || organizer?.email)}:mailto:${organizer?.email}`);
  // PUBLISH («Legg til i kalender»): ingen gjester, så kalenderprogrammet ikke ber om svar.
  for (const a of method === 'PUBLISH' ? [] : attendees) {
    if (!a?.email) continue;
    L.push(`ATTENDEE;CN=${paramValue(a.name || a.email)};CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=${PARTSTAT[a.status] ?? 'NEEDS-ACTION'};RSVP=${method === 'REQUEST' ? 'TRUE' : 'FALSE'}:mailto:${a.email}`);
  }
  L.push(`STATUS:${method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`, 'TRANSP:OPAQUE');
  const alarm = method !== 'CANCEL' ? ALARM[ev.reminder] : null;
  if (alarm) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escText(ev.title)}`, `TRIGGER:${alarm}`, 'END:VALARM');
  L.push('END:VEVENT', 'END:VCALENDAR');
  return L.map(foldLine).join('\r\n') + '\r\n';
}
