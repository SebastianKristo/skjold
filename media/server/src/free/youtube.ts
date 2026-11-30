/**
 * «Fra YouTube»: hele filmer som rettighetshaverne selv legger ut gratis (listen i channels.ts).
 *  - Uten nøkkel: de offentlige RSS-strømmene (https://www.youtube.com/feeds/videos.xml?channel_id=… / playlist_id=…).
 *  - Med YouTube Data API-nøkkel (valgfri): kanal-id fra @navn, lengden på videoene (filtrerer bort korte klipp) og søk
 *    i de godkjente kanalene.
 * Avspilling skjer alltid i YouTube sin egen innebygde spiller (youtube-nocookie.com). Skjold laster aldri ned video.
 */
import { cached, peekCached, putCached, TTL } from './cache.js';
import { DEFAULT_EXCLUDE, YOUTUBE_SOURCES, type YoutubeSource } from './channels.js';
import { errorText, getJson, getText, UpstreamError } from './http.js';
import { decodeEntities, norm, parseDuration } from './text.js';
import { SOURCE_LABEL, type FreeDetail, type FreeItem, type Licence, type SourceError } from './types.js';
import { HttpError } from '../util/misc.js';

const NAME = SOURCE_LABEL.youtube;
const API = 'https://www.googleapis.com/youtube/v3';
/** Hver video vi har vist huskes så lenge, så detaljsiden virker også når den har falt ut av RSS-strømmen. */
const REMEMBER_MS = 60 * 24 * 3600_000;

export const YOUTUBE_LICENCE: Licence = { code: 'youtube', label: 'Lagt ut gratis av rettighetshaveren', url: null };

export const isVideoId = (id: string) => /^[A-Za-z0-9_-]{11}$/.test(id);
export const embedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
export const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const ytThumb = (id: string, size: 'mq' | 'hq' = 'mq') => `https://i.ytimg.com/vi/${id}/${size}default.jpg`;

export interface FeedEntry {
  videoId: string;
  title: string;
  published: string | null;
  author: string | null;
  channelId: string | null;
  description: string | null;
}

const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  if (!m) return null;
  const raw = m[1]!.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1');
  return decodeEntities(raw).trim() || null;
};

/** Leser en YouTube-RSS-strøm (Atom). Ukjente eller ødelagte oppføringer hoppes over. */
export function parseYoutubeFeed(xml: string): { title: string | null; entries: FeedEntry[] } {
  if (typeof xml !== 'string' || !/<feed[\s>]/i.test(xml)) return { title: null, entries: [] };
  const head = xml.split(/<entry[\s>]/i)[0] ?? '';
  const entries: FeedEntry[] = [];
  const re = /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const e = m[1]!;
    const videoId = tag(e, 'yt:videoId') ?? (/<id>yt:video:([A-Za-z0-9_-]{11})<\/id>/.exec(e)?.[1] ?? null);
    const title = tag(e, 'media:title') ?? tag(e, 'title');
    if (!videoId || !isVideoId(videoId) || !title) continue;
    entries.push({
      videoId,
      title,
      published: tag(e, 'published'),
      author: tag(/<author>([\s\S]*?)<\/author>/i.exec(e)?.[1] ?? '', 'name'),
      channelId: tag(e, 'yt:channelId'),
      description: tag(e, 'media:description'),
    });
  }
  return { title: tag(head, 'title'), entries };
}

/** Kanal-id (UC…) fra HTML-en til en kanalside (youtube.com/@navn). */
export function channelIdFromHtml(html: string): string | null {
  const patterns = [
    /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})"/,
    /feeds\/videos\.xml\?channel_id=(UC[A-Za-z0-9_-]{22})/,
    /"externalId":"(UC[A-Za-z0-9_-]{22})"/,
    /"channelId":"(UC[A-Za-z0-9_-]{22})"/,
  ];
  for (const p of patterns) {
    const m = p.exec(html);
    if (m) return m[1]!;
  }
  return null;
}

/** Passer tittelen for denne kilden (ikke trailer/klipp, og eventuelt `include`)? */
export function acceptsTitle(src: Pick<YoutubeSource, 'include' | 'exclude'>, title: string): boolean {
  if (DEFAULT_EXCLUDE.test(title)) return false;
  if (src.exclude?.test(title)) return false;
  if (src.include && !src.include.test(title)) return false;
  return true;
}

