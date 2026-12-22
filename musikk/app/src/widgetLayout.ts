import type { PodcastEpisode } from './types';

// En episode kan ha samme guid i to strømmer. Ikke legg private RSS-adresser i lenkene.
export function episodeKey(e: PodcastEpisode) {
  let n = 0;
  for (const c of JSON.stringify([e.feedUrl, e.guid])) n = (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0;
  return n.toString(36);
}

export function widgetEpisode(episodes: PodcastEpisode[]) {
  const e = episodes.find(x => !x.progress?.completed);
  if (!e) return undefined;
  const start = Math.max(0, e.progress?.positionSec ?? 0);
  const remaining = (e.durationSec ?? 0) - start;
  return { id: episodeKey(e), title: e.title, show: e.show, cover: e.image,
    resume: start > 0, minutes: remaining > 0 ? Math.ceil(remaining / 60) : undefined };
}

export function widgetLayout(width: number, height: number, samsung: boolean) {
  const padding = Math.min(samsung ? 16 : 13, Math.floor(Math.min(width, height) / 10));
  const w = width - 2 * padding, h = height - 2 * padding;
  const wide = w >= 216;
  const tile = Math.min(92, Math.floor((w - 24) / 4));
  const rows = wide && h >= 86 + 2 * (tile + 8) ? 2 : wide && h >= 86 + tile + 8 ? 1 : 0;
  const hero = h - rows * (tile + 8);
  const cover = wide ? Math.min(hero, Math.floor(w * 0.42), 152) : Math.min(w - 32, h - 46, 122);
  return { padding, wide, tile, rows, hero, cover: Math.max(24, cover) };
}
