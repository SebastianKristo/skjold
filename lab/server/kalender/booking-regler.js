// Booking-lenker: reglene og ledighetsberegningen. Ren logikk uten database, så den kan testes alene (test/kalender-booking.test.js).
//
// To typer bookingsider:
//   tid    «Book en samtale»: faste tider på valgte ukedager (f.eks. man–fre 09.00–16.00), varighet i minutter, buffer
//          før og etter opptatte tider, minste varsel og hvor langt frem man kan booke.
//   dager  «Book hytta»: netter fra én dato til en annen. Minste og største antall netter, valgfritt bare hele uker med fast
//          byttedag (fredag til fredag), buffer i dager mellom to opphold, minste varsel og hvor langt frem.
//
// Opptatt-tidene er intervaller i ms ({s, e}, e eksklusiv): eierens hendelser (fra valgte kalendere) og bookinger som venter
// eller er godkjent. Gjesten får bare «ledig» eller «opptatt», aldri hva som står der.
// Alle datoer og klokkeslett er Oslo-tid (Europe/Oslo). «I dag» kommer fra den som kaller (now), så testene kan sette klokka.
import { osloAt } from '../media/helpers.js';
import { osloParts } from '../dates/oslo.js';

export const TYPER = ['tid', 'dager'];
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATO = /^\d{4}-\d{2}-\d{2}$/;
const MIN = 60_000, TIME = 3_600_000;
/** Navn på ukedagene, mandag = 1 (ISO 8601). */
export const UKEDAGER = { 1: 'mandag', 2: 'tirsdag', 3: 'onsdag', 4: 'torsdag', 5: 'fredag', 6: 'lørdag', 7: 'søndag' };

/* ---------------- Datoer ---------------- */

export const leggTilDager = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)).toISOString().slice(0, 10);
/** ISO-ukedag for en dato: mandag = 1 … søndag = 7. */
export const ukedag = (d) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return w === 0 ? 7 : w; };
export const dagerMellom = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
/** ISO-ukenummeret for en dato. */
export function ukenummer(d) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y) / 86_400_000 + 1) / 7);
}
const hmMin = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
const minHm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const heltall = (v, lo, hi, std) => { const n = v === undefined || v === null || v === '' ? std : Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };

/* ---------------- Reglene ---------------- */

export const STANDARD = {
  tid: { type: 'tid', varighet: 30, ukedager: [1, 2, 3, 4, 5], fra: '09:00', til: '16:00', buffer: 0, minVarselTimer: 12, maksDagerFrem: 60 },
  dager: { type: 'dager', minNetter: 2, maksNetter: 14, heleUker: false, byttedag: 5, bufferDager: 0, minVarselTimer: 24, maksDagerFrem: 365 },
};

/**
 * Reglene fra skjemaet, kontrollert. Ukjente felt kastes. → {regler} | {error}
 * @param {object} b {type, varighet?, ukedager?, fra?, til?, buffer?, minNetter?, maksNetter?, heleUker?, byttedag?, bufferDager?, minVarselTimer?, maksDagerFrem?}
 * @param {object} [gammel] reglene fra før (PATCH): feltene som ikke er med, beholdes
 */
export function normaliserRegler(b, gammel = null) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'Reglene må være et objekt' };
  const type = b.type ?? gammel?.type ?? 'tid';
  if (!TYPER.includes(type)) return { error: 'Typen må være tid eller dager' };
  const v = { ...STANDARD[type], ...(gammel?.type === type ? gammel : {}), ...b, type };
  const felles = {
    minVarselTimer: heltall(v.minVarselTimer, 0, 24 * 60, STANDARD[type].minVarselTimer),
    maksDagerFrem: heltall(v.maksDagerFrem, 1, 730, STANDARD[type].maksDagerFrem),
  };
  if (felles.minVarselTimer === null) return { error: 'Minste varsel må være 0–1440 timer' };
  if (felles.maksDagerFrem === null) return { error: 'Hvor langt frem må være 1–730 dager' };
  if (type === 'tid') {
    const varighet = heltall(v.varighet, 5, 8 * 60, 30), buffer = heltall(v.buffer, 0, 240, 0);
    if (varighet === null) return { error: 'Varigheten må være 5–480 minutter' };
    if (buffer === null) return { error: 'Bufferen må være 0–240 minutter' };
    if (!HM.test(String(v.fra)) || !HM.test(String(v.til))) return { error: 'Fra og til må være klokkeslett (TT:MM)' };
    if (hmMin(v.til) - hmMin(v.fra) < varighet) return { error: 'Det er ikke plass til én avtale mellom fra og til' };
    const ukedager = [...new Set((Array.isArray(v.ukedager) ? v.ukedager : []).map(Number))].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort();
    if (!ukedager.length) return { error: 'Velg minst én ukedag' };
    return { regler: { type, varighet, ukedager, fra: v.fra, til: v.til, buffer, ...felles } };
  }
  const heleUker = !!v.heleUker;
  const byttedag = heltall(v.byttedag, 1, 7, 5);
  if (byttedag === null) return { error: 'Byttedagen må være en ukedag (1–7)' };
  let minNetter = heltall(v.minNetter, 1, 365, heleUker ? 7 : 1), maksNetter = heltall(v.maksNetter, 1, 365, heleUker ? 7 : 14);
  if (minNetter === null || maksNetter === null) return { error: 'Antall netter må være 1–365' };
  if (heleUker) { minNetter = Math.max(7, Math.ceil(minNetter / 7) * 7); maksNetter = Math.max(minNetter, Math.floor(maksNetter / 7) * 7); }
  if (maksNetter < minNetter) return { error: 'Største lengde kan ikke være mindre enn minste lengde' };
  const bufferDager = heltall(v.bufferDager, 0, 14, 0);
  if (bufferDager === null) return { error: 'Bufferen må være 0–14 dager' };
  return { regler: { type, minNetter, maksNetter, heleUker, byttedag, bufferDager, ...felles } };
}