/** «Sintel (2010) | Full Movie» → «Sintel». Årstall fra tittelen hvis det står der. */
export function cleanTitle(raw: string): { title: string; year: number | null } {
  const year = /\((19\d\d|20\d\d)\)/.exec(raw)?.[1];
  let t = raw
    .replace(/\s*[|–—-]\s*(free\s+)?full\s+(movie|film)s?\b.*$/i, '')
    .replace(/\s*[[(](free\s+)?full\s+(movie|film)[^\])]*[\])]/gi, '')
    .replace(/\s*[|–—]\s*(blender )?open (movie|film).*$/i, '')
    .replace(/\s*\((19\d\d|20\d\d)\)\s*/, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!t) t = raw.trim();
  return { title: t, year: year ? Number(year) : null };
}

async function resolveChannelId(src: YoutubeSource, apiKey: string): Promise<string | null> {
  if (src.channelId) return src.channelId;
  if (!src.handle) return null;
  const handle = src.handle.startsWith('@') ? src.handle : `@${src.handle}`;
  return cached(`youtube:handle:${handle.toLowerCase()}`, TTL.handle, async () => {
    if (apiKey) {
      const r = await getJson<{ items?: { id: string }[] }>(`${API}/channels?part=id&forHandle=${encodeURIComponent(handle)}&key=${encodeURIComponent(apiKey)}`, NAME);
      const id = r.items?.[0]?.id;
      if (id) return id;
    }
    // Uten nøkkel: les kanal-id-en fra kanalsiden. SOCS-informasjonskapselen hopper over samtykkesiden i EU.
    const html = await getText(`https://www.youtube.com/${encodeURIComponent(handle)}`, NAME, { headers: { Cookie: 'SOCS=CAI', 'Accept-Language': 'en' } });
    const id = channelIdFromHtml(html);
    if (!id) throw new UpstreamError(NAME, `Fant ikke YouTube-kanalen ${handle}`);
    return id;
  });
}

