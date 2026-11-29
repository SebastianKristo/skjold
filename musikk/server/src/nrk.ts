/**
 * NRK Radio: podkaster og radioprogrammer fra NRKs åpne API (psapi.nrk.no), uten innlogging.
 * Programmene får feed-adresser som «nrk:podcast:abels_taarn», og lyden hentes via serveren
 * (/api/podcasts/nrk/audio/…), som slår opp den ferske lydadressen hos NRK.
 */
import type { PodcastEpisode, PodcastFeed, PodcastShow } from './podcasts.js';

type FetchLike = typeof fetch;
const API = 'https://psapi.nrk.no';
export const NRK_PREFIX = 'nrk:';
export const isNrk = (feedUrl: string) => feedUrl.startsWith(NRK_PREFIX);

/** «nrk:podcast:abels_taarn» → { type: 'podcast', id: 'abels_taarn' } */
export function nrkRef(feedUrl: string): { type: 'podcast' | 'series'; id: string } {
  const [, type, id] = feedUrl.split(':');
  if ((type !== 'podcast' && type !== 'series') || !/^[\w-]+$/.test(id ?? '')) throw new Error('Ugyldig NRK-adresse');
  return { type, id };
}

type Img = { url?: string; uri?: string; href?: string; imageUrl?: string; width?: number; pixelWidth?: number };
/** NRK gir bilder i litt ulike former (url/uri, width/pixelWidth, eller bare tekst); velg et rundt `want` piksler bredt. */
const pick = (list?: (Img | string)[] | Img | null, want = 600): string | undefined => {
  if (!list) return undefined;
  const arr = Array.isArray(list) ? list : [list];
  const items = arr
    .map((x) => (typeof x === 'string' ? { src: x, w: 0 } : { src: x.url ?? x.uri ?? x.href ?? x.imageUrl, w: x.width ?? x.pixelWidth ?? 0 }))
    .filter((x): x is { src: string; w: number } => typeof x.src === 'string' && /^https?:/.test(x.src));
  if (!items.length) return undefined;
  return (items.find((x) => x.w >= want) ?? items.at(-1))!.src;
};

