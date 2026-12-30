import { normalizeLang as subtitleLang } from '../../util/lang.js';
/** Browsing, metadata and image endpoints of docs/API.md served from Jellyfin. */
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from 'fastify';
import { run, tx, all } from '../../db.js';
import { HttpError, badRequest, newId, now, notFound, sleep } from '../../util/misc.js';
import { cleanPatch, fieldList } from '../../util/metadataPatch.js';
import { on } from '../router.js';
import { jf, jfFetch, type Query } from './client.js';
import { jfUser } from './users.js';
import {
  LIST_FIELDS, DETAIL_FIELDS, TYPE_TO_JF, LOCK_FIELDS, LOCK_FROM_JF, cachedRefs, imageRefs, imgVersion, personImg, personTag, summary, userData, type Dto, type Kind, type Summary,
} from './map.js';
import {
  IMAGE_TYPES, itemById, queryItems, summaries, getDto, forgetItem, detail, detailById, episodesOf, seasonsOf, segmentsFor, virtualFolders,
  type ItemsResult,
} from './items.js';
import './store.js';
import { letterIndex } from '../../util/letters.js';
import { personJobs, personLinks, refreshPersonLater, tmdbPerson, tmdbSeasonCount } from './personInfo.js';
import { extrasForItems } from './extras.js';
import { buildFilmography, localFilmography, localKey, pickKnownFor, libraryOf, type LocalIndex } from '../../personPage.js';
import { getSettings } from '../../settings.js';
import { syncResumeOnHome } from '../../plex/sync.js';
import { cachedHome } from '../../homeCache.js';
import { cached, warmRows, genreColor, pickReleased, refreshRowsFor, releasedWindow, rowLayout, ROW_LIMIT, type RowLayout } from '../../libraryRows.js';
import { emitWatchChange, onWatchChange } from '../../watchEvents.js';
import { filterHiddenWatched, hasHiddenWatched, hideWatched, unhideWatched } from '../../hiddenWatched.js';
import { jellyfinRows } from './libraryRows.js';

const uid = (req: FastifyRequest) => req.user.id;

const SORTS: Record<string, string> = {
  title: 'SortName',
  year: 'ProductionYear,SortName',
  added: 'DateCreated,SortName',
  rating: 'CommunityRating,SortName',
  played: 'DatePlayed,SortName',
  random: 'Random',
  premiere: 'PremiereDate,SortName',
  runtime: 'Runtime,SortName',
};

const typesParam = (types: string | undefined, fallback = 'movie,show') =>
  (types ?? fallback).split(',').map((t) => TYPE_TO_JF[t.trim()]).filter(Boolean) as string[];

function seeded(day: number, i: number) {
  return Math.abs(Math.sin(day * 9301 + i * 49297) * 233280) % 1;
}

const watched = (d: Dto) => !!d.UserData?.Played;

// ---------- Home ----------

/** «Anbefalt» for en bruker (bufret, se libraryRows.ts `cached`). */
function recommendedRows(userId: string, type: 'movie' | 'show', libraryId: string | undefined, log?: FastifyBaseLogger, layout: RowLayout = 'standard', warm = false) {
  // Standardoppsettet beholder den gamle nøkkelen; det utvidede (Apple-appene) har sin egen
  return (warm ? warmRows : cached)(`j:${userId}:${type}:${libraryId ?? ''}${layout === 'standard' ? '' : `:${layout}`}`, (fast) =>
    jellyfinRows(userId, type, libraryId, new Date(), {
      fast,
      layout,
      // Trege Jellyfin-spørringer logges, så det er lett å se hva som sinker på en stor server
      onTimings: (t, ms) => {
        if (!log || (ms < 1500 && !t.some((x) => x.dropped))) return;
        const slow = t.filter((x) => x.ms >= 500 || x.dropped).sort((a, b) => b.ms - a.ms).slice(0, 6);
        log.info({ type, libraryId, layout, fast, ms, slow }, 'recommended rows');
      },
    }));
}

