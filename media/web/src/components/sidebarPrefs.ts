// Bibliotekene i sidepanelet: hvilke som er festet og i hvilken rekkefølge. Lagres per bruker på serveren
// (preferences.sidebarHidden / sidebarOrder, docs/API.md «Sidepanelet») så det følger brukeren mellom nettlesere.
// Eldre servere uten nøklene: lagres i nettleseren per bruker i stedet.
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { Library } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { readLocal, writeLocal } from '../utils/storage';

interface SidebarPrefs {
  hidden: string[];
  order: string[];
}

const EMPTY: SidebarPrefs = { hidden: [], order: [] };
const key = (userId: string) => `skjold.sidebar.${userId}`;

// Små lyttere så alle sidepaneler (og «Mer») oppdateres når nettleserlagringen endres
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn));
let localCache: { id: string; value: SidebarPrefs } | null = null;
function readLocalPrefs(userId: string): SidebarPrefs {
  if (localCache?.id === userId) return localCache.value;
  const value = readLocal<SidebarPrefs>(key(userId), EMPTY);
  localCache = { id: userId, value: { hidden: Array.isArray(value.hidden) ? value.hidden : [], order: Array.isArray(value.order) ? value.order : [] } };
  return localCache.value;
}

/** Bibliotekene sortert etter brukerens rekkefølge (de som mangler i lista kommer sist, i serverens rekkefølge). */
export function orderLibraries(libraries: Library[], order: string[]): Library[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  return libraries
    .map((l, i) => ({ l, i }))
    .sort((a, b) => (pos.get(a.l.id) ?? order.length + a.i) - (pos.get(b.l.id) ?? order.length + b.i))
    .map((x) => x.l);
}

export function useSidebarLibraries(libraries: Library[] | null) {
  const { user, updatePreferences } = useAuth();
  const serverSide = Array.isArray(user?.preferences.sidebarHidden);
  const local = useSyncExternalStore(subscribe, () => (user ? readLocalPrefs(user.id) : EMPTY));
  const prefs: SidebarPrefs = serverSide ? { hidden: user!.preferences.sidebarHidden ?? [], order: user!.preferences.sidebarOrder ?? [] } : local;

  const save = useCallback(
    (next: SidebarPrefs) => {
      if (!user) return;
      if (serverSide) {
        void updatePreferences({ sidebarHidden: next.hidden, sidebarOrder: next.order }).catch(() => undefined);
        return;
      }
      writeLocal(key(user.id), next);
      localCache = { id: user.id, value: next };
      listeners.forEach((l) => l());
    },
    [user, serverSide, updatePreferences],
  );

  const sorted = useMemo(() => orderLibraries(libraries ?? [], prefs.order), [libraries, prefs.order]);
  const hidden = new Set(prefs.hidden);
  const pinned = sorted.filter((l) => !hidden.has(l.id));
  const unpinned = sorted.filter((l) => hidden.has(l.id));

  return {
    pinned,
    unpinned,
    isPinned: (id: string) => !hidden.has(id),
    setPinned: (id: string, on: boolean) => save({ ...prefs, hidden: on ? prefs.hidden.filter((x) => x !== id) : [...prefs.hidden.filter((x) => x !== id), id] }),
    /** Ny rekkefølge for de festede; de som er tatt ut beholder plassen sin bak. */
    setOrder: (ids: string[]) => save({ ...prefs, order: [...ids, ...sorted.map((l) => l.id).filter((id) => !ids.includes(id))] }),
  };
}
