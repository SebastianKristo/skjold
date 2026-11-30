/**
 * Kuraterte lister for Gratis filmer (docs/GRATIS-FILMER.md «Serier» og «Forslag»): serier og kjente klassikere i
 * offentlig eiendom, og regelen som avgjør om en Internet Archive-post utenfor de vanlige samlingene kan vises.
 * Rene funksjoner (testes i test/free-download.test.ts).
 *
 * Regelen er streng med vilje:
 *  - Alt som archiveLicence (licence.ts) godtar, godtas som før.
 *  - I tillegg godtas en post fra en av de ekstra samlingene (f.eks. `classic_cartoons`) bare når den passer en
 *    oppføring her: tittelen må passe mønsteret og året må ligge innenfor årene som er offentlig eiendom.
 *  - Serier med regelen «lisens» godtas utenfor de vanlige samlingene bare når Internet Archive oppgir en
 *    offentlig eiendom- eller Creative Commons-adresse i `licenseurl`.
 * Står du i tvil om en serie, ikke legg den til.
 */
import { archiveLicence, CURATED_ARCHIVE_COLLECTIONS, licenceFromUrl, PUBLIC_DOMAIN, yearOf } from './licence.js';
import { norm } from './text.js';
import type { Licence } from './types.js';

export interface CuratedSeries {
  slug: string;
  title: string;
  /** mappenavnet i seriebiblioteket (et navn Jellyfin kan finne serien under) */
  folder: string;
  /** første og siste år som er med */
  years: [number, number];
  overview: string;
  /** ord som må stå i tittelen (Archive-søket) */
  words: string[];
  /** tittelen må passe dette */
  match: RegExp;
  /** samlinger å lete i i tillegg til de kuraterte (tom = bare de kuraterte) */
  collections: string[];
  /**
   * alder: hele serien (innenfor `years`) er offentlig eiendom i USA.
   * lisens: bare episoder der Internet Archive oppgir en fri lisens (utenfor de kuraterte samlingene).
   */
  rule: 'alder' | 'lisens';
  /** lengre poster er samlinger av hele serien eller spillefilmversjoner – de hoppes over */
  maxEpisodeMinutes?: number;
  /** hvorfor serien er med (og hva som er usikkert) – står også i docs/GRATIS-FILMER.md */
  note: string;
}

/** Tegnefilm-samlinger hos Internet Archive. */
const CARTOON_COLLECTIONS = ['classic_cartoons', 'animationandcartoons'];
/** TV-samlinger hos Internet Archive. */
const TV_COLLECTIONS = ['classic_tv'];