/** Kort beskrivelse av reglene til gjesten og eieren. */
export function reglerTekst(r) {
  if (r.type === 'tid') {
    const d = r.ukedager.length === 5 && r.ukedager.join() === '1,2,3,4,5' ? 'mandag–fredag' : r.ukedager.map((x) => UKEDAGER[x]).join(', ');
    return `${r.varighet} minutter, ${d} kl. ${r.fra.replace(':', '.')}–${r.til.replace(':', '.')}`;
  }
  if (r.heleUker) {
    const uker = (n) => `${n / 7} ${n === 7 ? 'uke' : 'uker'}`;
    return `Hele uker, ${UKEDAGER[r.byttedag]} til ${UKEDAGER[r.byttedag]}${r.minNetter === r.maksNetter ? `, ${uker(r.minNetter)}` : `, ${uker(r.minNetter)}–${uker(r.maksNetter)}`}`;
  }
  return r.minNetter === r.maksNetter ? `${r.minNetter} ${r.minNetter === 1 ? 'natt' : 'netter'}` : `${r.minNetter}–${r.maksNetter} netter`;
}

/* ---------------- Opptatt ---------------- */

/**
 * Opptatt-intervallene fra kalenderhendelser (fra eventsFor) og bookinger.
 * @param {object[]} hendelser [{allDay, date, end, start}] – heldag: date til end (eksklusiv dato); ellers start/end (ISO)
 * @param {object[]} bookinger [{start, slutt}] i ms (venter og godkjent)
 * → [{s, e}] sortert
 */
export function opptattFra(hendelser = [], bookinger = []) {
  const ut = [];
  for (const h of hendelser) {
    if (!h) continue;
    if (h.allDay) {
      if (!DATO.test(String(h.date))) continue;
      const slutt = DATO.test(String(h.end ?? '')) && h.end > h.date ? h.end : leggTilDager(h.date, 1);
      ut.push({ s: osloAt(h.date), e: osloAt(slutt) });
    } else {
      const s = Date.parse(h.start), e = Date.parse(h.end ?? h.start);
      if (Number.isFinite(s)) ut.push({ s, e: Number.isFinite(e) && e > s ? e : s + 1 });
    }
  }
  for (const b of bookinger) if (Number.isFinite(b?.start) && Number.isFinite(b?.slutt) && b.slutt > b.start) ut.push({ s: b.start, e: b.slutt });
  return ut.sort((a, b) => a.s - b.s);
}
const overlapper = (opptatt, s, e) => opptatt.some((o) => o.s < e && o.e > s);

/* ---------------- tid ---------------- */

/** Tidene for én dato (uten å se på opptatt): [{start, slutt}] i ms. */
function tiderPaa(r, dato) {
  if (!r.ukedager.includes(ukedag(dato))) return [];
  const ut = [];
  for (let m = hmMin(r.fra); m + r.varighet <= hmMin(r.til); m += r.varighet) ut.push({ start: osloAt(dato, minHm(m)), slutt: osloAt(dato, minHm(m + r.varighet)) });
  return ut;
}
const tidLedig = (r, opptatt, s, e, now) => s >= now + r.minVarselTimer * TIME && !overlapper(opptatt, s - r.buffer * MIN, e + r.buffer * MIN);

/* ---------------- dager ---------------- */

// En natt (dato D) er opptatt når noe ligger i tiden fra kl. 15 på D til kl. 11 dagen etter (innsjekk og utsjekk). Slik kan én
// gjest reise samme dag som den neste kommer.
const nattOpptatt = (opptatt, d) => overlapper(opptatt, osloAt(d, '15:00'), osloAt(leggTilDager(d, 1), '11:00'));
const forsteDato = (r, now) => { const p = osloParts(now + r.minVarselTimer * TIME); return p.date; };
const sisteDato = (r, now) => leggTilDager(osloParts(now).date, r.maksDagerFrem);

