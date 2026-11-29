import { useSyncExternalStore } from 'react';

// Teller som går opp når biblioteket har fått noe nytt (f.eks. når Yubal er ferdig og Navidrome har skannet).
// Skjermer tar den med i avhengighetene sine, så søk, artist og album lastes på nytt av seg selv.
let version = 0;
const listeners = new Set<() => void>();

export function bumpLibrary() {
  version++;
  listeners.forEach((l) => l());
}

export function useLibraryVersion() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => version,
  );
}

/** Yubal er ferdig: gi Navidrome tid til å skanne, og last skjermene på nytt (to ganger, skanning kan ta litt tid). */
export function libraryChangedSoon() {
  setTimeout(bumpLibrary, 12_000);
  setTimeout(bumpLibrary, 40_000);
}