export const CURATED_SERIES: CuratedSeries[] = [
  {
    slug: 'superman-fleischer',
    folder: 'Superman (1941)',
    title: 'Superman (Fleischer-tegnefilmene)',
    years: [1941, 1943],
    overview: 'De 17 Superman-tegnefilmene fra Fleischer Studios og Famous Studios (1941–1943). Kjent for den flotte animasjonen og art deco-stilen.',
    words: ['superman'],
    match: /superman/i,
    collections: CARTOON_COLLECTIONS,
    rule: 'alder',
    maxEpisodeMinutes: 15,
    note: 'Opphavsretten ble ikke fornyet. Regnes som offentlig eiendom i USA.',
  },
  {
    slug: 'popeye-fargespesialene',
    folder: 'Popeye the Sailor Color Specials',
    title: 'Popeye – fargespesialene',
    years: [1936, 1939],
    overview: 'De tre lange fargefilmene med Popeye fra Fleischer Studios: Sindbad (1936), Ali Baba (1937) og Aladdin (1939).',
    words: ['popeye'],
    match: /popeye.*(sindbad|ali ?baba|aladdin)|(sindbad|ali ?baba|aladdin).*popeye/i,
    collections: CARTOON_COLLECTIONS,
    rule: 'alder',
    maxEpisodeMinutes: 25,
    note: 'Opphavsretten til disse tre ble ikke fornyet. Andre Popeye-filmer er ikke med: bare noen av dem er offentlig eiendom, og det er uklart hvilke.',
  },
  {
    slug: 'felix-the-cat',
    folder: 'Felix the Cat',
    title: 'Felix the Cat (stumfilmene)',
    years: [1919, 1930],
    overview: 'Stumfilmene med Felix the Cat fra 1920-tallet, en av de første tegnefilmstjernene.',
    words: ['felix'],
    match: /^\W*felix\b|felix the cat/i,
    collections: CARTOON_COLLECTIONS,
    rule: 'alder',
    maxEpisodeMinutes: 15,
    note: 'Alt som ble utgitt i USA før 1931 er offentlig eiendom der (fra 1. januar 2026). Senere Felix-filmer er ikke med.',
  },
  {
    slug: 'flash-gordon',
    folder: 'Flash Gordon (1936)',
    title: 'Flash Gordon (filmseriene)',
    years: [1936, 1940],
    overview: 'Science fiction-seriene fra Universal med Buster Crabbe: Flash Gordon (1936), Flash Gordon’s Trip to Mars (1938) og Flash Gordon Conquers the Universe (1940).',
    words: ['flash', 'gordon'],
    match: /flash gordon/i,
    collections: [],
    rule: 'alder',
    maxEpisodeMinutes: 35,
    note: 'Bare kapitler som ligger i de vanlige kuraterte samlingene (samme regel som filmene). Allment regnet som offentlig eiendom, men ikke helt avklart.',
  },
  {
    slug: 'the-lone-ranger',
    folder: 'The Lone Ranger (1949)',
    title: 'The Lone Ranger (TV)',
    years: [1949, 1957],
    overview: 'Westernserien med Clayton Moore som den maskerte rytteren og Jay Silverheels som Tonto.',
    words: ['lone', 'ranger'],
    match: /lone ranger/i,
    collections: TV_COLLECTIONS,
    rule: 'lisens',
    maxEpisodeMinutes: 35,
    note: 'Bare noen episoder er offentlig eiendom. Utenfor de kuraterte samlingene tas bare episoder med fri lisens hos Internet Archive med.',
  },
  {
    slug: 'dragnet',
    folder: 'Dragnet (1951)',
    title: 'Dragnet (TV)',
    years: [1951, 1959],
    overview: 'Politiserien med Jack Webb som Joe Friday i Los Angeles. «Just the facts.»',
    words: ['dragnet'],
    match: /dragnet/i,
    collections: TV_COLLECTIONS,
    rule: 'lisens',
    maxEpisodeMinutes: 35,
    note: 'Bare noen episoder er offentlig eiendom. Utenfor de kuraterte samlingene tas bare episoder med fri lisens hos Internet Archive med.',
  },
];

export interface Classic {
  title: string;
  year: number;
  /** andre titler den kan ligge under */
  aka?: string[];
  /** samlinger å lete i i tillegg til de kuraterte */
  collections?: string[];
}

/**
 * Kjente filmer i offentlig eiendom (i USA). Hver film søkes opp i Internet Archive, og lisensregelen avgjør om den
 * vises – står den ikke i en kuratert samling, hoppes den over. Metropolis (1927) er offentlig eiendom i USA fra 2023
 * fordi den er eldre enn 95 år; det avgjøres av regelen, ikke av listen.
 * Disney: bare Steamboat Willie (1928) er med. Senere Mikke Mus-filmer er ikke med.
 */
