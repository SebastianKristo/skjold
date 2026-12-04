import type { Db } from './db.js';

// Musikkalder i Recap (som Spotify): de fleste knytter seg til musikken fra ungdomsårene. Musikkalderen
// er alderen du «ville hatt» hvis musikken du hører mest på, kom ut da du var 18.
//
// 1. Utgivelsesåret til hver sang i perioden, vektet etter lyttetid.
// 2. Toppen i fordelingen (glattet med et vindu på noen år), så den havner der du faktisk hører
//    mest, og ikke midt mellom to tiår ingen av dem hører på.
// 3. Musikkalder = Recap-året − toppåret + 18.

/** Alderen vi regner med at du var da musikken din kom ut. */
export const PRAGEALDER = 18;
/** Under denne andelen lyttetid med kjent år viser vi ikke kortet. */
export const MIN_DEKNING = 0.5;
const MIN_MINUTTER = 20;
const MIN_SANGER = 5;
/** Glatting av årsfordelingen (standardavvik i år). */
const GLATT = 2.5;

export interface AarRad {
  title: string;
  artist: string;
  year: number | null;
  /** Lyttetid i millisekunder. */
  ms: number;
  coverId?: string | null;
  trackId?: string | null;
}

export interface Musikkalder {
  /** Musikkalderen: «Du har en musikkalder på 41». */
  alder: number;
  /** Året musikken din samler seg rundt (toppen i fordelingen). */
  aar: number;
  /** Tiåret du hører mest på (1990, 2000 …). */
  tiar: number;
  /** «2000-tallet». */
  tiarNavn: string;
  /** Andel av lyttetiden (med kjent år) i det tiåret, 0–1. */
  tiarAndel: number;
  /** Fordelingen per tiår (eldste først), til årsringene på kortet. */
  tiarFordeling: { tiar: number; andel: number }[];
  /** De 2–3 sangene som trekker alderen mest opp: gamle sanger du har hørt mye på. */
  trekker: { title: string; artist: string; year: number; minutter: number; coverId: string | null; trackId: string | null }[];
  /** Andel av lyttetiden der året er kjent, 0–1. */
  dekning: number;
}

export type MusikkalderSvar = Musikkalder | { forLiteData: true; dekning: number };

export const tiarNavn = (tiar: number) => `${tiar}-tallet`;

/**
 * Regn ut musikkalderen for en periode. `aar` er året Recap gjelder.
 * null når ingenting er spilt; `forLiteData` når for lite av lyttingen har kjent utgivelsesår.
 */
export function beregnMusikkalder(rader: AarRad[], aar: number): MusikkalderSvar | null {
  const total = rader.reduce((a, r) => a + Math.max(0, r.ms), 0);
  if (!total) return null;
  const gyldig = rader.filter((r) => r.year && r.year >= 1900 && r.year <= aar && r.ms > 0) as (AarRad & { year: number })[];
  const medAar = gyldig.reduce((a, r) => a + r.ms, 0);
  const dekning = medAar / total;
  const sanger = new Set(gyldig.map((r) => `${r.artist.toLowerCase()}|${r.title.toLowerCase()}`)).size;
  if (dekning < MIN_DEKNING || medAar < MIN_MINUTTER * 60_000 || sanger < MIN_SANGER) return { forLiteData: true, dekning: rund(dekning) };

  // Glattet fordeling over årene; toppen er tyngdepunktet i lyttingen.
  const per = new Map<number, number>();
  for (const r of gyldig) per.set(r.year, (per.get(r.year) ?? 0) + r.ms);
  const fra = Math.min(...per.keys());
  const til = Math.max(...per.keys());
  let topp = til, best = -1;
  for (let y = fra; y <= til; y++) {
    let v = 0;
    for (const [x, ms] of per) v += ms * Math.exp(-((x - y) ** 2) / (2 * GLATT ** 2));
    // Ved likt: det nyeste året (vi gjør deg ikke eldre enn nødvendig).
    if (v >= best) { best = v; topp = y; }
  }

  const tiar = new Map<number, number>();
  for (const [y, ms] of per) tiar.set(Math.floor(y / 10) * 10, (tiar.get(Math.floor(y / 10) * 10) ?? 0) + ms);
  const [toppTiar, toppMs] = [...tiar.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];

  // Hvem trekker alderen mest opp? Sanger som er eldre enn toppåret, vektet etter hvor mye eldre og
  // hvor mye du har hørt på dem. Sanger du knapt har hørt (under 1 % av tiden), tas ikke med.
  const perSang = new Map<string, AarRad & { year: number }>();
  for (const r of gyldig) {
    const k = `${r.artist.toLowerCase()}|${r.title.toLowerCase()}`;
    const e = perSang.get(k);
    if (e) e.ms += r.ms;
    else perSang.set(k, { ...r });
  }
  const trekker = [...perSang.values()]
    .map((r) => ({ r, drag: (topp - r.year) * r.ms }))
    .filter((x) => x.r.year < topp && x.r.ms >= medAar * 0.01)
    .sort((a, b) => b.drag - a.drag)
    .slice(0, 3)
    .map(({ r }) => ({ title: r.title, artist: r.artist, year: r.year, minutter: Math.round(r.ms / 60_000), coverId: r.coverId ?? null, trackId: r.trackId ?? null }));

  return {
    alder: Math.max(PRAGEALDER, aar - topp + PRAGEALDER),
    aar: topp,
    tiar: toppTiar,
    tiarNavn: tiarNavn(toppTiar),
    tiarAndel: rund(toppMs / medAar),
    tiarFordeling: [...tiar.entries()].sort((a, b) => a[0] - b[0]).map(([t, ms]) => ({ tiar: t, andel: rund(ms / medAar) })),
    trekker,
    dekning: rund(dekning),
  };
}

const rund = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Fyll inn utgivelsesår for avspillinger som mangler det, ved å slå opp albumet i kilden.
 * Holder seg innenfor `fristMs`, og hvert album slås bare opp én gang (huskes i album_years).
 */
export async function fyllInnAar(db: Db, hent: (albumId: string) => Promise<number | null | undefined>, opts: { userId?: number; maks?: number; fristMs?: number } = {}): Promise<number> {
  const album = db.albumsWithoutYear(opts.maks ?? 60, opts.userId);
  const slutt = Date.now() + (opts.fristMs ?? 4000);
  let funnet = 0;
  const ko = [...album];
  const arbeider = async () => {
    for (let id = ko.shift(); id && Date.now() < slutt; id = ko.shift()) {
      try {
        const y = await hent(id);
        db.setAlbumYear(id, y ?? null);
        if (y) funnet++;
      } catch {
        // Kilden svarer ikke nå: prøv igjen neste gang.
      }
    }
  };
  await Promise.race([Promise.all(Array.from({ length: 4 }, arbeider)), new Promise((r) => setTimeout(r, opts.fristMs ?? 4000))]);
  return funnet;
}
