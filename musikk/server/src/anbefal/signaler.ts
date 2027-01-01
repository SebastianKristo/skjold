import { artistNokkel, sangNokkel, sjangerNokkel, ukjentArtist } from './nokkel.js';

// Smaksprofilen: alt motoren vet om én bruker, regnet ut fra lytteloggen.
// Ren logikk uten database, så den kan testes med syntetiske lyttelogger.

/** Det motoren trenger å vite om en sang. Felt som mangler, brukes bare ikke. */
export interface SangInfo {
  id: string;
  title: string;
  artist: string;
  sourceId?: string;
  album?: string;
  albumId?: string;
  coverId?: string;
  genre?: string;
  year?: number;
  durationMs?: number;
  /** Tempo (slag per minutt), når kilden har det. */
  bpm?: number;
}

/** Én avspilling fra loggen. */
export interface Lytting {
  sang: SangInfo;
  playedMs: number;
  /** Når avspillingen ble logget (ms siden 1970). */
  playedAt: number;
}

export type Utfall = 'hopp' | 'delvis' | 'hel';

/**
 * Hvordan en avspilling endte.
 * - hopp: stoppet i løpet av de første 30 sekundene (som Spotify regner et hopp).
 * - hel: hørt minst 80 % (eller over to minutter når lengden er ukjent).
 * - delvis: alt imellom.
 */
export function utfall(playedMs: number, durationMs?: number | null): Utfall {
  const d = durationMs && durationMs > 0 ? durationMs : 0;
  if (playedMs < 30_000 && !(d && playedMs >= d * 0.7)) return 'hopp';
  if (d) return playedMs >= d * 0.8 ? 'hel' : 'delvis';
  return playedMs >= 120_000 ? 'hel' : 'delvis';
}

// ---------- tid på døgnet og ukedag ----------

/** Seks tidsrom i døgnet, hver for hverdag og helg: 12 «bøtter». */
export const TIDSROM = ['om natta', 'om morgenen', 'på formiddagen', 'på ettermiddagen', 'om kvelden', 'sent på kvelden'] as const;
export const BOTTER = 12;

export function tidsbotte(t: number): number {
  const d = new Date(t);
  const h = d.getHours();
  const rom = h < 6 ? 0 : h < 10 ? 1 : h < 14 ? 2 : h < 18 ? 3 : h < 22 ? 4 : 5;
  const dag = d.getDay();
  const helg = dag === 0 || dag === 6 || (dag === 5 && h >= 18);
  return rom + (helg ? 6 : 0);
}

export function tidsromTekst(botte: number): string {
  const rom = TIDSROM[botte % 6];
  return botte >= 6 ? `${rom} i helgene` : rom;
}

// ---------- profilen ----------

export interface SangSignal {
  key: string;
  /** Siste kjente utgave av sangen (id, omslag osv.). */
  info: SangInfo;
  /** Positiv vekt: hørt ferdig, nylig og ofte. */
  pos: number;
  /** Negativ vekt: hoppet over tidlig. */
  neg: number;
  plays: number;
  hele: number;
  hopp: number;
  /** Sist spilt (ms), 0 når den aldri er spilt (bare favoritt/spilleliste). */
  sist: number;
  /** Avspillinger de siste 14 dagene (mettethet). */
  nylig: number;
  /** Avspillinger (ikke hopp) de siste 30 dagene: «tunge» sanger du har hørt mye i det siste. */
  maned: number;
}

export interface ArtistSignal {
  key: string;
  navn: string;
  pos: number;
  /** Den delen av `pos` som kommer fra avspillinger (ikke favoritter/spillelister). */
  spilt: number;
  neg: number;
  plays: number;
  /** Avspillinger per tidsbøtte (ikke vektet etter alder). */
  tid: number[];
}

