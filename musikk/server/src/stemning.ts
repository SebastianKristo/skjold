// Smarte lister etter vær og tid på døgnet («Akkurat nå» på Hjem).
// Ren logikk, uten nettverk og database: været inn (fra MET, se vaer.ts) og klokka inn, ut kommer en
// eller flere stemninger («Regnværsmorgen», «Rolig kveld», «Fredagskveld»), hver med et energiområde
// og sjangre som passer. Sangene får en energi fra sjangeren og tempoet (BPM når kilden har det).

export type Vaertype = 'sol' | 'lettskyet' | 'skyet' | 'take' | 'regn' | 'sludd' | 'sno' | 'torden';

export interface Vaer {
  type: Vaertype;
  tempC: number | null;
  /** Nedbør neste time (mm). */
  nedborMm?: number | null;
  vindMs?: number | null;
  /** MET-symbolet (f.eks. «lightrain»), til ikonet i appen. */
  symbol?: string | null;
}

export type Tidsrom = 'natt' | 'morgen' | 'formiddag' | 'ettermiddag' | 'kveld';

export interface Tidspunkt {
  tidsrom: Tidsrom;
  time: number;
  /** 0 = søndag … 6 = lørdag (lokal tid). */
  ukedag: number;
  helg: boolean;
  /** Fredag fra kl. 17 eller lørdag kveld: festlåter. */
  festkveld: 'fredag' | 'lordag' | null;
}

export interface Stemning {
  id: string;
  tittel: string;
  /** «Regn og 6° – rolige sanger» */
  forklaring: string;
  /** Hvilken energi sangene bør ha (0 = stille, 1 = full fart). */
  energi: [number, number];
  /** Sjangerord som passer ekstra godt / dårlig. */
  pluss: string[];
  minus: string[];
}

/** MET-symbolkode (locationforecast) → vær. */
export function tolkSymbol(symbol: string | null | undefined): Vaertype | null {
  const s = (symbol ?? '').toLowerCase().replace(/_(day|night|polartwilight)$/, '');
  if (!s) return null;
  if (s.includes('thunder')) return 'torden';
  if (s.includes('sleet')) return 'sludd';
  if (s.includes('snow')) return 'sno';
  if (s.includes('rain')) return 'regn';
  if (s === 'fog') return 'take';
  if (s === 'cloudy') return 'skyet';
  if (s === 'partlycloudy') return 'lettskyet';
  if (s === 'clearsky' || s === 'fair') return 'sol';
  return null;
}

/** Klokka og ukedagen der lytteren bor (standard Europe/Oslo, også når serveren går i UTC). */
export function tidspunkt(na: Date | number = Date.now(), tidssone = 'Europe/Oslo'): Tidspunkt {
  const d = typeof na === 'number' ? new Date(na) : na;
  let time = d.getHours();
  let ukedag = d.getDay();
  try {
    const deler = new Intl.DateTimeFormat('en-GB', { timeZone: tidssone, hour: 'numeric', hourCycle: 'h23', weekday: 'short' }).formatToParts(d);
    time = Number(deler.find((p) => p.type === 'hour')?.value ?? time) % 24;
    const dag = deler.find((p) => p.type === 'weekday')?.value ?? '';
    const i = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(dag);
    if (i >= 0) ukedag = i;
  } catch {
    // ukjent tidssone: serverens egen klokke
  }
  const tidsrom: Tidsrom = time < 5 ? 'natt' : time < 10 ? 'morgen' : time < 13 ? 'formiddag' : time < 18 ? 'ettermiddag' : time < 23 ? 'kveld' : 'natt';
  const helg = ukedag === 0 || ukedag === 6;
  // Natt til lørdag/søndag hører til kvelden før.
  const festkveld = (ukedag === 5 && time >= 17) || (ukedag === 6 && time < 3) ? 'fredag' : (ukedag === 6 && time >= 17) || (ukedag === 0 && time < 3) ? 'lordag' : null;
  return { tidsrom, time, ukedag, helg, festkveld };
}