async function feedFor(src: YoutubeSource, apiKey: string): Promise<FeedEntry[]> {
  let url: string;
  if (src.playlistId) url = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(src.playlistId)}`;
  else if (src.user && !src.channelId && !src.handle) url = `https://www.youtube.com/feeds/videos.xml?user=${encodeURIComponent(src.user)}`;
  else {
    const id = await resolveChannelId(src, apiKey);
    if (!id) return [];
    url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(id)}`;
  }
  return cached(`youtube:feed:${url}`, TTL.feed, async () => parseYoutubeFeed(await getText(url, NAME)).entries);
}

/** Lengden (sekunder) per video fra Data API-et. Tomt kart uten nøkkel. */
async function durations(ids: string[], apiKey: string): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!apiKey || !ids.length) return out;
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const key = `youtube:dur:${chunk.join(',')}`;
    const r = await cached(key, TTL.detail, () =>
      getJson<{ items?: { id: string; contentDetails?: { duration?: string } }[] }>(`${API}/videos?part=contentDetails&id=${chunk.join(',')}&key=${encodeURIComponent(apiKey)}`, NAME),
    );
    for (const it of r.items ?? []) {
      const d = parseDuration(it.contentDetails?.duration);
      if (d) out.set(it.id, d);
    }
  }
  return out;
}

function toItem(src: YoutubeSource, e: FeedEntry, runtime: number | null): FreeItem {
  const { title, year } = cleanTitle(e.title);
  return {
    id: `youtube:${e.videoId}`,
    source: 'youtube',
    sourceId: e.videoId,
    title,
    year: year ?? null,
    overview: e.description ? e.description.slice(0, 1500) : null,
    runtime,
    posterUrl: null,
    thumbUrl: ytThumb(e.videoId),
    licence: YOUTUBE_LICENCE,
    attribution: `${src.name} (${src.owner})`,
    sourceUrl: watchUrl(e.videoId),
    sourceLabel: `${NAME} · ${src.name}`,
  };
}

async function itemsFor(src: YoutubeSource, entries: FeedEntry[], apiKey: string): Promise<FreeItem[]> {
  const ok = entries.filter((e) => acceptsTitle(src, e.title));
  const dur = await durations(ok.map((e) => e.videoId), apiKey).catch(() => new Map<string, number>());
  const items: FreeItem[] = [];
  for (const e of ok) {
    const d = dur.get(e.videoId) ?? null;
    if (apiKey && src.minMinutes && d != null && d < src.minMinutes * 60) continue;
    const item = toItem(src, e, d);
    putCached(`youtube:item:${e.videoId}`, { item, sourceId: src.id }, REMEMBER_MS);
    items.push(item);
  }
  return items;
}

/** Alle godkjente videoer fra alle kildene. Kilder som feiler gir en feilmelding, ikke en tom side. */
export async function youtubeList(apiKey: string, sources = YOUTUBE_SOURCES): Promise<{ items: FreeItem[]; errors: SourceError[] }> {
  const errors: SourceError[] = [];
  const lists = await Promise.all(
    sources.map(async (src) => {
      try {
        return await itemsFor(src, await feedFor(src, apiKey), apiKey);
      } catch (e) {
        errors.push({ source: 'youtube', message: `${src.name}: ${errorText(e)}` });
        return [];
      }
    }),
  );
  // Bland kanalene (én fra hver om gangen), nyeste først innenfor hver kanal
  const out: FreeItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const it = l[i];
      if (it && !seen.has(it.id)) {
        seen.add(it.id);
        out.push(it);
      }
    }
  }
  return { items: out, errors };
}

/** Søk: tittel i det vi allerede har, og med nøkkel også søk i de godkjente kanalene. */
export async function youtubeSearch(q: string, apiKey: string, sources = YOUTUBE_SOURCES): Promise<FreeItem[]> {
  const n = norm(q);
  if (!n) return [];
  const { items } = await youtubeList(apiKey, sources);
  const hits = items.filter((it) => norm(it.title).includes(n));
  if (!apiKey) return hits;
  const seen = new Set(hits.map((h) => h.id));
  for (const src of sources) {
    try {
      const channelId = await resolveChannelId(src, apiKey);
      if (!channelId) continue;
      const r = await cached(`youtube:search:${channelId}:${n}`, TTL.search, () =>
        getJson<{ items?: { id?: { videoId?: string }; snippet?: { title?: string; description?: string; publishedAt?: string; channelTitle?: string } }[] }>(
          `${API}/search?part=snippet&type=video&maxResults=15&channelId=${encodeURIComponent(channelId)}&q=${encodeURIComponent(q)}&key=${encodeURIComponent(apiKey)}`,
          NAME,
        ),
      );
      const entries: FeedEntry[] = (r.items ?? [])
        .filter((x) => x.id?.videoId && x.snippet?.title)
        .map((x) => ({
          videoId: x.id!.videoId!,
          title: decodeEntities(x.snippet!.title!),
          published: x.snippet!.publishedAt ?? null,
          author: x.snippet!.channelTitle ?? null,
          channelId,
          description: x.snippet!.description ?? null,
        }));
      for (const it of await itemsFor(src, entries, apiKey)) if (!seen.has(it.id)) (seen.add(it.id), hits.push(it));
    } catch {
      /* søk i én kanal feilet: vis resten */
    }
  }
  return hits;
}

/** Detaljer for en video vi har vist fra en godkjent kanal. Andre videoer avvises. */
export async function youtubeDetail(videoId: string, apiKey: string): Promise<FreeDetail> {
  if (!isVideoId(videoId)) throw new HttpError(400, 'Ugyldig video-id');
  let known = peekCached<{ item: FreeItem; sourceId: string }>(`youtube:item:${videoId}`);
  if (!known) {
    // Kanskje bare ikke hentet ennå (ny server, tømt buffer): last listene én gang
    await youtubeList(apiKey).catch(() => undefined);
    known = peekCached(`youtube:item:${videoId}`);
  }
  if (!known || !YOUTUBE_SOURCES.some((s) => s.id === known!.sourceId)) {
    throw new HttpError(404, 'Videoen er ikke fra en av de godkjente YouTube-kanalene');
  }
  return {
    ...known.item,
    play: { kind: 'youtube', videoId, embedUrl: embedUrl(videoId), watchUrl: watchUrl(videoId) },
    tags: [],
  };
}