export interface Profil {
  na: number;
  /** Avspillinger som ikke var hopp. Under ~30 regnes som kaldstart. */
  antall: number;
  sanger: Map<string, SangSignal>;
  artister: Map<string, ArtistSignal>;
  sjangre: Map<string, { navn: string; pos: number }>;
  tiar: Map<number, number>;
  /** Hvor brukeren hører i hver tidsbøtte, totalt. */
  tidTotal: number[];
  /** Sanger (og artister) hørt i samme økt eller lagt i samme spilleliste. */
  sammenSang: Map<string, Map<string, number>>;
  sammenArtist: Map<string, Map<string, number>>;
  favoritter: Set<string>;
  /** Antall sanger i spillelistene (valgt selv, teller med i kaldstart). */
  valgte: number;
  /** Sangene fra siste økt (nyeste sist), for «det du hørte nettopp». */
  sisteOkt: string[];
  maks: { sang: number; artist: number; sjanger: number; tiar: number; sammenSang: number; sammenArtist: number };
}

export interface ProfilInnspill {
  lyttinger: Lytting[];
  favoritter?: SangInfo[];
  spillelister?: SangInfo[][];
  na?: number;
}

/** Halveringstid for smak: det du hørte for en måned siden teller halvparten. */
export const HALVERING_DAGER = 30;
/** Ny økt når det går mer enn en halvtime mellom to sanger. */
export const OKT_PAUSE_MS = 30 * 60_000;
/** Hvor langt fra hverandre i en økt to sanger kan ligge og fortsatt «høre sammen». */
const OKT_VINDU = 4;

const bump = (m: Map<string, Map<string, number>>, a: string, b: string, w: number) => {
  if (a === b) return 0;
  let x = m.get(a);
  if (!x) m.set(a, (x = new Map()));
  // Begge retninger oppdateres alltid sammen.
  const sum = (x.get(b) ?? 0) + w;
  x.set(b, sum);
  let y = m.get(b);
  if (!y) m.set(b, (y = new Map()));
  y.set(a, sum);
  return sum;
};

