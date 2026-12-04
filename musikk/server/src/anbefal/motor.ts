import { artistNokkel, sangNokkel, sjangerNokkel } from './nokkel.js';
import {
  artistSmak, sammenSmak, sangSmak, sjangerSmak, tidSmak, tidsbotte, tidsromTekst, tiarSmak,
  type Profil, type SangInfo,
} from './signaler.js';

// Anbefalingsmotoren: gir hver kandidat poeng ut fra smaksprofilen og frøene, og setter sammen
// en liste med variasjon (ikke samme artist på rad), uten gjentakelser og med en blanding av
// kjent og nytt. Ren logikk: kandidatene hentes av den som kaller (kilder, historikk, YouTube).

export type Kilde = 'lignende' | 'artist' | 'sjanger' | 'historikk' | 'favoritt' | 'spilleliste' | 'samling';

export type Kandidat<T extends SangInfo = SangInfo> = T & {
  /** Hvor kandidaten kom fra. */
  kilde?: Kilde;
  /** Hvor lik kilden selv mener den er frøet (0–1), f.eks. fra rekkefølgen i «lignende sanger». */
  likhet?: number;
};

export type Modus = 'radio' | 'til-deg' | 'glemt' | 'spilleliste';

export interface Valg {
  antall: number;
  modus?: Modus;
  /** Sangene forslaget tar utgangspunkt i (radio fra en sang, en spilleliste). */
  fro?: SangInfo[];
  /** Høyst så mange sanger fra samme artist på rad. */
  maksPaRad?: number;
  /** Høyst så mange fra samme artist i hele lista. Standard: 20 % av lista, minst 2. */
  maksPerArtist?: number;
  /** En sang spilles ikke igjen før det har gått så mange timer. */
  ikkeIgjenTimer?: number;
  /** Andel kjente sanger (resten er nye for deg). 0.7 = 70/30. */
  andelKjent?: number;
  /** Litt tilfeldighet, så to lister ikke blir like (0 = ingen). */
  utforsk?: number;
  /** Sanger som ikke skal med (f.eks. det som ligger i spillelista allerede). */
  utelat?: Set<string>;
  na?: number;
  tilfeldig?: () => number;
}

export interface Forslag<T extends SangInfo = SangInfo> {
  sang: T;
  score: number;
  /** Kort norsk forklaring: «Fordi du hører mye på Röyksopp». */
  grunn: string;
  /** Har du hørt den før (og likt den)? */
  kjent: boolean;
}

type Del = 'sang' | 'artist' | 'sjanger' | 'tiar' | 'tid' | 'sammen' | 'fro' | 'likhet' | 'favoritt' | 'glemt';
type Vekter = Record<Del, number>;

const VEKTER: Record<Modus, Vekter> = {
  radio: { sang: 0.45, artist: 0.5, sjanger: 0.25, tiar: 0.15, tid: 0.15, sammen: 1.4, fro: 1.1, likhet: 0.8, favoritt: 0.25, glemt: 0 },
  spilleliste: { sang: 0.35, artist: 0.45, sjanger: 0.2, tiar: 0.1, tid: 0, sammen: 1.2, fro: 1.0, likhet: 0.8, favoritt: 0.2, glemt: 0 },
  'til-deg': { sang: 1.0, artist: 0.85, sjanger: 0.35, tiar: 0.2, tid: 0.35, sammen: 0.4, fro: 0, likhet: 0.3, favoritt: 0.45, glemt: 0 },
  glemt: { sang: 1.0, artist: 0.5, sjanger: 0.2, tiar: 0.1, tid: 0.25, sammen: 0, fro: 0, likhet: 0, favoritt: 0.6, glemt: 0.8 },
};

/** Lineær generator med frø, så testene blir like hver gang. */
export function frotall(seed: number): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
}

const sitat = (s: SangInfo) => `«${s.title}»`;

interface Poeng<T extends SangInfo> {
  k: Kandidat<T>;
  key: string;
  artist: string;
  score: number;
  kjent: boolean;
  deler: Partial<Record<Del, number>>;
  fra?: SangInfo;
}

