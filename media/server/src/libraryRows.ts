// «Anbefalt»-fanen på biblioteksidene (GET /api/recommended, docs/API.md): mange rader med plakater for én type
// (filmer eller serier), eventuelt bare for ett bibliotek. Her ligger de rene valgene (hvilke sjangre, hvilken regissør,
// hvilken årstidsrad) og builtin-motoren (SQL). Jellyfin-motoren står i engine/jellyfin/libraryRows.ts.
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

// ───────────── Hurtigbuffer (per bruker, 90 s)

const cache = new Map<string, { at: number; p: Promise<{ rows: RecRow[] }> }>();
export function cached(key: string, make: () => Promise<{ rows: RecRow[] }>) {
  const c = cache.get(key);
  if (c && Date.now() - c.at < 90_000) return c.p;
  const p = make();
  cache.set(key, { at: Date.now(), p });
  p.catch(() => cache.delete(key));
  if (cache.size > 500) cache.clear();
  return p;
}

// ───────────── Builtin-motoren (SQL)

export function builtinRows(userId: string, type: RecType, libraryId: string | undefined, now = new Date()) {
  const lib = libraryId ? get<{ name: string }>('SELECT name FROM libraries WHERE id = ?', libraryId) : undefined;
  const libName = lib?.name ?? (type === 'movie' ? 'Filmer' : 'Serier');
  const libWhere = libraryId ? 'AND i.library_id = ?' : '';
  const libArgs = libraryId ? [libraryId] : [];
  const word = typeWord(type);
  const sum = (rows: ItemRow[]) => rows.map((r) => summary(r, userId));
  const top = (extra: string, order: string, ...args: any[]) =>
    all<ItemRow>(
      `SELECT i.* FROM items i LEFT JOIN user_data ud ON ud.item_id = i.id AND ud.user_id = ?
       WHERE i.type = ? ${libWhere} ${extra} ORDER BY ${order} LIMIT ${ROW_LIMIT * 2}`,
      userId, type, ...libArgs, ...args,
    );
  const today = now.toISOString().slice(0, 10);
  // sette (eller godt påbegynte) episoder teller for serien sin
  const watchedTop = all<ItemRow>(
    `SELECT i.* FROM (
       SELECT CASE WHEN e.type = 'episode' THEN e.show_id ELSE e.id END AS top_id, MAX(ud.last_played_at) AS last
       FROM user_data ud JOIN items e ON e.id = ud.item_id
       WHERE ud.user_id = ? AND (ud.played = 1 OR ud.position > 300)
       GROUP BY top_id
     ) t JOIN items i ON i.id = t.top_id WHERE i.type = ? ${libWhere} ORDER BY t.last DESC LIMIT 60`,
    userId, type, ...libArgs,
  );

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
  const genres = pickGenres(watchedTop.map((r) => ({ genres: json<string[]>(r.genres, []) })), genreCounts);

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

  const rows: (RecRow | null)[] = [
    { key: 'continue', title: 'Fortsett å se', items: cont },
    type === 'show'
      ? {
          key: 'episodes',
          title: 'Nye episoder',
          items: uniqueBy(
            sum(
              all<ItemRow>(
                `SELECT e.* FROM items e JOIN items i ON i.id = e.show_id WHERE e.type = 'episode' AND e.premiere_date IS NOT NULL AND e.premiere_date <= ? ${libWhere}
                 ORDER BY e.premiere_date DESC LIMIT 80`,
                today, ...libArgs,
              ),
            ),
            (s) => s.showId,
          ),
        }
      : null,
    {
      key: 'released',
      title: `Nylig utgitte ${word}`,
      seeAll: '?tab=library&sort=premiere&order=desc',
      items: sum(top('AND i.premiere_date IS NOT NULL AND i.premiere_date <= ?', 'i.premiere_date DESC', today)),
    },
    { key: 'added', title: `Nylig lagt til i ${libName}`, seeAll: '?tab=library&sort=added&order=desc', items: sum(top('', 'i.added_at DESC')) },
    ...genres.map((g) => ({
      key: `genre-${g}`,
      title: `Topp ${word} i ${g.toLowerCase()}`,
      seeAll: `?tab=library&sort=rating&order=desc&genre=${encodeURIComponent(g)}`,
      items: sum(top('AND EXISTS (SELECT 1 FROM json_each(i.genres) g WHERE g.value = ?)', 'COALESCE(i.rating, 0) DESC', g)),
    })),
    director
      ? {
          key: `director-${director.id}`,
          title: `Topp ${word} av ${director.name}`,
          items: sum(top("AND EXISTS (SELECT 1 FROM credits c WHERE c.item_id = i.id AND c.person_id = ? AND c.kind = 'crew' AND c.role = 'Regi')", 'COALESCE(i.rating, 0) DESC', director.id)),
        }
      : null,
    {
      key: 'unwatched',
      title: `Topp usette ${word}`,
      seeAll: '?tab=library&sort=rating&order=desc&unplayed=1',
      items: sum(
        top(
          type === 'movie'
            ? 'AND COALESCE(ud.played, 0) = 0 AND COALESCE(ud.position, 0) = 0 AND i.rating > 0'
            : 'AND i.rating > 0 AND NOT EXISTS (SELECT 1 FROM items e JOIN user_data u2 ON u2.item_id = e.id AND u2.user_id = ? WHERE e.show_id = i.id AND (u2.played = 1 OR u2.position > 0))',
          'i.rating DESC',
          ...(type === 'show' ? [userId] : []),
        ),
      ),
    },
    theme && themed.length >= theme.min ? { key: theme.key, title: theme.title, items: sum(themed.slice(0, ROW_LIMIT)) } : null,
    { key: 'watched', title: 'Nylig sett', seeAll: '?tab=library&sort=played&order=desc', items: sum(watchedTop.slice(0, ROW_LIMIT)) },
  ];
  return { rows: finishRows(rows) };
}
