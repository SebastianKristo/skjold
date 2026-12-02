/**
 * Bytter generiske episodetitler («Episode 3») med ekte navn fra TMDB i alt motoren svarer med: sesongens episoder,
 * episodedetaljen, Hjem-radene, «Neste episode», spillekøen og kalenderen. Kjøres én gang per svar (router.ts) og
 * finner episodene i svaret selv, så hver rute slipper å huske det.
 *
 * Raskt: navn fra bufferen brukes med en gang. Mangler de, hentes hver sesong én gang (i batch, i bakgrunnen), og
 * svaret venter høyst `waitMs`. Det som ikke rakk fram, kommer neste gang. Uten TMDB-nøkkel skjer ingenting.
 */
import { tmdbEnabled } from '../../metadata/tmdb.js';
import { cachedSeasonNames, episodeNameFrom, isGenericEpisodeTitle, seasonEpisodeNames } from '../../metadata/tmdbEpisodeNames.js';
import { itemById } from './items.js';

interface EpisodeLike {
  type: 'episode';
  title: string;
  titleIsGeneric?: boolean;
  showId: string;
  seasonNumber: number;
  episodeNumber: number;
  episodeEnd?: number | null;
}

const isPlain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && (Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype);

/** Episodene med generisk tittel i et svar (ren – testet). Går høyst 6 nivåer ned. */
export function genericEpisodesIn(out: unknown, found: EpisodeLike[] = [], depth = 0, seen = new Set<object>()): EpisodeLike[] {
  if (depth > 6 || !isPlain(out) || seen.has(out)) return found;
  seen.add(out);
  if (Array.isArray(out)) {
    for (const x of out) genericEpisodesIn(x, found, depth + 1, seen);
    return found;
  }
  const o = out as Record<string, any>;
  if (
    o.type === 'episode' && typeof o.showId === 'string' && o.showId &&
    Number.isInteger(o.seasonNumber) && Number.isInteger(o.episodeNumber) && isGenericEpisodeTitle(o.title)
  ) {
    found.push(o as EpisodeLike);
  }
  for (const v of Object.values(o)) if (isPlain(v)) genericEpisodesIn(v, found, depth + 1, seen);
  return found;
}

// Jellyfin-serie → TMDB-id (bufret en time; null = serien har ingen TMDB-id)
const seriesTmdb = new Map<string, { at: number; p: Promise<number | null> }>();
function tmdbIdOfSeries(seriesId: string): Promise<number | null> {
  const hit = seriesTmdb.get(seriesId);
  if (hit && Date.now() - hit.at < 3600_000) return hit.p;
  const p = itemById(seriesId, 'ProviderIds')
    .then((d) => {
      const n = Number(d?.ProviderIds?.Tmdb);
      return Number.isInteger(n) && n > 0 ? n : null;
    })
    .catch(() => {
      seriesTmdb.delete(seriesId);
      return null;
    });
  seriesTmdb.set(seriesId, { at: Date.now(), p });
  if (seriesTmdb.size > 5000) seriesTmdb.clear();
  return p;
}
const knownTmdb = new Map<string, number | null>();

export interface FillOptions {
  /** Hvor lenge svaret høyst venter på TMDB (ms). Resten hentes i bakgrunnen. */
  waitMs?: number;
  /** Jellyfin-serie → TMDB-id (byttes ut i testene). */
  tmdbIdFor?: (showId: string) => Promise<number | null>;
}

/** Setter ekte navn på generiske episoder i `out` (endrer objektene). Feiler aldri. */
export async function fillEpisodeNames(out: unknown, opts: FillOptions = {}): Promise<void> {
  if (!tmdbEnabled()) return;
  const eps = genericEpisodesIn(out);
  if (!eps.length) return;
  const resolve = opts.tmdbIdFor ?? tmdbIdOfSeries;
  const apply = () => {
    for (const e of eps) {
      const tv = knownTmdb.get(e.showId);
      if (!tv) continue;
      const name = episodeNameFrom(cachedSeasonNames(tv, e.seasonNumber), e.episodeNumber, e.episodeEnd);
      if (name) {
        e.title = name;
        e.titleIsGeneric = false;
      }
    }
  };
  // Én henting per sesong, alle sesongene samtidig
  const groups = new Map<string, { showId: string; season: number }>();
  for (const e of eps) groups.set(`${e.showId}:${e.seasonNumber}`, { showId: e.showId, season: e.seasonNumber });
  const pending: Promise<unknown>[] = [];
  for (const g of groups.values()) {
    const tv = knownTmdb.get(g.showId);
    if (tv && cachedSeasonNames(tv, g.season)) continue;
    pending.push(
      resolve(g.showId)
        .then((id) => {
          knownTmdb.set(g.showId, id);
          if (knownTmdb.size > 5000) knownTmdb.clear();
          return id ? seasonEpisodeNames(id, g.season) : null;
        })
        .catch(() => null),
    );
  }
  if (pending.length) {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.allSettled(pending),
      new Promise<void>((r) => {
        timer = setTimeout(r, opts.waitMs ?? 800);
        timer.unref?.();
      }),
    ]);
    clearTimeout(timer);
  }
  apply();
}

/** For testene: glem seriene. */
export function forgetSeriesTmdb() {
  seriesTmdb.clear();
  knownTmdb.clear();
}
