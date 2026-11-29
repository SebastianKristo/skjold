import { useEffect, useSyncExternalStore } from 'react';
import { getItem, setItem } from './storage';

// «Fortsett der du slapp» per spilleliste/album: hvilken sang og hvor langt inn du var sist du spilte fra lista.

export type Session = { trackId: string; title: string; positionSec: number; at: number };
const KEY = 'klang.sessions';
let map: Record<string, Session> = {};
let loaded = false;
const subs = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

async function load() {
  if (loaded) return;
  loaded = true;
  try { map = JSON.parse((await getItem(KEY)) ?? '{}'); } catch { map = {}; }
  subs.forEach((f) => f());
}
void load();

export function rememberSession(key: string, s: Session) {
  map = { ...map, [key]: s };
  // Bare de 40 nyeste.
  const keys = Object.keys(map).sort((a, b) => map[b].at - map[a].at);
  if (keys.length > 40) for (const k of keys.slice(40)) delete map[k];
  subs.forEach((f) => f());
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void setItem(KEY, JSON.stringify(map)), 2000);
}

export function useSession(key: string | undefined) {
  useEffect(() => { void load(); }, []);
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => (key ? map[key] : undefined), () => undefined);
}