export const CLASSICS: Classic[] = [
  { title: 'Night of the Living Dead', year: 1968 },
  { title: 'Nosferatu', year: 1922 },
  { title: 'Metropolis', year: 1927 },
  { title: 'His Girl Friday', year: 1940 },
  { title: 'Charade', year: 1963 },
  { title: 'The General', year: 1926 },
  { title: 'Plan 9 from Outer Space', year: 1957 },
  { title: 'The Little Shop of Horrors', year: 1960 },
  { title: 'Detour', year: 1945 },
  { title: 'D.O.A.', year: 1949, aka: ['DOA'] },
  { title: 'Carnival of Souls', year: 1962 },
  { title: 'The Cabinet of Dr. Caligari', year: 1920, aka: ['Das Cabinet des Dr. Caligari', 'Cabinet of Dr Caligari'] },
  { title: 'The Kid', year: 1921 },
  { title: 'Sherlock Jr.', year: 1924 },
  { title: 'The Phantom of the Opera', year: 1925 },
  { title: 'A Trip to the Moon', year: 1902, aka: ['Le Voyage dans la Lune'] },
  { title: 'The Last Man on Earth', year: 1964 },
  { title: 'House on Haunted Hill', year: 1959 },
  { title: 'Meet John Doe', year: 1941 },
  { title: 'Steamboat Willie', year: 1928, collections: CARTOON_COLLECTIONS },
];

const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? [v] : []);
const inAny = (doc: { collection?: unknown }, cols: readonly string[]) =>
  asList(doc.collection).some((c) => cols.some((k) => k.toLowerCase() === c.toLowerCase()));
const firstStr = (v: unknown) => (Array.isArray(v) ? (typeof v[0] === 'string' ? v[0] : '') : typeof v === 'string' ? v : '');

/** Året: `year`/`date`, ellers et år i parentes i tittelen («Steamboat Willie (1928)»). */
export function docYear(doc: { year?: unknown; date?: unknown; title?: unknown }): number | null {
  const y = yearOf(doc);
  if (y != null) return y;
  const m = /\((1[89]\d\d|20\d\d)\)/.exec(firstStr(doc.title));
  return m ? Number(m[1]) : null;
}

/** Lengden i minutter fra Archive sitt `runtime`-felt («00:07:45», «8 min»), null = ukjent. */
function runtimeMinutes(raw: unknown): number | null {
  const s = firstStr(raw) || (typeof raw === 'number' ? String(raw) : '');
  if (!s) return null;
  const clock = /^(\d+):(\d{1,2})(?::(\d{1,2}))?/.exec(s.trim());
  if (clock) return clock[3] != null ? Number(clock[1]) * 60 + Number(clock[2]) : Number(clock[1]);
  const m = /(\d+)\s*(m|min)/i.exec(s);
  if (m) return Number(m[1]);
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n / 60 : null;
}

type ArchiveLike = { licenseurl?: unknown; year?: unknown; date?: unknown; collection?: unknown; title?: unknown; runtime?: unknown };

/** Den kuraterte serien en Archive-post hører til (tittel, år og samling må passe), eller null. */
export function curatedSeriesFor(doc: ArchiveLike): CuratedSeries | null {
  const title = firstStr(doc.title);
  if (!title || /\b(trailer|teaser|preview)\b/i.test(title)) return null;
  const year = docYear(doc);
  for (const s of CURATED_SERIES) {
    if (!s.match.test(title)) continue;
    if (year == null || year < s.years[0] || year > s.years[1]) continue;
    if (!inAny(doc, [...CURATED_ARCHIVE_COLLECTIONS, ...s.collections])) continue;
    const mins = runtimeMinutes(doc.runtime);
    if (s.maxEpisodeMinutes && mins != null && mins > s.maxEpisodeMinutes) continue;
    return s;
  }
  return null;
}

/** Den kjente klassikeren en Archive-post er (tittel og år ±1), eller null. */
export function classicFor(doc: ArchiveLike): Classic | null {
  const t = norm(firstStr(doc.title));
  if (!t) return null;
  const year = docYear(doc);
  for (const c of CLASSICS) {
    if (year == null || Math.abs(year - c.year) > 1) continue;
    const names = [c.title, ...(c.aka ?? [])].map(norm);
    if (!names.some((n) => n && (t === n || t.startsWith(`${n} `) || t.includes(` ${n} `) || t.endsWith(` ${n}`)))) continue;
    return c;
  }
  return null;
}