const ROLIG = ['akustisk', 'acoustic', 'jazz', 'folk', 'vise', 'singer', 'songwriter', 'lo-fi', 'lofi', 'klassisk', 'classical', 'ambient', 'piano', 'soul'];
const DRIV = ['pop', 'indie', 'funk', 'soul', 'reggae', 'disco', 'rock', 'dance', 'hip hop'];
const FEST = ['pop', 'dance', 'disco', 'funk', 'hip hop', 'rap', 'house', 'electro', 'elektronisk', 'edm', 'dansband', 'r&b'];
const HARDT = ['metal', 'punk', 'hardcore', 'grindcore', 'death'];
const STILLE = ['ambient', 'klassisk', 'classical', 'piano', 'new age', 'drone', 'meditasjon'];

const tempTekst = (t: number | null | undefined) => (t == null ? '' : `${Math.round(t) < 0 ? '−' : ''}${Math.abs(Math.round(t))}°`);

/** «Regn og 6°», «Sol og 18°», «Overskyet, 9°». */
export function vaerTekst(v: Vaer): string {
  const t = tempTekst(v.tempC);
  const navn: Record<Vaertype, string> = { sol: 'Sol', lettskyet: 'Lettskyet', skyet: 'Overskyet', take: 'Tåke', regn: 'Regn', sludd: 'Sludd', sno: 'Snø', torden: 'Torden' };
  const n = navn[v.type];
  if (!t) return n;
  return v.type === 'skyet' || v.type === 'lettskyet' || v.type === 'take' ? `${n}, ${t}` : `${n} og ${t}`;
}

const TIDSNAVN: Record<Tidsrom, string> = { natt: 'Natt', morgen: 'Morgen', formiddag: 'Formiddag', ettermiddag: 'Ettermiddag', kveld: 'Kveld' };

/** Stemningen for været og tiden (null uten vær). */
function vaerStemning(v: Vaer, t: Tidspunkt): Omit<Stemning, 'forklaring'> & { musikk: string } | null {
  const tidlig = t.tidsrom === 'morgen' || t.tidsrom === 'formiddag';
  const sent = t.tidsrom === 'kveld' || t.tidsrom === 'natt';
  const varmt = (v.tempC ?? 10) >= 20;
  switch (v.type) {
    case 'regn':
    case 'sludd': {
      const ord = v.type === 'sludd' ? 'Sludd' : 'Regnvær';
      if (tidlig) return { id: 'regnmorgen', tittel: `${ord}smorgen`, energi: [0.1, 0.5], pluss: ROLIG, minus: HARDT, musikk: 'rolige sanger' };
      if (sent) return { id: 'regnkveld', tittel: 'Regn på ruta', energi: [0.05, 0.45], pluss: [...ROLIG, 'trip hop', 'downtempo'], minus: [...HARDT, 'dance'], musikk: 'stille og varmt' };
      return { id: 'regnettermiddag', tittel: 'Regntung ettermiddag', energi: [0.2, 0.6], pluss: [...ROLIG, 'indie'], minus: HARDT, musikk: 'rolige sanger med litt driv' };
    }
    case 'sno':
      return { id: 'sno', tittel: tidlig ? 'Snømorgen' : 'Snøfall', energi: [0.1, 0.5], pluss: [...ROLIG, 'jul', 'christmas'], minus: HARDT, musikk: 'lune sanger' };
    case 'torden':
      return { id: 'torden', tittel: 'Tordenvær', energi: [0.6, 1], pluss: ['rock', 'metal', 'elektronisk', 'electro', 'soundtrack'], minus: ['vise', 'country'], musikk: 'store, mørke låter' };
    case 'take':
      return { id: 'take', tittel: tidlig ? 'Tåkete morgen' : 'Tåke', energi: [0.05, 0.4], pluss: [...STILLE, 'trip hop', 'downtempo'], minus: [...HARDT, 'dance'], musikk: 'stille sanger' };
    case 'sol':
    case 'lettskyet':
      if (t.tidsrom === 'morgen') return { id: 'solmorgen', tittel: 'Solskinnsmorgen', energi: [0.45, 0.8], pluss: DRIV, minus: STILLE, musikk: 'lyse sanger' };
      if (t.tidsrom === 'formiddag' || t.tidsrom === 'ettermiddag') {
        return varmt
          ? { id: 'sommer', tittel: 'Sommervarme', energi: [0.55, 0.95], pluss: [...DRIV, 'latin', 'tropical'], minus: STILLE, musikk: 'sommerlåter' }
          : { id: 'solettermiddag', tittel: t.tidsrom === 'formiddag' ? 'Solskinn formiddag' : 'Solskinn ettermiddag', energi: [0.5, 0.9], pluss: DRIV, minus: STILLE, musikk: 'sanger med driv' };
      }
      if (t.tidsrom === 'kveld') return { id: 'gyllenkveld', tittel: 'Gyllen kveld', energi: [0.3, 0.7], pluss: [...DRIV, 'soul', 'jazz'], minus: HARDT, musikk: 'varme sanger' };
      return null;
    case 'skyet':
      if (tidlig) return { id: 'graamorgen', tittel: 'Grå morgen', energi: [0.25, 0.6], pluss: ['indie', 'folk', 'akustisk', 'pop'], minus: HARDT, musikk: 'myke sanger' };
      if (t.tidsrom === 'ettermiddag') return { id: 'graaettermiddag', tittel: 'Overskyet ettermiddag', energi: [0.4, 0.75], pluss: ['indie', 'pop', 'rock'], minus: [], musikk: 'litt løft' };
      return null;
  }
  return null;
}

