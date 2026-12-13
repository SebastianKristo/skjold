// GENERERT av lab/scripts/huske-tolker-bundle.mjs fra server/dates/oslo.js, server/dates/parse.js, server/gjoremal/tolker.js. Ikke rediger for hånd.
var HuskeTolker = (function () {
'use strict';
const __m = {};
__m.oslo = (function () {
// «I dag» og klokka i Oslo: den ene hjelperen serveren bruker for husstandsdata (BESLUTNINGER.md Q20, F-logikk L3).
//
// Husstanden er i Oslo, så kalender, frister, trekk og bursdager regnes i Europe/Oslo uansett hvilken tidssone prosessen har
// (Dockerfile setter TZ=Europe/Oslo, men dev og CI gjør det ikke alltid). `toISOString().slice(0, 10)` gir UTC-datoen og er feil
// mellom 00 og 01 (vinter) eller 02 (sommer). Bruk osloDate()/today() for «i dag» og lokale datoer.
// UTC er riktig bare for lagringsformat og tidsstempler (ISO 8601 med Z); der beholdes toISOString().
//
// Fasit: shared/testvektorer/idag.json (test/testvektorer.test.js).

const ZONE = 'Europe/Oslo';

const pad = (n) => String(n).padStart(2, '0');
// Gjenbrukes: å lage Intl.DateTimeFormat er dyrt.
const FMT = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' });
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const toDate = (t) => (t instanceof Date ? t : new Date(t ?? Date.now()));

/** Klokka i Oslo for et tidspunkt: {year, month (1–12), day, hour, minute, second, weekday (0 = søndag), date:'YYYY-MM-DD', minutes}. */
function osloParts(t = Date.now()) {
  const d = toDate(t);
  if (Number.isNaN(d.getTime())) return null;
  const p = {};
  for (const x of FMT.formatToParts(d)) p[x.type] = x.value;
  const year = +p.year, month = +p.month, day = +p.day, hour = +p.hour % 24, minute = +p.minute, second = +p.second;
  return { year, month, day, hour, minute, second, weekday: WD[p.weekday], date: `${p.year}-${p.month}-${p.day}`, minutes: hour * 60 + minute };
}

/** Oslo-datoen (YYYY-MM-DD) for et tidspunkt (Date, ms eller ISO-streng). Ugyldig tidspunkt gir null. */
function osloDate(t = Date.now()) {
  return osloParts(t)?.date ?? null;
}

/** «I dag» i Oslo (YYYY-MM-DD). */
const today = (now = Date.now()) => osloDate(now);

/** Minutter etter midnatt i Oslo nå (0–1439). */
const nowMinutes = (now = Date.now()) => osloParts(now).minutes;

/** Oslo-måneden (YYYY-MM) for et tidspunkt. */
const osloMonth = (t = Date.now()) => osloDate(t)?.slice(0, 7) ?? null;

/* ---------------- Kalenderdatoer (YYYY-MM-DD, uten tidssone) ---------------- */

const D = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

const isIsoDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(D(s)) === s;
const addDays = (s, n) => iso(new Date(D(s).getTime() + n * 864e5));
/** Antall dager fra a til b (b − a). */
const daysBetween = (a, b) => Math.round((D(b) - D(a)) / 864e5);
/** Ukedag (0 = søndag) for en kalenderdato. */
const weekdayOf = (s) => D(s).getUTCDay();
/** Mandagen i ISO-uka datoen ligger i. */
const mondayOf = (s) => addDays(s, -((weekdayOf(s) + 6) % 7));
/** Siste dag i måneden (month 1–12). */
const lastDayOfMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
/** YYYY-MM-DD for år, måned (1–12) og dag, der dagen kuttes til siste dag i måneden (31.1 → 28.2). Måneden kan gå over året. */
function clampDate(year, month, day) {
  const y = year + Math.floor((month - 1) / 12), m = (((month - 1) % 12) + 12) % 12 + 1;
  return `${y}-${pad(m)}-${pad(Math.min(day, lastDayOfMonth(y, m)))}`;
}

/** UTC-tidspunktet for et klokkeslett i Oslo (dato YYYY-MM-DD, «HH:MM»). Tar hensyn til sommertid. */
function osloToUtc(date, hm = '00:00') {
  const [y, mo, d] = date.split('-').map(Number), [h, mi] = String(hm).split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // To runder: forskyvningen ved gjetningen, så ved resultatet (riktig også rett etter bytte av sommertid).
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const p = osloParts(t);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    t = guess - (asUtc - t);
  }
  return new Date(t);
}

return { ZONE, osloParts, osloDate, today, nowMinutes, osloMonth, isIsoDate, addDays, daysBetween, weekdayOf, mondayOf, lastDayOfMonth, clampDate, osloToUtc };
})();

__m.parse = (function () {
// Den ene tolkeren for norske dato- og tidsuttrykk på serveren (BESLUTNINGER.md Q17, Q36–Q38, F-logikk L1).
// Ren funksjon av (tekst, i dag, nå): ingen DOM, ingen nett. Fasit: shared/testvektorer/datoer.json.
// Glimt (glimt/dates.js), dates/day.js (parseDay), gjøremål og Rask-avtaler bruker denne. Klientene får den via POST /api/dates/parse.
//
//   parseDate(text, today, {prefer:'future'|'past'|'nearest'}) → {date:'YYYY-MM-DD', raw, kind, span} | {error, message, raw} | null
//   parseTime(text, {evening}) → {start:'HH:MM', end?:'HH:MM', raw, span, assumedPm?} | {error, message, raw} | null
//   parsePeriod(text, today, {prefer}) → {from, to (inklusiv), label, raw} | null
//   parseAmount(text) → {amount?, min?, max?, raw} | null
//   whenOf(text, today, opts) → {date, start, end, period, dateRaw, timeRaw, softTime, errors[], rest}
//
// Datoer regnes som kalenderdatoer (UTC-midnatt internt), «i dag» kommer fra Europe/Oslo (dates/oslo.js).
// Regler (Q17): ukedag = førstkommende (i dag teller, med mindre klokkeslettet har passert: da om en uke). «neste fredag» =
// førstkommende fredag etter i dag. «fredag neste uke» = fredagen i uka etter denne, «fredag om to uker» = uka to uker frem (Q36).
// dd.mm uten år = neste gang datoen kommer (prefer future). Klokkeslett uten dato = i dag, eller i morgen hvis det har passert (Q37).
// «halv tre» = 14:30 (Q38). For søk (prefer past): dd.mm uten år = siste gang datoen var, «i oktober» = siste oktober som har begynt.

const { today: osloToday, nowMinutes, addDays, weekdayOf, isIsoDate, mondayOf } = __m.oslo;

const pad = (n) => String(n).padStart(2, '0');
const WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const MON_KEY = { jan: 0, feb: 1, mar: 2, apr: 3, mai: 4, jun: 5, jul: 6, aug: 7, sep: 8, okt: 9, nov: 10, des: 11 };
const WD_ALIAS = { man: 1, mandag: 1, tir: 2, tirsdag: 2, ons: 3, onsdag: 3, tor: 4, torsdag: 4, fre: 5, fredag: 5, lør: 6, lørdag: 6, søn: 0, søndag: 0 };
const NUMW = { null: 0, en: 1, én: 1, ett: 1, ein: 1, eitt: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, åtte: 8, ni: 9, ti: 10, elleve: 11, tolv: 12,
  tretten: 13, fjorten: 14, femten: 15, seksten: 16, sytten: 17, atten: 18, nitten: 19, tjue: 20, tjueen: 21, tjueto: 22, tjuetre: 23 };
const NUMW_RE = Object.keys(NUMW).sort((a, b) => b.length - a.length).join('|');

const D = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const mk = (y, m, d) => { const x = new Date(Date.UTC(y, m, d)); return x.getUTCFullYear() === y && x.getUTCMonth() === m && x.getUTCDate() === d ? iso(x) : null; };
const isHm = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const lastOfMonth = (y, m) => iso(new Date(Date.UTC(y, m + 1, 0)));
const low = (t) => String(t ?? '').toLowerCase();
/** «fredag 30. oktober» (med år når det ikke er i år). */
function longDate(date, today = osloToday()) {
  if (!isIsoDate(date)) return '';
  const x = D(date);
  return `${WEEKDAYS[x.getUTCDay()]} ${x.getUTCDate()}. ${MONTHS[x.getUTCMonth()]}${date.slice(0, 4) !== today.slice(0, 4) ? ` ${date.slice(0, 4)}` : ''}`;
}
/** «i dag», «i morgen», «i går», ellers longDate. */
function relDate(date, today = osloToday()) {
  if (date === today) return 'i dag';
  if (date === addDays(today, 1)) return 'i morgen';
  if (date === addDays(today, -1)) return 'i går';
  return longDate(date, today);
}
const err = (raw, message, kind = 'invalid') => ({ error: kind, message, raw });
/** «etter jul» → 2. januar etter neste jul (mandag hvis 2. januar er lørdag/søndag). */
function afterChristmas(today = osloToday()) {
  const y = +today.slice(0, 4);
  // Fra 25.12 til og med 2.1 gjelder julen som er nå; ellers neste jul.
  const nyY = today >= `${y}-12-25` ? y + 1 : today <= `${y}-01-02` ? y : y + 1;
  let d = `${nyY}-01-02`;
  const wd = weekdayOf(d);
  if (wd === 6) d = addDays(d, 2); else if (wd === 0) d = addDays(d, 1);
  return d;
}

/* ---------------- Dato ---------------- */

/**
 * Første dato i teksten. prefer: 'future' (opprette: dd.mm uten år → neste gang), 'past' (søk), 'nearest'.
 * → {date, raw, kind:'abs'|'rel'|'weekday'|'week', span:[i,j]} | {error:'invalid', message, raw} | null
 */
function parseDate(text, today = osloToday(), { prefer = 'future' } = {}) {
  const t = low(text);
  const y0 = +today.slice(0, 4);
  const pickYear = (m, d, raw, span) => {
    const cands = [y0 - 1, y0, y0 + 1].map((y) => mk(y, m, d)).filter(Boolean);
    if (!cands.length) return err(raw, `${d}. ${MONTHS[m] ?? '?'} finnes ikke`);
    const thisY = mk(y0, m, d);
    let date;
    if (prefer === 'past') date = thisY && thisY <= today ? thisY : mk(y0 - 1, m, d);
    else if (prefer === 'nearest') date = cands.sort((a, b) => Math.abs(D(a) - D(today)) - Math.abs(D(b) - D(today)))[0];
    else date = thisY && thisY >= today ? thisY : mk(y0 + 1, m, d);
    if (!date) return err(raw, `${d}. ${MONTHS[m]} finnes ikke det året`);
    return { date, raw, kind: 'abs', span };
  };
  // «12. oktober», «3 nov 2026», «12. okt.»
  let m = /(?<![\d.])(\d{1,2})\.?\s*(jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des)[a-zæøå]*\.?(?:\s+(\d{4}))?(?![a-zæøå])/.exec(t);
  if (m) {
    const d = +m[1], mo = MON_KEY[m[2]], span = [m.index, m.index + m[0].length];
    if (m[3]) { const x = mk(+m[3], mo, d); return x ? { date: x, raw: m[0].trim(), kind: 'abs', span } : err(m[0].trim(), `${d}. ${MONTHS[mo]} ${m[3]} finnes ikke`); }
    return pickYear(mo, d, m[0].trim(), span);
  }
  // dd.mm(.yy|yyyy), dd/mm – ikke klokkeslett (12:15) og ikke beløp. «12.10» er dato når den står alene eller sammen med et klokkeslett.
  const re = /(?<![\d:.,/])(\d{1,2})([./])(\d{1,2})(?:\2(\d{2,4}))?(?![\d:]|[.,]\d)/g;
  for (const x of t.matchAll(re)) {
    const a = +x[1], b = +x[3], yr = x[4];
    const before = t.slice(Math.max(0, x.index - 7), x.index);
    if (/(kl\.?|klokka|klokken)\s*$/.test(before)) continue; // «kl 12.15» er tid
    const after = t.slice(x.index + x[0].length, x.index + x[0].length + 6);
    if (/^\s*(kr|nok|,-|%)/.test(after)) continue;
    // «14.30» uten år: minutter 13–59 eller dag > 31 → klokkeslett, ikke dato.
    if (!yr && x[2] === '.' && (b > 12 || a > 31) && a <= 23 && b <= 59 && x[3].length === 2) continue;
    if (!yr && x[2] === '.' && a <= 23 && x[3].length === 2 && b <= 12 && hasOtherDate(t, x.index)) continue;
    const span = [x.index, x.index + x[0].length];
    if (b < 1 || b > 12) return err(x[0], `Måned ${b} finnes ikke`);
    if (a < 1 || a > 31) return err(x[0], `Dag ${a} finnes ikke`);
    if (yr) { const y = +yr < 100 ? 2000 + +yr : +yr; const d0 = mk(y, b - 1, a); return d0 ? { date: d0, raw: x[0], kind: 'abs', span } : err(x[0], `${a}. ${MONTHS[b - 1]} ${y} finnes ikke`); }
    return pickYear(b - 1, a, x[0], span);
  }
  // ISO
  m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
  if (m) return isIsoDate(m[0]) ? { date: m[0], raw: m[0], kind: 'abs', span: [m.index, m.index + m[0].length] } : err(m[0], `${m[0]} er ikke en gyldig dato`);
  // Relative ord
  const rel = [[/(?<![a-zæøå])(?:i\s*)?over\s?(?:i\s?)?morgen(?![a-zæøå])/, 2], [/(?<![a-zæøå])(i\s*morgen|imorgen|i morra|imorra)(?![a-zæøå])/, 1], [/(?<![a-zæøå])i\s*går(?![a-zæøå])/, -1], [/(?<![a-zæøå])i\s*forgårs(?![a-zæøå])/, -2],
    [/(?<![a-zæøå])(i dag|idag|i kveld|ikveld|i ettermiddag|nå i kveld)(?![a-zæøå])/, 0]];
  for (const [r, n] of rel) { const x = r.exec(t); if (x) return { date: addDays(today, n), raw: x[0], kind: 'rel', span: [x.index, x.index + x[0].length] }; }
  // «etter jul» = første hverdag etter nyttår (2. januar, eller mandagen etter hvis den er en helgedag) etter neste jul.
  m = /(?<![a-zæøå])etter\s+jul(?:a|en|ehelga|ehelgen|eferien)?(?![a-zæøå])/.exec(t);
  if (m) return { date: afterChristmas(today), raw: m[0], kind: 'rel', span: [m.index, m.index + m[0].length], approx: true };
  // «fredag om to uker» er en ukedag (under), ikke «om to uker».
  m = /(?<!(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:en)?\s+)(?<![a-zæøå])om\s+(\d{1,3}|en|ett|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti)\s+(dag|dager|døgn|uke|uker)(?![a-zæøå])/.exec(t);
  if (m) { const n = /^\d/.test(m[1]) ? +m[1] : NUMW[m[1]]; return { date: addDays(today, /^uke/.test(m[2]) ? n * 7 : n), raw: m[0], kind: 'rel', span: [m.index, m.index + m[0].length] }; }
  // Ukedag: «fredag», «på fredag», «neste fredag», «fredag neste uke», «fredag om en uke», «fredag om to uker»
  m = /(?<![a-zæøå])(?:(neste|kommende|denne|forrige|sist)\s+)?(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:en)?(?![a-zæøå])(\s+(?:neste|om\s+(?:en|ei|ett|to|tre|fire|fem|seks|\d{1,2})|denne|forrige)\s+uk(?:en|er|e|a))?/.exec(t);
  if (m) {
    const wd = WD_ALIAS[m[2]], span = [m.index, m.index + m[0].length], tw = weekdayOf(today);
    const inWeeks = /om\s+(\S+)/.exec(m[3] ?? '');
    const weeks = inWeeks ? (/^\d/.test(inWeeks[1]) ? +inWeeks[1] : NUMW[inWeeks[1]] ?? 1) : 1; // «ei» = 1
    const nextWeek = /neste|om\s/.test(m[3] ?? '') || (!m[3] && /(?<![a-zæøå])neste\s+uke/.test(t) && !m[1]);
    const thisWeek = /denne/.test(m[3] ?? '') || m[1] === 'denne';
    const past = m[1] === 'forrige' || m[1] === 'sist' || /forrige/.test(m[3] ?? '') || (prefer === 'past' && !m[1] && !m[3]);
    let date;
    if (nextWeek) date = addDays(mondayOf(addDays(today, 7 * weeks)), (wd + 6) % 7);
    else if (thisWeek) date = addDays(mondayOf(today), (wd + 6) % 7);
    else if (past) { let n = (tw - wd + 7) % 7; if (n === 0) n = 7; date = addDays(today, -n); if (m[1] === 'forrige' || /forrige/.test(m[3] ?? '')) date = addDays(mondayOf(addDays(today, -7)), (wd + 6) % 7); }
    else {
      // ukedag = neste forekomst. Er det i dag (og ingen «neste»/«om en uke»), brukes i dag – whenOf flytter til om en
      // uke hvis klokkeslettet allerede er passert. «neste fredag» på en fredag = om en uke.
      let n = (wd - tw + 7) % 7;
      if (n === 0 && (m[1] === 'neste' || m[1] === 'kommende')) n = 7;
      if (n === 0) return { date: today, raw: m[0].trim(), kind: 'weekday', span, sameDay: true };
      date = addDays(today, n);
    }
    return { date, raw: m[0].trim(), kind: 'weekday', span };
  }
  // «neste uke» alene som dato (oppgaver): mandag neste uke
  m = /(?<![a-zæøå])neste\s+uk(?:en|e|a)(?![a-zæøå])/.exec(t);
  if (m) return { date: mondayOf(addDays(today, 7)), raw: m[0], kind: 'week', span: [m.index, m.index + m[0].length] };
  return null;
}
// Finnes det en annen, tydelig dato i teksten (månedsnavn, dd.mm.åå, ukedag, i morgen)? Da er «12.15» et klokkeslett.
function hasOtherDate(t, idx) {
  const rest = t.slice(0, idx) + ' '.repeat(5) + t.slice(idx + 5);
  return /\d{1,2}\.?\s*(jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des)|\d{1,2}[./]\d{1,2}[./]\d{2,4}|(?<![a-zæøå])(i\s*morgen|i dag|i overmorgen|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?![a-zæøå])/.test(rest)
    && /(?<![\d:.])\d{1,2}[.]\d{2}(?![\d:])/.test(t.slice(idx, idx + 6));
}

/* ---------------- Klokkeslett ---------------- */

const EVENING = /kveld|kino|konsert|teater|middag|fest|kamp|quiz|bursdagsfeiring|forestilling|show|date\b|pub|bar\b/;
const hmOk = (h, mi) => h >= 0 && h <= 23 && mi >= 0 && mi <= 59;
const fmt = (h, mi) => `${pad(h)}:${pad(mi)}`;
const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const addMin = (hm, n) => { const t = Math.max(0, Math.min(23 * 60 + 59, toMin(hm) + n)); return fmt(Math.floor(t / 60), t % 60); };
const numOf = (s) => (/^\d+$/.test(s) ? +s : NUMW[s]);
/** Gjør 1–12 om til ettermiddag/kveld når teksten sier det (eller 1–6 uten noe: ingen avtaler kl. 03). */
function pm(h, t, mins = 0) {
  if (h > 12) return { h, assumed: false };
  if (/om morgenen|på morgenen|i morges|tidlig|formiddag|\bam\b/.test(t)) return { h: h === 12 ? 0 : h, assumed: false };
  if (/om kvelden|i kveld|ikveld|på kvelden|ettermiddag|\bpm\b|om natta/.test(t) && h < 12) return { h: h + 12, assumed: false };
  if (EVENING.test(t) && h >= 1 && h <= 11 && !(h >= 10 && mins)) return { h: h + 12, assumed: true };
  if (h >= 1 && h <= 6) return { h: h + 12, assumed: true };
  return { h, assumed: false };
}
/**
 * Første klokkeslett i teksten (og sluttid ved intervall). Datoer («12.10») er ikke tid.
 * → {start, end?, raw, span, assumedPm?} | {error, message, raw} | null
 */
function parseTime(text, { evening = null } = {}) {
  const t = low(text);
  const ctx = evening == null ? t : `${t} ${evening ? 'kveld' : ''}`;
  let m;
  // Intervall: 14:30–15:15, kl 9-10, 16-18
  m = /(?:kl\.?\s*|klokka\s*|klokken\s*)?(?<![\d.:])(\d{1,2})(?:[:.](\d{2}))?\s*(?:-|–|—|til)\s*(\d{1,2})(?:[:.](\d{2}))?(?![\d.:]|\s*(?:kr|%))/.exec(t);
  if (m && (m[2] || m[4] || /kl|klokk/.test(m[0]) || (+m[1] < +m[3] && +m[3] <= 23 && /\d\s*(?:-|–)\s*\d/.test(m[0])))) {
    const h1 = +m[1], m1 = +(m[2] ?? 0), h2 = +m[3], m2 = +(m[4] ?? 0);
    const dateLike = m[2] && +m[2] <= 12 && h1 <= 31 && !m[0].includes(':') && !/kl|klokk/.test(m[0]) && !m[4];
    if (!dateLike && hmOk(h1, m1) && hmOk(h2, m2)) {
      const a = pm(h1, ctx, m1), b = pm(h2, ctx, m2);
      return { start: fmt(a.h, m1), end: fmt(b.h < a.h ? b.h + (b.h + 12 <= 23 ? 12 : 0) : b.h, m2), raw: m[0].trim(), span: [m.index, m.index + m[0].length], ...(a.assumed ? { assumedPm: true } : {}) };
    }
  }
  // «halv åtte», «kvart over sju», «ti på halv ni», «fem over halv tre»
  m = new RegExp(`(?:kl\\.?\\s*|klokka\\s*|klokken\\s*)?(?:(fem|ti|kvart)\\s+(over|på)\\s+)?(halv)\\s+(${NUMW_RE}|\\d{1,2})(?![a-zæøå\\d])`).exec(t);
  if (m && numOf(m[4]) != null) {
    let h = numOf(m[4]) - 1, mi = 30;
    if (m[1]) { const d = m[1] === 'kvart' ? 15 : m[1] === 'ti' ? 10 : 5; mi += m[2] === 'over' ? d : -d; }
    if (h < 0) h = 23;
    const a = pm(h === 0 ? 12 : h, ctx, mi);
    return { start: fmt(a.h % 24, mi), raw: m[0].trim(), span: [m.index, m.index + m[0].length], ...(a.assumed ? { assumedPm: true } : {}) };
  }
  m = new RegExp(`(?:kl\\.?\\s*|klokka\\s*|klokken\\s*)?(fem|ti|kvart|tjue)\\s+(over|på)\\s+(${NUMW_RE}|\\d{1,2})(?![a-zæøå\\d])`).exec(t);
  if (m && numOf(m[3]) != null) {
    const d = m[1] === 'kvart' ? 15 : m[1] === 'ti' ? 10 : m[1] === 'tjue' ? 20 : 5;
    let h = numOf(m[3]), mi = m[2] === 'over' ? d : 60 - d;
    if (m[2] === 'på') h -= 1;
    const a = pm(h <= 0 ? 12 : h, ctx, mi);
    return { start: fmt(a.h % 24, mi), raw: m[0].trim(), span: [m.index, m.index + m[0].length], ...(a.assumed ? { assumedPm: true } : {}) };
  }
  // kl 16, kl. 16.30, klokka 7, klokka sju, kl1600
  m = new RegExp(`(?<![a-zæøå])(kl\\.?|klokka|klokken)\\s*(${NUMW_RE}|\\d{1,4})(?:[:.](\\d{2}))?(?![\\d])`).exec(t);
  if (m) {
    let h, mi = +(m[3] ?? 0);
    if (/^\d{3,4}$/.test(m[2])) { h = Math.floor(+m[2] / 100); mi = +m[2] % 100; } else h = numOf(m[2]);
    if (h == null || !hmOk(h, mi)) return err(m[0].trim(), `${m[0].trim()} er ikke et gyldig klokkeslett`);
    const a = /^\d{2}$/.test(m[2]) && +m[2] >= 13 ? { h, assumed: false } : pm(h, ctx, mi);
    return { start: fmt(a.h, mi), raw: m[0].trim(), span: [m.index, m.index + m[0].length], ...(a.assumed ? { assumedPm: true } : {}) };
  }
  // 12:15 / 9:05
  m = /(?<![\d.:])(\d{1,2}):(\d{2})(?![\d:])/.exec(t);
  if (m) { const h = +m[1], mi = +m[2]; if (!hmOk(h, mi)) return err(m[0], `${m[0]} er ikke et gyldig klokkeslett`); return { start: fmt(h, mi), raw: m[0], span: [m.index, m.index + m[0].length] }; }
  // 14.30 (ikke dato: minutter > 12, eller det finnes en annen dato)
  for (const x of t.matchAll(/(?<![\d.:,])(\d{1,2})\.(\d{2})(?![\d.:]|,\d)/g)) { // «tirsdag 10.30, Bogstadveien»: komma etter er lov
    const h = +x[1], mi = +x[2];
    if (!hmOk(h, mi)) continue;
    if (mi > 12 || h > 31 || hasOtherDate(t, x.index)) return { start: fmt(h, mi), raw: x[0], span: [x.index, x.index + x[0].length] };
  }
  // «fredag 18», «i morgen 16»: et frittstående tall 6–23 rett etter et dagord er klokkeslett.
  m = /(?<![a-zæøå])(i dag|i morgen|i overmorgen|i kveld|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\s+(\d{1,2})(?![\d.:,]|\s*(?:kr|%|stk|dager|timer|min))/.exec(t);
  if (m && +m[2] >= 6 && +m[2] <= 23) { const i = m.index + m[0].length - m[2].length; const a = pm(+m[2], ctx); return { start: fmt(a.h, 0), raw: m[2], span: [i, i + m[2].length], ...(a.assumed ? { assumedPm: true } : {}) }; }
  // 16h, 16t, 1600 (ikke beløp eller årstall)
  m = /(?<![\d.:,])(\d{1,2})\s*(h|t)(?![a-zæøå\d])/.exec(t);
  if (m && +m[1] <= 23 && !/(om|i|på|ca\.?)\s*$/.test(t.slice(0, m.index))) return { start: fmt(+m[1], 0), raw: m[0], span: [m.index, m.index + m[0].length] };
  m = /(?<![\d.:,])([01]\d|2[0-3])([0-5]\d)(?![\d.:,])(?!\s*(kr|nok|,-|%))/.exec(t);
  if (m && !/(jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des)[a-z]*\.?\s*$/.test(t.slice(0, m.index)) && !/^(19|20)\d\d$/.test(m[0])) return { start: fmt(+m[1], +m[2]), raw: m[0], span: [m.index, m.index + m[0].length] };
  return null;
}
/** Uttrykk som sier noe om tid uten et klokkeslett («etter skolen»): bevares som merknad, aldri gjettet om til tid. */
const SOFT_TIME = /(?<![a-zæøå])((?:rett\s+)?(?:etter|før|under|i)\s+(?:skolen|skoletid|jobb(?:en)?|trening(?:a|en)?|middag(?:en)?|lunsj(?:en)?|frokost(?:en)?|møtet|timen|kampen|helga|helgen)|i\s+lunsjen|på\s+vei\s+hjem|når\s+jeg\s+kommer\s+hjem)(?![a-zæøå])/;

/* ---------------- Periode ---------------- */

/**
 * Periode for søk og oppsummering. → {from, to (inklusiv), label, raw, span} | null
 * prefer 'past' (finans, «i oktober» = siste oktober), 'future' (kalender, «i desember» = neste desember).
 */
function parsePeriod(text, today = osloToday(), { prefer = 'past' } = {}) {
  const t = low(text);
  const y = +today.slice(0, 4), mo = +today.slice(5, 7) - 1;
  const res = (from, to, label, x) => ({ from, to, label, raw: x[0].trim(), span: [x.index, x.index + x[0].length] });
  const month = (yy, mm) => ({ from: `${yy}-${pad(mm + 1)}-01`, to: lastOfMonth(yy, mm) });
  let x;
  if ((x = /(?<![a-zæøå])(forrige|sist|siste)\s+måned(?:en)?(?![a-zæøå])/.exec(t)) && !/siste\s+\d/.test(x[0])) { const pm2 = mo === 0 ? 11 : mo - 1, py = mo === 0 ? y - 1 : y; const r = month(py, pm2); return res(r.from, r.to, `i ${MONTHS[pm2]}${py !== y ? ` ${py}` : ''}`, x); }
  if ((x = /(?<![a-zæøå])(denne|inneværende)\s+måned(?:en)?|(?<![a-zæøå])i\s+måned(?:en)?|(?<![a-zæøå])hittil\s+(?:denne|i)\s+måned(?:en)?/.exec(t))) { const r = month(y, mo); return res(r.from, prefer === 'past' ? today : r.to, `i ${MONTHS[mo]}`, x); }
  if ((x = /(?<![a-zæøå])neste\s+måned(?:en)?(?![a-zæøå])/.exec(t))) { const nm = (mo + 1) % 12, ny = mo === 11 ? y + 1 : y; const r = month(ny, nm); return res(r.from, r.to, `i ${MONTHS[nm]}`, x); }
  if ((x = /(?<![a-zæøå])(forrige|sist|siste)\s+uk(?:en|e|a)(?![a-zæøå])/.exec(t))) { const m0 = mondayOf(addDays(today, -7)); return res(m0, addDays(m0, 6), 'forrige uke', x); }
  if ((x = /(?<![a-zæøå])neste\s+uk(?:en|e|a)(?![a-zæøå])/.exec(t))) { const m0 = mondayOf(addDays(today, 7)); return res(m0, addDays(m0, 6), 'neste uke', x); }
  if ((x = /(?<![a-zæøå])(denne\s+uk(?:en|e|a)|i\s+uk(?:en|e|a)|resten\s+av\s+uka|resten\s+av\s+uken)(?![a-zæøå])/.exec(t))) { const m0 = mondayOf(today); return res(/resten/.test(x[0]) ? today : m0, addDays(m0, 6), /resten/.test(x[0]) ? 'resten av uka' : 'denne uka', x); }
  if ((x = /(?<![a-zæøå])uke\s+(\d{1,2})(?![\d])/.exec(t))) {
    const w = +x[1]; if (w < 1 || w > 53) return null;
    const jan4 = `${y}-01-04`, m1 = mondayOf(jan4), m0 = addDays(m1, (w - 1) * 7);
    return res(m0, addDays(m0, 6), `uke ${w}`, x);
  }
  if ((x = /(?<![a-zæøå])(i\s+fjor|forrige\s+år)(?![a-zæøå])/.exec(t))) return res(`${y - 1}-01-01`, `${y - 1}-12-31`, `i ${y - 1}`, x);
  if ((x = /(?<![a-zæøå])(i\s+år|hittil\s+i\s+år|dette\s+året)(?![a-zæøå])/.exec(t))) return res(`${y}-01-01`, prefer === 'past' ? today : `${y}-12-31`, 'i år', x);
  if ((x = /(?<![a-zæøå])(?:siste|de\s+siste)\s+(\d{1,3}|to|tre|fire|fem|seks|sju|åtte|ni|ti|tretti)\s+(dager|døgn|uker|måneder)(?![a-zæøå])/.exec(t))) {
    const n = /^\d/.test(x[1]) ? +x[1] : x[1] === 'tretti' ? 30 : NUMW[x[1]];
    const days = /^uk/.test(x[2]) ? n * 7 : /^mån/.test(x[2]) ? n * 30 : n;
    return res(addDays(today, -(days - 1)), today, `siste ${n} ${x[2]}`, x);
  }
  if ((x = /(?<![a-zæøå])(?:i\s+|for\s+|fra\s+|om\s+)?(januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember)(?:\s+(\d{4}))?(?![a-zæøå])/.exec(t)) && !/\d\.?\s*$/.test(t.slice(0, x.index))) {
    const mm = MONTHS.indexOf(x[1]);
    let yy = x[2] ? +x[2] : y;
    if (!x[2]) { if (prefer === 'past' && mm > mo) yy = y - 1; if (prefer === 'future' && mm < mo) yy = y + 1; }
    const r = month(yy, mm);
    return res(r.from, r.to, `i ${x[1]}${yy !== y ? ` ${yy}` : ''}`, x);
  }
  if ((x = /(?<![a-zæøå])(i\s+helga|i\s+helgen|denne\s+helga|denne\s+helgen)(?![a-zæøå])/.exec(t))) { const m0 = mondayOf(today); return res(addDays(m0, 5), addDays(m0, 6), 'i helga', x); }
  // Én dag gir en periode på én dag.
  const d = parseDate(t, today, { prefer: prefer === 'past' ? 'past' : 'future' });
  if (d?.date) return { from: d.date, to: d.date, label: relDate(d.date, today), raw: d.raw, span: d.span, day: true };
  return null;
}

/* ---------------- Beløp ---------------- */

const NUM = (s) => { const v = parseFloat(String(s).replace(/[\s ]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.')); return Number.isFinite(v) ? v : null; };
const AMT = '(\\d{1,3}(?:[ \\u00a0.]\\d{3})+|\\d+)(?:,(\\d{1,2}))?';
/** «849 kroner», «849 kr», «kr 849», «849,-», «over 500 kr», «mellom 200 og 500», «rundt 850». → {amount?, min?, max?, raw} | null */
function parseAmount(text) {
  const t = low(text);
  let m = new RegExp(`(?:mellom|fra)\\s+(?:kr\\.?\\s*)?${AMT}\\s*(?:kr|kroner|nok)?\\s*(?:og|til|-|–)\\s*(?:kr\\.?\\s*)?${AMT}\\s*(?:kr|kroner|nok|,-)?`).exec(t);
  if (m) { const a = NUM(`${m[1]}${m[2] ? `,${m[2]}` : ''}`), b = NUM(`${m[3]}${m[4] ? `,${m[4]}` : ''}`); if (a != null && b != null) return { min: Math.min(a, b), max: Math.max(a, b), raw: m[0].trim() }; }
  m = new RegExp(`(over|mer enn|minst|under|mindre enn|maks|opptil|rundt|ca\\.?|cirka|omtrent)\\s+(?:kr\\.?\\s*)?${AMT}\\s*(kr|kroner|nok|,-)?`).exec(t);
  if (m && (m[4] || /kr|kroner/.test(t))) {
    const v = NUM(`${m[2]}${m[3] ? `,${m[3]}` : ''}`);
    if (v != null) {
      if (/over|mer enn|minst/.test(m[1])) return { min: v, raw: m[0].trim() };
      if (/under|mindre enn|maks|opptil/.test(m[1])) return { max: v, raw: m[0].trim() };
      return { min: Math.round(v * 0.9), max: Math.round(v * 1.1), approx: v, raw: m[0].trim() };
    }
  }
  m = new RegExp(`(?:kr\\.?\\s*|nok\\s*)${AMT}(?![\\d])|${AMT}\\s*(?:kr\\b|kroner|kronar|nok\\b|,-)`).exec(t);
  if (m) { const v = m[1] != null ? NUM(`${m[1]}${m[2] ? `,${m[2]}` : ''}`) : NUM(`${m[3]}${m[4] ? `,${m[4]}` : ''}`); if (v != null) return { amount: v, raw: m[0].trim() }; }
  return null;
}

/* ---------------- Samlet ---------------- */

/** Fjerner spennene (dato/tid) fra teksten. */
const cut = (s, spans) => { let out = s; for (const [a, b] of [...spans].sort((x, y) => y[0] - x[0])) out = `${out.slice(0, a)} ${out.slice(b)}`; return out.replace(/\s+/g, ' ').trim(); };
/**
 * Dato, tid og «myk tid» i én tekst. prefer: se parseDate. Tid uten dato får i dag (eller i morgen hvis tiden er passert).
 * → {date, start, end, dateRaw, timeRaw, softTime, assumedPm, errors:[{field, message}], rest, dateKind}
 */
function whenOf(text, today = osloToday(), { prefer = 'future', nowMin = null, timeWithoutDate = 'today' } = {}) {
  const src = String(text ?? '');
  const t = low(src);
  const errors = [];
  const tm = parseTime(t);
  const spans = [];
  let start = null, end = null, assumedPm = false, timeRaw = null;
  if (tm?.error) errors.push({ field: 'time', message: tm.message });
  else if (tm) { start = tm.start; end = tm.end ?? null; assumedPm = !!tm.assumedPm; timeRaw = tm.raw; spans.push(tm.span); }
  // Datoen letes etter i teksten uten klokkeslettet (så «12:15» aldri blir dato).
  const masked = tm?.span ? `${t.slice(0, tm.span[0])}${' '.repeat(tm.span[1] - tm.span[0])}${t.slice(tm.span[1])}` : t;
  const dt = parseDate(masked, today, { prefer });
  let date = null, dateRaw = null, dateKind = null;
  if (dt?.error) errors.push({ field: 'date', message: dt.message });
  else if (dt) { date = dt.date; dateRaw = dt.raw; dateKind = dt.kind; spans.push(dt.span); }
  // ukedag som er i dag («på fredag» en fredag) = i dag, med mindre klokkeslettet allerede er passert (da om en uke).
  if (dt?.sameDay && start && toMin(start) <= (nowMin ?? nowMinutes())) date = addDays(date, 7);
  // «om 2 timer», «om 30 minutter», «om en time» → klokkeslett regnet fra nå (i dag, eller i morgen over midnatt).
  if (!start && !errors.length) {
    const rel = REL_TIME.exec(t);
    if (rel) {
      const nm = nowMin ?? nowMinutes();
      const at = nm + relMinutes(rel);
      start = fmt(Math.floor((at % 1440) / 60), at % 60); timeRaw = rel[0]; spans.push([rel.index, rel.index + rel[0].length]);
      if (!date) { date = addDays(today, Math.floor(at / 1440)); dateKind = 'rel'; dateRaw = rel[0]; }
    }
  }
  if (!date && start && timeWithoutDate === 'today' && !errors.some((e) => e.field === 'date')) {
    const nm = nowMin ?? nowMinutes();
    date = toMin(start) <= nm ? addDays(today, 1) : today;
    dateKind = 'implied';
  }
  const soft = SOFT_TIME.exec(t);
  if (soft) spans.push([soft.index, soft.index + soft[0].length]);
  return { date, start, end, dateRaw, timeRaw, dateKind, softTime: soft ? soft[0] : null, assumedPm, errors, rest: cut(src, spans) };
}

/* ---------------- Relative klokkeslett og tidsvinduer ---------------- */

const NUMW_REL = '\\d{1,3}|en|ei|ett|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti|tolv|femten|tjue|tretti|førti|femti|halvannen|en\\s+halv';
const REL_TIME = new RegExp(`(?<![a-zæøå])om\\s+(${NUMW_REL})\\s+(time|timer|t|minutt|minutter|min)(?![a-zæøå])|(?<![a-zæøå])om\\s+(en\\s+halvtime|et\\s+kvarter|ett\\s+kvarter|halvtimen|kvarteret)(?![a-zæøå])`);
const NUM_REL = { en: 1, ei: 1, ett: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, åtte: 8, ni: 9, ti: 10, tolv: 12, femten: 15, tjue: 20, tretti: 30, førti: 40, femti: 50, halvannen: 1.5 };
function relMinutes(m) {
  if (m[3]) return /kvarter/.test(m[3]) ? 15 : 30;
  const raw = m[1].replace(/\s+/g, ' ');
  const n = /^\d/.test(raw) ? +raw : raw === 'en halv' ? 0.5 : NUM_REL[raw] ?? 1;
  return Math.round(/^t|time/.test(m[2]) && !/^min/.test(m[2]) ? n * 60 : n);
}
/**
 * Tidsvindu for spørsmål («neste time», «om 2 timer», «i kveld», «i natt», «i ettermiddag», «i morgen tidlig»). Minutter fra midnatt
 * i Oslo (nowMin) – værverktøyet regner vinduet om til stedets tidssone. → {kind:'hour'|'evening'|'night'|'afternoon'|'morning',
 * from, to (datoer), fromMin, toMin, label, offset (dager fra i dag)} | null
 */
function parseWindow(text, today = osloToday(), nowMin = nowMinutes()) {
  const t = low(text);
  let m;
  const win = (kind, offset, fromMin, toMin, label) => {
    const from = addDays(today, offset + Math.floor(fromMin / 1440)), to = addDays(today, offset + Math.floor((toMin - 1) / 1440));
    return { kind, offset, from, to, fromMin: ((fromMin % 1440) + 1440) % 1440, toMin: ((toMin % 1440) + 1440) % 1440 || 1440, label };
  };
  if ((m = /(?<![a-zæøå])(?:den\s+)?neste\s+(?:timen|time)(?![a-zæøå])|(?<![a-zæøå])(?:den\s+)?kommende\s+timen?(?![a-zæøå])/.exec(t))) return win('hour', 0, nowMin, nowMin + 60, 'neste time');
  if ((m = /(?<![a-zæøå])de\s+neste\s+(\d{1,2}|to|tre|fire|fem|seks)\s+timene(?![a-zæøå])/.exec(t))) { const n = /^\d/.test(m[1]) ? +m[1] : NUM_REL[m[1]]; return win('hour', 0, nowMin, nowMin + n * 60, `de neste ${n} timene`); }
  if ((m = REL_TIME.exec(t))) { const at = nowMin + relMinutes(m); return win('hour', 0, at - 30, at + 30, m[0].trim()); }
  if (/(?<![a-zæøå])(i\s*kveld|ikveld|nå\s+i\s+kveld)(?![a-zæøå])/.test(t)) return win('evening', 0, Math.max(18 * 60, Math.min(nowMin, 23 * 60)), 24 * 60, 'i kveld');
  if (/(?<![a-zæøå])(i\s*natt|inatt)(?![a-zæøå])/.test(t)) return win('night', 0, 23 * 60, 30 * 60, 'i natt');
  if (/(?<![a-zæøå])i\s+ettermiddag(?![a-zæøå])/.test(t)) return win('afternoon', 0, 12 * 60, 18 * 60, 'i ettermiddag');
  if (/(?<![a-zæøå])i\s*morgen\s+tidlig(?![a-zæøå])/.test(t)) return win('morning', 1, 6 * 60, 10 * 60, 'i morgen tidlig');
  if (/(?<![a-zæøå])i\s*morgen\s+kveld(?![a-zæøå])/.test(t)) return win('evening', 1, 18 * 60, 24 * 60, 'i morgen kveld');
  return null;
}
/**
 * den felles inngangen for norske dato-/tidsuttrykk. now = {today, nowMin} (Europe/Oslo), tz er med for tydelighet
 * (datoene er kalenderdatoer i Oslo; værverktøyet regner om til stedets tidssone).
 * → {date, start, end, window, dateRaw, timeRaw, dateKind, assumedPm, errors, rest, tz}
 */
function parseNorwegianDateTime(text, now = {}, tz = 'Europe/Oslo') {
  const today = now.today ?? osloToday(), nowMin = now.nowMin ?? nowMinutes();
  const w = whenOf(text, today, { prefer: now.prefer ?? 'future', nowMin, timeWithoutDate: now.timeWithoutDate ?? 'today' });
  return { ...w, window: parseWindow(text, today, nowMin), tz };
}

return { addDays, weekdayOf, isIsoDate, mondayOf, WEEKDAYS, MONTHS, isHm, longDate, relDate, afterChristmas, parseDate, addMin, parseTime, SOFT_TIME, parsePeriod, parseAmount, whenOf, REL_TIME, relMinutes, parseWindow, parseNorwegianDateTime };
})();

__m.tolker = (function () {
// Skjold Huske: tolkeren for «Skriv som du snakker». Ren funksjon av (tekst, i dag, nå, lister, personer, steder): ingen nett,
// ingen database og ingen KI. Fasit: shared/testvektorer/huske-tolker.json (test/huske-tolker.test.js). Appene som tolker
// uten nett, kjører de samme vektorene.
//
//   tolk(tekst, valg) → {
//     title, due:'YYYY-MM-DD'|null, time:'HH:MM'|null, rep, early, flag, list:{id, name, via}|null, assignee:{id, name}|null,
//     place:'store'|'home'|'leave'|'work'|'cabin'|null, geo:{lat, lon, radius, on, label}|null, placeText:'Når du kommer til hytta'|null,
//     items:[{title}] (to eller flere når teksten er en liste: «melk og egg #handle»), edit:{patch, text}|null («flytt den til 11»),
//     chips:[{kind, text}], understood:bool, errors:[{field, message}] }
//
// Dato og klokkeslett tolkes av den felles tolkeren (server/dates/parse.js, Q17): ukedag = førstkommende (i dag teller, med
// mindre klokkeslettet har passert), dd.mm uten år = neste gang, klokkeslett uten dato = i dag eller i morgen, «halv tre» = 14:30.
// Denne fila legger til det som gjelder påminnelser: gjentakelse, varsel før, merket, liste, person, sted og oppdeling.
// Se lab/docs/huske-kontrakt.md («Tolkeren») for hva den ikke klarer.
const { whenOf } = __m.parse;
const { addDays, weekdayOf, isIsoDate, lastDayOfMonth } = __m.oslo;
const pad = (n) => String(n).padStart(2, '0');
const B = '(?<![\\p{L}\\p{N}])'; // ordgrense foran (også for æ, ø og å)
const E = '(?![\\p{L}\\p{N}])'; // ordgrense bak
const rx = (s, f = 'iu') => new RegExp(s, f);
const NUM = { en: 1, ett: 1, ei: 1, én: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, åtte: 8, ni: 9, ti: 10, femten: 15, tjue: 20, tretti: 30, førti: 40, femtifem: 55, halv: 0.5 };
const NUM_RE = '\\d{1,3}|en|ett|ei|én|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti|femten|tjue|tretti|førti';
const tall = (s) => (/^\d/.test(s) ? +s : NUM[String(s).toLowerCase()] ?? null);

const REPS = ['none', 'daily', 'weekdays', 'weekly', 'biweekly', 'monthly', 'yearly'];
const EARLY = ['none', '5m', '15m', '30m', '1h', '1d', '2d', '1w'];
const PLACES = ['store', 'home', 'leave', 'work', 'cabin'];
const EARLY_MIN = { '5m': 5, '15m': 15, '30m': 30, '1h': 60, '1d': 1440, '2d': 2880, '1w': 10080 };

const REP_TEXT = { none: 'Gjentas ikke', daily: 'Hver dag', weekdays: 'Hverdager', weekly: 'Hver uke', biweekly: 'Annenhver uke', monthly: 'Hver måned', yearly: 'Hvert år' };
const EARLY_TEXT = { none: 'Når tiden kommer', '5m': '5 min før', '15m': '15 min før', '30m': '30 min før', '1h': '1 time før', '1d': '1 dag før', '2d': '2 dager før', '1w': '1 uke før' };
const PLACE_TEXT = { store: 'butikken', home: 'hjem', leave: 'hjemmefra', work: 'jobben', cabin: 'hytta' };
const WD_SHORT = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const WD_LONG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MON_SHORT = ['jan', 'feb', 'mars', 'apr', 'mai', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'des'];

/** «I dag», «I morgen», «I går», ellers «fre 18. des» (med år når det ikke er i år). */
function kortDato(date, idag) {
  if (!isIsoDate(date)) return '';
  if (date === idag) return 'I dag';
  if (date === addDays(idag, 1)) return 'I morgen';
  if (date === addDays(idag, -1)) return 'I går';
  const [y, m, d] = date.split('-').map(Number);
  return `${WD_SHORT[weekdayOf(date)]} ${d}. ${MON_SHORT[m - 1]}${String(y) !== idag.slice(0, 4) ? ` ${y}` : ''}`;
}
/** «I dag, søn 13. des», «I morgen, man 14. des», ellers «fre 18. des». */
function langDato(date, idag) {
  if (!isIsoDate(date)) return '';
  const [y, m, d] = date.split('-').map(Number);
  const base = `${WD_SHORT[weekdayOf(date)]} ${d}. ${MON_SHORT[m - 1]}${String(y) !== idag.slice(0, 4) ? ` ${y}` : ''}`;
  if (date === idag) return `I dag, ${base}`;
  if (date === addDays(idag, 1)) return `I morgen, ${base}`;
  return base;
}
/** «Hver uke» → «Hver fredag» når dagen er kjent. */
function gjentasTekst(rep, due) {
  if (!rep || rep === 'none') return REP_TEXT.none;
  if (rep === 'weekly' && isIsoDate(due)) return `Hver ${WD_LONG[weekdayOf(due)]}`;
  if (rep === 'monthly' && isIsoDate(due)) return `Hver måned den ${+due.slice(8)}.`;
  return REP_TEXT[rep] ?? REP_TEXT.none;
}
/** Nærmeste varselvalg for et antall minutter før. */
function narmesteVarsel(min) {
  let best = '5m';
  for (const [k, v] of Object.entries(EARLY_MIN)) if (Math.abs(v - min) < Math.abs(EARLY_MIN[best] - min)) best = k;
  return best;
}

/* ---------------- Små hjelpere ---------------- */

/** Normaliserer et navn for sammenligning: små bokstaver, æøå beholdes, bestemt form fjernes («handlelista» ≈ «Handleliste»). */
function stamme(s) {
  let t = String(s ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '');
  for (const suf of ['ene', 'en', 'et', 'a', 'e']) if (t.length > 4 && t.endsWith(suf)) { t = t.slice(0, -suf.length); break; }
  return t;
}
const enkel = (s) => String(s ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '');
const stor = (s) => String(s ?? '').replace(/^\s*(\p{Ll})/u, (c) => c.toUpperCase());
/** Fjerner en treff-bit fra teksten. */
const kutt = (s, m) => `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();

/** Rydder tittelen: småord som ble hengende igjen, tegn i endene og stor forbokstav. */
function ryddTittel(s) {
  let t = String(s ?? '').replace(/\s+/g, ' ').trim();
  const smaord = /^(på|til|kl\.?|klokka|klokken|den|i|om|med|og|,|-|–)\s+|\s+(på|til|kl\.?|klokka|klokken|den|i|om|med|og|for|fra|ved|,|-|–)$/iu;
  for (let i = 0; i < 6 && smaord.test(t); i++) t = t.replace(smaord, '').trim();
  t = t.replace(/^[\s,.;:–-]+|[\s,;:–-]+$/gu, '').replace(/\s+([,.;:!?])/g, '$1').trim();
  return stor(t);
}

/** Lister: prefiks på #tagg («#handle» → Handleliste), ellers likt navn eller stamme. */
function finnListe(ord, lister, prefiks = true) {
  const s = enkel(ord), st = stamme(ord);
  if (!s) return null;
  return lister.find((l) => enkel(l.name) === s) ?? lister.find((l) => stamme(l.name) === st)
    ?? (prefiks ? lister.find((l) => enkel(l.name).startsWith(s)) ?? lister.find((l) => stamme(l.name).startsWith(st)) : null) ?? null;
}
function finnPerson(ord, personer) {
  const s = enkel(ord);
  if (!s) return null;
  const forst = (p) => enkel(String(p.name ?? '').split(/\s+/)[0]);
  return personer.find((p) => forst(p) === s) ?? personer.find((p) => enkel(p.name) === s) ?? personer.find((p) => forst(p).startsWith(s))
    ?? personer.find((p) => enkel(p.username ?? '') === s) ?? null;
}
const BUTIKK = /^(butikken|butikk|matbutikken|kiwi|rema|rema1000|meny|coop|extra|obs|spar|joker|bunnpris|nærbutikken)$/;
/** Sted: lagrede steder først (navn eller stamme), så de faste stedene. → {place, geo, label} | null */
function finnSted(ord, steder) {
  const s = enkel(ord), st = stamme(ord);
  if (!s) return null;
  const lagret = steder.find((x) => enkel(x.name) === s || stamme(x.name) === st || (x.aliases ?? []).some((a) => enkel(a) === s));
  if (lagret) return { place: PLACES.includes(lagret.place) ? lagret.place : finnSted(lagret.name, [])?.place ?? null, geo: Number.isFinite(+lagret.lat) && Number.isFinite(+lagret.lon) ? { lat: +lagret.lat, lon: +lagret.lon, radius: lagret.radius ?? 150, label: lagret.name } : null, label: lagret.name };
  if (BUTIKK.test(s)) return { place: 'store', geo: null, label: s === 'butikk' ? 'butikken' : ord.toLowerCase() };
  if (/^(hjem|hjemme)$/.test(s)) return { place: 'home', geo: null, label: 'hjem' };
  if (/^(jobb|jobben|kontoret|arbeid|arbeidet)$/.test(s)) return { place: 'work', geo: null, label: 'jobben' };
  if (/^(hytta|hytte|hyttun)$/.test(s)) return { place: 'cabin', geo: null, label: 'hytta' };
  return null;
}

/* ---------------- Tolkeren ---------------- */

/**
 * valg: {
 *   idag:'YYYY-MM-DD' (Oslo), naaMin: minutter etter midnatt (Oslo),
 *   lister:[{id, name}], personer:[{id, name}], steder:[{id, name, lat, lon, radius, place?, aliases?}],
 *   aktivListe: id (lista man står i), standardListe: id, standardVarsel: EARLY-verdi for oppgaver med klokkeslett (standard '1h')
 * }
 */
function tolk(tekst, valg = {}) {
  const idag = valg.idag, naaMin = valg.naaMin ?? 12 * 60;
  const lister = valg.lister ?? [], personer = valg.personer ?? [], steder = valg.steder ?? [];
  const standardVarsel = EARLY.includes(valg.standardVarsel) ? valg.standardVarsel : '1h';
  const kilde = String(tekst ?? '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);
  const out = { title: '', due: null, time: null, rep: 'none', early: 'none', flag: false, list: null, assignee: null, place: null, geo: null, placeText: null, items: [], edit: null, chips: [], understood: false, errors: [] };
  if (!kilde) return out;
  let s = kilde;
  let m;
  let earlyFra = false, tidFra = null;

  // «flytt den til 11», «gjør den viktig»: endrer forrige oppgave.
  if ((m = rx(`^(?:flytt|endre|sett|utsett)\\s+(?:den|det|oppgaven|forrige)\\s+(?:til|på)\\s+(.+)$`).exec(s))) {
    let rest = m[1];
    const bare = /^\d{1,2}(?:[:.]\d{2})?$/.exec(rest.trim());
    if (bare) rest = `kl ${rest.trim()}`; // «flytt den til 11» = klokka 11
    const w = whenOf(rest, idag, { nowMin: naaMin, timeWithoutDate: 'none' });
    const patch = {};
    if (w.date) patch.due = w.date;
    if (w.start) patch.time = w.start;
    if (Object.keys(patch).length) {
      const deler = [patch.due ? kortDato(patch.due, idag) : null, patch.time ? `kl ${patch.time}` : null].filter(Boolean).join(' ');
      out.edit = { patch, text: `Flytter forrige oppgave til ${deler.charAt(0).toLowerCase()}${deler.slice(1)}` };
      out.chips.push({ kind: 'edit', text: `Forrige oppgave → ${deler}` });
      out.understood = true;
      return out;
    }
  }
  if (rx(`^(?:gjør|merk)\\s+(?:den|det|oppgaven|forrige)\\s+(?:viktig|som viktig)$|^(?:den|det) er viktig$`).test(s)) {
    out.edit = { patch: { flag: true }, text: 'Merker forrige oppgave' };
    out.chips.push({ kind: 'edit', text: 'Forrige oppgave → Merket' });
    out.understood = true;
    return out;
  }

  // Sted («når jeg kommer til hytta», «når jeg drar hjemmefra», «ved butikken»). Før datoen: «når jeg kommer hjem» er ellers «myk tid».
  if ((m = rx(`${B}når\\s+jeg\\s+(?:kommer|er|ankommer|kommer\\s+fram)\\s+(?:til\\s+|på\\s+|fram\\s+til\\s+)?(?:(hjem)|(?:den\\s+|det\\s+)?([\\p{L}\\d][\\p{L}\\d-]*(?:\\s+[\\p{L}\\d][\\p{L}\\d-]*)?))${E}`).exec(s))) {
    const ord = m[1] ?? m[2];
    // Bare første ord hvis to ord ikke gir et sted («hytta kl 10» → hytta).
    let sted = finnSted(ord, steder), brukt = m[0];
    if (!sted && /\s/.test(ord)) { const forste = ord.split(/\s+/)[0]; sted = finnSted(forste, steder); if (sted) brukt = m[0].slice(0, m[0].lastIndexOf(ord)) + forste; }
    if (sted) {
      out.place = sted.place; out.geo = sted.geo ? { ...sted.geo, on: 'arrive' } : null;
      out.placeText = sted.place === 'home' && !sted.geo ? 'Når du kommer hjem' : `Når du kommer til ${sted.label}`;
      s = kutt(s, { index: m.index, 0: brukt });
    }
  } else if ((m = rx(`${B}når\\s+jeg\\s+(?:drar|går|forlater|reiser)(?:\\s+(hjemmefra|hjemme|fra\\s+(?:den\\s+)?([\\p{L}\\d-]+)))?${E}`).exec(s))) {
    const ord = m[1] && /^hjemme/i.test(m[1]) ? 'hjem' : m[2] ?? 'hjem';
    const sted = finnSted(ord, steder);
    if (sted) {
      out.place = sted.place === 'home' && !sted.geo ? 'leave' : sted.place; out.geo = sted.geo ? { ...sted.geo, on: 'leave' } : null;
      out.placeText = sted.place === 'home' ? 'Når du drar hjemmefra' : `Når du drar fra ${sted.label}`;
      s = kutt(s, m);
    }
  } else if ((m = rx(`${B}(?:ved|på)\\s+(butikken|matbutikken|kiwi|rema(?:\\s?1000)?|meny|coop|extra|joker|bunnpris)${E}`).exec(s))) {
    const sted = finnSted(m[1].replace(/\s/g, ''), steder);
    out.place = sted?.place ?? 'store'; out.geo = sted?.geo ? { ...sted.geo, on: 'arrive' } : null;
    out.placeText = `Når du er ved ${sted?.label ?? 'butikken'}`;
    s = kutt(s, m);
  }

  // Varsel før: «varsle meg 30 min før», «påminnelse 1 time før», «2 dager før», «uten varsel».
  if ((m = rx(`${B}(?:(?:varsle?|varsel|påminn(?:else|elsen)?|minn(?:\\s+meg)?(?:\\s+på)?)\\s+(?:meg\\s+)?)?(${NUM_RE}|en\\s+halv)\\s*(min|minutt|minutter|m|t|time|timer|dag|dager|døgn|uke|uker)\\s+(?:før|i\\s+forveien)${E}`).exec(s))) {
    const n = m[1].startsWith('en halv') ? 0.5 : tall(m[1]);
    const enhet = m[2].toLowerCase();
    const min = n * (/^m/.test(enhet) ? 1 : /^(t|time)/.test(enhet) ? 60 : /^(dag|døgn)/.test(enhet) ? 1440 : 10080);
    if (n) { out.early = narmesteVarsel(min); earlyFra = true; s = kutt(s, m); }
  } else if ((m = rx(`${B}(?:uten|ingen)\\s+(?:varsel|påminnelse)${E}`).exec(s))) { out.early = 'none'; earlyFra = true; s = kutt(s, m); }

  // Gjentakelse. «hver mandag» beholder ukedagen til datotolkingen.
  const rep = [
    [`${B}(?:annenhver|annen\\s+hver|hver\\s+(?:andre|annen|2\\.?))\\s+uke${E}`, 'biweekly'],
    [`${B}(?:på\\s+|alle\\s+)?(?:hverdager|hver\\s+ukedag|ukedager|hver\\s+hverdag)${E}`, 'weekdays'],
    [`${B}(?:hver\\s+dag|daglig|hver\\s+morgen|hver\\s+kveld)${E}`, 'daily'],
    [`${B}(?:hver\\s+uke|ukentlig|en\\s+gang\\s+i\\s+uka)${E}`, 'weekly'],
    [`${B}(?:hver\\s+måned|månedlig|hver\\s+mnd)${E}`, 'monthly'],
    [`${B}(?:hvert\\s+år|årlig)${E}`, 'yearly'],
  ];
  for (const [r, v] of rep) if ((m = rx(r).exec(s))) {
    out.rep = v;
    if (/morgen/i.test(m[0]) && !/kl/i.test(s)) tidFra = '08:00';
    if (/kveld/i.test(m[0]) && !/kl/i.test(s)) tidFra = '20:00';
    s = kutt(s, m);
    break;
  }
  if (out.rep === 'none' && (m = rx(`${B}hver\\s+(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:er)?${E}`).exec(s))) {
    out.rep = 'weekly';
    s = `${s.slice(0, m.index)} ${m[1]} ${s.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
  }
  // «den 15.» / «den 15. hver måned»: neste gang den datoen kommer i en måned.
  let dagIMnd = null;
  if ((m = rx(`${B}(?:den\\s+)(\\d{1,2})\\.?(?!\\s*(?:\\d|jan|feb|mar|apr|mai|jun|jul|aug|sep|okt|nov|des))${E}`).exec(s)) && +m[1] >= 1 && +m[1] <= 31) {
    const d = +m[1], [y, mo] = idag.split('-').map(Number);
    let date = `${y}-${pad(mo)}-${pad(Math.min(d, lastDayOfMonth(y, mo)))}`;
    if (date < idag) { const ny = mo === 12 ? [y + 1, 1] : [y, mo + 1]; date = `${ny[0]}-${pad(ny[1])}-${pad(Math.min(d, lastDayOfMonth(ny[0], ny[1])))}`; }
    dagIMnd = date; s = kutt(s, m);
  }

  // Merket: «viktig», «haster», «!».
  if ((m = rx(`(?:^|\\s)(?:viktig|haster|!{1,3})(?=\\s|$|[,.])`).exec(s))) { out.flag = true; s = kutt(s, { index: m.index, 0: m[0] }); }
  else if ((m = /!{1,3}$/.exec(s))) { out.flag = true; s = s.slice(0, m.index).trim(); }

  // Liste: «#handle», ellers «i/på/til <liste>» til slutt.
  if ((m = rx(`(?:^|\\s)#([\\p{L}\\p{N}_-]+)`).exec(s))) {
    const l = finnListe(m[1], lister);
    if (l) { out.list = { id: l.id, name: l.name, via: 'tagg' }; s = kutt(s, m); }
  }
  if (!out.list && (m = rx(`\\s(?:i|på|til|på\\s+lista|i\\s+lista)\\s+(?:lista\\s+)?([\\p{L}\\p{N}][\\p{L}\\p{N} -]{1,30}?)(?:\\s+lista)?$`).exec(` ${s}`))) {
    const l = finnListe(m[1], lister, false);
    if (l) { out.list = { id: l.id, name: l.name, via: 'navn' }; s = kutt(` ${s}`, m); }
  }
  // Person: «@ingrid».
  if ((m = rx(`(?:^|\\s)@([\\p{L}\\p{N}._-]+)`).exec(s))) {
    const p = finnPerson(m[1], personer);
    if (p) { out.assignee = { id: p.id, name: p.name }; s = kutt(s, m); }
  }

  // Faste uttrykk som blir dato og tid før den felles tolkeren.
  const NORM = [
    [`${B}i\\s*morgen\\s+tidlig${E}`, 'i morgen kl 08:00'], [`${B}i\\s*morgen\\s+kveld${E}`, 'i morgen kl 20:00'],
    [`${B}i\\s*kveld${E}`, 'i dag kl 20:00'], [`${B}i\\s+ettermiddag${E}`, 'i dag kl 15:00'], [`${B}i\\s+formiddag${E}`, 'i dag kl 10:00'],
    [`${B}(?:i|til|denne)\\s+(?:helga|helgen)${E}`, 'lørdag'], [`${B}neste\\s+helg(?:a|en|)${E}`, 'lørdag neste uke'],
    [`${B}julaften${E}`, '24. des'], [`${B}(?:første\\s+juledag|1\\.\\s*juledag)${E}`, '25. des'], [`${B}nyttårsaften${E}`, '31. des'],
    [`${B}nyttårsdag${E}`, '1. jan'], [`${B}sankthans(?:aften)?${E}`, '23. jun'],
  ];
  let mykTid = !!tidFra;
  for (const [r, v] of NORM) {
    const re = rx(r);
    if (re.test(s)) {
      // «i kveld kl 7»: klokkeslettet brukeren skrev vinner over standardtiden.
      const harKl = /kl\.?\s*\d|klokka|klokken|\d[:.]\d{2}/i.test(s);
      if (harKl && /kl \d{2}:\d{2}$/.test(v)) continue; // «i kveld kl 7» = 19:00: den felles tolkeren leser «kveld» selv
      if (/kl \d{2}:\d{2}$/.test(v)) mykTid = true;
      s = s.replace(re, v);
    }
  }

  const w = whenOf(s, idag, { nowMin: naaMin });
  out.errors = w.errors ?? [];
  out.due = w.date ?? dagIMnd;
  out.time = w.start ?? tidFra;
  s = (w.rest ?? s).replace(rx(`${B}(?:kveld|tidlig)${E}`), ' ').replace(/\s+/g, ' ').trim();
  if (w.softTime) s = `${s} ${w.softTime}`.trim(); // «etter jobben» blir stående i tittelen
  if (out.time && !out.due) out.due = idag;
  if (out.rep !== 'none' && !out.due) out.due = idag;
  if (out.rep === 'weekdays' && out.due && [0, 6].includes(weekdayOf(out.due))) out.due = addDays(out.due, weekdayOf(out.due) === 6 ? 2 : 1);
  // Standardvarselet gjelder avtaler med klokkeslett. «om 2 timer», «i kveld» og «hver morgen» varsler når tiden kommer.
  if (out.time && !earlyFra) out.early = mykTid || /^om\s/i.test(w.timeRaw ?? '') ? 'none' : standardVarsel;

  // Liste fra der man står, ellers standardlista.
  if (!out.list) {
    const id = valg.aktivListe ?? valg.standardListe ?? null;
    const l = id ? lister.find((x) => x.id === id) : null;
    if (l) out.list = { id: l.id, name: l.name, via: valg.aktivListe ? 'aktiv' : 'standard' };
  }

  // Oppdeling: «melk og egg #handle», «kjøp melk, egg og kaffe» → én oppgave per ting (bare uten dato, tid, gjentakelse og sted).
  let tittel = ryddTittel(s);
  const handle = out.list && /handl|innkjøp|butikk|matvar|shop/i.test(out.list.name);
  if (!out.due && !out.time && out.rep === 'none' && !out.place && tittel) {
    const uten = tittel.replace(rx(`^(?:kjøp|kjøpe|handle|husk(?:\\s+å\\s+kjøpe)?)\\s+`), '');
    const deler = uten.split(/\s*,\s*|\s+og\s+/iu).map((x) => x.trim()).filter(Boolean);
    if (deler.length >= 2 && deler.length <= 20 && deler.every((x) => x.split(/\s+/).length <= 3) && (handle || /,/.test(tittel) || uten !== tittel)) {
      out.items = deler.map((x) => ({ title: stor(x) }));
      tittel = out.items.map((x) => x.title).join(', ');
    }
  }
  out.title = tittel || ryddTittel(kilde);

  // Bitene «Glimt forstår» viser.
  if (out.items.length) out.chips.push({ kind: 'items', text: `${out.items.length} oppgaver: ${out.items.map((x) => x.title).join(', ')}` });
  else if (out.title) out.chips.push({ kind: 'title', text: out.title });
  if (out.due) out.chips.push({ kind: 'due', text: langDato(out.due, idag) });
  if (out.time) out.chips.push({ kind: 'time', text: `kl ${out.time}` });
  if (out.rep !== 'none') out.chips.push({ kind: 'rep', text: gjentasTekst(out.rep, out.due) });
  if (out.time || earlyFra) out.chips.push({ kind: 'early', text: out.early === 'none' ? 'Varsel når tiden kommer' : `Varsel ${EARLY_TEXT[out.early]}` });
  if (out.placeText) out.chips.push({ kind: 'place', text: out.placeText });
  if (out.assignee) out.chips.push({ kind: 'assignee', text: out.assignee.name });
  if (out.flag) out.chips.push({ kind: 'flag', text: 'Merket' });
  if (out.list) out.chips.push({ kind: 'list', text: `→ ${out.list.name}` });
  out.understood = !!(out.due || out.time || out.rep !== 'none' || out.place || out.flag || earlyFra || out.assignee || out.items.length || (out.list && out.list.via !== 'aktiv' && out.list.via !== 'standard'));
  return out;
}

/** Feltene en oppgave får fra en tolking (det POST /api/tasks godtar). */
function oppgaveFelt(t) {
  const f = { title: t.title };
  if (t.due) f.due = t.due;
  if (t.time) f.time = t.time;
  if (t.rep && t.rep !== 'none') f.rep = t.rep;
  if (t.early && t.early !== 'none') f.early = t.early;
  if (t.flag) f.flag = true;
  if (t.list) f.list = t.list.id;
  if (t.assignee) f.assignee = t.assignee.id;
  if (t.place) f.place = t.place;
  if (t.geo) f.geo = t.geo;
  return f;
}


return { REPS, EARLY, PLACES, REP_TEXT, EARLY_TEXT, PLACE_TEXT, kortDato, langDato, gjentasTekst, narmesteVarsel, stamme, ryddTittel, tolk, oppgaveFelt };
})();

return { tolk: __m.tolker.tolk, oppgaveFelt: __m.tolker.oppgaveFelt, kortDato: __m.tolker.kortDato, langDato: __m.tolker.langDato };
})();
