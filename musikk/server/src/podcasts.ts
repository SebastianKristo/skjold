/**
 * Podkaster: søk og topplister fra Apple Podcasts (åpent, uten nøkkel), episoder fra podkastens egen RSS-feed.
 * Lyden spilles rett fra utgiverens server, som i alle podkastapper.
 */
import { XMLParser } from 'fast-xml-parser';
import { isNrk, nrkFeed } from './nrk.js';

export interface PodcastShow {
  feedUrl: string;
  title: string;
  author?: string;
  image?: string;
  description?: string;
  link?: string;
  categories?: string[];
}

export interface PodcastEpisode {
  guid: string;
  feedUrl: string;
  title: string;
  description?: string;
  publishedAt?: string;
  durationSec?: number;
  audioUrl: string;
  image?: string;
  season?: number;
  episode?: number;
}

export interface PodcastFeed extends PodcastShow {
  episodes: PodcastEpisode[];
}

const UA = 'Skjold Klang/1.0 (podcast)';
const FEED_TTL = 30 * 60_000;
const feedCache = new Map<string, { at: number; feed: PodcastFeed }>();

type FetchLike = typeof fetch;

/** «01:02:03», «62:03» eller sekunder → sekunder. */
export function parseDuration(v: unknown): number | undefined {
  if (v == null || v === '') return undefined;
  const s = String(v).trim();
  if (/^\d+$/.test(s)) return Number(s);
  const parts = s.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return undefined;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

const text = (v: unknown): string | undefined => {
  if (v == null) return undefined;
  if (typeof v === 'string' || typeof v === 'number') return String(v).trim() || undefined;
  if (typeof v === 'object' && v && '#text' in v) return text((v as Record<string, unknown>)['#text']);
  return undefined;
};
const arr = <T>(v: T | T[] | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);
// HTML til ren tekst: linjeskift, tagger bort, og tegnkoder (også tallkoder som &#10; og &#x27;) gjort om.
const stripHtml = (s?: string) => s
  ?.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&amp;/g, '&')
  .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/** Les en RSS-feed (iTunes-utvidelsene brukes for bilde, varighet og sesong). */
export function parseFeed(xml: string, feedUrl: string): PodcastFeed {
  const p = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', processEntities: true, htmlEntities: true });
  const doc = p.parse(xml) as Record<string, any>;
  const ch = doc?.rss?.channel;
  if (!ch) throw new Error('Ikke en podkast-feed (fant ikke <rss><channel>)');
  const showImage = ch['itunes:image']?.['@href'] ?? text(ch.image?.url);
  const episodes: PodcastEpisode[] = [];
  for (const it of arr(ch.item)) {
    const enc = arr(it.enclosure).find((e: any) => e?.['@url']);
    if (!enc) continue;
    const audioUrl = String(enc['@url']);
    episodes.push({
      guid: text(it.guid) ?? audioUrl,
      feedUrl,
      title: text(it.title) ?? 'Uten tittel',
      description: stripHtml(text(it['content:encoded']) ?? text(it.description) ?? text(it['itunes:summary'])),
      publishedAt: it.pubDate ? new Date(text(it.pubDate)!).toISOString() : undefined,
      durationSec: parseDuration(text(it['itunes:duration'])),
      audioUrl,
      image: it['itunes:image']?.['@href'] ?? showImage,
      season: Number(text(it['itunes:season'])) || undefined,
      episode: Number(text(it['itunes:episode'])) || undefined,
    });
  }
  episodes.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  return {
    feedUrl,
    title: text(ch.title) ?? 'Podkast',
    author: text(ch['itunes:author']) ?? text(ch.managingEditor),
    image: showImage,
    description: stripHtml(text(ch.description) ?? text(ch['itunes:summary'])),
    link: text(ch.link),
    categories: arr(ch['itunes:category']).map((c: any) => c?.['@text']).filter(Boolean),
    episodes,
  };
}

export async function getFeed(feedUrl: string, fetchImpl: FetchLike = fetch, force = false): Promise<PodcastFeed> {
  const hit = feedCache.get(feedUrl);
  if (hit && !force && Date.now() - hit.at < FEED_TTL) return hit.feed;
  if (isNrk(feedUrl)) {
    const feed = await nrkFeed(feedUrl, fetchImpl);
    feedCache.set(feedUrl, { at: Date.now(), feed });
    return feed;
  }
  const res = await fetchImpl(feedUrl, { headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml, text/xml, */*' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Feeden svarte ${res.status}`);
  const feed = parseFeed(await res.text(), feedUrl);
  feedCache.set(feedUrl, { at: Date.now(), feed });
  return feed;
}

interface ItunesResult {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  feedUrl?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  primaryGenreName?: string;
}

const fromItunes = (r: ItunesResult): PodcastShow | null =>
  r.feedUrl
    ? { feedUrl: r.feedUrl, title: r.collectionName ?? 'Podkast', author: r.artistName, image: r.artworkUrl600 ?? r.artworkUrl100, categories: r.primaryGenreName ? [r.primaryGenreName] : [] }
    : null;

/** Søk i Apple Podcasts-katalogen (norske resultater først). */
export async function searchPodcasts(q: string, fetchImpl: FetchLike = fetch): Promise<PodcastShow[]> {
  if (/^https?:\/\//i.test(q.trim())) {
    // Lim inn en feed-adresse direkte.
    const f = await getFeed(q.trim(), fetchImpl);
    const { episodes: _e, ...show } = f;
    return [show];
  }
  const res = await fetchImpl(`https://itunes.apple.com/search?${new URLSearchParams({ media: 'podcast', entity: 'podcast', term: q, country: 'NO', limit: '25' })}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Apple Podcasts svarte ${res.status}`);
  const body = (await res.json()) as { results?: ItunesResult[] };
  return (body.results ?? []).map(fromItunes).filter((x): x is PodcastShow => Boolean(x));
}

const topCache = new Map<string, { at: number; shows: PodcastShow[] }>();

/**
 * Mest populære podkaster akkurat nå (Apple), med feed-adresser. `country`: «no» (Norge) eller f.eks. «us»
 * (internasjonalt, engelskspråklig). Bufres i 6 timer.
 */
export async function topPodcasts(fetchImpl: FetchLike = fetch, country = 'no'): Promise<PodcastShow[]> {
  const cc = /^[a-z]{2}$/.test(country) ? country : 'no';
  const hit = topCache.get(cc);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.shows;
  const res = await fetchImpl(`https://rss.marketingtools.apple.com/api/v2/${cc}/podcasts/top/30/podcasts.json`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Apple-topplisten svarte ${res.status}`);
  const ids = (((await res.json()) as { feed?: { results?: { id: string }[] } }).feed?.results ?? []).map((r) => r.id);
  if (!ids.length) return [];
  const look = await fetchImpl(`https://itunes.apple.com/lookup?${new URLSearchParams({ id: ids.join(','), country: cc.toUpperCase(), entity: 'podcast' })}`, { signal: AbortSignal.timeout(10_000) });
  const results = ((await look.json()) as { results?: ItunesResult[] }).results ?? [];
  const byId = new Map(results.map((r) => [String(r.collectionId), r]));
  const shows = ids.map((id) => byId.get(id)).filter(Boolean).map((r) => fromItunes(r!)).filter((x): x is PodcastShow => Boolean(x));
  topCache.set(cc, { at: Date.now(), shows });
  return shows;
}
