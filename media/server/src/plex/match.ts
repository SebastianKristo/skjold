/**
 * Matching mellom Plex og Jellyfin (docs/PLEX-SYNK.md «Matching»). Rene funksjoner – testes uten nett.
 *
 *  Filmer:   IMDb → TMDB → TVDB → fil-sti
 *  Episoder: episodens egne ID-er (IMDb / TVDB / TMDB) → serie-ID + sesong/episode → fil-sti
 *
 * Fil-stien er siste reserve: Plex og Jellyfin kjører ofte i hver sin container med ulike monteringspunkter, så hele
 * stien prøves først, deretter de to siste leddene (mappe/fil) – bare når de er unike.
 */
import type { WatchState } from './store.js';

export interface ProviderIds {
  imdb?: string;
  tmdb?: string;
  tvdb?: string;
}

export interface PlexItem {
  ratingKey: string;
  kind: 'movie' | 'episode';
  title: string;
  ids: ProviderIds;
  /** Episoder: seriens ratingKey, sesong og episode */
  showKey?: string;
  season?: number;
  episode?: number;
  /** Seriens ID-er fra en gammel agent (thetvdb://<serie>/<s>/<e>) */
  legacyShow?: ProviderIds;
  files: string[];
  state: WatchState;
}

export interface JfItem {
  id: string;
  kind: 'movie' | 'episode' | 'series';
  title: string;
  ids: ProviderIds;
  seriesId?: string;
  season?: number;
  episode?: number;
  path?: string;
  state?: WatchState;
}

/** Leser Plex' Guid-liste (includeGuids=1) og den gamle `guid`-verdien fra eldre agenter. */
export function parseGuids(meta: { guid?: string; Guid?: { id: string }[] }): { ids: ProviderIds; legacyShow?: ProviderIds; season?: number; episode?: number } {
  const ids: ProviderIds = {};
  for (const g of meta.Guid ?? []) {
    const m = /^(imdb|tmdb|tvdb):\/\/(.+)$/.exec(String(g.id ?? ''));
    if (m) ids[m[1] as keyof ProviderIds] ??= m[2]!.trim();
  }
  const legacy = /^com\.plexapp\.agents\.(imdb|themoviedb|thetvdb|tvdb)(?:\.\w+)?:\/\/([^?]+)/.exec(String(meta.guid ?? ''));
  if (!legacy) return { ids };
  const agent = legacy[1] === 'themoviedb' ? 'tmdb' : legacy[1] === 'imdb' ? 'imdb' : 'tvdb';
  const parts = legacy[2]!.split('/');
  if (parts.length === 3 && agent !== 'imdb') {
    // Episode fra en gammel agent: <serie-id>/<sesong>/<episode>
    return { ids, legacyShow: { [agent]: parts[0] }, season: Number(parts[1]), episode: Number(parts[2]) };
  }
  ids[agent] ??= parts[0];
  return { ids };
}

const pad = (n: number | undefined) => String(n ?? 0).padStart(2, '0');
export const episodeLabel = (show: string, s?: number, e?: number) => `${show} S${pad(s)}E${pad(e)}`;

/** Plex-metadata (fra /library/sections/…/all eller /library/metadata/…) → PlexItem. */
export function plexItem(m: any): PlexItem | null {
  const kind = m?.type === 'movie' ? 'movie' : m?.type === 'episode' ? 'episode' : null;
  if (!kind || m.ratingKey == null) return null;
  const g = parseGuids(m);
  const files = (m.Media ?? []).flatMap((x: any) => (x.Part ?? []).map((p: any) => String(p.file ?? ''))).filter(Boolean);
  const season = m.parentIndex != null ? Number(m.parentIndex) : g.season;
  const episode = m.index != null ? Number(m.index) : g.episode;
  return {
    ratingKey: String(m.ratingKey),
    kind,
    title: kind === 'episode' ? episodeLabel(String(m.grandparentTitle ?? 'Serie'), season, episode) : `${m.title ?? 'Film'}${m.year ? ` (${m.year})` : ''}`,
    ids: g.ids,
    showKey: m.grandparentRatingKey != null ? String(m.grandparentRatingKey) : undefined,
    season,
    episode,
    legacyShow: g.legacyShow,
    files,
    state: plexState(m),
  };
}

/** viewCount / viewOffset / lastViewedAt → normalisert tilstand. */
export function plexState(m: any): WatchState {
  const count = Number(m?.viewCount ?? 0) || 0;
  const posMs = Math.max(0, Number(m?.viewOffset ?? 0) || 0);
  // viewCount gjelder tidligere visninger. En ny påbegynt visning må kunne fortsette.
  return {
    played: count > 0 && posMs <= 10_000,
    posMs,
    count,
    at: Math.max(Number(m?.lastViewedAt ?? 0) || 0, 0) * 1000,
  };
}