/** Gi poeng til hver kandidat. Kandidater som ikke kan brukes (nylig spilt, utelatt), fjernes. */
export function poengsett<T extends SangInfo>(p: Profil, kandidater: Kandidat<T>[], valg: Valg): Poeng<T>[] {
  const modus = valg.modus ?? (valg.fro?.length ? 'radio' : 'til-deg');
  const v = VEKTER[modus];
  const na = valg.na ?? p.na;
  const rnd = valg.tilfeldig ?? Math.random;
  const utforsk = valg.utforsk ?? 0.08;
  const ikkeIgjen = (valg.ikkeIgjenTimer ?? (modus === 'radio' ? 4 : modus === 'glemt' ? 24 * 60 : 2)) * 3600_000;
  const botte = tidsbotte(na);
  // Kaldstart: med lite historikk teller frøet og kildenes egne forslag mer, profilen mindre.
  // Favoritter og spillelister teller med: de er et tydelig valg selv uten avspillinger.
  const tillit = Math.min(1, (p.antall + 2 * p.favoritter.size + 0.5 * p.valgte) / 30);
  const fro = (valg.fro ?? []).map((s) => ({ s, key: sangNokkel(s.artist, s.title), artist: artistNokkel(s.artist), g: sjangerNokkel(s.genre) }));
  // Uten frø: det du hørte nettopp (siste økt) styrer «hører sammen».
  const sammenFro = fro.length ? fro.map((f) => ({ key: f.key, artist: f.artist })) : p.sisteOkt.slice(-3).map((k) => ({ key: k, artist: k.split('|')[0] }));
  const froKeys = new Set(fro.map((f) => f.key));

  const sett = new Map<string, Poeng<T>>();
  for (const k of kandidater) {
    const key = sangNokkel(k.artist, k.title);
    if (froKeys.has(key) || valg.utelat?.has(key) || valg.utelat?.has(k.id)) continue;
    const s = p.sanger.get(key);
    const timer = s?.sist ? (na - s.sist) / 3600_000 : Infinity;
    if (timer * 3600_000 < ikkeIgjen) continue;
    // Hoppet over gang på gang: ikke foreslå den igjen.
    if (s && s.hopp >= 2 && sangSmak(p, key) < -0.3) continue;
    const artist = artistNokkel(k.artist);
    const d: Partial<Record<Del, number>> = {};

    const smak = sangSmak(p, key);
    // Hva du synes om akkurat denne sangen, er direkte bevis og teller fullt. Bredere smak
    // (artist, sjanger, tiår) teller mer jo mer historikk som finnes.
    const bred = 0.3 + 0.7 * tillit;
    d.sang = smak * v.sang;
    d.artist = artistSmak(p, artist) * v.artist * bred;
    d.sjanger = sjangerSmak(p, k.genre) * v.sjanger * bred;
    d.tiar = tiarSmak(p, k.year) * v.tiar * bred;
    d.tid = tidSmak(p, artist, botte) * v.tid;
    d.sammen = sammenSmak(p, sammenFro, key, artist) * v.sammen;
    d.favoritt = p.favoritter.has(key) ? v.favoritt : 0;
    d.likhet = (k.likhet ?? 0) * v.likhet * (1.5 - 0.5 * tillit);

    // Stemningen i frøet: sjanger, år og tempo (når dataene finnes).
    let fra: SangInfo | undefined;
    let relevant = true;
    if (fro.length) {
      let best = 0;
      for (const f of fro) {
        let m = 0, n = 0;
        if (f.g && k.genre) { m += sjangerNokkel(k.genre) === f.g ? 1 : 0; n++; }
        if (f.s.year && k.year) { m += Math.exp(-Math.abs(f.s.year - k.year) / 6); n++; }
        if (f.s.bpm && k.bpm) { m += Math.exp(-Math.abs(f.s.bpm - k.bpm) / 15); n++; }
        if (f.artist && f.artist === artist) { m += 0.6; n += 0.6; }
        const x = n ? m / n : 0.3;
        if (x > best) { best = x; fra = f.s; }
      }
      d.fro = best * v.fro * (1.5 - 0.5 * tillit);
      // Radio skal følge frøet: smaken din avgjør blant sangene som passer, men løfter ikke
      // en sang som ikke ligner (ellers blir all radio til favorittartisten din).
      const rel = Math.max(best, sammenSmak(p, sammenFro, key, artist), k.likhet ?? 0);
      const port = 0.2 + 0.8 * rel;
      relevant = rel >= 0.35;
      for (const del of ['sang', 'artist', 'sjanger', 'tiar', 'tid', 'favoritt'] as const) if ((d[del] ?? 0) > 0) d[del]! *= port;
    }
    // «Glemte favoritter»: likt før, men ikke hørt på lenge.
    if (v.glemt && s?.sist) d.glemt = Math.min(1, timer / (24 * 120)) * v.glemt * Math.max(0, smak);

    let score = Object.values(d).reduce((a, b) => a + (b ?? 0), 0);
    // Mettethet: spilt mye de siste to ukene, eller spilt for bare et døgn eller to siden.
    if (s) score -= Math.min(0.4, s.nylig * 0.03) + (Number.isFinite(timer) ? 0.3 * Math.exp(-timer / 24) : 0);
    score += (rnd() - 0.5) * 2 * utforsk;
    // «Kjent» i blandingen kjent/nytt. I radio må den også passe til frøet.
    const kjent = Boolean(s && (s.pos > 0.2 || p.favoritter.has(key)) && smak > 0 && relevant);
    const e = sett.get(key);
    if (!e || e.score < score) sett.set(key, { k, key, artist, score, kjent, deler: d, fra });
  }
  return [...sett.values()];
}