/** Kan oppholdet [fra, fra + netter) bookes? → null eller grunnen (norsk). */
function sjekkDager(r, opptatt, fra, netter, now) {
  if (!DATO.test(String(fra))) return 'Velg en startdato';
  if (!Number.isInteger(netter) || netter < r.minNetter) return `Minste lengde er ${r.minNetter} ${r.minNetter === 1 ? 'natt' : 'netter'}`;
  if (netter > r.maksNetter) return `Største lengde er ${r.maksNetter} netter`;
  if (r.heleUker) {
    if (ukedag(fra) !== r.byttedag) return `Oppholdet må starte på en ${UKEDAGER[r.byttedag]}`;
    if (netter % 7) return 'Bare hele uker kan bookes';
  }
  if (fra < forsteDato(r, now)) return r.minVarselTimer ? `Du må booke minst ${r.minVarselTimer} timer før` : 'Datoen har vært';
  const til = leggTilDager(fra, netter);
  if (til > sisteDato(r, now)) return `Du kan booke høyst ${r.maksDagerFrem} dager frem`;
  for (let i = -r.bufferDager; i < netter + r.bufferDager; i++) if (nattOpptatt(opptatt, leggTilDager(fra, i))) return i < 0 || i >= netter ? 'For tett på en annen booking' : 'Noen av nettene er opptatt';
  return null;
}

/* ---------------- Ledighet og sjekk ---------------- */

/**
 * Det gjesten ser: ledig eller opptatt, aldri detaljer.
 *   tid   → {type, dager:[{dato, ukedag, tider:[{start, slutt, tid:'HH:MM'}]}]}  (bare ledige tider, bare dager med tider)
 *   dager → {type, dager:[{dato, ukedag, ledig, start}], starter:[dato], uker?:[{start, slutt, uke, ledig}]}
 *           ledig = natten er fri, start = et opphold med minste lengde kan starte her
 * @param {object} r reglene (normaliserRegler)
 * @param {{s,e}[]} opptatt
 * @param {number} now
 */
export function ledighet(r, opptatt, now = Date.now()) {
  const idag = osloParts(now).date, siste = sisteDato(r, now);
  if (r.type === 'tid') {
    const dager = [];
    for (let d = idag; d <= siste; d = leggTilDager(d, 1)) {
      const tider = tiderPaa(r, d).filter((t) => tidLedig(r, opptatt, t.start, t.slutt, now))
        .map((t) => ({ start: new Date(t.start).toISOString(), slutt: new Date(t.slutt).toISOString(), tid: osloHm(t.start) }));
      if (tider.length) dager.push({ dato: d, ukedag: ukedag(d), tider });
    }
    return { type: 'tid', dager };
  }
  const dager = [], starter = [];
  for (let d = idag; d < siste; d = leggTilDager(d, 1)) {
    const start = !sjekkDager(r, opptatt, d, r.minNetter, now);
    dager.push({ dato: d, ukedag: ukedag(d), ledig: !nattOpptatt(opptatt, d), start });
    if (start) starter.push(d);
  }
  const ut = { type: 'dager', dager, starter };
  if (r.heleUker) {
    ut.uker = [];
    let d = idag;
    while (ukedag(d) !== r.byttedag) d = leggTilDager(d, 1);
    for (; leggTilDager(d, 7) <= siste; d = leggTilDager(d, 7)) ut.uker.push({ start: d, slutt: leggTilDager(d, 7), uke: ukenummer(leggTilDager(d, 3)), ledig: !sjekkDager(r, opptatt, d, 7, now) });
  }
  return ut;
}
const osloHm = (ms) => { const p = osloParts(ms); return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`; };

/**
 * Kontrollerer en forespørsel mot reglene og opptatt-tidene.
 *   tid   {start: ISO}            → {start, slutt} i ms
 *   dager {fra: dato, netter: n}  → {start, slutt} i ms (kl. 15 første dag til kl. 11 siste), fra og til (eksklusiv dato)
 * → {ok:true, start, slutt, fra?, til?} | {error}
 */
export function sjekkForesporsel(r, opptatt, f, now = Date.now()) {
  if (r.type === 'tid') {
    const s = Date.parse(f?.start);
    if (!Number.isFinite(s)) return { error: 'Velg en tid' };
    const dato = osloParts(s).date;
    const t = tiderPaa(r, dato).find((x) => x.start === s);
    if (!t) return { error: 'Tiden passer ikke med bookingsiden' };
    if (dato > sisteDato(r, now)) return { error: `Du kan booke høyst ${r.maksDagerFrem} dager frem` };
    if (s < now + r.minVarselTimer * TIME) return { error: r.minVarselTimer ? `Du må booke minst ${r.minVarselTimer} timer før` : 'Tiden har vært' };
    if (!tidLedig(r, opptatt, t.start, t.slutt, now)) return { error: 'Tiden er ikke ledig lenger' };
    return { ok: true, start: t.start, slutt: t.slutt };
  }
  const netter = Number(f?.netter);
  const feil = sjekkDager(r, opptatt, f?.fra, netter, now);
  if (feil) return { error: feil };
  const til = leggTilDager(f.fra, netter);
  return { ok: true, start: osloAt(f.fra, '15:00'), slutt: osloAt(til, '11:00'), fra: f.fra, til };
}
