import { useSyncExternalStore } from 'react';
import { getItem, setItem } from './storage';
import { api } from './api';
import type { Track } from './types';

// Nylige søk (som i Spotify og YT Music): det du har åpnet fra søket, og tekstene du har søkt på.
// Lagres på enheten og på serveren, så iPhone, iPad og web viser det samme.

export type RecentItem = {
  kind: 'album' | 'artist' | 'song' | 'playlist';
  id: string;
  title: string;
  subtitle?: string;
  coverId?: string;
  seed?: string;
  /** For sanger: nok til å spille den igjen. */
  track?: Track;
};

const KEY = 'klang.recentSearches';
let items: RecentItem[] = [];
let queries: string[] = [];
let version = 0;
const listeners = new Set<() => void>();
let at = 0;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
const save = () => {
  version++;
  at = Date.now();
  listeners.forEach((l) => l());
  setItem(KEY, JSON.stringify({ items, queries, at }));
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { api.putRecentSearches({ items, queries, at }).catch(() => undefined); }, 800);
};

/** Hent det nyeste fra serveren (kalles når søket åpnes). */
export async function syncRecent() {
  if (!api.loggedIn) return;
  const r = await api.recentSearches().catch(() => null);
  if (!r) return;
  if ((r.at ?? 0) > at) {
    items = (r.items ?? []) as RecentItem[];
    queries = r.queries ?? [];
    at = r.at;
    version++;
    listeners.forEach((l) => l());
    setItem(KEY, JSON.stringify({ items, queries, at }));
  } else if (at > (r.at ?? 0) && (items.length || queries.length)) {
    api.putRecentSearches({ items, queries, at }).catch(() => undefined);
  }
}

getItem(KEY).then((v) => {
  try {
    const d = JSON.parse(v ?? '{}');
    items = d.items ?? [];
    queries = d.queries ?? [];
    at = d.at ?? 0;
    version++;
    listeners.forEach((l) => l());
  } catch {
    // ignorer
  }
});

export function rememberItem(it: RecentItem) {
  items = [it, ...items.filter((x) => !(x.kind === it.kind && x.id === it.id))].slice(0, 12);
  save();
}

export function rememberQuery(q: string) {
  const t = q.trim();
  if (t.length < 2) return;
  queries = [t, ...queries.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 15);
  save();
}

export function forgetItem(it: RecentItem) {
  items = items.filter((x) => !(x.kind === it.kind && x.id === it.id));
  save();
}

export function forgetQuery(q: string) {
  queries = queries.filter((x) => x !== q);
  save();
}

export function clearRecent() {
  items = [];
  queries = [];
  save();
}

export function useRecentSearches() {
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
  );
  return { items, queries };
}
