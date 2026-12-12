// «Anbefalt»-fanen på biblioteksidene (GET /api/recommended, docs/API.md): mange rader med plakater for én type
// (filmer eller serier), eventuelt bare for ett bibliotek. Her ligger de rene valgene (hvilke sjangre, hvilken regissør,
// hvilken årstidsrad) og builtin-motoren (SQL). Jellyfin-motoren står i engine/jellyfin/libraryRows.ts.
import { markHomeStale } from './homeCache.js';
import { all, get, json } from './db.js';
import type { ItemRow } from './metadata/matcher.js';
import { summary } from './items.js';

export const ROW_LIMIT = 20;

export interface RecRow {
  key: string;
  title: string;
  /** Lenke til Bibliotek-fanen med samme sortering/filter (spørrestreng, f.eks. «?tab=library&sort=added»). */
  seeAll?: string;
  items: any[];
}

export type RecType = 'movie' | 'show';

// ───────────── Rene valg (testet i test/library-rows.test.ts)

/**
 * Sjangrene brukeren ser mest (vektet etter hvor nylig), ellers bibliotekets største. Bare sjangre med minst `min` titler.
 * `watched` er nyeste først.
 */
export function pickGenres(watched: { genres: string[] }[], library: { name: string; count: number }[], n = 2, min = 4): string[] {
  const size = new Map(library.map((g) => [g.name, g.count]));
  const score = new Map<string, number>();
  watched.slice(0, 40).forEach((w, i) => {
    for (const g of w.genres) score.set(g, (score.get(g) ?? 0) + (40 - i));
  });
  const fromHistory = [...score.entries()]
    .filter(([g]) => (size.get(g) ?? 0) >= min)
    .sort((a, b) => b[1] - a[1] || (size.get(b[0]) ?? 0) - (size.get(a[0]) ?? 0))
    .map(([g]) => g);
  const fallback = [...library].filter((g) => g.count >= min).sort((a, b) => b.count - a.count).map((g) => g.name);
  return [...new Set([...fromHistory, ...fallback])].slice(0, n);
}

export interface PersonCount {
  id: string;
  name: string;
  count: number;
}

/**
 * Regissøren til raden «Topp filmer av …»: den brukeren har sett flest titler av (og som har minst `min` titler i
 * biblioteket), ellers den med flest titler i biblioteket. Null når ingen har nok titler.
 */
export function pickPerson(watched: PersonCount[], library: PersonCount[], min = 3): { id: string; name: string } | null {
  const inLib = new Map(library.map((p) => [p.id, p.count]));
  const seen = [...watched].filter((p) => (inLib.get(p.id) ?? 0) >= min).sort((a, b) => b.count - a.count || (inLib.get(b.id) ?? 0) - (inLib.get(a.id) ?? 0));
  if (seen[0]) return { id: seen[0].id, name: seen[0].name };
  const top = [...library].filter((p) => p.count >= min).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0];
  return top ? { id: top.id, name: top.name } : null;
}

export interface Theme {
  key: string;
  title: string;
  /** Ord i tittel/beskrivelse (hele ord). */
  words: RegExp;
  /** Sjangre/stikkord (delstreng). */
  tags: RegExp;
  min: number;
}

const THEMES: { key: string; title: string; from: [number, number]; to: [number, number]; words: RegExp; tags: RegExp }[] = [
  {
    key: 'juletid',
    title: 'Juletid',
    from: [11, 20],
    to: [1, 6],
    words: /\b(christmas|xmas|santa|jul|jule\p{L}*|\p{L}*julen?|nisse\p{L}*|grinch|rudolph|reindeer|scrooge|nutcracker|noel)\b/iu,
    tags: /christmas|holiday|jul|xmas/i,
  },
  {
    key: 'halloween',
    title: 'Grøss til halloween',
    from: [10, 15],
    to: [11, 1],
    words: /\b(halloween|pumpkin|trick or treat|gresskar)\b/iu,
    tags: /halloween/i,
  },
];

