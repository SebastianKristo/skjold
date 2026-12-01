// «Anbefalt»-radene (GET /api/recommended) fra Jellyfin. Valgene (sjangre, regissør, årstid) står i ../../libraryRows.ts.
import { finishRows, matchesTheme, pickGenres, pickPerson, seasonalTheme, typeWord, uniqueBy, ROW_LIMIT, type PersonCount, type RecRow, type RecType } from '../../libraryRows.js';
import { jf, type Query } from './client.js';
import { jfUser } from './users.js';
import { IMAGE_TYPES, queryItems, virtualFolders, type ItemsResult } from './items.js';
import { LIST_FIELDS, summary, type Dto } from './map.js';

const EMPTY: ItemsResult = { Items: [], TotalRecordCount: 0 };
/** Forgrunnen venter ikke lenger enn dette på én spørring; resten lages ferdig i bakgrunnen (libraryRows.ts `cached`). */
export const FAST_DEADLINE_MS = 2500;
const SLOW_LOG_MS = 1500;

export interface RowsTiming { name: string; ms: number; dropped?: boolean }

export async function jellyfinRows(
  userId: string, type: RecType, libraryId: string | undefined, now = new Date(),
  opts: { fast?: boolean; deadlineMs?: number; onTimings?: (t: RowsTiming[], totalMs: number) => void } = {},
) {
  const t0 = Date.now();
  const timings: RowsTiming[] = [];
  let partial = false;
  const deadline = opts.fast ? t0 + (opts.deadlineMs ?? FAST_DEADLINE_MS) : Infinity;
  /** Måler hver spørring; i forgrunnen gir en spørring som ikke er ferdig innen fristen `fallback` (raden droppes). */
  const timed = <T,>(name: string, p: Promise<T>, fallback: T): Promise<T> => {
    const start = Date.now();
    const done = p.then((v) => {
      timings.push({ name, ms: Date.now() - start });
      return v;
    });
    if (deadline === Infinity) return done;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<T>((resolve) => {
      timer = setTimeout(() => {
        partial = true;
        timings.push({ name, ms: Date.now() - start, dropped: true });
        resolve(fallback);
      }, Math.max(0, deadline - Date.now()));
      timer.unref?.();
    });
    return Promise.race([done.finally(() => clearTimeout(timer)), late]);
  };
  const kind = type === 'movie' ? 'Movie' : 'Series';
  const word = typeWord(type);
  const u = await jfUser(userId);
  // enableTotalRecordCount=false: Jellyfin slipper en ekstra telling av hele biblioteket for hver rad
  const items = (q: Query) => queryItems(userId, { includeItemTypes: kind, parentId: libraryId, limit: ROW_LIMIT, enableTotalRecordCount: false, ...q }).catch(() => EMPTY);
  const raw = (path: string, q: Query) =>
    jf<ItemsResult>('GET', path, { query: { userId: u, fields: LIST_FIELDS, enableImageTypes: IMAGE_TYPES, imageTypeLimit: 1, parentId: libraryId, enableTotalRecordCount: false, ...q } }).catch(() => EMPTY);
  const libName =
    (libraryId ? (await virtualFolders().catch(() => [] as Dto[])).find((v: Dto) => v.ItemId === libraryId)?.Name : null) ?? (type === 'movie' ? 'Filmer' : 'Serier');
  const today = now.toISOString();

  // Sett nylig: filmer direkte, serier via episodene
  const watchedP: Promise<Dto[]> =
    type === 'movie'
      ? items({ isPlayed: true, sortBy: 'DatePlayed', sortOrder: 'Descending', limit: 60 }).then((r) => r.Items)
      : queryItems(userId, { includeItemTypes: 'Episode', parentId: libraryId, isPlayed: true, sortBy: 'DatePlayed', sortOrder: 'Descending', limit: 200, fields: 'SeriesId', enableImageTypes: '', enableTotalRecordCount: false })
          .then(async (r) => {
            const ids = uniqueBy(r.Items, (e) => e.SeriesId).map((e) => e.SeriesId as string).slice(0, 60);
            if (!ids.length) return [];
            const s = await queryItems(userId, { ids, fields: [...LIST_FIELDS], enableTotalRecordCount: false });
            const by = new Map(s.Items.map((d) => [d.Id, d]));
            return ids.map((id) => by.get(id)).filter(Boolean) as Dto[];
          })
          .catch(() => []);

  const theme = seasonalTheme(now);
  // «Neste» bare for serier sett det siste året (som Jellyfin Web) – uten grense går Jellyfin gjennom alle serier brukeren har startet
  const nextUpCutoff = new Date(now.getTime() - 365 * 86_400_000).toISOString();
  const [cont, nextUp, episodes, released, added, unwatched, watched, all] = await Promise.all([
    timed('fortsett', type === 'movie'
      ? items({ filters: 'IsResumable', sortBy: 'DatePlayed', sortOrder: 'Descending' })
      : raw('/UserItems/Resume', { mediaTypes: 'Video', includeItemTypes: 'Episode', limit: 40 }), EMPTY),
    type === 'show'
      ? timed('neste', raw('/Shows/NextUp', { limit: 24, enableResumable: false, enableRewatching: false, disableFirstEpisode: true, nextUpDateCutoff: nextUpCutoff }), EMPTY)
      : Promise.resolve(EMPTY),
    type === 'show'
      ? timed('nye-episoder', queryItems(userId, { includeItemTypes: 'Episode', parentId: libraryId, maxPremiereDate: today, sortBy: 'PremiereDate', sortOrder: 'Descending', limit: 80, enableTotalRecordCount: false }).catch(() => EMPTY), EMPTY)
      : Promise.resolve(EMPTY),
    timed('utgitt', items({ maxPremiereDate: today, sortBy: 'PremiereDate,SortName', sortOrder: 'Descending' }), EMPTY),
    timed('lagt-til', items({ sortBy: type === 'movie' ? 'DateCreated,SortName' : 'DateLastContentAdded,SortName', sortOrder: 'Descending' }), EMPTY),
    timed('usette', items({ isPlayed: false, minCommunityRating: 0.1, sortBy: 'CommunityRating,SortName', sortOrder: 'Descending', ...(type === 'movie' ? { filters: 'IsUnplayed' } : {}) }), EMPTY),
    timed('sett', watchedP, [] as Dto[]),
    // hele biblioteket (lette felter) for sjangertellingen og årstidsraden
    timed('bibliotek', queryItems(userId, {
      includeItemTypes: kind, parentId: libraryId, fields: theme ? 'Genres,Tags,Overview' : 'Genres', enableImageTypes: theme ? 'Primary' : '', sortBy: 'CommunityRating', sortOrder: 'Descending', limit: 5000,
      // bare sjangertelling uten årstidsrad: ingen bilder eller brukerdata for 5000 titler
      enableTotalRecordCount: false, ...(theme ? {} : { enableUserData: false }),
    }).catch(() => EMPTY), EMPTY),
  ]);

  // sjangre
  const counts = new Map<string, number>();
  for (const d of all.Items) for (const g of d.Genres ?? []) counts.set(g, (counts.get(g) ?? 0) + 1);
  const genres = pickGenres(watched.map((d) => ({ genres: d.Genres ?? [] })), [...counts].map(([name, count]) => ({ name, count })));

  // regissør (bare filmer): sette filmer + de best vurderte 150 i biblioteket, med People
  let director: { id: string; name: string } | null = null;
  if (type === 'movie') {
    const withPeople = async (q: Query) => (await items({ ...q, fields: 'People', enableImageTypes: '' })).Items;
    const [seenP, libP] = await Promise.all([
      watched.length ? timed('regissør-sett', withPeople({ ids: watched.map((d) => d.Id), limit: 60 }), [] as Dto[]) : Promise.resolve([]),
      timed('regissør-bibliotek', withPeople({ sortBy: 'CommunityRating', sortOrder: 'Descending', limit: 150 }), [] as Dto[]),
    ]);
    const tally = (list: Dto[]) => {
      const m = new Map<string, PersonCount>();
      for (const d of list) for (const p of (d.People ?? []) as Dto[]) {
        if (p.Type !== 'Director') continue;
        const e = m.get(p.Id) ?? { id: p.Id, name: p.Name, count: 0 };
        e.count++;
        m.set(p.Id, e);
      }
      return [...m.values()];
    };
    director = pickPerson(tally(seenP), tally(libP));
  }

  const [genreRows, directorRow] = await Promise.all([
    Promise.all(genres.map((g) => timed(`sjanger-${g}`, items({ genres: g, sortBy: 'CommunityRating,SortName', sortOrder: 'Descending' }), EMPTY))),
    director ? timed('regissør', items({ personIds: director.id, personTypes: 'Director', sortBy: 'CommunityRating,SortName', sortOrder: 'Descending' }), EMPTY) : Promise.resolve(EMPTY),
  ]);

  const themed = theme ? all.Items.filter((d) => matchesTheme(theme, { title: d.Name, overview: d.Overview, genres: d.Genres, tags: d.Tags })) : [];
  const contItems =
    type === 'movie' ? cont.Items.map(summary) : uniqueBy([...cont.Items, ...nextUp.Items], (e) => e.SeriesId).map(summary); // Resume/NextUp får parentId.

  const rows: (RecRow | null)[] = [
    { key: 'continue', title: 'Fortsett å se', items: contItems },
    type === 'show' ? { key: 'episodes', title: 'Nye episoder', items: uniqueBy(episodes.Items, (e) => e.SeriesId).map(summary) } : null,
    { key: 'released', title: `Nylig utgitte ${word}`, seeAll: '?tab=library&sort=premiere&order=desc', items: released.Items.map(summary) },
    { key: 'added', title: `Nylig lagt til i ${libName}`, seeAll: '?tab=library&sort=added&order=desc', items: added.Items.map(summary) },
    ...genres.map((g, i) => ({
      key: `genre-${g}`,
      title: `Topp ${word} i ${g.toLowerCase()}`,
      seeAll: `?tab=library&sort=rating&order=desc&genre=${encodeURIComponent(g)}`,
      items: genreRows[i]!.Items.map(summary),
    })),
    director && directorRow.Items.length >= 3 ? { key: `director-${director.id}`, title: `Topp ${word} av ${director.name}`, items: directorRow.Items.map(summary) } : null,
    { key: 'unwatched', title: `Topp usette ${word}`, seeAll: '?tab=library&sort=rating&order=desc&unplayed=1', items: unwatched.Items.map(summary) },
    theme && themed.length >= theme.min ? { key: theme.key, title: theme.title, items: themed.slice(0, ROW_LIMIT).map(summary) } : null,
    { key: 'watched', title: 'Nylig sett', seeAll: '?tab=library&sort=played&order=desc', items: watched.slice(0, ROW_LIMIT).map(summary) },
  ];
  opts.onTimings?.(timings, Date.now() - t0);
  return { rows: finishRows(rows), partial };
}