async function getJson<T>(path: string, fetchImpl: FetchLike): Promise<T> {
  const res = await fetchImpl(`${API}${path}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`NRK svarte ${res.status}`);
  return (await res.json()) as T;
}

interface SearchSeries { seriesId: string; type: string; title: string; description?: string; images?: (Img | string)[]; images_1_1?: (Img | string)[]; squareImage?: (Img | string)[]; image?: (Img | string)[] }

/** Søk i NRK Radio: podkaster og radioserier. */
export async function searchNrk(q: string, fetchImpl: FetchLike = fetch): Promise<PodcastShow[]> {
  const body = await getJson<{ results?: Record<string, unknown> }>(`/radio/search/search?${new URLSearchParams({ q, take: '12' })}`, fetchImpl);
  // Formen på svaret varierer litt; finn alle objekter med seriesId under «series» (og episodenes serier som reserve).
  const collect = (v: unknown, out: SearchSeries[] = []): SearchSeries[] => {
    if (Array.isArray(v)) v.forEach((x) => collect(x, out));
    else if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (typeof o.seriesId === 'string' && typeof o.title === 'string' && typeof o.type === 'string') out.push(o as unknown as SearchSeries);
      else Object.values(o).forEach((x) => collect(x, out));
    }
    return out;
  };
  let list = collect(body.results?.series);
  if (!list.length) {
    // Bare episoder? Bruk seriene de hører til.
    const eps = collect(body.results?.episodes) as (SearchSeries & { seriesTitle?: string })[];
    list = eps.map((e) => ({ ...e, type: 'podcast', title: e.seriesTitle ?? e.title }));
  }
  const seen = new Set<string>();
  const shows = list
    .filter((s) => (s.type === 'podcast' || s.type === 'series') && s.seriesId && !seen.has(s.seriesId) && seen.add(s.seriesId))
    .map((s) => ({
      feedUrl: `${NRK_PREFIX}${s.type}:${s.seriesId}`,
      title: s.title,
      author: 'NRK',
      description: s.description,
      image: pick(s.images_1_1) ?? pick(s.squareImage) ?? pick(s.images) ?? pick(s.image),
      categories: ['NRK Radio'],
    }));
  // Mangler søket bildet, hent det fra programsiden (samme bilde som appen viser på podkastsiden).
  await Promise.all(shows.filter((x) => !x.image).slice(0, 12).map(async (x) => {
    const { type, id } = nrkRef(x.feedUrl);
    const c = await getJson<{ series?: { squareImage?: Img[]; image?: Img[] }; squareImage?: Img[]; image?: Img[] }>(`/radio/catalog/${type}/${id}`, fetchImpl).catch(() => null);
    const s2 = c?.series ?? c;
    x.image = pick(s2?.squareImage) ?? pick(s2?.image);
  }));
  return shows;
}

interface NrkEpisode {
  episodeId: string;
  titles?: { title?: string; subtitle?: string };
  image?: Img[];
  squareImage?: Img[];
  durationInSeconds?: number;
  date?: string;
  availability?: { status?: string };
}

/** Episodene til et NRK-program, som en vanlig podkast-feed. */
export async function nrkFeed(feedUrl: string, fetchImpl: FetchLike = fetch): Promise<PodcastFeed> {
  const { type, id } = nrkRef(feedUrl);
  const [series, eps] = await Promise.all([
    getJson<{ series?: { titles?: { title?: string; subtitle?: string }; squareImage?: Img[]; image?: Img[]; category?: { name?: string } }; titles?: { title?: string; subtitle?: string }; squareImage?: Img[]; image?: Img[] }>(`/radio/catalog/${type}/${id}`, fetchImpl).catch(() => null),
    getJson<{ _embedded?: { episodes?: NrkEpisode[] | { _embedded?: { episodes?: NrkEpisode[] } } } }>(`/radio/catalog/${type}/${id}/episodes?pageSize=50&sort=desc`, fetchImpl),
  ]);
  const s = series?.series ?? series ?? {};
  const embedded = eps._embedded?.episodes;
  const list: NrkEpisode[] = Array.isArray(embedded) ? embedded : embedded?._embedded?.episodes ?? [];
  const showImage = pick(s.squareImage) ?? pick(s.image);
  const episodes: PodcastEpisode[] = list
    .filter((e) => e.episodeId && (e.availability?.status ?? 'available') === 'available')
    .map((e) => ({
      guid: `nrk-${e.episodeId}`,
      feedUrl,
      title: e.titles?.title ?? 'Episode',
      description: e.titles?.subtitle,
      publishedAt: e.date ? new Date(e.date).toISOString() : undefined,
      durationSec: e.durationInSeconds,
      audioUrl: `/api/podcasts/nrk/audio/${type}/${e.episodeId}`,
      image: pick(e.squareImage) ?? pick(e.image) ?? showImage,
    }));
  return {
    feedUrl,
    title: s.titles?.title ?? id,
    author: 'NRK',
    description: s.titles?.subtitle,
    image: showImage,
    categories: ['NRK Radio'],
    episodes,
  };
}

/** Den ferske lydadressen (mp3 for podkaster, HLS for radioprogrammer). */
export async function nrkAudio(type: 'podcast' | 'series', episodeId: string, fetchImpl: FetchLike = fetch): Promise<string> {
  if (!/^[\w-]+$/.test(episodeId)) throw new Error('Ugyldig episode');
  const kinds = type === 'podcast' ? ['podcast', 'program'] : ['program', 'podcast'];
  let last: Error | null = null;
  for (const k of kinds) {
    try {
      const m = await getJson<{ playable?: { assets?: { url: string }[] }; nonPlayable?: { endUserMessage?: string } | null }>(`/playback/manifest/${k}/${episodeId}`, fetchImpl);
      const url = m.playable?.assets?.[0]?.url;
      if (url) return url;
      last = new Error(m.nonPlayable?.endUserMessage ?? 'Episoden kan ikke spilles');
    } catch (err) {
      last = err as Error;
    }
  }
  throw last ?? new Error('Fant ikke lyden');
}
