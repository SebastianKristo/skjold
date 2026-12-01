import { useSyncExternalStore } from 'react';
import type { Asset } from './types';

// Små globale tilstander: flervalg, hva visningen skal bla i, og korte meldinger (toast).

function createStore<T>(initial: T) {
  let value = initial;
  const ls = new Set<() => void>();
  return {
    get: () => value,
    set: (v: T | ((old: T) => T)) => {
      value = typeof v === 'function' ? (v as (old: T) => T)(value) : v;
      ls.forEach((l) => l());
    },
    subscribe: (l: () => void) => { ls.add(l); return () => { ls.delete(l); }; },
  };
}

// ---------- Flervalg ----------

const selection = createStore<{ active: boolean; ids: Set<string> }>({ active: false, ids: new Set() });

export const select = {
  start(id?: string) { selection.set({ active: true, ids: new Set(id ? [id] : []) }); },
  toggle(id: string) {
    selection.set((s) => {
      const ids = new Set(s.ids);
      if (ids.has(id)) ids.delete(id); else ids.add(id);
      return { active: true, ids };
    });
  },
  setMany(ids: string[], on: boolean) {
    selection.set((s) => {
      const next = new Set(s.ids);
      ids.forEach((i) => (on ? next.add(i) : next.delete(i)));
      return { active: true, ids: next };
    });
  },
  /** Slå noen på og andre av i én oppdatering (dra for å velge). */
  endre(paa: string[], av: string[]) {
    if (!paa.length && !av.length) return;
    selection.set((s) => {
      const next = new Set(s.ids);
      paa.forEach((i) => next.add(i));
      av.forEach((i) => next.delete(i));
      return { active: true, ids: next };
    });
  },
  /** Det som er valgt nå (uten å abonnere). */
  state: () => selection.get(),
  clear() { selection.set({ active: false, ids: new Set() }); },
  ids: () => [...selection.get().ids],
};

export function useSelection() {
  return useSyncExternalStore(selection.subscribe, selection.get);
}

// ---------- Visningen: listen du blar i ----------

const viewer = createStore<{ assets: Asset[] }>({ assets: [] });

/** Sett listen visningen skal sveipe gjennom (før du åpner /bilde/<id>). */
export function setViewerList(assets: Asset[]) {
  viewer.set({ assets });
}

export function getViewerList() {
  return viewer.get().assets;
}

// ---------- Toast ----------

const toastStore = createStore<{ id: number; text: string } | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string) {
  toastStore.set({ id: Date.now(), text });
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastStore.set(null), 2800);
}

export function useToast() {
  return useSyncExternalStore(toastStore.subscribe, toastStore.get);
}
