import { useEffect, useState, useSyncExternalStore } from 'react';
import { api } from './api';
import { bumpLibrary, libraryChangedSoon } from './libraryVersion';
import { YUBAL_ENABLED } from './features';
import { getItem, setItem } from './storage';
import type { YubalJob } from './types';

// Varsler i toppen (bjella): nedlastinger som pågår, og ferdige du ikke har sett ennå.
const KEY = 'klang.seenJobs';
let seen = new Set<string>();
let jobs: YubalJob[] = [];
const listeners = new Set<() => void>();
let version = 0;
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};
getItem(KEY).then((v) => {
  try {
    seen = new Set(JSON.parse(v ?? '[]'));
    emit();
  } catch {
    // ignorer
  }
});

export async function refreshNotifications() {
  if (!YUBAL_ENABLED || !api.loggedIn) return;
  try {
    const before = new Set(jobs.filter((j) => j.status === 'completed').map((j) => j.id));
    const klare = new Set(jobs.filter(j => j.library?.state === 'ready').map(j => j.id));
    jobs = (await api.yubal()).jobs ?? [];
    // Noe ble ferdig nå: biblioteket får det straks (serveren ber Navidrome skanne).
    if (jobs.some((j) => j.status === 'completed' && !before.has(j.id))) libraryChangedSoon();
    if (jobs.some(j => j.library?.state === 'ready' && j.library.kind === 'playlist' && !klare.has(j.id))) bumpLibrary();
    emit();
  } catch {
    // Yubal er kanskje ikke satt opp; da er det ingen varsler.
  }
}

/** Kalles når du åpner Nedlastinger: alt ferdig regnes som sett. */
export function markNotificationsSeen(list: YubalJob[]) {
  list.filter((j) => j.status === 'completed' || j.status === 'failed').forEach((j) => seen.add(j.id));
  setItem(KEY, JSON.stringify([...seen].slice(-300)));
  emit();
}

export function useNotificationCount(): number {
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
  );
  const [, setTick] = useState(0);
  useEffect(() => {
    refreshNotifications();
    const t = setInterval(() => {
      refreshNotifications();
      setTick((x) => x + 1);
    }, 30_000);
    return () => clearInterval(t);
  }, []);
  const active = jobs.filter((j) => !['completed', 'failed', 'cancelled'].includes(j.status)).length;
  const unseen = jobs.filter((j) => (j.status === 'completed' || j.status === 'failed') && !seen.has(j.id)).length;
  return active + unseen;
}