async function home(userId: string) {
  const u = await jfUser(userId);
  // enableTotalRecordCount=false: Hjem bruker aldri totalen, og Jellyfin slipper en telling per rad
  const base = { userId: u, fields: LIST_FIELDS, enableImageTypes: IMAGE_TYPES, imageTypeLimit: 1, enableTotalRecordCount: false };
  const get = (path: string, q: Query) => jf<ItemsResult>('GET', path, { query: { ...base, ...q } }).catch(() => ({ Items: [] as Dto[], TotalRecordCount: 0 }));
  const items = (q: Query) => get('/Items', { recursive: true, ...q });

  // «Nylig utgitte episoder/filmer»: utgitt de siste 60 dagene (ikke kommende), nyeste først, sette og usette
  const win = releasedWindow(new Date());
  const released = (kind: string, q: Query = {}) =>
    items({ includeItemTypes: kind, minPremiereDate: win.min, maxPremiereDate: win.max, sortBy: 'PremiereDate,SortName', sortOrder: 'Descending', limit: ROW_LIMIT + 10, ...q });

  const [resume, nextUpR, recentMovies, recentShows, pool0, played, favorites, unwatched, topRated, genreStats, releasedEps, releasedMovies] = await Promise.all([
    get('/UserItems/Resume', { limit: 20, mediaTypes: 'Video' }),
    get('/Shows/NextUp', { limit: 24, enableResumable: false, enableRewatching: false, disableFirstEpisode: true, nextUpDateCutoff: new Date(Date.now() - 365 * 86_400_000).toISOString() }),
    items({ includeItemTypes: 'Movie', sortBy: 'DateCreated,SortName', sortOrder: 'Descending', limit: 24 }),
    items({ includeItemTypes: 'Series', sortBy: 'DateLastContentAdded,SortName', sortOrder: 'Descending', limit: 24 }),
    items({ includeItemTypes: 'Movie,Series', imageTypes: 'Backdrop', isPlayed: false, sortBy: 'CommunityRating,DateCreated', sortOrder: 'Descending', limit: 60 }),
    items({ includeItemTypes: 'Movie,Episode', sortBy: 'DatePlayed', sortOrder: 'Descending', isPlayed: true, limit: 40 }),
    items({ includeItemTypes: 'Movie,Series', isFavorite: true, sortBy: 'SortName', limit: 60 }),
    items({ includeItemTypes: 'Movie', isPlayed: false, sortBy: 'Random', limit: 20 }),
    items({ includeItemTypes: 'Movie,Series', isPlayed: false, sortBy: 'CommunityRating', sortOrder: 'Descending', minCommunityRating: 0.1, limit: 20 }),
    genreTable(userId, null, null),
    // isMissing=false: episoder Jellyfin bare kjenner fra metadata (uten fil) kan ikke spilles
    released('Episode', { isMissing: false }),
    released('Movie'),
  ]);

  const continueWatching = resume.Items.map(summary);
  const cwShows = new Set(continueWatching.map((c) => c.showId).filter(Boolean));
  const nextUp = nextUpR.Items.filter((e) => !cwShows.has(e.SeriesId)).slice(0, 20).map(summary);

  // «Fordi du så …» – nylig sette filmer og serier
  const history: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  for (const d of [...resume.Items.filter((r) => (r.UserData?.PlaybackPositionTicks ?? 0) > 300 * 1e7), ...played.Items]) {
    const id = d.Type === 'Episode' ? d.SeriesId : d.Id;
    const name = d.Type === 'Episode' ? d.SeriesName : d.Name;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    history.push({ id, name });
  }

  // Featured, «Fordi du så» og sjangerradene avhenger bare av første runde: hentes samtidig, ikke etter hverandre
  const day = Math.floor(Date.now() / 86_400_000);
  const featuredP = (async () => {
    // Featured hero: well rated, unwatched, with backdrop – rotated daily
    let pool = pool0.Items;
    if (pool.length < 3) pool = (await items({ includeItemTypes: 'Movie,Series', isPlayed: false, sortBy: 'DateCreated', sortOrder: 'Descending', limit: 20 })).Items;
    const featuredDtos = pool
      .map((x, i) => ({ x, k: seeded(day, i) }))
      .sort((a, b) => a.k - b.k)
      .slice(0, 5)
      .map((v) => v.x);
    return (await Promise.all(featuredDtos.map((d) => detailById(userId, d.Id).catch(() => null)))).filter(Boolean);
  })();
  const becauseP = Promise.all(
    history.slice(0, 3).map(async (h) => {
      const r = await jf<ItemsResult>('GET', `/Items/${h.id}/Similar`, { query: { ...base, limit: 24 } }).catch(() => ({ Items: [] as Dto[] }));
      return { h, items: r.Items.filter((x) => !watched(x)).slice(0, 20) };
    }),
  );
  const genresP = (async () => {
    // Genres from history, else the library's biggest genres
    const genreScore = new Map<string, number>();
    if (history.length) {
      const tops = await items({ ids: history.slice(0, 20).map((h) => h.id), fields: 'Genres' });
      const order = new Map(history.map((h, i) => [h.id, i]));
      for (const t of tops.Items) for (const g of t.Genres ?? []) genreScore.set(g, (genreScore.get(g) ?? 0) + (20 - (order.get(t.Id) ?? 19)));
    }
    if (genreScore.size < 3) for (const g of genreStats) genreScore.set(g.name, (genreScore.get(g.name) ?? 0) + g.count * 0.1);
    const topGenres = [...genreScore.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([g]) => g);
    const genreRows = await Promise.all(
      topGenres.map((g) => items({ includeItemTypes: 'Movie,Series', genres: g, isPlayed: false, sortBy: 'CommunityRating', sortOrder: 'Descending', limit: 20 })),
    );
    return topGenres.map((g, i) => ({ g, items: genreRows[i]!.Items }));
  })();
  const [featured, because, genres] = await Promise.all([featuredP, becauseP, genresP]);

  const rows: { title: string; reason: string; items: Summary[] }[] = [];
  for (const b of because) if (b.items.length >= 3) rows.push({ title: `Fordi du så ${b.h.name}`, reason: 'because', items: b.items.map(summary) });
  for (const { g, items: it } of genres) if (it.length >= 3) rows.push({ title: g, reason: 'genre', items: it.map(summary) });

  if (topRated.Items.length >= 3) rows.push({ title: 'Høyest rangert', reason: 'toprated', items: topRated.Items.map(summary) });
  if (favorites.Items.length) rows.push({ title: 'Favoritter', reason: 'favorites', items: favorites.Items.map(summary) });
  if (unwatched.Items.length >= 3) rows.push({ title: 'Noe du ikke har sett', reason: 'unwatched', items: unwatched.Items.map(summary) });

  return {
    continueWatching,
    nextUp,
    recentMovies: recentMovies.Items.map(summary),
    recentShows: recentShows.Items.map(summary),
    recentlyReleasedEpisodes: pickReleased(releasedEps.Items.map(summary), new Date()),
    recentlyReleasedMovies: pickReleased(releasedMovies.Items.map(summary), new Date()),
    featured,
    rows,
  };
}

// ---------- Genres ----------

const genreCache = new Map<string, { at: number; p: Promise<{ name: string; count: number; backdropUrl: string | null }[]> }>();
/** Nye titler i biblioteket (scanTracker.ts): sjangertabellen lages på nytt ved neste visning. */
export const forgetGenres = () => genreCache.clear();
function genreTable(userId: string, type: string | null, libraryId: string | null) {
  const key = `${type}:${libraryId}`;
  const c = genreCache.get(key);
  // Skanninger og nye titler tømmer tabellen (forgetGenres), så den kan leve en time
  if (c && Date.now() - c.at < 3600_000) return c.p;
  const p = (async () => {
    const r = await queryItems(userId, {
      includeItemTypes: type === 'show' ? 'Series' : type === 'movie' ? 'Movie' : 'Movie,Series',
      parentId: libraryId,
      fields: 'Genres',
      enableImageTypes: 'Backdrop',
      sortBy: 'CommunityRating',
      sortOrder: 'Descending',
      enableUserData: false,
      enableTotalRecordCount: false,
    });
    const map = new Map<string, { count: number; sample: string | null }>();
    for (const d of r.Items) {
      const hasBackdrop = !!d.BackdropImageTags?.length;
      if (hasBackdrop) imageRefs(d);
      for (const g of d.Genres ?? []) {
        const e = map.get(g) ?? { count: 0, sample: null };
        e.count++;
        if (!e.sample && hasBackdrop) e.sample = d.Id;
        map.set(g, e);
      }
    }
    return [...map.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([name, e]) => ({ name, count: e.count, backdropUrl: e.sample ? `/api/images/items/${e.sample}/backdrop` : null, color: genreColor(name) }));
  })();
  genreCache.set(key, { at: Date.now(), p });
  p.catch(() => genreCache.delete(key));
  return p;
}

// ---------- Identify ----------

const identifyCache = new Map<string, { at: number; results: Dto[] }>();

