// Den lokale teksttolkeren i Huske 6. Samme regler på nett, Android og iPhone (NorskTekst.swift).
// Fasit: vektorer.json. Ingen nettverkskall og ingen avhengigheter. Se TOLKER.md for kontrakten.
//
// Datoer er kalenderdager som tekst (ÅÅÅÅ-MM-DD), aldri tidspunkter. Regningen skjer i UTC,
// så sommertid ikke kan flytte en dag. Spenn er UTF-16-indekser i originalteksten.

export const UKEDAGER = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag'];
export const MAANEDER = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const ENGELSK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const TALL = { en: 1, én: 1, ett: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, åtte: 8, ni: 9, ti: 10, elleve: 11, tolv: 12 };

const B = 'A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F'; // bokstaver (Hermes har ikke alltid \p{L})
const FOR = `(?<![${B}\\d#])`, ETTER = `(?![${B}\\d])`;
const U = `(${UKEDAGER.join('|')})`, M = `(${MAANEDER.join('|')})`;
const ANTALL = `(\\d{1,3}|${Object.keys(TALL).join('|')})`;
const BRUKT = '\u0001', AVVIST = '\u0002';

// ── kalenderdager ──────────────────────────────────────────────────────────
const DOGN = 86_400_000;
const ms = (d) => { const [y, m, n] = d.split('-').map(Number); return Date.UTC(y, m - 1, n); };
const iso = (t) => new Date(t).toISOString().slice(0, 10);
export const pluss = (d, n) => iso(ms(d) + n * DOGN);
export const mellom = (a, b) => Math.round((ms(b) - ms(a)) / DOGN);
/** 0 er mandag, 6 er søndag. */
export const ukedag = (d) => (new Date(ms(d)).getUTCDay() + 6) % 7;
export const dagerI = (aar, maaned) => new Date(Date.UTC(aar, maaned, 0)).getUTCDate();
const lag = (y, m, d) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** Samme dag i en senere måned. Finnes den ikke, brukes siste dag. `anker` hindrer at 31. glir til 28. for godt. */
export function plussMaaneder(d, n, anker = Number(d.slice(8))) {
  const [y, m] = d.split('-').map(Number), k = y * 12 + m - 1 + n, aar = Math.floor(k / 12), mnd = k % 12 + 1;
  return lag(aar, mnd, Math.min(anker, dagerI(aar, mnd)));
}
export const GJENTAKELSER = { 'hver dag': 'daily', hverdager: 'weekdays', 'hver uke': 'weekly', 'annenhver uke': 'biweekly', 'hver måned': 'monthly', 'hvert år': 'yearly' };
/** Neste dag for en gjentakelse, etter `d`. */
export function neste(d, rep, anker = Number(d.slice(8))) {
  switch (rep) {
    case 'daily': return pluss(d, 1);
    case 'weekdays': { let n = pluss(d, 1); while (ukedag(n) > 4) n = pluss(n, 1); return n; }
    case 'weekly': return pluss(d, 7);
    case 'biweekly': return pluss(d, 14);
    case 'monthly': return plussMaaneder(d, 1, anker);
    case 'yearly': return plussMaaneder(d, 12, anker);
    default: return null;
  }
}
/** Dagen og minuttet akkurat nå der brukeren er. `sone` er en IANA-tidssone, ellers enhetens egen. */
export function naa(tid = new Date(), sone) {
  if (!sone) return { idag: lag(tid.getFullYear(), tid.getMonth() + 1, tid.getDate()), minutt: tid.getHours() * 60 + tid.getMinutes() };
  const f = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: sone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(tid).map((p) => [p.type, p.value]));
  return { idag: `${f.year}-${f.month}-${f.day}`, minutt: Number(f.hour) * 60 + Number(f.minute) };
}

const stor = (s) => s && s[0].toLocaleUpperCase('nb') + s.slice(1);
const tall = (s) => TALL[s.toLowerCase()] ?? Number(s);

// ── tolkeren ───────────────────────────────────────────────────────────────
/**
 * @param {string} tekst
 * @param {{idag: string, minutt: number, avvist?: {tekst: string, nr?: number}[], mapper?: {id: string, navn: string}[],
 *   lister?: {id: string, navn: string, mappe?: string|null}[], valgtListe?: string|null}} o
 */
