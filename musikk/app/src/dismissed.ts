import { sangnøkkel as keyOf } from './hurtigvalg';
import { useSyncExternalStore } from 'react';
import { thud } from './haptics';
import type { Track } from './types';

// Sanger du har trykket «Ikke interessert» på i denne økta: kortene og radene forsvinner med en
// animasjon med en gang (serveren tar dem bort fra forslagene neste gang listene hentes).

let gone = new Set<string>();
const subs = new Set<() => void>();

export function dismissTrack(t: Pick<Track, 'title' | 'artist'>) {
  thud();
  gone = new Set(gone).add(keyOf(t));
  subs.forEach((f) => f());
}

export function useDismissed(t: Pick<Track, 'title' | 'artist'> | undefined) {
  return useSyncExternalStore(
    (f) => { subs.add(f); return () => subs.delete(f); },
    () => (t ? gone.has(keyOf(t)) : false),
    () => false,
  );
}

export function useSkjulte() {
  return useSyncExternalStore(
    f => { subs.add(f); return () => { subs.delete(f); }; },
    () => gone, () => gone,
  );
}
