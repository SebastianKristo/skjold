// Familieplanen: uka satt sammen på én side, og varslene kvelden før og morgenen samme dag. Ren logikk uten database, så den kan
// testes alene (test/familieplan.test.js). Dataene hentes i familieplan.js.
//
// Uka har sju dager (mandag–søndag). Hver dag har:
//   middag      fra Mat (felles plan): {navn, kokk, person}
//   aktiviteter hendelsene i familiekalenderen (famcal.js), med personen fra malen («Ola har fotball»)
//   kjoring     henting og bringing (famcal-oppgavene): hvem som henter/bringer hvem, når, og om noen har tatt den
//   gjoremal    oppgaver med forfall den dagen (Gjøremål), med hvem som har tatt dem
// Det som ingen har tatt (kjøring uten sjåfør, gjøremål i delte lister uten ansvarlig) samles i «ledige», med «Hvem tar det?».
import { osloParts } from '../dates/oslo.js';

const DAGNAVN = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'];
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const leggTil = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)).toISOString().slice(0, 10);
/** Mandagen i uka for en dato. */
export const mandag = (d) => { const w = new Date(`${d}T12:00:00Z`).getUTCDay(); return leggTil(d, -((w + 6) % 7)); };
export function ukenummer(d) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 86_400_000 + 1) / 7);
}
const osloDato = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? osloParts(t).date : null; };
const fornavn = (s) => String(s ?? '').trim().split(/\s+/)[0].toLowerCase();
const lite = (p) => (p ? { userId: p.userId, name: p.name, color: p.color ?? null, initials: p.initials ?? null, self: !!p.self } : null);

/**
 * Setter sammen uka.
 * @param {object} o
 * @param {string} o.start   mandagen (YYYY-MM-DD)
 * @param {string} o.idag    Oslo-datoen i dag
 * @param {object[]} o.personer   [{userId, name, color, initials?, self}] (members51)
 * @param {object[]} o.middager   [{date, name, cook}] (Mat)
 * @param {object[]} o.hendelser  famcal-hendelser [{id, title, date, end, allDay, time, place, color, tasks:[{id, kind, kindLabel, at, time, for, assignee, status}]}]
 * @param {object} [o.malPerson]  {hendelsesId: userId} for hendelser laget fra en mal
 * @param {object} [o.malId]      {hendelsesId: malId}
 * @param {object[]} o.gjoremal   [{id, title, due, time, assignee, done, listName, shared}] (Gjøremål)
 */
