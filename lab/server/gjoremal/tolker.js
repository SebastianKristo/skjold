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
import { whenOf } from '../dates/parse.js';
import { addDays, weekdayOf, isIsoDate, lastDayOfMonth } from '../dates/oslo.js';

const pad = (n) => String(n).padStart(2, '0');
const B = '(?<![\\p{L}\\p{N}])'; // ordgrense foran (også for æ, ø og å)
const E = '(?![\\p{L}\\p{N}])'; // ordgrense bak
const rx = (s, f = 'iu') => new RegExp(s, f);
const NUM = { en: 1, ett: 1, ei: 1, én: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, åtte: 8, ni: 9, ti: 10, femten: 15, tjue: 20, tretti: 30, førti: 40, femtifem: 55, halv: 0.5 };
const NUM_RE = '\\d{1,3}|en|ett|ei|én|to|tre|fire|fem|seks|sju|syv|åtte|ni|ti|femten|tjue|tretti|førti';
const tall = (s) => (/^\d/.test(s) ? +s : NUM[String(s).toLowerCase()] ?? null);

export const REPS = ['none', 'daily', 'weekdays', 'weekly', 'biweekly', 'monthly', 'yearly'];
export const EARLY = ['none', '5m', '15m', '30m', '1h', '1d', '2d', '1w'];
export const PLACES = ['store', 'home', 'leave', 'work', 'cabin'];
const EARLY_MIN = { '5m': 5, '15m': 15, '30m': 30, '1h': 60, '1d': 1440, '2d': 2880, '1w': 10080 };

export const REP_TEXT = { none: 'Gjentas ikke', daily: 'Hver dag', weekdays: 'Hverdager', weekly: 'Hver uke', biweekly: 'Annenhver uke', monthly: 'Hver måned', yearly: 'Hvert år' };
export const EARLY_TEXT = { none: 'Når tiden kommer', '5m': '5 min før', '15m': '15 min før', '30m': '30 min før', '1h': '1 time før', '1d': '1 dag før', '2d': '2 dager før', '1w': '1 uke før' };
export const PLACE_TEXT = { store: 'butikken', home: 'hjem', leave: 'hjemmefra', work: 'jobben', cabin: 'hytta' };
const WD_SHORT = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør'];
const WD_LONG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MON_SHORT = ['jan', 'feb', 'mars', 'apr', 'mai', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'des'];

/** «I dag», «I morgen», «I går», ellers «fre 18. des» (med år når det ikke er i år). */
export function kortDato(date, idag) {
  if (!isIsoDate(date)) return '';
  if (date === idag) return 'I dag';
  if (date === addDays(idag, 1)) return 'I morgen';
  if (date === addDays(idag, -1)) return 'I går';
  const [y, m, d] = date.split('-').map(Number);
  return `${WD_SHORT[weekdayOf(date)]} ${d}. ${MON_SHORT[m - 1]}${String(y) !== idag.slice(0, 4) ? ` ${y}` : ''}`;
}
/** «I dag, søn 13. des», «I morgen, man 14. des», ellers «fre 18. des». */
export function langDato(date, idag) {
  if (!isIsoDate(date)) return '';
  const [y, m, d] = date.split('-').map(Number);
  const base = `${WD_SHORT[weekdayOf(date)]} ${d}. ${MON_SHORT[m - 1]}${String(y) !== idag.slice(0, 4) ? ` ${y}` : ''}`;
  if (date === idag) return `I dag, ${base}`;
  if (date === addDays(idag, 1)) return `I morgen, ${base}`;
  return base;
}
/** «Hver uke» → «Hver fredag» når dagen er kjent. */
export function gjentasTekst(rep, due) {
  if (!rep || rep === 'none') return REP_TEXT.none;
  if (rep === 'weekly' && isIsoDate(due)) return `Hver ${WD_LONG[weekdayOf(due)]}`;
  if (rep === 'monthly' && isIsoDate(due)) return `Hver måned den ${+due.slice(8)}.`;
  return REP_TEXT[rep] ?? REP_TEXT.none;
}
/** Nærmeste varselvalg for et antall minutter før. */
export function narmesteVarsel(min) {
  let best = '5m';
  for (const [k, v] of Object.entries(EARLY_MIN)) if (Math.abs(v - min) < Math.abs(EARLY_MIN[best] - min)) best = k;
  return best;
}

/* ---------------- Små hjelpere ---------------- */

/** Normaliserer et navn for sammenligning: små bokstaver, æøå beholdes, bestemt form fjernes («handlelista» ≈ «Handleliste»). */
export function stamme(s) {
  let t = String(s ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '');
  for (const suf of ['ene', 'en', 'et', 'a', 'e']) if (t.length > 4 && t.endsWith(suf)) { t = t.slice(0, -suf.length); break; }
  return t;
}
const enkel = (s) => String(s ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '');
const stor = (s) => String(s ?? '').replace(/^\s*(\p{Ll})/u, (c) => c.toUpperCase());
/** Fjerner en treff-bit fra teksten. */
const kutt = (s, m) => `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();

/** Rydder tittelen: småord som ble hengende igjen, tegn i endene og stor forbokstav. */
export function ryddTittel(s) {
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
export function tolk(tekst, valg = {}) {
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
export function oppgaveFelt(t) {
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

