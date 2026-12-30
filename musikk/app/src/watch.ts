import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, ApiError } from './api';
import { getItem, setItem } from './storage';
import { WATCH_BRIDGE, watchStatus, watchSync, type WatchStatus } from '../modules/klang-airplay';
import type { Track } from './types';

// Apple Watch: spillelister og album du velger her, kopieres over til klokka og kan spilles der uten iPhonen.
// iPhonen laster ned sangene fra serveren og sender dem til klokka i bakgrunnen (se WatchBridge.swift).

export type WatchItem = { kind: 'playlist' | 'album'; id: string; name: string; coverId?: string };

const KEY = 'klang.watch';
let items: WatchItem[] = [];
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

async function load() {
  if (loaded) return;
  loaded = true;
  try { items = JSON.parse((await getItem(KEY)) ?? '[]'); } catch { items = []; }
  emit();
}

async function save() {
  await setItem(KEY, JSON.stringify(items));
  emit();
  void syncWatch();
}

export const WATCH = WATCH_BRIDGE;

export function useWatchItems() {
  useEffect(() => { void load(); }, []);
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => items, () => items);
}

export const isOnWatch = (id: string) => items.some((x) => x.id === id);

export async function addToWatch(it: WatchItem) {
  await load();
  if (items.some((x) => x.id === it.id)) return;
  items = [...items, it];
  await save();
}

export async function removeFromWatch(id: string) {
  await load();
  items = items.filter((x) => x.id !== id);
  await save();
}

let syncing: Promise<void> | null = null;
let igjen = false;
/** Send lista og alle sangene til klokka (det klokka allerede har, hoppes over). */
export function syncWatch(): Promise<void> {
  if (!WATCH) return Promise.resolve();
  // Lista ble endret mens den ble sendt: send en gang til når denne er ferdig.
  if (syncing) { igjen = true; return syncing; }
  syncing = (async () => {
    await load();
    const collections: { id: string; name: string; kind: string; tracks: { id: string; title: string; artist: string; album?: string; durationMs?: number }[] }[] = [];
    const files: { id: string; url: string; kind: 'track' | 'cover' }[] = [];
    for (const it of items) {
      let tracks: Track[] = [];
      let coverId = it.coverId;
      try {
        const full = it.kind === 'album' ? await api.album(it.id) : await api.playlist(it.id);
        tracks = full.tracks.filter((t) => !t.podcast);
        coverId = full.coverId ?? tracks[0]?.coverId ?? coverId;
      } catch (e) {
        // Lista er slettet i biblioteket: hopp over den, så de andre kommer på klokka.
        if (e instanceof ApiError && e.status === 404) continue;
        // Serveren svarer ikke (f.eks. borte fra hjemmenettet): ikke send noe, ellers ville klokka
        // tro at lista er tom og slette sangene den har.
        return;
      }
      collections.push({ id: it.id, name: it.name, kind: it.kind, tracks: tracks.map((t) => ({ id: t.id, title: t.title, artist: t.artist, album: t.album, durationMs: t.durationMs })) });
      for (const t of tracks) files.push({ id: t.id, url: api.watchFileUrl(t.id), kind: 'track' });
      const cover = api.coverUrl(coverId, 300);
      if (cover) files.push({ id: it.id, url: cover, kind: 'cover' });
    }
    watchSync(JSON.stringify({ collections }), JSON.stringify(files));
  })().finally(() => {
    syncing = null;
    if (igjen) { igjen = false; void syncWatch(); }
  });
  return syncing;
}

/** Status fra klokka (oppdateres hvert par sekunder mens skjermen er åpen). */
export function useWatchStatus(): WatchStatus {
  const [st, setSt] = useState<WatchStatus>(() => watchStatus());
  useEffect(() => {
    const t = setInterval(() => setSt(watchStatus()), 2000);
    return () => clearInterval(t);
  }, []);
  return st;
}
