import { useSyncExternalStore } from 'react';

// En kort beskjed nederst på skjermen («Lagt til i Julemusikk»), som i Spotify.
let current: { id: number; text: string } | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

export function toast(text: string, ms = 2600) {
  current = { id: Date.now(), text };
  listeners.forEach((l) => l());
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    listeners.forEach((l) => l());
  }, ms);
}

export function useToast() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}