/** Stemningen for tiden alene (uten vær). */
function tidStemning(t: Tidspunkt): Omit<Stemning, 'forklaring'> & { musikk: string } {
  switch (t.tidsrom) {
    case 'morgen':
      return { id: 'roligmorgen', tittel: 'Rolig morgen', energi: [0.2, 0.55], pluss: ROLIG, minus: HARDT, musikk: 'rolig start' };
    case 'formiddag':
      return { id: 'fokus', tittel: 'Formiddagsfokus', energi: [0.2, 0.55], pluss: ['instrumental', 'jazz', 'klassisk', 'classical', 'lo-fi', 'ambient', 'piano'], minus: HARDT, musikk: 'sanger å jobbe til' };
    case 'ettermiddag':
      return { id: 'ettermiddag', tittel: 'Ettermiddagsløft', energi: [0.5, 0.85], pluss: DRIV, minus: STILLE, musikk: 'sanger med driv' };
    case 'kveld':
      return { id: 'roligkveld', tittel: 'Rolig kveld', energi: [0.05, 0.45], pluss: [...ROLIG, 'r&b'], minus: [...HARDT, 'dance', 'edm'], musikk: 'rolige sanger' };
    default:
      return { id: 'natt', tittel: 'Sen natt', energi: [0.05, 0.35], pluss: [...STILLE, 'jazz', 'trip hop', 'downtempo'], minus: [...HARDT, 'dance'], musikk: 'stille sanger' };
  }
}

/**
 * Regelmotoren: hvilke lister som passer akkurat nå, viktigst først (høyst tre).
 * Festkveld og helgemorgen kommer først, så været med tiden, så tiden alene.
 */
export function velgStemninger(vaer: Vaer | null, t: Tidspunkt): Stemning[] {
  const ut: Stemning[] = [];
  const legg = (s: Omit<Stemning, 'forklaring'> & { musikk: string }, grunn: string) => {
    if (ut.some((x) => x.id === s.id)) return;
    const { musikk, ...rest } = s;
    ut.push({ ...rest, forklaring: `${grunn} – ${musikk}` });
  };
  const vt = vaer ? vaerTekst(vaer) : null;
  if (t.festkveld) {
    const ute = vaer && ['regn', 'sludd', 'sno', 'torden'].includes(vaer.type) ? `${vt} ute` : t.festkveld === 'fredag' ? 'Helgen er her' : 'Lørdag';
    legg({ id: 'fredagskveld', tittel: t.festkveld === 'fredag' ? 'Fredagskveld' : 'Lørdagskveld', energi: [0.6, 1], pluss: FEST, minus: [...STILLE, 'vise'], musikk: 'festlåter' }, ute);
  } else if (t.helg && (t.tidsrom === 'morgen' || t.tidsrom === 'formiddag')) {
    legg({ id: 'helgemorgen', tittel: t.ukedag === 0 ? 'Søndagsmorgen' : 'Lørdagsmorgen', energi: [0.2, 0.6], pluss: [...ROLIG, 'soul', 'pop'], minus: HARDT, musikk: 'god tid' }, vt ?? 'Helg');
  }
  const v = vaer ? vaerStemning(vaer, t) : null;
  if (v && vt) legg(v, vt);
  legg(tidStemning(t), vt && !v ? vt : TIDSNAVN[t.tidsrom]);
  return ut.slice(0, 3);
}

// ---------- sangene ----------