export function byggProfil(inn: ProfilInnspill): Profil {
  const na = inn.na ?? Date.now();
  const p: Profil = {
    na, antall: 0, sanger: new Map(), artister: new Map(), sjangre: new Map(), tiar: new Map(),
    tidTotal: new Array(BOTTER).fill(0), sammenSang: new Map(), sammenArtist: new Map(), favoritter: new Set(), valgte: 0, sisteOkt: [],
    maks: { sang: 0, artist: 0, sjanger: 0, tiar: 0, sammenSang: 0, sammenArtist: 0 },
  };
  // Den samme sangen og artisten kan forekomme tusenvis av ganger i én logg.
  // Gjenbruk nøklene bare mens denne profilen bygges.
  const titler = new Map<string, Map<string, string>>();
  const artister = new Map<string, string>();
  const sjangre = new Map<string, string>();
  // Vektene er positive. Oppdater maksimum underveis i stedet for å lese
  // alle forbindelsene mellom sanger og artister om igjen etterpå.
  const kobleSang = (a: string, b: string, w: number) => {
    p.maks.sammenSang = Math.max(p.maks.sammenSang, bump(p.sammenSang, a, b, w));
  };
  const kobleArtist = (a: string, b: string, w: number) => {
    p.maks.sammenArtist = Math.max(p.maks.sammenArtist, bump(p.sammenArtist, a, b, w));
  };
  const sang = (info: SangInfo) => {
    let liste = titler.get(info.artist);
    if (!liste) titler.set(info.artist, liste = new Map());
    let key = liste.get(info.title);
    if (key === undefined) {
      key = sangNokkel(info.artist, info.title);
      liste.set(info.title, key);
    }
    let s = p.sanger.get(key);
    if (!s) p.sanger.set(key, (s = { key, info, pos: 0, neg: 0, plays: 0, hele: 0, hopp: 0, sist: 0, nylig: 0, maned: 0 }));
    return s;
  };
  const artist = (navn: string) => {
    let key = artister.get(navn);
    if (key === undefined) {
      key = artistNokkel(navn);
      artister.set(navn, key);
    }
    if (ukjentArtist(key)) return null;
    let a = p.artister.get(key);
    if (!a) p.artister.set(key, (a = { key, navn, pos: 0, spilt: 0, neg: 0, plays: 0, tid: new Array(BOTTER).fill(0) }));
    return a;
  };
  const sjanger = (g: string | undefined, w: number) => {
    if (!g) return;
    let k = sjangre.get(g);
    if (k === undefined) {
      k = sjangerNokkel(g);
      sjangre.set(g, k);
    }
    if (!k) return;
    const e = p.sjangre.get(k) ?? { navn: g, pos: 0 };
    e.pos += w;
    p.sjangre.set(k, e);
  };
  const tiar = (y: number | undefined, w: number) => {
    if (!y || y < 1900 || y > 2100) return;
    const d = Math.floor(y / 10) * 10;
    p.tiar.set(d, (p.tiar.get(d) ?? 0) + w);
  };

  const logg = [...inn.lyttinger].sort((a, b) => a.playedAt - b.playedAt);
  let okt: { key: string; artist: string; w: number }[] = [];
  let forrige = -Infinity;
  for (const l of logg) {
    if (l.playedAt > na) continue;
    const alder = Math.max(0, na - l.playedAt) / 86400_000;
    const decay = Math.pow(0.5, alder / HALVERING_DAGER);
    const u = utfall(l.playedMs, l.sang.durationMs);
    const s = sang(l.sang);
    // Behold den nyeste utgaven (id-en som virker nå).
    if (l.playedAt >= s.sist) s.info = { ...s.info, ...l.sang, year: l.sang.year ?? s.info.year, genre: l.sang.genre ?? s.info.genre };
    s.plays++;
    s.sist = Math.max(s.sist, l.playedAt);
    if (alder < 14) s.nylig++;
    const a = artist(l.sang.artist);
    if (u === 'hopp') {
      s.hopp++;
      s.neg += decay;
      if (a) a.neg += decay * 0.5;
    } else {
      const c = u === 'hel' ? 1 : l.sang.durationMs ? Math.min(1, l.playedMs / l.sang.durationMs) : 0.5;
      const w = (u === 'hel' ? 1 : 0.3 + 0.5 * c) * decay;
      if (u === 'hel') s.hele++;
      if (alder < 30) s.maned++;
      s.pos += w;
      p.antall++;
      const botte = tidsbotte(l.playedAt);
      if (a) {
        a.pos += w;
        a.spilt += w;
        a.plays++;
        a.tid[botte]++;
      }
      p.tidTotal[botte]++;
      sjanger(l.sang.genre, w);
      tiar(l.sang.year, w);
    }
    // Økter: sanger hørt etter hverandre (uten lang pause) hører sammen. Hopp teller ikke.
    if (l.playedAt - forrige > OKT_PAUSE_MS) okt = [];
    forrige = l.playedAt;
    if (u !== 'hopp') {
      for (let i = Math.max(0, okt.length - OKT_VINDU); i < okt.length; i++) {
        const o = okt[i];
        const avstand = okt.length - i;
        const w = Math.min(o.w, decay) / avstand;
        kobleSang(o.key, s.key, w);
        const ak = a?.key;
        if (ak && o.artist && o.artist !== ak) kobleArtist(o.artist, ak, w);
      }
      okt.push({ key: s.key, artist: a?.key ?? '', w: decay });
    }
  }
  p.sisteOkt = na - forrige <= OKT_PAUSE_MS * 2 ? okt.map((o) => o.key) : [];

  // Favoritter: et tydelig «liker».
  for (const f of inn.favoritter ?? []) {
    const s = sang(f);
    p.favoritter.add(s.key);
    s.pos += 1.5;
    const a = artist(f.artist);
    if (a) a.pos += 1;
    sjanger(f.genre, 0.5);
    tiar(f.year, 0.5);
  }
  // Spillelister: du har valgt sangene selv, og de hører sammen med naboene sine.
  for (const liste of inn.spillelister ?? []) {
    const keys: { key: string; artist: string }[] = [];
    for (const t of liste.slice(0, 500)) {
      const s = sang(t);
      s.pos += 0.4;
      p.valgte++;
      const a = artist(t.artist);
      if (a) a.pos += 0.3;
      sjanger(t.genre, 0.2);
      tiar(t.year, 0.2);
      keys.push({ key: s.key, artist: a?.key ?? '' });
    }
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < Math.min(keys.length, i + 1 + OKT_VINDU); j++) {
        const w = 0.3 / (j - i);
        kobleSang(keys[i].key, keys[j].key, w);
        if (keys[i].artist && keys[j].artist && keys[i].artist !== keys[j].artist) kobleArtist(keys[i].artist, keys[j].artist, w);
      }
    }
  }

  for (const s of p.sanger.values()) p.maks.sang = Math.max(p.maks.sang, s.pos);
  for (const a of p.artister.values()) p.maks.artist = Math.max(p.maks.artist, a.pos);
  for (const g of p.sjangre.values()) p.maks.sjanger = Math.max(p.maks.sjanger, g.pos);
  for (const v of p.tiar.values()) p.maks.tiar = Math.max(p.maks.tiar, v);
  return p;
}