/**
 * Lisensen for en Internet Archive-post i Gratis filmer: archiveLicence (licence.ts) først, så de kuraterte seriene og
 * klassikerne fra de ekstra samlingene. null = vises ikke (og kan aldri lastes ned).
 */
export function freeArchiveLicence(doc: ArchiveLike): Licence | null {
  const base = archiveLicence(doc);
  if (base) return base;
  const title = firstStr(doc.title);
  if (!title || /\b(trailer|teaser|preview)\b/i.test(title)) return null;
  const series = curatedSeriesFor(doc);
  if (series) {
    if (series.rule === 'lisens') {
      const lic = licenceFromUrl(firstStr(doc.licenseurl));
      return lic && (lic.code === 'pd' || lic.code === 'cc0' || lic.code.startsWith('cc-')) ? lic : null;
    }
    // «alder»: årene i listen er offentlig eiendom; en lisensadresse brukes hvis den finnes
    return licenceFromUrl(firstStr(doc.licenseurl)) ?? { ...PUBLIC_DOMAIN };
  }
  const classic = classicFor(doc);
  if (classic?.collections?.length && inAny(doc, classic.collections)) return licenceFromUrl(firstStr(doc.licenseurl)) ?? { ...PUBLIC_DOMAIN };
  return null;
}

/** Alle samlingene Gratis filmer leter i. */
export function allArchiveCollections(): string[] {
  return [...new Set([...CURATED_ARCHIVE_COLLECTIONS, ...CURATED_SERIES.flatMap((s) => s.collections), ...CLASSICS.flatMap((c) => c.collections ?? [])])];
}

// ───────────── episoder

export interface ParsedEpisode {
  series: string;
  season: number | null;
  episode: number;
  title: string | null;
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };
function roman(s: string): number | null {
  const t = s.toLowerCase();
  if (!/^[ivxlc]+$/.test(t)) return null;
  let n = 0;
  for (let i = 0; i < t.length; i++) {
    const v = ROMAN[t[i]!]!;
    const next = ROMAN[t[i + 1] ?? ''] ?? 0;
    n += v < next ? -v : v;
  }
  return n > 0 && n < 100 ? n : null;
}