export function byggUke({ start, idag, personer = [], middager = [], hendelser = [], malPerson = {}, malId = {}, gjoremal = [] }) {
  const av = (id) => lite(personer.find((p) => p.userId === id));
  const avNavn = (navn) => { const f = fornavn(navn); return f ? lite(personer.find((p) => fornavn(p.name) === f)) : null; };
  const dager = DAGNAVN.map((navn, i) => ({ dato: leggTil(start, i), ukedag: navn, idag: leggTil(start, i) === idag, middag: null, aktiviteter: [], kjoring: [], gjoremal: [] }));
  const dag = (d) => dager.find((x) => x.dato === d) ?? null;

  for (const m of middager) {
    const d = dag(m.date);
    if (d && m.name) d.middag = { navn: m.name, kokk: m.cook ?? null, person: m.cook ? avNavn(m.cook) : null, fast: !!m.fixed };
  }
  for (const e of hendelser) {
    const person = malPerson[e.id] ? av(malPerson[e.id]) : null;
    const akt = { id: e.id, tittel: e.title, tid: e.allDay ? null : e.time ?? null, heldag: !!e.allDay, sted: e.place?.name ?? null, person, farge: person?.color ?? e.color ?? null,
      malId: malId[e.id] ?? null, trengerSjafor: e.tasks.filter((t) => t.status === 'open').length };
    for (const d of dager) if (d.dato === e.date || (e.allDay && e.date < d.dato && String(e.end ?? '') > d.dato)) d.aktiviteter.push(akt);
    for (const t of e.tasks ?? []) {
      const d = dag(osloDato(t.at) ?? e.date);
      if (!d) continue;
      const forP = t.for ? av(t.for.userId) ?? lite(t.for) : person;
      d.kjoring.push({ id: t.id, type: t.kind, typeTekst: t.kindLabel, tid: t.time ?? null, at: t.at, for: forP, hvem: t.assignee ? av(t.assignee.userId) ?? lite(t.assignee) : null,
        ledig: t.status === 'open', ferdig: t.status === 'done', tittel: `${t.kindLabel}${forP ? ` av ${forP.self ? 'deg' : forP.name}` : ''}`, hendelse: e.title, hendelseId: e.id,
        farge: (forP ?? person)?.color ?? e.color ?? null });
    }
  }
  for (const g of gjoremal) {
    const d = dag(g.due);
    if (!d) continue;
    const hvem = g.assignee ? av(g.assignee) : null;
    d.gjoremal.push({ id: g.id, tittel: g.title, tid: g.time ?? null, hvem, ledig: !g.assignee && !!g.shared && !g.done, ferdig: !!g.done, liste: g.listName ?? null, delt: !!g.shared, farge: hvem?.color ?? null });
  }
  const klokke = (x) => x.tid ?? '99:99';
  for (const d of dager) {
    d.aktiviteter.sort((a, b) => (a.heldag === b.heldag ? klokke(a).localeCompare(klokke(b)) : a.heldag ? -1 : 1));
    d.kjoring.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    d.gjoremal.sort((a, b) => a.ferdig - b.ferdig || klokke(a).localeCompare(klokke(b)));
    d.tomt = !d.middag && !d.aktiviteter.length && !d.kjoring.length && !d.gjoremal.length;
  }

  const ledige = [];
  for (const d of dager) {
    if (d.dato < idag) continue;
    for (const k of d.kjoring) if (k.ledig) ledige.push({ type: 'kjoring', id: k.id, tittel: `${k.tittel} · ${k.hendelse}`, dato: d.dato, ukedag: d.ukedag, tid: k.tid });
    for (const g of d.gjoremal) if (g.ledig) ledige.push({ type: 'gjoremal', id: g.id, tittel: g.tittel, dato: d.dato, ukedag: d.ukedag, tid: g.tid });
  }
  // Hvor mye hver person har i uka (det de har tatt, aktivitetene deres og middagene de lager).
  const perPerson = personer.map((p) => {
    let n = 0;
    for (const d of dager) {
      n += d.kjoring.filter((k) => k.hvem?.userId === p.userId && !k.ferdig).length + d.gjoremal.filter((g) => g.hvem?.userId === p.userId && !g.ferdig).length
        + d.aktiviteter.filter((a) => a.person?.userId === p.userId).length + (d.middag?.person?.userId === p.userId ? 1 : 0);
    }
    return { ...lite(p), antall: n };
  });
  return {
    start, slutt: leggTil(start, 6), uke: ukenummer(start), idag, dager, ledige, personer: perPerson,
    ledigeTekst: ledige.length ? `${ledige.length} ting mangler noen som tar det` : 'Alt har noen som tar det',
  };
}

/* ---------------- Varsler ---------------- */