/** Hvor mye energi sjangeren har (0–1). Flere treff gir snittet («indie pop»). */
const SJANGER_ENERGI: [RegExp, number][] = [
  [/ambient|new age|drone|medit|sleep|søvn/, 0.1],
  [/klassisk|classical|opera|baroque|barokk|piano|score|soundtrack/, 0.22],
  [/lo-?fi|chill|downtempo|trip.?hop/, 0.3],
  [/jazz|blues|bossa/, 0.35],
  [/folk|vise|akustisk|acoustic|singer|songwriter|americana/, 0.35],
  [/jul|christmas/, 0.4],
  [/country/, 0.45],
  [/soul|r&b|rnb/, 0.5],
  [/reggae/, 0.5],
  [/indie|alternative|alternativ/, 0.55],
  [/dansband/, 0.6],
  [/pop/, 0.62],
  [/hip.?hop|rap/, 0.65],
  [/rock/, 0.72],
  [/funk|disco/, 0.78],
  [/elektronisk|electronic|electro/, 0.75],
  [/dance|house|edm|techno|trance/, 0.86],
  [/punk|metal|hardcore|drum.?(and|&|n).?bass|dnb/, 0.9],
];

export function sjangerEnergi(genre: string | null | undefined): number | null {
  const g = (genre ?? '').toLowerCase();
  if (!g) return null;
  const treff = SJANGER_ENERGI.filter(([r]) => r.test(g)).map(([, e]) => e);
  return treff.length ? treff.reduce((a, b) => a + b, 0) / treff.length : null;
}

/** Tempo → energi: 60 BPM ≈ 0, 170 BPM ≈ 1. */
export const bpmEnergi = (bpm: number | null | undefined): number | null =>
  bpm && bpm > 30 && bpm < 260 ? Math.max(0, Math.min(1, (bpm - 60) / 110)) : null;

/** Energien til en sang fra sjanger og tempo, eller null når vi ikke vet noe. */
export function sangEnergi(s: { genre?: string | null; bpm?: number | null }): number | null {
  const g = sjangerEnergi(s.genre);
  const b = bpmEnergi(s.bpm);
  if (g != null && b != null) return 0.6 * g + 0.4 * b;
  return g ?? b;
}

/** Hvor godt sangen passer stemningen (0–1), eller null når vi ikke vet noe om den. */
export function passer(s: { genre?: string | null; bpm?: number | null }, st: Pick<Stemning, 'energi' | 'pluss' | 'minus'>): number | null {
  const e = sangEnergi(s);
  const g = (s.genre ?? '').toLowerCase();
  const pluss = g && st.pluss.some((p) => g.includes(p));
  const minus = g && st.minus.some((p) => g.includes(p));
  if (e == null && !pluss && !minus) return null;
  const [lo, hi] = st.energi;
  const avstand = e == null ? 0.15 : e < lo ? lo - e : e > hi ? e - hi : 0;
  let p = 1 - avstand * 2.5;
  if (pluss) p += 0.2;
  if (minus) p -= 0.6;
  return Math.max(0, Math.min(1, p));
}

/**
 * Sangene som passer stemningen, best først. Sanger vi ikke vet noe om, tas bare med når det er for få
 * andre. `tilfeldig` gir litt variasjon, så lista ikke blir lik hver time.
 */
export function velgForStemning<T extends { genre?: string | null; bpm?: number | null }>(
  kandidater: T[],
  st: Pick<Stemning, 'energi' | 'pluss' | 'minus'>,
  antall: number,
  tilfeldig: () => number = Math.random,
  terskel = 0.6,
): T[] {
  const vurdert = kandidater.map((k) => ({ k, p: passer(k, st) }));
  const gode = vurdert.filter((x) => x.p != null && x.p >= terskel).map((x) => ({ k: x.k, r: x.p! + tilfeldig() * 0.15 }));
  gode.sort((a, b) => b.r - a.r);
  const ut = gode.slice(0, antall).map((x) => x.k);
  if (ut.length < antall / 3) {
    // For lite å gå på (kilder uten sjanger): fyll på med de ukjente, i tilfeldig rekkefølge.
    const ukjente = vurdert.filter((x) => x.p == null).map((x) => ({ k: x.k, r: tilfeldig() })).sort((a, b) => a.r - b.r);
    for (const u of ukjente) {
      if (ut.length >= antall) break;
      ut.push(u.k);
    }
  }
  return ut;
}
