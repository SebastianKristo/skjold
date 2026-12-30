import type { ItemSummary, ItemDetail } from '../api/types';
export function matchFilm(item: ItemSummary, input: string, missing?: Set<string>, similar?: ItemSummary) {
  let q = input
    .toLowerCase()
    .trim()
    .replace(/-(?=filmer|serier)/g, ' ');
  const tags = item.genres.map((x) => x.toLowerCase());
  if (similar) return item.id !== similar.id && similar.genres.some((g) => tags.includes(g.toLowerCase()));
  const decade = q.match(/\b((?:19|20)?\d0)-tallet/);
  if (decade) {
    const d = Number(decade[1]),
      start = d < 100 ? d + (d < 40 ? 2000 : 1900) : d;
    if (!item.year || item.year < start || item.year >= start + 10) return false;
    q = q.replace(decade[0], ' ');
  }
  const max = q.match(/(?:under|mindre enn)\s+(\d+)\s*(minutter|min)?/);
  if (max) {
    if (!item.runtime || item.runtime >= Number(max[1]) * 60) return false;
    q = q.replace(max[0], ' ');
  }
  const score = q.match(/(?:imdb|vurdering)\s*(?:over|>)\s*(\d+(?:[.,]\d+)?)/);
  if (score) {
    if (!item.rating || item.rating <= Number(score[1].replace(',', '.'))) return false;
    q = q.replace(score[0], ' ');
  }
  if (/norsk tekst/.test(q) && (!missing || missing.has(item.id) !== q.includes('mangler'))) return false;
  if (/ikke har sett|usett/.test(q) && item.userData.played) return false;
  if (/filmer/.test(q) && item.type !== 'movie') return false;
  if (/serier/.test(q) && item.type !== (max ? 'episode' : 'show')) return false;
  if (/hele familien/.test(q) && !tags.some((t) => ['familie', 'family'].includes(t))) return false;
  const words = q
    .replace(
      /(som passer for )?hele familien|jeg ikke har sett|usette?|(?:mangler )?norsk tekst|filmer|serier|\b(fra|med|per|på|episode|dolby|og|som)\b/g,
      ' ',
    )
    .trim();
  const text = [item.title, item.showTitle, item.year, ...tags, ...(item.badges ?? [])].join(' ').toLowerCase();
  return words.split(/\s+/).every((w) => text.includes(w));
}
export function issues(item: ItemSummary, items: Map<string, number>, episodes: Set<string>, d?: ItemDetail) {
  const problems: string[] = [];
  if (item.type !== 'episode' && !item.posterUrl) problems.push('Mangler plakat');
  if (item.unmatched || (!item.year && item.type === 'movie')) problems.push('Sjekk metadata');
  if ((items.get(identity(item)) || 0) > 1) problems.push('Mulig duplikat');
  if (
    item.type === 'episode' &&
    item.episodeNumber &&
    item.episodeNumber > 1 &&
    !episodes.has(identity({ ...item, episodeNumber: item.episodeNumber - 1 }))
  )
    problems.push('Forrige episode mangler i utvalget');
  if (d && item.type !== 'show') {
    if (!d.mediaSources.length) problems.push('Ingen mediekilde');
    for (const s of d.mediaSources) {
      if (!s.video) problems.push('Ukjent video');
      if (!s.audioTracks.length) problems.push('Ingen lyd');
      if (s.size > 80 * 1024 ** 3) problems.push('Over 80 GB');
      if (!s.duration) problems.push('Ukjent varighet');
      if (s.video && s.video.hdr !== 'SDR' && s.video.bitDepth && s.video.bitDepth < 10)
        problems.push('Kontroller HDR');
    }
  }
  return [...new Set(problems)];
}
export function identity(x: ItemSummary) {
  return x.type === 'episode'
    ? [x.showId || x.showTitle, x.seasonNumber, x.episodeNumber].join(':')
    : [x.type, x.title.trim().toLowerCase(), x.year].join(':');
}