/** Pasted TMDB / IMDb links or ids → provider ids. */
export function parseProviderQuery(q: string): { name: string; providerIds: Record<string, string> } {
  const providerIds: Record<string, string> = {};
  let name = q.trim();
  const tmdb = name.match(/themoviedb\.org\/(?:movie|tv)\/(\d+)/i) ?? name.match(/^tmdb[:\s#-]*(\d+)$/i) ?? name.match(/^(\d{2,9})$/);
  if (tmdb) providerIds.Tmdb = tmdb[1]!;
  const imdb = name.match(/(tt\d{5,10})/i);
  if (imdb) providerIds.Imdb = imdb[1]!.toLowerCase();
  const tvdb = name.match(/thetvdb\.com\/.*?(?:id=|series\/)(\d+)/i) ?? name.match(/^tvdb[:\s#-]*(\d+)$/i);
  if (tvdb) providerIds.Tvdb = tvdb[1]!;
  if (Object.keys(providerIds).length) name = '';
  return { name, providerIds };
}

async function identifyTarget(userId: string, id: string) {
  const d = await getDto(userId, id);
  if (d.Type === 'Episode' || d.Type === 'Season') return getDto(userId, d.SeriesId);
  if (d.Type !== 'Movie' && d.Type !== 'Series') throw notFound();
  return d;
}

async function waitForRefresh(userId: string, id: string, before: string | undefined, test?: (d: Dto) => boolean, ms = 20_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    await sleep(1000);
    const d = await getDto(userId, id, { fresh: true }).catch(() => null);
    if (d && (d.DateLastRefreshed !== before || (test && test(d))) && (!test || test(d))) return d;
  }
  return null;
}

/** Re-apply fields that were edited in Skjold (after a refresh / identify). */
async function reapplyLocks(userId: string, id: string) {
  const locks = all<{ field: string; value: string | null }>('SELECT field, value FROM jf_locks WHERE item_id = ?', id);
  if (!locks.length) return;
  const d = await getDto(userId, id, { fresh: true, fields: [...DETAIL_FIELDS, 'Tags'] });
  const patch: Record<string, unknown> = {};
  for (const l of locks) patch[l.field] = l.value == null ? null : JSON.parse(l.value);
  await writeMetadata(d, patch);
}

/** BaseItemDto for POST /Items/{id}: drop read-only parts Jellyfin can't deserialize (trickplay, streams …). */
export function updateBody(d: Dto): Dto {
  const body: Dto = { ...d };
  for (const k of ['MediaSources', 'MediaStreams', 'UserData', 'Trickplay', 'Chapters', 'ImageBlurHashes', 'MediaSourceCount', 'CurrentProgram']) delete body[k];
  return body;
}

/** Feltene redigeringen kan skrive, med låser: `lock` = feltene som skal låses, `unlock` = som skal låses opp. */
export interface WriteOptions {
  lock?: Iterable<string>;
  unlock?: Iterable<string>;
  /** Jellyfin LockData: ingen felt overskrives ved oppdatering. */
  lockAll?: boolean;
}

async function writeMetadata(d: Dto, patch: Record<string, unknown>, opts: WriteOptions = {}) {
  const body = updateBody(d);
  const locked = new Set<string>(d.LockedFields ?? []);
  for (const [k, v] of Object.entries(patch)) {
    const s = v === '' ? null : v;
    switch (k) {
      case 'title': body.Name = String(s ?? d.Name); break;
      case 'sortTitle': body.ForcedSortName = s; break;
      case 'originalTitle': body.OriginalTitle = s; break;
      case 'year': body.ProductionYear = s == null ? null : Number(s); break;
      case 'overview': body.Overview = s; break;
      case 'tagline': body.Taglines = s ? [String(s)] : []; break;
      case 'genres': body.Genres = Array.isArray(s) ? s.map(String) : []; break;
      case 'tags': body.Tags = Array.isArray(s) ? s.map(String) : []; break;
      case 'officialRating': body.OfficialRating = s; break;
      case 'studios': body.Studios = (Array.isArray(s) ? s : []).map((n) => ({ Name: String(n) })); break;
      case 'rating': body.CommunityRating = s == null ? null : Number(s); break;
      case 'premiereDate': body.PremiereDate = s == null ? null : /^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? `${s}T00:00:00.0000000Z` : s; break;
      default: continue;
    }
  }
  for (const f of opts.lock ?? []) if (LOCK_FIELDS[f]) locked.add(LOCK_FIELDS[f]!);
  for (const f of opts.unlock ?? []) if (LOCK_FIELDS[f]) locked.delete(LOCK_FIELDS[f]!);
  body.LockedFields = [...locked];
  if (opts.lockAll !== undefined) body.LockData = !!opts.lockAll;
  await jf('POST', `/Items/${d.Id}`, { body });
  forgetItem(d.Id);
}


/** Nåværende verdi av et Skjold-felt i en BaseItemDto (det som lagres når et felt låses uten å endres). */
export function currentValue(d: Dto, field: string): unknown {
  switch (field) {
    case 'title': return d.Name ?? null;
    case 'sortTitle': return d.ForcedSortName ?? null;
    case 'originalTitle': return d.OriginalTitle ?? null;
    case 'year': return d.ProductionYear ?? null;
    case 'overview': return d.Overview ?? null;
    case 'tagline': return d.Taglines?.[0] ?? null;
    case 'genres': return d.Genres ?? [];
    case 'tags': return d.Tags ?? [];
    case 'officialRating': return d.OfficialRating ?? null;
    case 'studios': return (d.Studios ?? []).map((s: Dto) => s.Name).filter(Boolean);
    case 'rating': return typeof d.CommunityRating === 'number' ? Math.round(d.CommunityRating * 10) / 10 : null;
    case 'premiereDate': return d.PremiereDate ?? null;
    default: return null;
  }
}

/** Skjold-feltnavnene som er låst for et element (Jellyfin LockedFields + Skjolds egne låser). */
export function lockedFieldsOf(d: Dto): string[] {
  const locks = new Set<string>((d.LockedFields ?? []).map((f: string) => LOCK_FROM_JF[f]).filter(Boolean));
  for (const r of all<{ field: string }>('SELECT field FROM jf_locks WHERE item_id = ?', d.Id)) locks.add(r.field);
  return [...locks];
}

/**
 * PATCH /api/items/:id: skriver feltene, låser dem (med mindre de står i `unlock`), låser `lock`-feltene med nåværende
 * verdi og setter «lås alle» (LockData). Låser lagres både i Jellyfin (LockedFields der Jellyfin har feltet) og i
 * jf_locks, som legges på igjen etter «Oppdater metadata» og «Fiks treff».
 */
export async function patchItem(userId: string, id: string, raw: Record<string, unknown>) {
  const patch = cleanPatch(raw);
  const unlock = new Set(fieldList(raw.unlock));
  const lock = new Set([...Object.keys(patch), ...fieldList(raw.lock)].filter((f) => !unlock.has(f)));
  const lockAll = typeof raw.lockAll === 'boolean' ? raw.lockAll : undefined;
  const d = await getDto(userId, id, { fresh: true, fields: [...DETAIL_FIELDS, 'Tags'] });
  await writeMetadata(d, patch, { lock, unlock, lockAll });
  const merged = { ...Object.fromEntries([...lock].map((f) => [f, currentValue(d, f)])), ...patch };
  tx(() => {
    for (const f of lock) {
      run('INSERT INTO jf_locks (item_id, field, value) VALUES (?, ?, ?) ON CONFLICT(item_id, field) DO UPDATE SET value = excluded.value', d.Id, f, JSON.stringify(merged[f] ?? null));
    }
    for (const f of unlock) run('DELETE FROM jf_locks WHERE item_id = ? AND field = ?', d.Id, f);
  });
  return d.Id;
}

// ---------- Images ----------

/** Versjonen klienten ba om (`?v=`), eller null. */
const askedVersion = (req: FastifyRequest) => {
  const v = (req.query as any)?.v;
  return typeof v === 'string' && v ? v : null;
};

async function sendJfImage(req: FastifyRequest, reply: FastifyReply, path: string, tag: string, w?: number) {
  const etag = `"${tag}-${w ?? 0}"`;
  // Adresser med riktig versjon endrer seg aldri: nettleseren og appene kan beholde bildet i et år uten å spørre igjen.
  const immutable = askedVersion(req) === imgVersion(tag);
  const cache = immutable ? 'public, max-age=31536000, immutable' : 'private, max-age=300, stale-while-revalidate=86400';
  if (req.headers['if-none-match'] === etag) {
    reply.header('Cache-Control', cache);
    reply.header('ETag', etag);
    return reply.code(304).send();
  }
  // Kvalitet 82 gir omtrent en tredel mindre filer enn 90 uten synlig forskjell på plakater og bakgrunner.
  const res = await jfFetch('GET', path, { query: { tag, maxWidth: w, quality: 82 }, timeoutMs: 60_000 });
  if (!res.ok || !res.body) throw notFound('Bilde mangler');
  reply.header('Content-Type', res.headers.get('content-type') ?? 'image/jpeg');
  const len = res.headers.get('content-length');
  if (len) reply.header('Content-Length', len);
  reply.header('Cache-Control', cache);
  reply.header('ETag', etag);
  return reply.send(Readable.fromWeb(res.body as any));
}

const width = (w: string | undefined) => (w ? Math.min(3840, Math.max(32, Number(w) || 0)) || undefined : undefined);

/** Filtrene som GET /api/items og /api/items/letters deler. Eksportert for testene. */
export function itemsFilter(q: Record<string, string>): Query {
  const query: Query = {
    includeItemTypes: typesParam(q.type),
    parentId: q.parentId || q.libraryId || undefined,
    genres: q.genre || undefined,
    // «Mer fra <studio>»: Jellyfin filtrerer på studionavnet (flere skilles med |)
    studios: q.studio || undefined,
    years: q.year ? Number(q.year) : undefined,
    searchTerm: q.search || undefined,
    isFavorite: q.favorite === '1' ? true : undefined,
    isPlayed: q.unplayed === '1' ? false : undefined,
  };
  if (q.parentId) query.recursive = false;
  return query;
}

// ---------- Routes ----------

export async function jellyfinLibraries(userId: string) {
  // Bibliotekene og oppgavelisten (siste skanning) hentes samtidig
  const [allVfs, tasks] = await Promise.all([virtualFolders(true), jf<Dto[]>('GET', '/ScheduledTasks').catch(() => [] as Dto[])]);
  const vfs = allVfs.filter((v) => v.CollectionType === 'movies' || v.CollectionType === 'tvshows');
  const lastScanAt = tasks.find((t) => t.Key === 'RefreshLibrary')?.LastExecutionResult?.EndTimeUtc ?? null;
  return Promise.all(
    vfs.map(async (v) => {
      const r = await queryItems(userId, { parentId: v.ItemId, includeItemTypes: 'Movie,Series', limit: 0, enableTotalRecordCount: true }).catch(() => ({ TotalRecordCount: 0 }));
      return {
        id: v.ItemId,
        name: v.Name,
        type: v.CollectionType === 'tvshows' ? 'shows' : 'movies',
        paths: v.Locations,
        itemCount: r.TotalRecordCount,
        lastScanAt,
        scanning: v.RefreshStatus === 'Active' || v.RefreshStatus === 'Running',
        scanProgress: v.RefreshProgress ?? null,
      };
    }),
  );
}

export function registerBrowse() {
  on('GET', '/api/home', async (req) => {
    const u = uid(req);
    await syncResumeOnHome(u);
    const r = await cachedHome(u, () => home(u));
    // Varm opp «Anbefalt» for Filmer og Serier mens brukeren ser på Hjem, så fanen vises med en gang
    setTimeout(() => {
      // Etter hverandre, så Jellyfin ikke får alt på en gang: standard (web, Mac) og utvidet (iPad, iPhone)
      void (async () => {
        for (const layout of ['standard', 'extended'] as const) {
          for (const type of ['movie', 'show'] as const) await recommendedRows(u, type, undefined, undefined, layout, true).catch(() => undefined);
        }
      })();
    }, 1500).unref();
    return r;
  });

  // Sett igjen etter «Fjern fra Nylig sett»: filmen eller serien kommer tilbake i raden
  onWatchChange((userId, itemId, reason) => {
    if (reason === 'unplayed' || !hasHiddenWatched(userId)) return;
    void getDto(userId, itemId).then((d) => unhideWatched(userId, [d.Id, d.SeriesId]), () => unhideWatched(userId, [itemId]));
  });

  on('GET', '/api/libraries', async (req) => jellyfinLibraries(uid(req)));

  on('GET', '/api/items', async (req) => {
    const q = req.query as Record<string, string>;
    const sort = SORTS[q.sort ?? 'title'] ?? SORTS.title!;
    const desc = q.order === 'desc' || (!q.order && ['added', 'rating', 'played', 'year', 'premiere'].includes(q.sort ?? ''));
    const limit = Math.min(500, Math.max(1, Number(q.limit) || 100));
    const query: Query = {
      ...itemsFilter(q),
      sortBy: sort,
      sortOrder: desc ? 'Descending' : 'Ascending',
      limit,
      startIndex: Math.max(0, Number(q.offset) || 0),
      enableTotalRecordCount: true,
    };
    if (q.letter) {
      if (q.letter === '#') query.nameLessThan = 'A';
      else query.nameStartsWith = q.letter;
    }
    if (q.missingText) {
      // Jellyfin har ikke et negativt språkfilter. Hent sider med spor og stopp når neste treff er kjent.
      const offset = Math.max(0, Number(q.offset) || 0);
      const found: ReturnType<typeof summary>[] = [];
      let count = 0;
      for (let start = 0; ; start += 200) {
        const r = await queryItems(uid(req), { ...query, startIndex: start, limit: 200, fields: 'MediaStreams,MediaSources,Overview,Genres' });
        for (const item of r.Items) {
          const streams = item.MediaStreams ?? item.MediaSources?.[0]?.MediaStreams ?? [];
          if (streams.some((s: any) => s.Type === 'Subtitle' && !s.IsForced && subtitleLang(s.Language) === q.missingText)) continue;
          if (count++ >= offset) found.push(summary(item));
          if (found.length > limit) return {items: found.slice(0,limit), total: count};
        }
        if (!r.Items.length || start + r.Items.length >= r.TotalRecordCount || r.Items.length < 200) break;
      }
      return {items: found, total: count};
    }
    const r = await queryItems(uid(req), query);
    return { items: r.Items.map(summary), total: r.TotalRecordCount };
  });

  // A–Å-skinnen: første plass per bokstav i listen sortert på tittel. Må stå før /api/items/:id (første treff vinner).
  on('GET', '/api/items/letters', async (req) => {
    const q = req.query as Record<string, string>;
    const r = await queryItems(uid(req), {
      ...itemsFilter(q),
      sortBy: SORTS.title,
      sortOrder: q.order === 'desc' ? 'Descending' : 'Ascending',
      fields: 'SortName',
      enableImages: false,
      enableImageTypes: '',
      // Skinnen trenger bare titlene: uten brukerdata og telling svarer Jellyfin mye raskere på store biblioteker
      enableUserData: false,
      enableTotalRecordCount: false,
      limit: 20_000,
    });
    return { total: r.Items.length, letters: letterIndex(r.Items.map((d) => d.SortName ?? d.Name)) };
  });

  // «Anbefalt»-fanen på biblioteksidene (libraryRows.ts)
  on('GET', '/api/recommended', async (req) => {
    const q = req.query as Record<string, string>;
    const type = q.type === 'show' ? 'show' : 'movie';
    const libraryId = q.libraryId || undefined;
    const r = await recommendedRows(uid(req), type, libraryId, req.log, rowLayout(q.layout));
    // «Fjern fra Nylig sett» gjelder med en gang, også for rader i hurtiglageret
    return { ...r, rows: filterHiddenWatched(uid(req), r.rows) };
  });

  on('GET', '/api/items/:id', async (req, _r, p) => detailById(uid(req), p.id!));

  on('GET', '/api/items/:id/children', async (req, _r, p) => {
    const d = await getDto(uid(req), p.id!);
    if (d.Type === 'Series') return seasonsOf(uid(req), d.Id);
    if (d.Type === 'Season') {
      let eps = d.SeriesId ? await episodesOf(uid(req), d.SeriesId, { seasonId: d.Id }).catch(() => [] as Dto[]) : [];
      if (!eps.length) eps = (await queryItems(uid(req), { parentId: d.Id, includeItemTypes: 'Episode', sortBy: 'IndexNumber' })).Items;
      return eps.map(summary);
    }
    return [];
  });

  on('GET', '/api/items/:id/similar', async (req, _r, p) => {
    let d = await getDto(uid(req), p.id!);
    if ((d.Type === 'Episode' || d.Type === 'Season') && d.SeriesId) d = await getDto(uid(req), d.SeriesId);
    const u = await jfUser(uid(req));
    const r = await jf<ItemsResult>('GET', `/Items/${d.Id}/Similar`, { query: { userId: u, limit: 20, fields: LIST_FIELDS, enableImageTypes: IMAGE_TYPES } });
    return r.Items.map(summary);
  });

  on('GET', '/api/genres', async (req) => {
    const q = req.query as Record<string, string>;
    const type = q.type === 'show' ? 'show' : q.type === 'movie' ? 'movie' : null;
    return genreTable(uid(req), type, q.libraryId || null);
  });

  // Episode calendar (routes/calendar.ts): library episodes by air date
  on('GET', '/api/calendar', async (req) => {
    const { from, to, scope, tz } = req.query as Record<string, string>;
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    if (!from || !to || !DAY.test(from) || !DAY.test(to)) throw badRequest('from og to må være på formen ÅÅÅÅ-MM-DD');
    // én dag ekstra i hver ende: episoder med klokkeslett kan havne på nabodagen i brukerens tidssone (arr/calendar.ts)
    const { widenDays, mergeArrCalendar } = await import('../../arr/calendar.js');
    const wide = widenDays(from, to);
    const r = await queryItems(uid(req), {
      includeItemTypes: 'Episode', minPremiereDate: `${wide.from}T00:00:00Z`, maxPremiereDate: `${wide.to}T23:59:59Z`,
      sortBy: 'PremiereDate,SeriesSortName,ParentIndexNumber,IndexNumber', limit: 500,
    });
    let items = r.Items.filter((e) => e.PremiereDate);
    if (scope === 'mine') {
      const [played, favs, resume] = await Promise.all([
        queryItems(uid(req), { includeItemTypes: 'Episode', isPlayed: true, fields: 'ParentId', enableImageTypes: '', limit: 5000 }),
        queryItems(uid(req), { includeItemTypes: 'Series', isFavorite: true, fields: 'ParentId', enableImageTypes: '' }),
        jf<ItemsResult>('GET', '/UserItems/Resume', { query: { userId: await jfUser(uid(req)), mediaTypes: 'Video', limit: 200 } }).catch(() => ({ Items: [] as Dto[] })),
      ]);
      const mine = new Set([...played.Items.map((e) => e.SeriesId), ...favs.Items.map((x) => x.Id), ...resume.Items.map((e) => e.SeriesId)].filter(Boolean));
      items = items.filter((e) => mine.has(e.SeriesId));
    }
    const days = new Map<string, unknown[]>();
    for (const e of items) {
      const day = String(e.PremiereDate).slice(0, 10);
      if (!days.has(day)) days.set(day, []);
      days.get(day)!.push({ ...summary(e), premiere: e.IndexNumber === 1 });
    }
    // + Sonarr episodes / Radarr releases – the same merge as the builtin handler (arr/calendar.ts)
    return mergeArrCalendar([...days].map(([date, list]) => ({ date, items: list as any[] })), { from, to, scope, tz, userId: uid(req) });
  });

  on('GET', '/api/search', async (req) => {
    const q = String((req.query as any).q ?? '').trim();
    if (!q) return { movies: [], shows: [], episodes: [], people: [] };
    const limit = Math.min(50, Number((req.query as any).limit) || 20);
    const u = await jfUser(uid(req));
    const find = (t: string) => summaries(uid(req), { searchTerm: q, includeItemTypes: t, limit, enableTotalRecordCount: false });
    const [movies, shows, episodes, persons] = await Promise.all([
      find('Movie'),
      find('Series'),
      find('Episode'),
      jf<ItemsResult>('GET', '/Persons', { query: { userId: u, searchTerm: q, limit, enableImageTypes: 'Primary' } }).catch(() => ({ Items: [] as Dto[] })),
    ]);
    return {
      movies,
      shows,
      episodes,
      people: persons.Items.map((p) => ({ id: p.Id, name: p.Name, profileUrl: p.ImageTags?.Primary ? personImg(p.Id, p.ImageTags.Primary) : null, knownFor: null })),
    };
  });

  on('GET', '/api/people/:id', async (req, _r, p) => {
    const person = await getDto(uid(req), p.id!, { fields: ['Overview', 'ProductionLocations', 'ProviderIds'] });
    if (person.Type !== 'Person') throw notFound();
    const r = await queryItems(uid(req), {
      personIds: person.Id,
      includeItemTypes: 'Movie,Series',
      fields: [...LIST_FIELDS, 'People'],
      sortBy: 'ProductionYear,SortName',
      sortOrder: 'Descending',
      limit: 300,
    });
    const tmdbId = person.ProviderIds?.Tmdb ? Number(person.ProviderIds.Tmdb) : null;
    const t = await tmdbPerson(tmdbId);
    if (!t && !person.Overview && !person.PremiereDate) refreshPersonLater(person.Id);
    const types = r.Items.flatMap((d) => (d.People ?? []).filter((x: Dto) => x.Id === person.Id).map((x: Dto) => String(x.Type ?? '')));
    const jobs = personJobs(types, t?.knownForDepartment);
    const mediaOf = (d: Dto) => (d.Type === 'Series' ? 'show' : 'movie') as 'movie' | 'show';

    // Personsiden (som Plex): filmografi og «Kjent for» fra TMDB, med lenke til titlene som finnes her
    const local: LocalIndex = new Map();
    for (const d of r.Items) if (d.ProviderIds?.Tmdb) local.set(localKey(mediaOf(d), d.ProviderIds.Tmdb), d.Id);
    const byId = new Map(r.Items.map((d) => [d.Id as string, d]));
    const filmography = t?.credits
      ? buildFilmography(t.credits, local)
      : localFilmography(r.Items.flatMap((d) => (d.People ?? []).filter((x: Dto) => x.Id === person.Id).map((x: Dto) => ({
        itemId: d.Id, mediaType: mediaOf(d), title: d.Name ?? '', year: d.ProductionYear ?? null,
        date: d.PremiereDate ? String(d.PremiereDate).slice(0, 10) : null, tmdbId: d.ProviderIds?.Tmdb ? Number(d.ProviderIds.Tmdb) : null,
        type: String(x.Type ?? ''), role: x.Role || null,
      }))));
    const picked = t?.credits ? pickKnownFor(t.credits, t.knownForDepartment, local) : [];
    const knownForTitles = await Promise.all(picked.map(async (k) => {
      const d = k.itemId ? byId.get(k.itemId) : undefined;
      const seasonCount = k.mediaType === 'show' ? (d?.ChildCount ?? (await tmdbSeasonCount(k.tmdbId))) : null;
      return { ...k, seasonCount, item: d ? summary(d) : null };
    }));

    // Bibliotekene personen finnes i, og hvilket bibliotek hver tittel ligger i
    const vfs = await virtualFolders().catch(() => []);
    const libraries = new Map<string, { id: string; name: string; type: 'movies' | 'shows'; count: number }>();
    const libraryIds = new Map<string, string | null>();
    for (const d of r.Items) {
      const v = libraryOf(vfs, d.Path);
      libraryIds.set(d.Id, v?.ItemId ?? null);
      if (!v) continue;
      const hit = libraries.get(v.ItemId) ?? { id: v.ItemId, name: v.Name, type: v.CollectionType === 'tvshows' ? 'shows' as const : 'movies' as const, count: 0 };
      hit.count++;
      libraries.set(v.ItemId, hit);
    }

    // «Du har sett dem i»: sett eller påbegynt, sist sett først
    const started = (d: Dto) => {
      const u = d.UserData ?? {};
      if (u.Played || (u.PlaybackPositionTicks ?? 0) > 0 || (u.PlayedPercentage ?? 0) > 0) return true;
      return d.Type === 'Series' && typeof u.UnplayedItemCount === 'number' && typeof d.RecursiveItemCount === 'number' && u.UnplayedItemCount < d.RecursiveItemCount;
    };
    const watched = r.Items.filter(started)
      .sort((a, b) => String(b.UserData?.LastPlayedDate ?? '').localeCompare(String(a.UserData?.LastPlayedDate ?? '')))
      .slice(0, 30)
      .map(summary);

    // «Utvalgte videoer»: trailere og ekstramateriale fra de nyeste titlene personen er med i
    const extras = r.Items.length ? await extrasForItems(await jfUser(uid(req)), r.Items).catch(() => []) : [];

    return {
      id: person.Id,
      name: person.Name,
      profileUrl: person.ImageTags?.Primary ? personImg(person.Id, person.ImageTags.Primary) : null,
      knownFor: t?.knownForDepartment ?? null,
      jobs,
      biography: person.Overview || t?.biography || null,
      birthday: (person.PremiereDate ? String(person.PremiereDate).slice(0, 10) : null) ?? t?.birthday ?? null,
      deathday: (person.EndDate ? String(person.EndDate).slice(0, 10) : null) ?? t?.deathday ?? null,
      placeOfBirth: person.ProductionLocations?.[0] ?? t?.placeOfBirth ?? null,
      alsoKnownAs: t?.alsoKnownAs ?? [],
      links: personLinks(person.ProviderIds, t?.external, t?.homepage),
      tmdbId,
      serverName: getSettings().serverName || 'Skjold',
      items: r.Items.map((d) => {
        const roles = (d.People ?? []).filter((x: Dto) => x.Id === person.Id);
        const acting = roles.find((x: Dto) => /actor|gueststar/i.test(String(x.Type ?? '')));
        const crew = roles.map((x: Dto) => personJobs([String(x.Type ?? '')])[0]).filter(Boolean);
        return { ...summary(d), role: acting?.Role || crew[0] || '', libraryId: libraryIds.get(d.Id) ?? null };
      }),
      libraries: [...libraries.values()],
      knownForTitles,
      watched,
      extras,
      filmography,
    };
  });

  // «Fjern fra Fortsett å se»: forget the saved position (the played state stays as it is)
  on('POST', '/api/items/:id/hide-resume', async (req, _r, p) => {
    const u = await jfUser(uid(req));
    await jf('POST', `/UserItems/${p.id}/UserData`, { query: { userId: u }, body: { PlaybackPositionTicks: 0 } });
    forgetItem(p.id!);
    refreshRowsFor(`j:${uid(req)}:`);
    return userData(await getDto(uid(req), p.id!, { fresh: true }));
  });

  // «Fjern fra Nylig sett» (hiddenWatched.ts): bare radene endres, sett-merket og historikken står som før.
  // En episode tar med seg serien, så serien ikke dukker opp igjen med en eldre episode.
  on('POST', '/api/items/:id/hide-watched', async (req, _r, p) => {
    const d = await getDto(uid(req), p.id!);
    hideWatched(uid(req), [d.Id, d.Type === 'Episode' || d.Type === 'Season' ? d.SeriesId : null]);
    return { ok: true };
  });

  // «Lagre fil»: the original file as a download (films and episodes the user can see)
  on('GET', '/api/items/:id/file', async (req, reply, p) => {
    const d = await getDto(uid(req), p.id!, { fields: ['Path', 'MediaSources'] });
    if (d.Type !== 'Movie' && d.Type !== 'Episode') throw badRequest('Bare filmer og episoder kan lagres som fil');
    const file: string | undefined = d.MediaSources?.[0]?.Path ?? d.Path;
    if (!file) throw notFound('Fant ikke filen');
    let size = 0;
    try {
      const st = await fs.promises.stat(file);
      if (!st.isFile()) throw new Error('ikke en fil');
      size = st.size;
    } catch {
      throw notFound('Filen finnes ikke på serveren lenger – skann biblioteket på nytt');
    }
    const name = path.basename(file);
    reply.header('Content-Type', 'application/octet-stream');
    reply.header('Content-Length', String(size));
    reply.header('Content-Disposition', `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    reply.header('Cache-Control', 'private, no-store');
    return reply.send(fs.createReadStream(file));
  });

  for (const [method, played] of [['POST', true], ['DELETE', false]] as const) {
    on(method, '/api/items/:id/played', async (req, _r, p) => {
      const u = await jfUser(uid(req));
      await jf(played ? 'POST' : 'DELETE', `/UserPlayedItems/${p.id}`, { query: { userId: u } });
      emitWatchChange(uid(req), p.id!, played ? 'played' : 'unplayed');
      refreshRowsFor(`j:${uid(req)}:`);
      forgetItem(p.id!);
      return userData(await getDto(uid(req), p.id!, { fresh: true }));
    });
    on(method, '/api/items/:id/favorite', async (req, _r, p) => {
      const u = await jfUser(uid(req));
      await jf(played ? 'POST' : 'DELETE', `/UserFavoriteItems/${p.id}`, { query: { userId: u } });
      forgetItem(p.id!);
      return userData(await getDto(uid(req), p.id!, { fresh: true }));
    });
  }

  // ---- Fix match / metadata (admin) ----
  on('GET', '/api/items/:id/identify', async (req, _r, p) => {
    const q = req.query as Record<string, string>;
    const target = await identifyTarget(uid(req), p.id!);
    const kind = target.Type === 'Movie' ? 'Movie' : 'Series';
    const parsed = parseProviderQuery(q.q ?? '');
    const name = q.q ? parsed.name : target.Name;
    const year = q.year ? Number(q.year) : q.q ? undefined : target.ProductionYear;
    const results = await jf<Dto[]>('POST', `/Items/RemoteSearch/${kind}`, {
      body: { SearchInfo: { Name: name || undefined, Year: year || undefined, ProviderIds: parsed.providerIds }, ItemId: target.Id, IncludeDisabledProviders: true },
      timeoutMs: 60_000,
    });
    identifyCache.set(target.Id, { at: Date.now(), results });
    return results.map((r) => ({
      tmdbId: r.ProviderIds?.Tmdb ? Number(r.ProviderIds.Tmdb) : null,
      imdbId: r.ProviderIds?.Imdb ?? null,
      tvdbId: r.ProviderIds?.Tvdb ? Number(r.ProviderIds.Tvdb) : null,
      providerIds: r.ProviderIds ?? {},
      provider: r.SearchProviderName ?? null,
      title: r.Name,
      year: r.ProductionYear ?? (r.PremiereDate ? Number(String(r.PremiereDate).slice(0, 4)) : null),
      overview: r.Overview ?? null,
      posterUrl: r.ImageUrl ?? null,
      type: kind === 'Movie' ? 'movie' : 'show',
    }));
  }, { admin: true });

  on('POST', '/api/items/:id/identify', async (req, _r, p) => {
    const b = (req.body ?? {}) as { tmdbId?: number; imdbId?: string; tvdbId?: number; providerIds?: Record<string, string> };
    const target = await identifyTarget(uid(req), p.id!);
    const providerIds: Record<string, string> = { ...(b.providerIds ?? {}) };
    if (b.tmdbId) providerIds.Tmdb = String(b.tmdbId);
    if (b.imdbId) providerIds.Imdb = b.imdbId;
    if (b.tvdbId) providerIds.Tvdb = String(b.tvdbId);
    if (!Object.keys(providerIds).length) throw badRequest('tmdbId mangler');
    const cached = identifyCache.get(target.Id)?.results ?? [];
    const hit = cached.find((r) => Object.entries(providerIds).some(([k, v]) => r.ProviderIds?.[k] === v));
    const result = hit ?? { Name: target.Name, ProviderIds: providerIds, SearchProviderName: providerIds.Tmdb ? 'TheMovieDb' : undefined };
    const before = target.DateLastRefreshed;
    await jf('POST', `/Items/RemoteSearch/Apply/${target.Id}`, { query: { replaceAllImages: true }, body: result, timeoutMs: 120_000 });
    const key = Object.keys(providerIds)[0]!;
    await waitForRefresh(uid(req), target.Id, before, (d) => d.ProviderIds?.[key] === providerIds[key]);
    await reapplyLocks(uid(req), target.Id).catch(() => undefined);
    forgetItem(target.Id);
    return detailById(uid(req), p.id!, true);
  }, { admin: true });

  on('POST', '/api/items/:id/refresh', async (req, _r, p) => {
    const d = await getDto(uid(req), p.id!, { fresh: true });
    await jf('POST', `/Items/${d.Id}/Refresh`, {
      query: { metadataRefreshMode: 'FullRefresh', imageRefreshMode: 'FullRefresh', replaceAllMetadata: true, replaceAllImages: true, recursive: d.Type === 'Series' || d.Type === 'Season' },
    });
    await waitForRefresh(uid(req), d.Id, d.DateLastRefreshed, undefined, 15_000);
    await reapplyLocks(uid(req), d.Id).catch(() => undefined);
    return detailById(uid(req), d.Id, true);
  }, { admin: true });

  on('PATCH', '/api/items/:id', async (req, _r, p) => {
    const id = await patchItem(uid(req), p.id!, (req.body ?? {}) as Record<string, unknown>);
    return detailById(uid(req), id, true);
  }, { admin: true });

  on('POST', '/api/items/:id/unlock', async (req, _r, p) => {
    const fields = ((req.body as any)?.fields ?? []) as string[];
    const d = await getDto(uid(req), p.id!, { fresh: true, fields: [...DETAIL_FIELDS, 'Tags'] });
    const remove = new Set(fields.map((f) => LOCK_FIELDS[f]).filter(Boolean));
    const body = { ...updateBody(d), LockedFields: (d.LockedFields ?? []).filter((f: string) => !remove.has(f)) };
    await jf('POST', `/Items/${d.Id}`, { body });
    for (const f of fields) run('DELETE FROM jf_locks WHERE item_id = ? AND field = ?', d.Id, f);
    return detailById(uid(req), d.Id, true);
  }, { admin: true });

  // ---- Images (public, ids are unguessable) ----
  on('GET', '/api/images/items/:id/:kind', async (req, reply, p) => {
    const kind = p.kind as Kind;
    if (!['poster', 'backdrop', 'logo', 'thumb'].includes(kind)) throw notFound();
    let refs = cachedRefs(p.id!);
    // Klienten ber om en annen versjon enn den vi husker: bildet er byttet i Jellyfin, slå opp på nytt.
    const asked = askedVersion(req);
    if (refs && asked && refs[kind] && imgVersion(refs[kind]!.tag) !== asked) refs = null;
    if (!refs) {
      if (!/^[0-9a-f]{32}$/i.test(p.id!)) throw notFound();
      const r = await jf<ItemsResult>('GET', '/Items', { query: { ids: p.id, enableImageTypes: IMAGE_TYPES, fields: 'ParentId', recursive: true } });
      if (!r.Items[0]) throw notFound();
      refs = imageRefs(r.Items[0]);
    }
    const ref = refs[kind];
    if (!ref) throw notFound('Bilde mangler');
    const w = width((req.query as any).w);
    return sendJfImage(req, reply, `/Items/${ref.id}/Images/${ref.type}${ref.type === 'Backdrop' ? '/0' : ''}`, ref.tag, w);
  });

  on('GET', '/api/images/people/:id', async (req, reply, p) => {
    if (!/^[0-9a-f]{32}$/i.test(p.id!)) throw notFound();
    let tag = personTag(p.id!);
    const asked = askedVersion(req);
    if (tag && asked && imgVersion(tag) !== asked) tag = null;
    if (!tag) {
      const r = await itemById(p.id!, 'ParentId').catch(() => null);
      tag = r?.ImageTags?.Primary ?? null;
    }
    if (!tag) throw notFound('Bilde mangler');
    return sendJfImage(req, reply, `/Items/${p.id}/Images/Primary`, tag, width((req.query as any).w));
  });

  // ---- Segments ----
  on('GET', '/api/items/:id/segments', async (_req, _r, p) => segmentsFor(p.id!));

  on('PUT', '/api/items/:id/segments', async (req, _r, p) => {
    const raw = (req.body as any)?.segments;
    if (!Array.isArray(raw)) throw badRequest('segments mangler');
    const d = await getDto(uid(req), p.id!);
    const segs = raw.filter(
      (s: any) => ['intro', 'recap', 'credits', 'preview', 'commercial'].includes(s.type) && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start,
    );
    // Jellyfin 10.11 has no API to write media segments – manual segments are Skjold overrides.
    tx(() => {
      run('DELETE FROM jf_segments WHERE item_id = ?', d.Id);
      for (const s of segs) run('INSERT INTO jf_segments (item_id, id, type, start, "end", created_at) VALUES (?, ?, ?, ?, ?, ?)', d.Id, newId(), s.type, s.start, s.end, now());
      run('INSERT INTO jf_segment_overrides (item_id, updated_at) VALUES (?, ?) ON CONFLICT(item_id) DO UPDATE SET updated_at = excluded.updated_at', d.Id, now());
    });
    return segmentsFor(d.Id);
  }, { admin: true });

  on('POST', '/api/items/:id/detect-segments', async (req, _r, p) => {
    const d = await getDto(uid(req), p.id!);
    // Use Jellyfin's segment providers (chapters, Intro Skipper plugin …): drop Skjold overrides and run the task
    const ids = d.Type === 'Series' || d.Type === 'Season'
      ? (await episodesOf(uid(req), d.SeriesId ?? d.Id, d.Type === 'Season' ? { seasonId: d.Id } : {})).map((e) => e.Id)
      : [d.Id];
    for (const id of ids) {
      run('DELETE FROM jf_segment_overrides WHERE item_id = ?', id);
      run('DELETE FROM jf_segments WHERE item_id = ?', id);
    }
    // …and Skjold's own detection (chapters + audio fingerprints) for the seasons involved
    const { queueSeasonsOf } = await import('./analysis.js');
    await queueSeasonsOf(ids).catch((e) => console.warn(`[engine] markører: ${e?.message ?? e}`));
    const tasks = await jf<Dto[]>('GET', '/ScheduledTasks').catch(() => [] as Dto[]);
    const t =
      tasks.find((x) => /intro|credits|segment/i.test(`${x.Key} ${x.Name}`) && !/clean/i.test(x.Key ?? '')) ?? null;
    if (t) await jf('POST', `/ScheduledTasks/Running/${t.Id}`).catch(() => undefined);
    else await jf('POST', `/Items/${d.Id}/Refresh`, { query: { recursive: true, metadataRefreshMode: 'Default', imageRefreshMode: 'Default' } });
    return { taskId: t ? `jf:${t.Id}` : `jf:refresh:${d.Id}` };
  }, { admin: true });
}

export { HttpError };