export function tolk(tekst, o) {
  const idag = o.idag, naaMin = o.minutt ?? 0, ud = ukedag(idag);
  const r = { tittel: '', spenn: [], dag: null, minutt: null, gjentakelse: null, prioritet: 0, etiketter: [], liste: null, valg: [] };
  const datoer = [];
  let u = tekst, repDag = null;

  // Uttrykk brukeren har avvist, dekkes til. Da kan heller ikke en del av dem tolkes.
  for (const a of o.avvist ?? []) {
    if (!a.tekst) continue;
    const treff = [...tekst.matchAll(new RegExp(escape(a.tekst), 'gi'))][a.nr ?? 0];
    if (treff) u = u.slice(0, treff.index) + AVVIST.repeat(treff[0].length) + u.slice(treff.index + treff[0].length);
  }

  /** Finner uttrykket, bruker det og dekker det til. `alle` tar flere treff. */
  const ta = (re, slag, fn, { alle = false, grenser = true } = {}) => {
    const rx = new RegExp(grenser ? FOR + '(?:' + re + ')' + ETTER : re, 'giu');
    let m, antall = 0;
    while ((m = rx.exec(u))) {
      if (!m[0]) { rx.lastIndex++; continue; }
      if (fn(m, m.index) === false) { if (!alle) return antall; continue; }
      const til = m.index + m[0].length;
      r.spenn.push({ fra: m.index, til, slag });
      u = u.slice(0, m.index) + BRUKT.repeat(m[0].length) + u.slice(til);
      antall++;
      if (!alle || antall >= 10) return antall;
    }
    return antall;
  };
  const dato = (re, finn, art = 'dato') => ta(re, 'dato', (m, fra) => {
    const dag = finn(m);
    if (!dag) return false;
    datoer.push({ dag, fra, til: fra + m[0].length, art });
  }, { alle: true });

  const iUka = (navn) => UKEDAGER.indexOf(navn.toLowerCase());
  const forste = (navn) => pluss(idag, ((iUka(navn) - ud + 7) % 7) || 7);    // første kommende, aldri i dag
  const nesteUke = (navn) => pluss(idag, 7 - ud + iUka(navn));               // i neste kalenderuke
  const paaEllerEtter = (d, navn) => (navn ? pluss(d, (iUka(navn) - ukedag(d) + 7) % 7) : d);
  const lordag = () => pluss(idag, Math.max(0, 5 - ud));                     // i dag når det alt er helg

  // Kalendermåneder og uker, også med ukedag. Må leses før «på tirsdag».
  const mnd = `om +${ANTALL} +(?:måned(?:er)?|måender|mnd)`, uker = `om +${ANTALL} +(?:uker|uke)`;
  const omMnd = (n, navn) => (tall(n) >= 1 ? paaEllerEtter(plussMaaneder(idag, tall(n)), navn) : null);
  const omUker = (n, navn) => (tall(n) >= 1 ? paaEllerEtter(pluss(idag, tall(n) * 7), navn) : null);
  dato(`(?:på +)?${U} +${mnd}`, (m) => omMnd(m[2], m[1]));
  dato(`${mnd}(?: +(?:på +)?${U})?`, (m) => omMnd(m[1], m[2]));
  dato(`(?:på +)?${U} +${uker}`, (m) => omUker(m[2], m[1]));
  dato(`${uker}(?: +(?:på +)?${U})?`, (m) => omUker(m[1], m[2]));

  // Gjentakelse.
  ta('annenhver uke|hverdager|hver dag|hver uke|hver måned|hvert år', 'gjentakelse', (m) => { r.gjentakelse = GJENTAKELSER[m[0].toLowerCase()]; });
  if (!r.gjentakelse) ta(`(hver|annenhver) ${U}`, 'gjentakelse', (m) => {
    r.gjentakelse = m[1].toLowerCase() === 'hver' ? 'weekly' : 'biweekly';
    repDag = pluss(idag, (iUka(m[2]) - ud + 7) % 7);
  });

  // Frister. «Før» er kalenderdagen før, «innen» tar med dagen.
  dato(`(før|innen) (?:den )?(?:(neste|enste|førstkommende|kommende) )?${U}( som kommer)?`, (m) => {
    const d = /^(neste|enste)$/i.test(m[2] ?? '') && !m[4] ? nesteUke(m[3]) : forste(m[3]);
    return m[1].toLowerCase() === 'før' ? pluss(d, -1) : d;
  });
  dato(`(?:på +)?${U} (?:i )?neste uke|neste uke (?:på )?${U}`, (m) => nesteUke(m[1] ?? m[2]));
  dato(`(?:til |på |nå )?(?:neste|enste) ${U}( som kommer)?`, (m) => (m[2] ? forste(m[1]) : nesteUke(m[1])));
  dato(`(?:til |på )?(?:nå )?(?:førstkommende|kommende) ${U}(?: som kommer)?`, (m) => forste(m[1]));
  dato(`(?:til |på )?${U} som kommer`, (m) => forste(m[1]));
  dato('(?:til |i )?neste helg(?:en|a)?', () => pluss(idag, 12 - ud));
  dato('(?:(?:til |i |nå )(?:nå )?(?:førstkommende |kommende )?|(?:førstkommende |kommende ))helg(?:en|a)?(?: som kommer)?|helg(?:en|a)? som kommer', lordag);
  dato(`(?:on )?next (${ENGELSK.join('|')})`, (m) => nesteUke(UKEDAGER[ENGELSK.indexOf(m[1].toLowerCase())]));

  // Avstand i dager, timer og minutter.
  dato(`om ${ANTALL} (?:dager|dag)`, (m) => pluss(idag, tall(m[1])));
  dato(`om ${ANTALL} (timer|time|minutter|minutt|min)`, (m) => {
    const t = naaMin + tall(m[1]) * (/^t/i.test(m[2]) ? 60 : 1);
    r.minutt ??= t % 1440;
    return pluss(idag, Math.floor(t / 1440));
  });
  dato('i overmorgen', () => pluss(idag, 2));
  dato('i morgen tidlig', () => { r.minutt ??= 480; return pluss(idag, 1); });
  dato('i morgen', () => pluss(idag, 1));
  dato('i dag', () => idag);
  let kveld = false;
  dato('i kveld', () => { kveld = true; return idag; });
  dato('neste uke', () => pluss(idag, 7 - ud));

  // Skrevne datoer. En dato som ikke finnes, blir stående som tekst.
  const skrevet = (dag, m, aar) => {
    if (m < 1 || m > 12 || dag < 1) return null;
    if (aar) return +aar >= 1900 && dag <= dagerI(+aar, m) ? lag(+aar, m, dag) : null;
    for (let y = Number(idag.slice(0, 4)), n = 0; n <= 8; n++, y++) {
      if (dag <= dagerI(y, m) && lag(y, m, dag) >= idag) return lag(y, m, dag);
    }
    return null;
  };
  const MENGDE = '(?! ?(?:kg|g|gram|l|liter|dl|cl|ml|ss|ts|stk|kopp|pakke|boks)(?![A-Za-zæøåÆØÅ]))';
  dato(`(?:den )?(\\d{1,2})\\.? ?${M}(?: (\\d{4}))?`, (m) => skrevet(+m[1], MAANEDER.indexOf(m[2].toLowerCase()) + 1, m[3]), 'skrevet');
  dato('(\\d{4})-(\\d{2})-(\\d{2})', (m) => skrevet(+m[3], +m[2], m[1]), 'skrevet');
  dato('(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})', (m) => skrevet(+m[1], +m[2], m[3]), 'skrevet');
  dato(`(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?(?!/)${MENGDE}`, (m) => skrevet(+m[1], +m[2], m[3]), 'skrevet');
  dato(`(?:på |til )?${U}`, (m) => forste(m[1]), 'ukedag');

  // Klokkeslett.
  let klokke = null;
  const tid = (t, n) => (t > 23 || n > 59 ? false : void (klokke = t * 60 + n));
  ta('(?:kl\\.?|klokka|klokken) ?(\\d{1,2})(?:[.:](\\d{2}))?', 'klokke', (m) => tid(+m[1], +(m[2] ?? 0)));
  if (klokke == null) ta('(\\d{1,2}):(\\d{2})', 'klokke', (m) => tid(+m[1], +m[2]));
  if (klokke != null) r.minutt = klokke; else if (kveld) r.minutt = 1140;

  ta('haster|viktig', 'prioritet', () => { r.prioritet = 3; });
  ta(`(?<![${B}\\d])#([${B}\\d_-]+)`, 'etikett', (m) => { const e = m[1].toLowerCase(); if (!r.etiketter.includes(e)) r.etiketter.push(e); }, { alle: true, grenser: false });

  // «Fredag 12. mars» er én dato når ukedagen stemmer. Ellers må brukeren velge.
  const faste = datoer.filter((d) => d.art !== 'ukedag');
  const ulike = [...new Map(datoer.filter((d) => d.art !== 'ukedag' || !faste.some((f) => ukedag(f.dag) === ukedag(d.dag))).map((d) => [d.dag, d])).values()];
  if (ulike.length > 1) {
    r.valg = ulike.sort((a, b) => a.fra - b.fra).map(({ dag, fra, til }) => ({ dag, fra, til }));
    // Ingenting er valgt ennå, så datoene blir stående i tittelen.
    r.spenn = r.spenn.filter((s) => s.slag !== 'dato');
  } else r.dag = ulike[0]?.dag ?? null;

  // Startdag når bare klokkeslett eller gjentakelse er skrevet.
  if (!r.valg.length) {
    const passert = (r.minutt ?? 1440) <= naaMin;
    if (r.gjentakelse && r.dag == null) {
      r.dag = repDag ?? (r.gjentakelse === 'weekdays' && ud > 4 ? neste(idag, 'weekdays') : idag);
      if (r.dag === idag && passert) r.dag = neste(idag, r.gjentakelse);
    } else if (r.minutt != null && r.dag == null) r.dag = passert ? pluss(idag, 1) : idag;
  }

  finnListe(tekst, u, r, o);
  r.spenn.sort((a, b) => a.fra - b.fra);
  let t = tekst;
  for (const s of [...r.spenn].reverse()) t = t.slice(0, s.fra) + ' ' + t.slice(s.til);
  if (r.retting) t = t.replace(r.retting[0], r.retting[1]);
  delete r.retting;
  r.tittel = stor(t.replace(/\s+/g, ' ').trim());
  return r;
}

