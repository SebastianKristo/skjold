import { useSyncExternalStore } from 'react';
import { getItem, setItem } from './storage';
import { api, ApiError } from './api';
import { applyChange, emptyHistory, historyKey, historyOf, type Change, type RecentItem } from './searchHistory';
export type { RecentItem } from './searchHistory';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach(fn => fn());
const account = () => api.loggedIn && api.user ? historyKey(api.serverUrl, api.user.id) : '';
let writes = Promise.resolve();

class Recent {
  value = emptyHistory();
  pending: Change[] = [];
  running = false;
  loaded = false;
  ready: Promise<void>;
  key = account();

  constructor() {
    this.ready = this.load();
  }

  async load() {
    if (!this.key) return;
    await writes;
    const raw = await getItem(this.key).catch(() => null);
    if (this !== current) return;
    try {
      const cache = JSON.parse(raw ?? '{}');
      this.value = this.pending.reduce(applyChange, historyOf(cache));
      if (Array.isArray(cache.pending)) this.pending = [...cache.pending, ...this.pending];
    } catch { /* Hent på nytt fra serveren. */ }
    this.loaded = true;
    this.save();
  }

  save() {
    notify();
    if (!this.loaded) return;
    const data = JSON.stringify({ ...this.value, pending: this.pending });
    writes = writes.then(() => setItem(this.key, data)).catch(() => undefined);
  }

  change(action: Change) {
    if (!this.key) return;
    this.pending.push(action);
    this.value = applyChange(this.value, action);
    this.save();
    void this.sync();
  }

  async sync() {
    await this.ready;
    if (!this.key || this.running || this !== current) return;
    this.running = true;
    try {
      let conflicts = 0;
      do {
        const remote = await api.recentSearches();
        if (this !== current || this.key !== account()) return;
        const count = this.pending.length;
        this.value = this.pending.reduce(applyChange, historyOf(remote));
        this.save();
        if (!count) return;
        const update = { ...this.value, baseAt: remote.at, at: Math.max(Date.now(), remote.at + 1) };
        try {
          await api.putRecentSearches(update);
        } catch (e) {
          if (e instanceof ApiError && e.status === 409 && conflicts++ < 3) continue;
          return;
        }
        if (this !== current) return;
        this.pending.splice(0, count);
        this.save();
      } while (this.pending.length && this === current);
    } catch { /* Behold endringene til neste åpning eller nettforbindelse. */ }
    finally { this.running = false; }
  }
}

// Den gamle fellesnøkkelen har ingen informasjon om eier. Ikke last den opp på en ny konto.
let current = new Recent();
api.subscribe(() => {
  if (current.key === account()) return;
  current = new Recent();
  notify();
  void current.sync();
});

export const syncRecent = () => current.sync();
export const rememberItem = (item: RecentItem) => current.change({ item });
let idle: ReturnType<typeof setTimeout> | undefined;
// Bare direkte inntasting starter klokken, aldri tilbakeknappen eller et kontobytte.
export function typedQuery(query: string) {
  clearTimeout(idle);
  const owner = current;
  if (query.trim().length >= 2) idle = setTimeout(() => {
    if (current === owner) rememberQuery(query);
  }, 2000);
}
export const rememberQuery = (query: string) => {
  clearTimeout(idle);
  if (query.trim()) current.change({ query });
};
export const forgetQuery = (query: string) => current.change({ query, remove: true });
export const forgetItem = (item: RecentItem) => current.change({ item, remove: true });
export const clearRecent = () => current.change({ clear: true });

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function useRecentSearches() {
  return useSyncExternalStore(subscribe, () => current.value);
}