/** Hvor treffende hver grunn er: en konkret grunn («om morgenen») slår en generell («mye på»). */
const PRESIS: Record<Del, number> = { tid: 3, glemt: 2, favoritt: 2, sammen: 1.6, fro: 1.2, likhet: 1, sang: 1, artist: 0.8, sjanger: 0.7, tiar: 0.6 };

/** Kort, norsk grunn til at sangen ble valgt: den viktigste delen av poengsummen. */
export function grunn<T extends SangInfo>(p: Profil, x: Poeng<T>, valg: Valg): string {
  const bidrag = (Object.entries(x.deler) as [Del, number][]).filter(([, v]) => v > 0.05).sort((a, b) => b[1] * PRESIS[b[0]] - a[1] * PRESIS[a[0]]);
  const s = p.sanger.get(x.key);
  const a = p.artister.get(x.artist);
  for (const [del] of bidrag) {
    switch (del) {
      case 'sammen': {
        if (valg.modus === 'spilleliste') return 'Du hører den ofte sammen med sangene i lista';
        const f = valg.fro?.[0];
        if (f) return `Du hører ofte denne sammen med ${sitat(f)}`;
        return 'Passer med det du hørte nettopp';
      }
      case 'fro':
        if (x.fra) {
          const g = x.k.genre && sjangerNokkel(x.k.genre) === sjangerNokkel(x.fra.genre) ? x.k.genre : null;
          return g ? `${g}, i samme stemning som ${sitat(x.fra)}` : `Samme stemning som ${sitat(x.fra)}`;
        }
        break;
      case 'likhet':
        if (valg.modus === 'spilleliste') return 'Ligner på sangene i lista';
        if (valg.fro?.[0]) return `Ligner på ${sitat(valg.fro[0])}`;
        return 'Populært i samlingen din';
      case 'glemt':
        return s && s.plays >= 3 ? `Du hørte den ${s.plays} ganger, men ikke på en stund` : 'Du har ikke hørt den på en stund';
      case 'sang':
        if (s && s.plays >= 3) return `Du har hørt den ${s.plays} ganger`;
        return 'Du liker denne';
      case 'favoritt':
        return 'Fra favorittene dine';
      case 'tid':
        if (a) return `Du hører ofte på ${a.navn} ${tidsromTekst(tidsbotte(valg.na ?? p.na))}`;
        break;
      case 'artist':
        if (a) return `Fordi du hører mye på ${a.navn}`;
        break;
      case 'sjanger':
        if (x.k.genre) return `Fordi du liker ${x.k.genre.toLowerCase()}`;
        break;
      case 'tiar':
        if (x.k.year) return `Du hører mye på musikk fra ${tiarTekst(x.k.year)}`;
        break;
    }
  }
  return x.kjent ? 'Du liker denne' : 'Nytt for deg';
}

export const tiarTekst = (year: number) => `${Math.floor(year / 10) * 10}-tallet`;