/** Årstidsraden som passer datoen (måned 1–12), eller null. */
export function seasonalTheme(date: Date): Theme | null {
  const md = (date.getMonth() + 1) * 100 + date.getDate();
  for (const t of THEMES) {
    const from = t.from[0] * 100 + t.from[1];
    const to = t.to[0] * 100 + t.to[1];
    const inside = from <= to ? md >= from && md <= to : md >= from || md <= to;
    if (inside) return { key: t.key, title: t.title, words: t.words, tags: t.tags, min: 4 };
  }
  return null;
}

export function matchesTheme(theme: Theme, item: { title?: string | null; overview?: string | null; genres?: string[]; tags?: string[] }): boolean {
  if ([...(item.genres ?? []), ...(item.tags ?? [])].some((g) => theme.tags.test(g))) return true;
  return theme.words.test(`${item.title ?? ''} ${item.overview ?? ''}`);
}

/** Første forekomst per id, i rekkefølge. */
export function uniqueBy<T>(list: T[], key: (t: T) => string | null | undefined): T[] {
  const seen = new Set<string>();
  return list.filter((x) => {
    const k = key(x);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Tar bort tomme rader, kapper til ROW_LIMIT. */
export function finishRows(rows: (RecRow | null)[]): RecRow[] {
  return rows.filter((r): r is RecRow => !!r && r.items.length > 0).map((r) => ({ ...r, items: r.items.slice(0, ROW_LIMIT) }));
}

export const typeWord = (type: RecType) => (type === 'movie' ? 'filmer' : 'serier');

// ───────────── Utvidet oppsett (`layout=extended`): radene Apple-appene viser på iPad og iPhone

/**
 * `standard`: radene web, Mac og Android TV viser (uendret). `extended`: flere rader i en annen rekkefølge – «Begynn å
 * se», «Gjenoppdag», «Mer i <sjanger>», «Topprangerte …» og (serier) «Nylig sette episoder».
 */
export type RowLayout = 'standard' | 'extended';

export const rowLayout = (v: unknown): RowLayout => (v === 'extended' ? 'extended' : 'standard');

/** Så mange sjangerrader hvert oppsett har. */
export const genreRowCount = (layout: RowLayout) => (layout === 'extended' ? 3 : 2);

/** Så lenge siden noe må være sett for å havne i «Gjenoppdag». */
export const REDISCOVER_DAYS = 30;

export interface RediscoverCandidate {
  id: string;
  /** Sist spilt (ISO), null når ukjent. */
  lastPlayed: string | null;
  /** Påbegynt men ikke ferdig (serie med usette episoder, film med posisjon). */
  partial: boolean;
  rating: number | null;
}

/**
 * «Gjenoppdag»: titler du så for lenge siden (minst `days` dager). Påbegynte og glemte først, deretter de best
 * vurderte, og til slutt de som er lengst siden.
 */
export function pickRediscover(list: RediscoverCandidate[], now: Date, days = REDISCOVER_DAYS): string[] {
  const limit = now.getTime() - days * 86_400_000;
  return uniqueBy(list, (c) => c.id)
    .filter((c) => c.lastPlayed && Date.parse(c.lastPlayed) <= limit)
    .sort(
      (a, b) =>
        Number(b.partial) - Number(a.partial) ||
        (b.rating ?? 0) - (a.rating ?? 0) ||
        Date.parse(a.lastPlayed!) - Date.parse(b.lastPlayed!),
    )
    .map((c) => c.id);
}

// ───────────── «Nylig utgitte episoder» og «Nylig utgitte filmer» på Hjem (GET /api/home)

/** Så mange dager tilbake Hjem-radene «Nylig utgitte …» ser. */
export const RELEASED_DAYS = 60;

/**
 * Tidsvinduet for «Nylig utgitte …»: fra `days` dager tilbake til slutten av i dag (UTC). `minDay`/`maxDay` er
 * ÅÅÅÅ-MM-DD for SQL, `min`/`max` er ISO-tider for Jellyfin (`minPremiereDate`/`maxPremiereDate`).
 */
export function releasedWindow(now: Date, days = RELEASED_DAYS) {
  const maxDay = now.toISOString().slice(0, 10);
  const minDay = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  return { minDay, maxDay, min: `${minDay}T00:00:00.000Z`, max: `${maxDay}T23:59:59.999Z` };
}

/**
 * Det som er utgitt i vinduet, nyeste først: bare titler med dato, ingen kommende (dato etter i dag), kappet til
 * `limit`. Sette og usette tas med (klientene viser ✓ for sett). Episoder fra samme serie vises hver for seg.
 * Lik dato beholder rekkefølgen motoren ga.
 */
export function pickReleased<T extends { id: string; premiereDate?: string | null }>(list: T[], now: Date, days = RELEASED_DAYS, limit = ROW_LIMIT): T[] {
  const { minDay, maxDay } = releasedWindow(now, days);
  return uniqueBy(list, (x) => x.id)
    .map((x, i) => ({ x, i, day: (x.premiereDate ?? '').slice(0, 10) }))
    .filter((v) => v.day.length === 10 && v.day >= minDay && v.day <= maxDay)
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.i - b.i))
    .slice(0, limit)
    .map((v) => v.x);
}

/** Det som trengs for å sette sammen radene. Motorene fyller inn listene (allerede gjort om til ItemSummary). */
export interface RowParts {
  libName: string;
  continue: any[];
  /** Serier: nyeste utgitte episode per serie. */
  episodes?: any[];
  released: any[];
  added: any[];
  genres: { name: string; items: any[] }[];
  director?: { id: string; name: string; items: any[] } | null;
  unwatched: any[];
  theme?: { key: string; title: string; items: any[] } | null;
  watched: any[];
  // bare `extended`
  start?: any[];
  rediscover?: any[];
  topRated?: any[];
  watchedEpisodes?: any[];
}

const genreSeeAll = (g: string) => `?tab=library&sort=rating&order=desc&genre=${encodeURIComponent(g)}`;

/** Radene i riktig rekkefølge med titler og «Se alle»-lenker; tomme rader tas bort. */
export function assembleRows(type: RecType, layout: RowLayout, p: RowParts): RecRow[] {
  const word = typeWord(type);
  const themeRow = p.theme ? { key: p.theme.key, title: p.theme.title, items: p.theme.items } : null;
  const directorRow = p.director ? { key: `director-${p.director.id}`, title: `Topp ${word} av ${p.director.name}`, items: p.director.items } : null;
  const added: RecRow = { key: 'added', title: `Nylig lagt til i ${p.libName}`, seeAll: '?tab=library&sort=added&order=desc', items: p.added };
  if (layout === 'standard') {
    return finishRows([
      { key: 'continue', title: 'Fortsett å se', items: p.continue },
      type === 'show' ? { key: 'episodes', title: 'Nye episoder', items: p.episodes ?? [] } : null,
      { key: 'released', title: `Nylig utgitte ${word}`, seeAll: '?tab=library&sort=premiere&order=desc', items: p.released },
      added,
      ...p.genres.map((g) => ({ key: `genre-${g.name}`, title: `Topp ${word} i ${g.name.toLowerCase()}`, seeAll: genreSeeAll(g.name), items: g.items })),
      directorRow,
      { key: 'unwatched', title: `Topp usette ${word}`, seeAll: '?tab=library&sort=rating&order=desc&unplayed=1', items: p.unwatched },
      themeRow,
      { key: 'watched', title: 'Nylig sett', seeAll: '?tab=library&sort=played&order=desc', items: p.watched },
    ]);
  }
  return finishRows([
    { key: 'continue', title: 'Fortsett å se', items: p.continue },
    type === 'show'
      ? { key: 'episodes', title: 'Nylig utgitte episoder', items: p.episodes ?? [] }
      : { key: 'released', title: 'Nylig utgitte filmer', seeAll: '?tab=library&sort=premiere&order=desc', items: p.released },
    added,
    type === 'show' ? { key: 'start', title: 'Begynn å se', seeAll: '?tab=library&sort=added&order=desc&unplayed=1', items: p.start ?? [] } : null,
    { key: 'rediscover', title: 'Gjenoppdag', items: p.rediscover ?? [] },
    ...p.genres.map((g) => ({ key: `genre-${g.name}`, title: `Mer i ${g.name}`, seeAll: genreSeeAll(g.name), items: g.items })),
    directorRow,
    themeRow,
    { key: 'top-rated', title: `Topprangerte ${word}`, seeAll: '?tab=library&sort=rating&order=desc', items: p.topRated ?? [] },
    type === 'show'
      ? { key: 'watched-episodes', title: 'Nylig sette episoder', items: p.watchedEpisodes ?? [] }
      : { key: 'watched', title: 'Nylig sett', seeAll: '?tab=library&sort=played&order=desc', items: p.watched },
  ]);
}

// ───────────── Kategorier: en dempet farge per sjanger (GET /api/genres `color`)

/**
 * Fargene på sjangerflisene. Dempede toner (metning 0,25–0,5, lyshet 0,2–0,38) som er lette å lese hvit tekst på.
 * Kjente sjangre (engelske og norske navn) har fast farge; andre får en fra paletten etter navnet.
 */
const GENRE_COLORS: Record<string, string> = {
  action: '#386270',
  adventure: '#723E6C',
  animation: '#446835',
  anime: '#7D5D2E',
  biography: '#403D1B',
  children: '#7A5147',
  comedy: '#472A44',
  crime: '#31405D',
  documentary: '#764530',
  drama: '#705F42',
  family: '#75463E',
  fantasy: '#795629',
  food: '#51572C',
  'game show': '#494F23',
  history: '#393A6C',
  'home and garden': '#4D4B2A',
  horror: '#652D21',
  kids: '#77426F',
  'martial arts': '#2C4A38',
  'mini-series': '#752D36',
  mystery: '#2B4938',
  news: '#4A5229',
  reality: '#2E3324',
  romance: '#53243D',
  'science fiction': '#2F4A66',
  'sci-fi & fantasy': '#3B3F6E',
  thriller: '#5A2F2A',
  war: '#4F4A36',
  western: '#6E4A2C',
  music: '#5B3A66',
  musical: '#5B3A66',
  sport: '#2F5A4A',
  'tv movie': '#4A4560',
  suspense: '#4D3045',
};

const GENRE_ALIASES: Record<string, string> = {
  eventyr: 'adventure',
  animasjon: 'animation',
  biografi: 'biography',
  barn: 'children',
  komedie: 'comedy',
  krim: 'crime',
  dokumentar: 'documentary',
  familie: 'family',
  mat: 'food',
  historie: 'history',
  historisk: 'history',
  skrekk: 'horror',
  grøsser: 'horror',
  mysterium: 'mystery',
  nyheter: 'news',
  romantikk: 'romance',
  'science-fiction': 'science fiction',
  'sci-fi': 'science fiction',
  krig: 'war',
  musikk: 'music',
  musikal: 'musical',
  spenning: 'suspense',
};

const GENRE_PALETTE = Object.values(GENRE_COLORS).filter((c, i, a) => a.indexOf(c) === i);

export function genreColor(name: string): string {
  const key = name.trim().toLowerCase();
  const known = GENRE_COLORS[GENRE_ALIASES[key] ?? key];
  if (known) return known;
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return GENRE_PALETTE[h % GENRE_PALETTE.length]!;
}

// ───────────── Hurtigbuffer (per bruker): fersk i 90 s, deretter vist med en gang mens den lages på nytt i bakgrunnen

export interface RowsResult { rows: RecRow[]; partial?: boolean }
/** `fast`: forgrunnen – trege spørringer kan droppes (partial) så siden vises raskt; bakgrunnen venter på alt. */
type MakeRows = (fast: boolean) => Promise<RowsResult> | RowsResult;

// Endringer (sett, favoritt, skanning) lager radene på nytt med en gang (refreshRowsFor), så de kan være ferske lenge.
// Eldre rader vises fortsatt straks mens nye lages i bakgrunnen – brukeren venter bare første gang.
const FRESH_MS = 3 * 60_000;
const KEEP_MS = 6 * 3600_000;
const cache = new Map<string, { at: number; value?: RowsResult; running?: Promise<RowsResult>; make: MakeRows }>();

function refresh(key: string, fast: boolean): Promise<RowsResult> {
  const e = cache.get(key)!;
  if (e.running) return e.running;
  const p = Promise.resolve()
    .then(() => e.make(fast))
    .then((v) => {
      const cur = cache.get(key);
      if (cur === e) {
        // Et delvis svar (fast) vises, men regnes som gammelt – neste visning lager hele på nytt
        e.value = v;
        e.at = v.partial ? 0 : Date.now();
      }
      return v;
    })
    .finally(() => {
      if (e.running === p) e.running = undefined;
    });
  e.running = p;
  return p;
}

/**
 * Radene for en bruker/type/bibliotek. Første gang ventes det (raske spørringer, trege droppes etter en frist og
 * lages ferdig i bakgrunnen). Etterpå svarer serveren straks fra bufferen og oppdaterer den i bakgrunnen når den
 * er eldre enn 90 s – som Plex: siden vises med en gang, nye ting kommer ved neste visning.
 */
export async function cached(key: string, make: MakeRows): Promise<{ rows: RecRow[] }> {
  let e = cache.get(key);
  if (e && e.value && Date.now() - e.at > KEEP_MS && e.at !== 0) e = undefined;
  if (!e) {
    if (cache.size > 500) cache.clear();
    e = { at: 0, make };
    cache.set(key, e);
  }
  e.make = make;
  if (e.value) {
    if (Date.now() - e.at > FRESH_MS && !e.running) void refresh(key, false).catch(() => undefined);
    return { rows: e.value.rows };
  }
  try {
    const v = await (e.running ?? refresh(key, true));
    // Delvis: lag hele i bakgrunnen så neste visning har alle radene
    if (v.partial) void Promise.resolve().then(() => refresh(key, false)).catch(() => undefined);
    return { rows: v.rows };
  } catch (err) {
    if (!cache.get(key)?.value) cache.delete(key);
    throw err;
  }
}

/** Oppvarming (etter Hjem): venter til radene er ferske, men lager dem bare når de mangler eller er gamle. */
export async function warmRows(key: string, make: MakeRows): Promise<{ rows: RecRow[] }> {
  const e = cache.get(key);
  const rows = () => ({ rows: cache.get(key)?.value?.rows ?? [] });
  if (e?.value && e.at !== 0 && Date.now() - e.at <= FRESH_MS) return rows();
  if (e?.running) {
    await e.running.catch(() => undefined);
    return rows();
  }
  if (e?.value) {
    e.make = make;
    await refresh(key, false).catch(() => undefined);
    return rows();
  }
  return cached(key, make);
}

/** Noe er sett/spilt/endret for brukeren: radene lages på nytt i bakgrunnen nå, så «Fortsett å se» er riktig ved neste visning. */
export function refreshRowsFor(prefix: string): Promise<void> {
  // Hjem bufres for seg (homeCache.ts): «j:» gjelder alle brukere, «j:<bruker>:» én
  const who = /^j:([^:]+):/.exec(prefix)?.[1];
  markHomeStale(prefix === 'j:' || !prefix ? null : who ?? null);
  const keys: string[] = [];
  for (const [key, e] of cache) {
    if (!key.startsWith(prefix) || !e.value) continue;
    // Gammel med en gang: den som åpner siden før sin tur i køen, får sin egen ombygging (refresh slår sammen like)
    e.at = 0;
    keys.push(key);
  }
  // Etter en skanning gjelder det alle brukerne: tre om gangen, så Jellyfin ikke får hundrevis av spørringer samtidig
  const queue = [...keys];
  const worker = async () => {
    for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
      const e = cache.get(key);
      if (!e) continue;
      // Går en allerede (med gamle data), lages en ny etter den
      await (e.running ?? Promise.resolve()).catch(() => undefined);
      if (cache.get(key) === e) await refresh(key, false).catch(() => undefined);
    }
  };
  const running = Array.from({ length: Math.min(3, keys.length) }, worker);
  // Ferdig når alle radene er laget på nytt (brukes av skanningen før klientene får beskjed)
  return Promise.all(running).then(() => undefined);
}