/** Standard: av. Brukeren slår på kvelden før og/eller morgenen samme dag, med push og/eller e-post. */
export const VARSEL_STANDARD = { kveld: null, morgen: null, push: true, epost: false };
/** → {varsel} | {error} */
export function normaliserVarsel(b, gammel = VARSEL_STANDARD) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'Forventet et objekt' };
  const v = { ...VARSEL_STANDARD, ...gammel };
  for (const k of ['kveld', 'morgen']) {
    if (b[k] === undefined) continue;
    if (b[k] === null || b[k] === '') { v[k] = null; continue; }
    if (!HM.test(String(b[k]))) return { error: `${k === 'kveld' ? 'Kvelden' : 'Morgenen'} må være et klokkeslett (TT:MM)` };
    v[k] = b[k];
  }
  if (v.kveld && (v.kveld < '15:00')) return { error: 'Kveldsvarselet må være kl. 15.00 eller senere' };
  if (v.morgen && (v.morgen > '12:00')) return { error: 'Morgenvarselet må være før kl. 12.00' };
  for (const k of ['push', 'epost']) if (b[k] !== undefined) v[k] = !!b[k];
  return { varsel: v };
}

const VINDU_MIN = 90;
const min = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3, 5);
/**
 * Varslene som skal sendes nå. Kvelden før gjelder i morgen, morgenen gjelder i dag. Et varsel sendes én gang per dato, og bare
 * innen 90 minutter etter klokkeslettet (så en server som har vært nede, ikke sender gårsdagens varsel midt på natta).
 * @param {object} innst varselinnstillingene
 * @param {number} now
 * @param {object} sendt {nøkkel: ms} – det som er sendt fra før
 * → [{slot:'kveld'|'morgen', dato, nokkel}]
 */
export function forfalteVarsler(innst, now = Date.now(), sendt = {}) {
  if (!innst || (!innst.push && !innst.epost)) return [];
  const p = osloParts(now), ut = [];
  for (const [slot, hm, dato] of [['kveld', innst.kveld, leggTil(p.date, 1)], ['morgen', innst.morgen, p.date]]) {
    if (!hm || !HM.test(hm)) continue;
    const m = min(hm);
    if (p.minutes < m || p.minutes >= m + VINDU_MIN) continue;
    const nokkel = `${slot}:${dato}`;
    if (!sendt[nokkel]) ut.push({ slot, dato, nokkel });
  }
  return ut;
}

/**
 * Teksten i varselet for én person og én dag. Bare det som gjelder personen, pluss middagen og det ingen har tatt.
 * → {tittel, linjer:[tekst], mine} | null når det ikke er noe å si
 */
export function varselFor(d, userId, slot = 'kveld') {
  if (!d) return null;
  const mine = [], andre = [];
  const kl = (t) => (t ? `kl. ${t.replace(/:/g, '.')} ` : '');
  for (const k of d.kjoring) {
    if (k.ferdig) continue;
    if (k.hvem?.userId === userId) mine.push(`${kl(k.tid)}${k.tittel.replace(/ av deg$/, '')} (${k.hendelse})`.trim());
    else if (k.ledig) andre.push(`${kl(k.tid)}${k.tittel} (${k.hendelse}): ingen har tatt den`);
  }
  for (const a of d.aktiviteter) if (a.person?.userId === userId) mine.push(`${a.heldag ? 'Hele dagen: ' : kl(a.tid)}${a.tittel}`.trim());
  for (const g of d.gjoremal) {
    if (g.ferdig) continue;
    if (g.hvem?.userId === userId) mine.push(`${kl(g.tid)}${g.tittel}`.trim());
    else if (g.ledig) andre.push(`${g.tittel}: ingen har tatt den`);
  }
  const middag = d.middag ? (d.middag.person?.userId === userId ? `Du lager middag: ${d.middag.navn}` : `Middag: ${d.middag.navn}${d.middag.kokk ? ` (${d.middag.kokk})` : ''}`) : null;
  if (!mine.length && !andre.length && !(middag && d.middag.person?.userId === userId)) return null;
  const naar = slot === 'kveld' ? 'I morgen' : 'I dag';
  const tittel = mine.length ? `${naar}: ${mine.length} ting på deg` : andre.length ? `${naar}: ${andre.length} ting mangler noen` : `${naar}: ${middag}`;
  return { tittel, linjer: [...mine, ...(middag ? [middag] : []), ...andre], mine: mine.length, ledige: andre.length };
}