const cleanPart = (s: string) =>
  s
    .replace(/\((1[89]\d\d|20\d\d)\)/g, ' ')
    .replace(/[\s._,:;#|–—-]+$/g, '')
    .replace(/^[\s._,:;#|–—-]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

/**
 * Episode fra en tittel eller et filnavn: «Serie S01E02 Tittel», «Serie 1x02», «Serie Episode 12», «Serie - Ep. 3»,
 * «Flash Gordon Chapter 4 – The Destroying Ray», «Chapter IV». «Part»/«Reel»/«Del» er deler av en film, ikke episoder.
 */
export function parseEpisode(raw: string): ParsedEpisode | null {
  if (typeof raw !== 'string') return null;
  const s = raw
    .replace(/\.(mp4|m4v|webm|ogv|mkv|avi|mpe?g|mov)$/i, '')
    .replace(/_512kb$/i, '')
    .replace(/[_]+/g, ' ')
    .trim();
  const done = (series: string, season: number | null, episode: number, title: string) => {
    const name = cleanPart(series);
    if (!name || !Number.isFinite(episode) || episode < 1 || episode > 999) return null;
    return { series: name, season, episode, title: cleanPart(title) || null };
  };
  let m = /^(.*?)[\s.\-–—:]*\bS(\d{1,2})[\s.]*E(\d{1,3})\b(.*)$/i.exec(s);
  if (m) return done(m[1]!, Number(m[2]), Number(m[3]), m[4]!);
  m = /^(.*?)[\s.\-–—:]*\b(\d{1,2})x(\d{1,3})\b(.*)$/i.exec(s);
  if (m) return done(m[1]!, Number(m[2]), Number(m[3]), m[4]!);
  m = /^(.*?)[\s.,\-–—:(]*\b(?:episode|ep\.?|episode no\.?)\s*#?\s*(\d{1,3})\b\)?(.*)$/i.exec(s);
  if (m) return done(m[1]!, null, Number(m[2]), m[3]!);
  m = /^(.*?)[\s.,\-–—:(]*\b(?:chapter|chap\.?|kapittel)\s*#?\s*(\d{1,3}|[ivxlc]{1,6})\b\)?(.*)$/i.exec(s);
  if (m) {
    const n = /^\d+$/.test(m[2]!) ? Number(m[2]) : roman(m[2]!);
    return n ? done(m[1]!, null, n, m[3]!) : null;
  }
  return null;
}

/** Nøkkel for en serie som ikke er kuratert: «auto-» + tittelen som små ord med bindestrek. */
export function autoSeriesKey(name: string): string {
  const words = norm(name)
    .split(' ')
    .filter((w) => /^[a-z0-9æøå]+$/.test(w))
    .slice(0, 8);
  return words.length ? `auto-${words.join('-')}` : '';
}

export type ArchiveKind = { kind: 'film' } | { kind: 'episode'; seriesKey: string; seriesTitle: string; parsed: ParsedEpisode | null; curated: CuratedSeries | null };

/**
 * Film eller episode? En post som passer en kuratert serie er en episode av den. Ellers er det en episode når tittelen
 * har et episodemønster (S01E02, «Episode 3», «Chapter 5» …). Alt annet er en film.
 */
export function classifyArchiveDoc(doc: ArchiveLike): ArchiveKind {
  const title = firstStr(doc.title);
  const curated = curatedSeriesFor(doc);
  const parsed = title ? parseEpisode(title) : null;
  if (curated) return { kind: 'episode', seriesKey: curated.slug, seriesTitle: curated.title, parsed, curated };
  if (parsed) {
    const key = autoSeriesKey(parsed.series);
    if (key) return { kind: 'episode', seriesKey: key, seriesTitle: parsed.series, parsed, curated: null };
  }
  return { kind: 'film' };
}

export interface NumberedEpisode<T> {
  value: T;
  season: number;
  episode: number;
}

/**
 * Sesong- og episodenummer for en liste episoder. Har alle et nummer og ingen er like, brukes numrene. Ellers sorteres
 * de etter år, nummer og tittel og nummereres 1, 2, 3 … i sesong 1.
 */
export function numberEpisodes<T>(list: { value: T; parsed: ParsedEpisode | null; year: number | null; title: string }[]): NumberedEpisode<T>[] {
  const keyOf = (p: ParsedEpisode) => `${p.season ?? 1}:${p.episode}`;
  const allParsed = list.length > 0 && list.every((x) => x.parsed);
  if (allParsed && new Set(list.map((x) => keyOf(x.parsed!))).size === list.length) {
    return list
      .map((x) => ({ value: x.value, season: x.parsed!.season ?? 1, episode: x.parsed!.episode }))
      .sort((a, b) => a.season - b.season || a.episode - b.episode);
  }
  const sorted = [...list].sort(
    (a, b) =>
      (a.year ?? 9999) - (b.year ?? 9999) ||
      (a.parsed?.episode ?? 999) - (b.parsed?.episode ?? 999) ||
      a.title.localeCompare(b.title, 'en', { numeric: true }),
  );
  return sorted.map((x, i) => ({ value: x.value, season: 1, episode: i + 1 }));
}

/** Poeng for forslagene: nedlastinger (logaritmisk) pluss litt for gode vurderinger når det finnes nok av dem. */
export function rankScore(downloads: unknown, avgRating: unknown, numReviews: unknown): number {
  const d = Number(downloads);
  const r = Number(avgRating);
  const n = Number(numReviews);
  const base = Number.isFinite(d) && d > 0 ? Math.log10(1 + d) : 0;
  const bonus = Number.isFinite(r) && r > 0 && Number.isFinite(n) && n >= 2 ? (r - 3) * 0.4 : 0;
  return base + bonus;
}