/** Jellyfin-DTO → JfItem. */
export function jfItem(d: any): JfItem | null {
  const kind = d?.Type === 'Movie' ? 'movie' : d?.Type === 'Episode' ? 'episode' : d?.Type === 'Series' ? 'series' : null;
  if (!kind || !d.Id) return null;
  const p = d.ProviderIds ?? {};
  const ids: ProviderIds = {};
  for (const [k, v] of Object.entries(p)) {
    const key = k.toLowerCase();
    if ((key === 'imdb' || key === 'tmdb' || key === 'tvdb') && v) ids[key] = String(v);
  }
  return {
    id: String(d.Id),
    kind,
    title: kind === 'episode' ? episodeLabel(String(d.SeriesName ?? 'Serie'), d.ParentIndexNumber, d.IndexNumber) : String(d.Name ?? ''),
    ids,
    seriesId: d.SeriesId ?? undefined,
    season: d.ParentIndexNumber ?? undefined,
    episode: d.IndexNumber ?? undefined,
    path: d.Path ?? d.MediaSources?.[0]?.Path ?? undefined,
    state: d.UserData ? jfState(d.UserData) : undefined,
  };
}

/** Jellyfin-datoer er UTC; mangler sonen (noen databaser lagrer uten), tolkes de som UTC – ikke serverens lokaltid. */
export function jfDate(v: unknown): number {
  if (!v) return 0;
  const s = String(v);
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isFinite(t) ? t : 0;
}

export function jfState(u: any): WatchState {
  const at = jfDate(u?.LastPlayedDate);
  return {
    played: !!u?.Played,
    posMs: Math.round((Number(u?.PlaybackPositionTicks ?? 0) || 0) / 10_000),
    count: Number(u?.PlayCount ?? 0) || 0,
    at: Number.isFinite(at) ? at : 0,
  };
}

const tail = (p: string) => p.replace(/\\/g, '/').split('/').filter(Boolean).slice(-2).join('/').toLowerCase();

export interface JfIndex {
  movie: Map<string, string>;
  episode: Map<string, string>;
  series: Map<string, string>;
  sxe: Map<string, string>;
  path: Map<string, string>;
  tail: Map<string, string | null>;
  titles: Map<string, string>;
}

export function buildJfIndex(items: JfItem[]): JfIndex {
  const ix: JfIndex = { movie: new Map(), episode: new Map(), series: new Map(), sxe: new Map(), path: new Map(), tail: new Map(), titles: new Map() };
  // Filmer og episoder uten fil (Jellyfin viser «manglende episoder» fra metadata) kan ikke spilles og kommer aldri i
  // «Fortsett å se». Har et element med fil samme ID eller SxE, er det det som skal få visningsstatusen.
  const hasFile = new Set(items.filter((it) => it.kind !== 'series' && it.path).map((it) => it.id));
  const put = (m: Map<string, string>, key: string, it: JfItem) => {
    const prev = m.get(key);
    if (prev && it.kind !== 'series' && hasFile.has(prev) && !hasFile.has(it.id)) return;
    m.set(key, it.id);
  };
  for (const it of items) {
    ix.titles.set(it.id, it.title);
    const target = it.kind === 'movie' ? ix.movie : it.kind === 'episode' ? ix.episode : ix.series;
    for (const [k, v] of Object.entries(it.ids)) if (v) put(target, `${k}:${String(v).toLowerCase()}`, it);
    if (it.kind === 'episode' && it.seriesId && it.season != null && it.episode != null) put(ix.sxe, `${it.seriesId}:${it.season}:${it.episode}`, it);
    if (it.kind !== 'series' && it.path) {
      ix.path.set(it.path, it.id);
      const t = tail(it.path);
      ix.tail.set(t, ix.tail.has(t) && ix.tail.get(t) !== it.id ? null : it.id);
    }
  }
  return ix;
}

const ORDER: (keyof ProviderIds)[] = ['imdb', 'tmdb', 'tvdb'];
const EP_ORDER: (keyof ProviderIds)[] = ['imdb', 'tvdb', 'tmdb'];

/**
 * Finn Jellyfin-elementet for et Plex-element. `shows` er seriens ID-er per ratingKey (fra type=2-listen).
 * Gir { id, by } eller null.
 */
export function matchItem(p: PlexItem, ix: JfIndex, shows: Map<string, ProviderIds>): { id: string; by: string } | null {
  if (p.kind === 'movie') {
    for (const k of ORDER) {
      const v = p.ids[k];
      const id = v && ix.movie.get(`${k}:${v.toLowerCase()}`);
      if (id) return { id, by: k };
    }
  } else {
    for (const k of EP_ORDER) {
      const v = p.ids[k];
      const id = v && ix.episode.get(`${k}:${v.toLowerCase()}`);
      if (id) return { id, by: k };
    }
    const showIds = { ...(p.legacyShow ?? {}), ...((p.showKey && shows.get(p.showKey)) || {}) };
    if (p.season != null && p.episode != null) {
      for (const k of ORDER) {
        const v = showIds[k];
        const sid = v && ix.series.get(`${k}:${v.toLowerCase()}`);
        const id = sid && ix.sxe.get(`${sid}:${p.season}:${p.episode}`);
        if (id) return { id, by: 'episode' };
      }
    }
  }
  for (const f of p.files) {
    const id = ix.path.get(f);
    if (id) return { id, by: 'path' };
  }
  for (const f of p.files) {
    const id = ix.tail.get(tail(f));
    if (id) return { id, by: 'path' };
  }
  return null;
}