// ---------- avledede mål (0–1 eller −1–1) ----------

/** Hvor godt du liker sangen: −1 (hopper alltid over) til 1 (hører den ofte ferdig). */
export function sangSmak(p: Profil, key: string): number {
  const s = p.sanger.get(key);
  if (!s) return 0;
  const neg = 1.5 * s.neg;
  return (s.pos - neg) / (s.pos + neg + 1);
}

/** Hvor mye du hører på artisten (0–1), trukket ned når du ofte hopper over den. */
export function artistSmak(p: Profil, key: string): number {
  const a = p.artister.get(key);
  if (!a || !p.maks.artist) return 0;
  const base = Math.sqrt(Math.max(0, a.pos) / p.maks.artist);
  const hoppAndel = a.neg / (a.pos + a.neg + 0.5);
  return base - 0.8 * hoppAndel;
}

export function sjangerSmak(p: Profil, genre: string | undefined): number {
  const g = p.sjangre.get(sjangerNokkel(genre));
  return g && p.maks.sjanger ? Math.sqrt(g.pos / p.maks.sjanger) : 0;
}

export function tiarSmak(p: Profil, year: number | undefined): number {
  if (!year || !p.maks.tiar) return 0;
  return Math.sqrt((p.tiar.get(Math.floor(year / 10) * 10) ?? 0) / p.maks.tiar);
}

/**
 * Passer artisten til tidspunktet? log2 av hvor mye oftere du hører den i denne bøtta enn ellers,
 * glattet så artister med få avspillinger blir nøytrale (0). −1–1.
 */
export function tidSmak(p: Profil, artistKey: string, botte: number): number {
  const a = p.artister.get(artistKey);
  const total = p.tidTotal.reduce((x, y) => x + y, 0);
  if (!a || !total) return 0;
  const n = a.tid.reduce((x, y) => x + y, 0);
  if (n < 3) return 0;
  const andel = (p.tidTotal[botte] + 1) / (total + BOTTER);
  const alfa = 4;
  const mine = (a.tid[botte] + alfa * andel) / (n + alfa);
  return Math.max(-1, Math.min(1, Math.log2(mine / andel)));
}

/** Hvor mye sangen hører sammen med frøene (samme økt eller samme spilleliste). 0–1. */
export function sammenSmak(p: Profil, fro: { key: string; artist: string }[], key: string, artistKey: string): number {
  if (!fro.length) return 0;
  let s = 0, a = 0;
  for (const f of fro) {
    s += p.sammenSang.get(f.key)?.get(key) ?? 0;
    if (f.artist && f.artist !== artistKey) a += p.sammenArtist.get(f.artist)?.get(artistKey) ?? 0;
  }
  const ss = p.maks.sammenSang ? Math.sqrt(Math.min(1, s / p.maks.sammenSang)) : 0;
  const aa = p.maks.sammenArtist ? Math.sqrt(Math.min(1, a / p.maks.sammenArtist)) : 0;
  return Math.min(1, ss + 0.5 * aa);
}