/**
 * Sett sammen lista: høyest poeng først, men
 * - aldri mer enn `maksPaRad` fra samme artist etter hverandre (og helst litt avstand),
 * - høyst `maksPerArtist` fra samme artist totalt,
 * - kjent og nytt i forholdet `andelKjent` (når begge finnes).
 */
export function ordne<T extends SangInfo>(p: Profil, poeng: Poeng<T>[], valg: Valg): Forslag<T>[] {
  const n = valg.antall;
  const paRad = Math.max(1, valg.maksPaRad ?? 1);
  const perArtist = valg.maksPerArtist ?? Math.max(2, Math.ceil(n * 0.2));
  const andel = Math.min(1, Math.max(0, valg.andelKjent ?? 0.7));
  const kjente = poeng.filter((x) => x.kjent).sort((a, b) => b.score - a.score);
  const nye = poeng.filter((x) => !x.kjent).sort((a, b) => b.score - a.score);
  const brukt = new Set<string>();
  const perA = new Map<string, number>();
  const ut: Poeng<T>[] = [];
  let antKjent = 0;

  const lovlig = (x: Poeng<T>, avstand: number, tak: number) => {
    if (brukt.has(x.key)) return false;
    if ((perA.get(x.artist) ?? 0) >= tak) return false;
    // Samme artist de siste `paRad` plassene: ikke lov (tom artist teller ikke).
    if (x.artist) {
      let rad = 0;
      for (let i = ut.length - 1; i >= 0 && ut[i].artist === x.artist; i--) rad++;
      if (rad >= paRad) return false;
      // Helst litt luft: ikke samme artist igjen før `avstand` andre sanger har vært.
      for (let i = Math.max(0, ut.length - avstand); i < ut.length - rad; i++) if (ut[i].artist === x.artist) return false;
    }
    return true;
  };
  // Strengest først: god avstand mellom artistene. Så bare «ikke på rad». Til slutt (små bibliotek)
  // dobbelt så mange per artist, heller enn en altfor kort liste.
  const trinn = [[3, perArtist], [1, perArtist], [0, perArtist * 2]] as const;
  const SLAKK = 0.35;

  while (ut.length < n) {
    // Hvilken bøtte ligger bak skjema? Den får plassen, så sant den har noe som passer nesten like godt.
    const vilKjent = antKjent < Math.round((ut.length + 1) * andel);
    let x: Poeng<T> | undefined;
    for (const [avstand, tak] of trinn) {
      const k = kjente.find((y) => lovlig(y, avstand, tak));
      const ny = nye.find((y) => lovlig(y, avstand, tak));
      const godNok = (a: Poeng<T>, b: Poeng<T>) => a.score > 0 && (a.score >= b.score - SLAKK || a.score >= b.score / 4);
      if (k && ny) x = vilKjent ? (godNok(k, ny) ? k : ny) : (godNok(ny, k) ? ny : k);
      else x = k ?? ny;
      if (x) break;
    }
    if (!x) break;
    brukt.add(x.key);
    perA.set(x.artist, (perA.get(x.artist) ?? 0) + 1);
    if (x.kjent) antKjent++;
    ut.push(x);
  }
  return ut.map((x) => ({ sang: x.k as T, score: Math.round(x.score * 1000) / 1000, grunn: grunn(p, x, valg), kjent: x.kjent }));
}

/**
 * Alt i ett: poeng, regler og grunner.
 * Er biblioteket så lite at lista blir nesten tom fordi alt er spilt nylig, fylles den på med de
 * nylig spilte (bakerst), heller enn at radioen stopper.
 */
export function anbefal<T extends SangInfo>(p: Profil, kandidater: Kandidat<T>[], valg: Valg): Forslag<T>[] {
  const ut = ordne(p, poengsett(p, kandidater, valg), valg);
  const minst = Math.min(valg.antall, 5);
  if (ut.length >= minst || valg.ikkeIgjenTimer === 0) return ut;
  const brukt = new Set(ut.map((f) => sangNokkel(f.sang.artist, f.sang.title)));
  const reserve = ordne(p, poengsett(p, kandidater, { ...valg, ikkeIgjenTimer: 0, utelat: new Set([...(valg.utelat ?? []), ...brukt]) }), { ...valg, antall: valg.antall - ut.length });
  return [...ut, ...reserve];
}