// ── plassering ─────────────────────────────────────────────────────────────
// Slår opp i brukerens egne mapper og lister ved navn. Ingen faste ID-er.
const EMNER = new Map([
  ['garasje', /^(garasje(n|r|dør.*|port.*|tak.*)?|garsasjen?)$/],
  ['hage', /^(hagen?|gress(et)?|plen(en)?|hekk(en)?|blomsterkass(e|er|ene)|gressplen(en)?)$/],
  ['museer', /museum(et|er)?$|museer$|museet$/],
  ['vedlikehold', /^(vannpump[ae]|taket|vedlikehold|takrenne(r|ne)?)$/],
  ['ut på tur', /^(tur|turen|fjelltur|skogstur|gåtur)$/],
]);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lav = (s) => s.trim().toLocaleLowerCase('nb');

function finnListe(tekst, u, r, o) {
  const mapper = o.mapper ?? [], lister = o.lister ?? [], valgt = o.valgtListe ?? null;
  const lavt = tekst.toLowerCase(), ord = lavt.match(new RegExp(`[${B}\\d]+`, 'g')) ?? [];
  // Stedet må ikke ligge i et avvist eller alt brukt uttrykk.
  const sted = (navn, ledd) => {
    const m = new RegExp(`${FOR}(?:${ledd}) (?:(?:mappen|listen) )?${escape(navn)}${ETTER}`, 'i').exec(u);
    return m ? { fra: m.index, til: m.index + m[0].length } : null;
  };
  const avvistSted = (navn) => u.includes(AVVIST) && !sted(navn, 'på|i|under|til') && new RegExp(`${FOR}(?:på|i|under|til) (?:(?:mappen|listen) )?${escape(navn)}${ETTER}`, 'i').test(lavt);

  if (/^(?:hente?|levere?)\s+.+\shoss?\s+/i.test(tekst)) {
    if (/\shoss\s/i.test(tekst)) r.retting = [/\bhoss(?=\s)/i, 'hos'];
    const arend = lister.filter((l) => lav(l.navn) === 'ærend');
    if (arend.length === 1 && !valgt) r.liste = arend[0].id;
  }

  const treff = [];
  for (const f of mapper) {
    const navn = lav(f.navn), del = sted(navn, 'på|i|under|til');
    if (del) treff.push({ f, del });
    else if (avvistSted(navn)) continue;
    else { const med = / med (.+)$/.exec(navn); if (med && new RegExp(`${FOR}med ${escape(med[1])}${ETTER}`, 'i').test(u)) treff.push({ f }); }
  }
  if (treff.length > 1) return;

  let liste = null, del = null;
  if (treff.length) {
    ({ del = null } = treff[0]);
    const inne = lister.filter((l) => l.mappe === treff[0].f.id);
    const passer = inne.filter((l) => {
      const navn = lav(l.navn);
      return ord.some((w) => w === navn || w === navn + 'n' || w === navn + 'en' || EMNER.get(navn)?.test(w)) || (' ' + ord.join(' ') + ' ').includes(' ' + navn + ' ');
    });
    liste = valgt ? inne.find((l) => l.id === valgt) : passer.length === 1 ? passer[0] : inne.length === 1 ? inne[0] : null;
  } else {
    // En liste uten mappe kan nevnes direkte: «på jobb», «i hagen».
    const direkte = lister.filter((l) => !l.mappe && !l.innboks).map((l) => ({ l, del: sted(lav(l.navn), 'på|i') })).filter((x) => x.del);
    if (direkte.length !== 1 || (valgt && direkte[0].l.id !== valgt)) return;
    liste = direkte[0].l; del = direkte[0].del;
  }
  if (!liste) return;
  if (del) {
    const rest = [...r.spenn, del].sort((a, b) => b.fra - a.fra).reduce((t, s) => t.slice(0, s.fra) + ' ' + t.slice(s.til), tekst);
    if (!rest.trim()) return;
    r.spenn.push({ ...del, slag: 'sted' });
  }
  r.liste = liste.id;
}
