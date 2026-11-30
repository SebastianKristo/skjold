// Avspillingskø for nettappen (som i Plex: «Spill alle», «Bland», «Spill neste», «Legg til i kø»).
// Køen ligger i sessionStorage for fanen. Spilleren tar neste element herfra før seriens neste episode, og fjerner
// det som spilles fra køen. «Tøm køen» i kortmenyen sletter den.
import { useMemo, useSyncExternalStore } from 'react';
import { api } from '../api/endpoints';
import type { ItemSummary } from '../api/types';

const KEY = 'skjold.playQueue';
const MAX = 500;
const listeners = new Set<() => void>();

function raw(): string {
  try {
    return sessionStorage.getItem(KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

export function readQueue(): ItemSummary[] {
  try {
    const v = JSON.parse(raw());
    return Array.isArray(v) ? (v as ItemSummary[]) : [];
  } catch {
    return [];
  }
}

function write(q: ItemSummary[]) {
  try {
    if (q.length) sessionStorage.setItem(KEY, JSON.stringify(q.slice(0, MAX)));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* privat modus: køen virker ikke, resten gjør det */
  }
  listeners.forEach((l) => l());
}

const without = (q: ItemSummary[], items: ItemSummary[]) => q.filter((x) => !items.some((i) => i.id === x.id));

/** «Spill neste»: foran i køen. */
export const queueNext = (items: ItemSummary[]) => write([...items, ...without(readQueue(), items)]);
/** «Legg til i kø»: bakerst i køen. */
export const queueAdd = (items: ItemSummary[]) => write([...without(readQueue(), items), ...items]);
/** «Spill alle» / «Bland»: køen blir det som kommer etter det første elementet. */
export const setQueue = (items: ItemSummary[]) => write(items);
export const clearQueue = () => write([]);

/** Spilleren starter `id`: fjern det (og alt foran det) fra køen. */
export function consumeQueue(id: string) {
  const q = readQueue();
  const i = q.findIndex((x) => x.id === id);
  if (i >= 0) write(q.slice(i + 1));
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => e.key === KEY && l();
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener('storage', onStorage);
  };
}

/** Hele køen, oppdatert når den endres. */
export function useQueue(): ItemSummary[] {
  const snapshot = useSyncExternalStore(subscribe, raw, () => '[]');
  return useMemo(() => {
    try {
      const v = JSON.parse(snapshot);
      return Array.isArray(v) ? (v as ItemSummary[]) : [];
    } catch {
      return [];
    }
  }, [snapshot]);
}

/** Alle episoder i en serie eller sesong i rekkefølge (uten spesialepisoder). Filmer og episoder gir seg selv. */
export async function playableItems(item: ItemSummary): Promise<ItemSummary[]> {
  if (item.type === 'movie' || item.type === 'episode') return [item];
  const kids = await api.children(item.id);
  if (item.type === 'season') return kids.filter((k) => k.type === 'episode');
  const seasons = kids.filter((k) => k.type === 'season' && (k.seasonNumber ?? 1) > 0);
  const lists = await Promise.all(seasons.map((s) => api.children(s.id)));
  return lists.flat().filter((k) => k.type === 'episode');
}

/** Tilfeldig rekkefølge (Fisher–Yates). */
export function shuffled<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
