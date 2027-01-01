import { AppState } from 'react-native';
import { useEffect, useSyncExternalStore } from 'react';
import { api } from './api';
import { bumpLibrary, libraryChangedSoon } from './libraryVersion';
import { YUBAL_ENABLED } from './features';
import { getItem, setItem } from './storage';
import type { YubalJob } from './types';

// Varsler i toppen (bjella): nedlastinger som pågår, og ferdige du ikke har sett ennå.
const KEY = 'klang.seenJobs';
let seen = new Set<string>();
let jobs: YubalJob[] = [];
/** Første svar etter oppstart er utgangspunktet. Det som var ferdig fra før, er ikke nytt, og sidene er nettopp hentet. */
let kjent = false;
let bruker: unknown;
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
  if (!YUBAL_ENABLED || !api.loggedIn || api.lokal) return;
  // Ny konto på enheten: tallene til den forrige gjelder ikke.
  if (bruker !== api.user?.id) {
    bruker = api.user?.id;
    jobs = [];
    kjent = false;
    emit();
  }
  const denne = bruker;
  try {
    const before = new Set(jobs.filter((j) => j.status === 'completed').map((j) => j.id));
    const klare = new Set(jobs.filter(j => j.library?.state === 'ready').map(j => j.id));
    const nye = (await api.yubal()).jobs ?? [];
    if (denne !== api.user?.id) return;
    const forste = !kjent;
    kjent = true;
    jobs = nye;
    // Noe ble ferdig nå: biblioteket får det straks (serveren ber Navidrome skanne).
    if (!forste && jobs.some((j) => j.status === 'completed' && !before.has(j.id))) libraryChangedSoon();
    if (!forste && jobs.some(j => j.library?.state === 'ready' && j.library.kind === 'playlist' && !klare.has(j.id))) bumpLibrary();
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

// Del én tidsstyring mellom toppfelt som er montert samtidig.
let tellere = 0;
let stopp: (() => void) | undefined;
function folgVarsler() {
  if (++tellere === 1) {
    let henter = false;
    const hent = async () => {
      if (henter || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      henter = true;
      try { await refreshNotifications(); } finally { henter = false; }
    };
    void hent();
    const timer = setInterval(hent, 30_000);
    const sub = AppState.addEventListener('change', status => { if (status === 'active') void hent(); });
    stopp = () => { clearInterval(timer); sub.remove(); };
  }
  return () => {
    if (--tellere === 0) { stopp?.(); stopp = undefined; }
  };
}

export function useNotificationCount(): number {
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
  );
  useEffect(folgVarsler, []);
  const active = jobs.filter((j) => !['completed', 'failed', 'cancelled'].includes(j.status)).length;
  const unseen = jobs.filter((j) => (j.status === 'completed' || j.status === 'failed') && !seen.has(j.id)).length;
  return active + unseen;
}
