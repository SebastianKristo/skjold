import { useSyncExternalStore } from 'react';
import type { Entry, SortKey, SortOrder } from './core/types';
import { getJson, setJson } from './storage';
import { persistThemeWith, setThemeMode, type ThemeMode } from './theme';

// Små globale tilstander: visning (liste/rutenett), sortering, valgt fil i to-kolonne-visningen og korte meldinger.

export function createStore<T>(initial: T) {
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

export function useStore<T>(s: { get: () => T; subscribe: (l: () => void) => () => void }): T {
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

// ---------- Visning og sortering (huskes) ----------

export interface ViewPrefs { layout: 'list' | 'grid'; sort: SortKey; order: SortOrder }
const PREFS_KEY = 'drive.visning';
export const prefs = createStore<ViewPrefs>({ layout: 'list', sort: 'name', order: 'asc' });
void getJson<ViewPrefs>(PREFS_KEY, prefs.get()).then((p) => prefs.set({ ...prefs.get(), ...p }));
export function setPrefs(p: Partial<ViewPrefs>) {
  prefs.set((o) => ({ ...o, ...p }));
  void setJson(PREFS_KEY, prefs.get());
}
export const usePrefs = () => useStore(prefs);

// ---------- Valgt fil (iPad: vises i høyre kolonne) ----------

export const selected = createStore<Entry | null>(null);
export const useSelected = () => useStore(selected);

// ---------- Toast ----------

const toastStore = createStore<{ id: number; text: string } | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string) {
  toastStore.set({ id: Date.now(), text });
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastStore.set(null), 2800);
}
export const useToast = () => useStore(toastStore);

// ---------- Tema (System / Mørk / Lys) ----------

const THEME_KEY = 'drive.tema';
persistThemeWith((m) => void setJson(THEME_KEY, m));
void getJson<ThemeMode>(THEME_KEY, 'system').then((m) => { if (m === 'dark' || m === 'light') setThemeMode(m, false); });

// ---------- Flervalg i lista ----------

export const selection = createStore<Entry[]>([]);
export const useSelection = () => useStore(selection);

/** «Velg» i toppfeltet på iPad: velg-modus er på før noe er valgt (trykk velger da i stedet for å åpne). */
export const velgModus = createStore(false);
export const useVelgModus = () => useStore(velgModus);
