import { useSyncExternalStore } from 'react';
import { pushRecent, type RecentSearch } from './recentList';
import { getJson, setJson } from './storage';

// Nylige søk, lagret på enheten (ikke på serveren).

const KEY = 'bilder.nylige-sok';
let list: RecentSearch[] = [];
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

getJson<RecentSearch[]>(KEY, []).then((v) => { if (Array.isArray(v)) { list = v; emit(); } }).catch(() => undefined);

export function rememberSearch(item: RecentSearch | null) {
  if (!item) return;
  list = pushRecent(list, item);
  emit();
  void setJson(KEY, list as never);
}

export function forgetSearches() {
  list = [];
  emit();
  void setJson(KEY, [] as never);
}

export function useRecentSearches() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => list);
}
