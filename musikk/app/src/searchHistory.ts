import type { Track } from './types';
export type RecentItem = {
  kind: 'album' | 'artist' | 'song' | 'playlist' | 'ytplaylist';
  id: string;
  title: string;
  subtitle?: string;
  coverId?: string;
  seed?: string;
  /** For sanger: nok til å spille den igjen. */
  track?: Track;
};

export type History = { items: RecentItem[]; queries: string[] };
export type Change = { item: RecentItem; remove?: boolean } | { query: string; remove?: boolean } | { clear: true };
export const emptyHistory = (): History => ({ items: [], queries: [] });

export function historyKey(server: string, id: number) {
  // SecureStore tillater bare bokstaver, tall, punktum, bindestrek og understrek.
  return 'klang.recent.' + id + '.' + Array.from(server, c => c.codePointAt(0)!.toString(16)).join('-');
}

export function historyOf(data: { items?: unknown; queries?: unknown }): History {
  const items = Array.isArray(data.items) ? data.items.filter(i => i && typeof i.id === 'string' &&
    typeof i.title === 'string' && ['song', 'album', 'artist', 'playlist', 'ytplaylist'].includes(i.kind)) : [];
  const queries = Array.isArray(data.queries) ? data.queries.filter(q => typeof q === 'string' && q.trim()) : [];
  return { items: items.slice(0, 12), queries: queries.slice(0, 15) };
}

// Bruk bare handlinger fra denne enheten på siste serverversjon. Ikke flett inn hele gamle lister.
export function applyChange(h: History, change: Change): History {
  if ('clear' in change) return emptyHistory();
  if ('query' in change) {
    const q = change.query.trim();
    const rest = h.queries.filter(x => x.toLowerCase() !== q.toLowerCase());
    return { ...h, queries: change.remove ? rest : [q, ...rest].slice(0, 15) };
  }
  const it = change.item;
  const rest = h.items.filter(x => x.kind !== it.kind || x.id !== it.id);
  return { ...h, items: change.remove ? rest : [it, ...rest].slice(0, 12) };
}