/** Bare for testene. */
export function clearRowsCache() {
  cache.clear();
}

// ───────────── Builtin-motoren (SQL)

export function builtinRows(userId: string, type: RecType, libraryId: string | undefined, now = new Date(), layout: RowLayout = 'standard') {
  const lib = libraryId ? get<{ name: string }>('SELECT name FROM libraries WHERE id = ?', libraryId) : undefined;
  const libName = lib?.name ?? (type === 'movie' ? 'Filmer' : 'Serier');
  const libWhere = libraryId ? 'AND i.library_id = ?' : '';
  const libArgs = libraryId ? [libraryId] : [];
  const extended = layout === 'extended';
  const sum = (rows: ItemRow[]) => rows.map((r) => summary(r, userId));
  const top = (extra: string, order: string, ...args: any[]) =>
    all<ItemRow>(
      `SELECT i.* FROM items i LEFT JOIN user_data ud ON ud.item_id = i.id AND ud.user_id = ?
       WHERE i.type = ? ${libWhere} ${extra} ORDER BY ${order} LIMIT ${ROW_LIMIT * 2}`,
      userId, type, ...libArgs, ...args,
    );
  const today = now.toISOString().slice(0, 10);
  // sette (eller godt påbegynte) episoder teller for serien sin
  const watchedRows = all<ItemRow & { last_watched: string | null }>(
    `SELECT i.*, t.last AS last_watched FROM (
       SELECT CASE WHEN e.type = 'episode' THEN e.show_id ELSE e.id END AS top_id, MAX(ud.last_played_at) AS last
       FROM user_data ud JOIN items e ON e.id = ud.item_id
       WHERE ud.user_id = ? AND (ud.played = 1 OR ud.position > 300)
       GROUP BY top_id
     ) t JOIN items i ON i.id = t.top_id WHERE i.type = ? ${libWhere} ORDER BY t.last DESC LIMIT ${extended ? 200 : 60}`,
    userId, type, ...libArgs,
  );
  const watchedTop = watchedRows.slice(0, 60);

  // 1 Fortsett å se
  let cont: any[];
  if (type === 'movie') {
    cont = sum(top('AND ud.position > 0 AND COALESCE(ud.played, 0) = 0', "COALESCE(ud.last_played_at, '') DESC"));
  } else {
    const eps = all<ItemRow>(
      `SELECT e.* FROM items e JOIN user_data ud ON ud.item_id = e.id AND ud.user_id = ? JOIN items i ON i.id = e.show_id
       WHERE e.type = 'episode' AND ud.position > 0 AND ud.played = 0 ${libWhere} ORDER BY ud.last_played_at DESC LIMIT 40`,
      userId, ...libArgs,
    );
    cont = uniqueBy(sum(eps), (s) => s.showId);
  }

  // 4 sjangre
  const genreCounts = all<{ name: string; count: number }>(
    `SELECT g.value AS name, COUNT(*) AS count FROM items i, json_each(i.genres) g WHERE i.type = ? ${libWhere} GROUP BY g.value`,
    type, ...libArgs,
  );
  const genres = pickGenres(watchedTop.map((r) => ({ genres: json<string[]>(r.genres, []) })), genreCounts, genreRowCount(layout));

  // 5 regissør (bare filmer)
  let director: { id: string; name: string } | null = null;
  if (type === 'movie') {
    const counts = (watchedOnly: boolean) =>
      all<PersonCount>(
        `SELECT p.id, p.name, COUNT(DISTINCT i.id) AS count FROM credits c JOIN people p ON p.id = c.person_id JOIN items i ON i.id = c.item_id
         ${watchedOnly ? 'JOIN user_data ud ON ud.item_id = i.id AND ud.user_id = ? AND (ud.played = 1 OR ud.position > 300)' : ''}
         WHERE c.kind = 'crew' AND c.role = 'Regi' AND i.type = 'movie' ${libWhere} GROUP BY p.id ORDER BY count DESC LIMIT 50`,
        ...(watchedOnly ? [userId] : []), ...libArgs,
      );
    director = pickPerson(counts(true), counts(false));
  }

  // 7 årstid
  const theme = seasonalTheme(now);
  let themed: ItemRow[] = [];
  if (theme) {
    themed = all<ItemRow>(`SELECT i.* FROM items i WHERE i.type = ? ${libWhere} ORDER BY COALESCE(i.rating, 0) DESC`, type, ...libArgs).filter((r) =>
      matchesTheme(theme, { title: r.title, overview: r.overview, genres: json<string[]>(r.genres, []) }),
    );
  }

  const parts: RowParts = {
    libName,
    continue: cont,
    episodes:
      type === 'show'
        ? uniqueBy(
            sum(
              all<ItemRow>(
                `SELECT e.* FROM items e JOIN items i ON i.id = e.show_id WHERE e.type = 'episode' AND e.premiere_date IS NOT NULL AND e.premiere_date <= ? ${libWhere}
                 ORDER BY e.premiere_date DESC LIMIT 80`,
                today, ...libArgs,
              ),
            ),
            (s) => s.showId,
          )
        : [],
    released: sum(top('AND i.premiere_date IS NOT NULL AND i.premiere_date <= ?', 'i.premiere_date DESC', today)),
    added: sum(top('', 'i.added_at DESC')),
    genres: genres.map((g) => ({
      name: g,
      items: sum(top('AND EXISTS (SELECT 1 FROM json_each(i.genres) g WHERE g.value = ?)', 'COALESCE(i.rating, 0) DESC', g)),
    })),
    director: director
      ? {
          ...director,
          items: sum(top("AND EXISTS (SELECT 1 FROM credits c WHERE c.item_id = i.id AND c.person_id = ? AND c.kind = 'crew' AND c.role = 'Regi')", 'COALESCE(i.rating, 0) DESC', director.id)),
        }
      : null,
    unwatched: extended
      ? []
      : sum(
          top(
            type === 'movie'
              ? 'AND COALESCE(ud.played, 0) = 0 AND COALESCE(ud.position, 0) = 0 AND i.rating > 0'
              : 'AND i.rating > 0 AND NOT EXISTS (SELECT 1 FROM items e JOIN user_data u2 ON u2.item_id = e.id AND u2.user_id = ? WHERE e.show_id = i.id AND (u2.played = 1 OR u2.position > 0))',
            'i.rating DESC',
            ...(type === 'show' ? [userId] : []),
          ),
        ),
    theme: theme && themed.length >= theme.min ? { key: theme.key, title: theme.title, items: sum(themed.slice(0, ROW_LIMIT)) } : null,
    watched: sum(watchedTop.slice(0, ROW_LIMIT)),
  };

  if (extended) {
    if (type === 'show') {
      // Begynn å se: serier uten noe sett eller påbegynt, nyeste først
      parts.start = sum(
        top(
          'AND NOT EXISTS (SELECT 1 FROM items e JOIN user_data u2 ON u2.item_id = e.id AND u2.user_id = ? WHERE e.show_id = i.id AND (u2.played = 1 OR u2.position > 0))',
          'i.added_at DESC',
          userId,
        ),
      );
      parts.watchedEpisodes = uniqueBy(
        sum(
          all<ItemRow>(
            `SELECT e.* FROM items e JOIN user_data ud ON ud.item_id = e.id AND ud.user_id = ? JOIN items i ON i.id = e.show_id
             WHERE e.type = 'episode' AND ud.played = 1 ${libWhere} ORDER BY ud.last_played_at DESC LIMIT 80`,
            userId, ...libArgs,
          ),
        ),
        (s) => s.showId,
      );
    }
    const byId = new Map(watchedRows.map((r) => [r.id, r]));
    const rediscover = pickRediscover(
      watchedRows.map((r) => {
        const s = summary(r, userId);
        const partial = type === 'show' ? (s.unplayedCount ?? 0) > 0 && !s.userData.played : s.userData.position > 0 && !s.userData.played;
        return { id: r.id, lastPlayed: r.last_watched, partial, rating: r.rating ?? null };
      }),
      now,
    );
    parts.rediscover = sum(rediscover.slice(0, ROW_LIMIT).map((id) => byId.get(id)!));
    parts.topRated = sum(top('AND i.rating > 0', 'i.rating DESC'));
  }
  return { rows: assembleRows(type, layout, parts) };
}
