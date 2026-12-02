/**
 * Ekte episodenavn fra TMDB når tittelen bare er «Episode 3» (mange norske serier, f.eks. julekalendere, har ikke
 * norske titler hos TMDB, og da står standardteksten igjen). Én henting per sesong (`/tv/{id}/season/{n}`) i
 * serverens språk, så norsk (no-NO) for nb/nn, så en-US. Bufret i en uke; uten nøkkel skjer ingenting.
 */
import { getSettings } from '../settings.js';
import { tmdbEnabled, tmdbGet, TmdbNotFound } from './tmdb.js';

/** «Episode 3», «Ep. 3», «Del 3», «Part 3» eller tom (ren – testet). */
const GENERIC = /^(episode|episod|ep\.?|del|part)\s*\d+$/i;
export function isGenericEpisodeTitle(title: string | null | undefined): boolean {
  const t = String(title ?? '').trim();
  return !t || GENERIC.test(t);
}

/** Språkene vi prøver, i rekkefølge (ren – testet): serverens språk, norsk for nb/nn, så engelsk. */
export function episodeNameLanguages(lang: string | null | undefined): string[] {
  const l = lang || 'nb-NO';
  const out = [l];
  if (/^(nb|nn|no)\b/i.test(l)) out.push('no-NO');
  out.push('en-US');
  return [...new Set(out)];
}

/** Episodenummer → navn, bare navn som ikke er generiske (ren – testet). Første språk som har et navn vinner. */
export function mergeEpisodeNames(into: Map<number, string>, episodes: unknown) {
  if (!Array.isArray(episodes)) return into;
  for (const e of episodes as { episode_number?: unknown; name?: unknown }[]) {
    const n = Number(e?.episode_number);
    const name = typeof e?.name === 'string' ? e.name.trim() : '';
    if (Number.isInteger(n) && !into.has(n) && !isGenericEpisodeTitle(name)) into.set(n, name);
  }
  return into;
}

interface Entry {
  at: number;
  ttl: number;
  names: Map<number, string> | null;
  p: Promise<Map<number, string> | null>;
}
const seasons = new Map<string, Entry>();
const WEEK = 7 * 24 * 3600_000;

/** Navnene i en sesong hvis de allerede er hentet (null = ikke hentet ennå eller feilet). */
export function cachedSeasonNames(tvId: number, season: number): Map<number, string> | null {
  const e = seasons.get(`${tvId}:${season}`);
  return e && Date.now() - e.at < e.ttl ? e.names : null;
}

/** Henter (eller gjenbruker) navnene i en sesong. Løser alltid – null uten nøkkel eller ved feil. */
export function seasonEpisodeNames(tvId: number, season: number): Promise<Map<number, string> | null> {
  if (!tvId || !Number.isInteger(season) || !tmdbEnabled()) return Promise.resolve(null);
  const key = `${tvId}:${season}`;
  const hit = seasons.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.p;
  const entry: Entry = { at: Date.now(), ttl: WEEK, names: null, p: Promise.resolve(null) };
  entry.p = (async () => {
    const names = new Map<number, string>();
    let total = 0;
    for (const language of episodeNameLanguages(getSettings().metadataLanguage)) {
      const d = await tmdbGet<{ episodes?: unknown[] }>(`/tv/${tvId}/season/${season}`, { language });
      total = Math.max(total, Array.isArray(d.episodes) ? d.episodes.length : 0);
      mergeEpisodeNames(names, d.episodes);
      if (total && names.size >= total) break;
    }
    entry.names = names;
    return names;
  })().catch((e) => {
    // Sesongen finnes ikke hos TMDB: husk det et døgn. Andre feil: prøv igjen om ti minutter.
    entry.names = e instanceof TmdbNotFound ? new Map() : null;
    entry.ttl = e instanceof TmdbNotFound ? 24 * 3600_000 : 10 * 60_000;
    return entry.names;
  });
  seasons.set(key, entry);
  if (seasons.size > 5000) seasons.clear();
  return entry.p;
}

/** Glem alt (tester, og når TMDB-nøkkelen eller språket endres). */
export function forgetEpisodeNames() {
  seasons.clear();
}

/** Navnet på en episode (og på dobbeltepisoder «A / B»), eller null. */
export function episodeNameFrom(names: Map<number, string> | null, episode: number | null | undefined, end?: number | null): string | null {
  if (!names || episode == null) return null;
  const a = names.get(episode);
  if (!a) return null;
  const b = end != null && end !== episode ? names.get(end) : undefined;
  return b ? `${a} / ${b}` : a;
}
