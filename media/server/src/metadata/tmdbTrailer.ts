/**
 * Trailer fra TMDB når Jellyfin ikke har noen (RemoteTrailers er tom for mange titler). Bare offisielle YouTube-videoer
 * av typen «Trailer» (ellers «Teaser»), norsk først, så engelsk. Bufret i en uke; ingen nøkkel = ingen trailer.
 */
import { tmdbEnabled, tmdbGet } from './tmdb.js';

interface Video {
  site?: string;
  type?: string;
  key?: string;
  official?: boolean;
  iso_639_1?: string;
  published_at?: string;
}

/** Den beste traileren i lista (ren – testet): Trailer før Teaser, offisiell før uoffisiell, nyeste først. */
export function pickTrailer(videos: Video[] | null | undefined): string | null {
  const yt = (videos ?? []).filter((v) => v.site === 'YouTube' && typeof v.key === 'string' && /^[\w-]{6,20}$/.test(v.key));
  const rank = (v: Video) => (v.type === 'Trailer' ? 0 : v.type === 'Teaser' ? 1 : 9) * 2 + (v.official ? 0 : 1);
  const best = yt
    .filter((v) => rank(v) < 18)
    .sort((a, b) => rank(a) - rank(b) || String(b.published_at ?? '').localeCompare(String(a.published_at ?? '')))[0];
  return best ? `https://www.youtube.com/watch?v=${best.key}` : null;
}

const cache = new Map<string, { at: number; p: Promise<string | null> }>();
const WEEK = 7 * 24 * 3600_000;

export function tmdbTrailer(kind: 'movie' | 'tv', tmdbId: number | null): Promise<string | null> {
  if (!tmdbId || !tmdbEnabled()) return Promise.resolve(null);
  const key = `${kind}:${tmdbId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < WEEK) return hit.p;
  const p = tmdbGet<{ results?: Video[] }>(`/${kind}/${tmdbId}/videos`, { include_video_language: 'no,nb,en,null' })
    .then((r) => pickTrailer(r.results))
    .catch(() => null);
  cache.set(key, { at: Date.now(), p });
  return p;
}
