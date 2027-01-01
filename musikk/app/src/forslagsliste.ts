import { useSyncExternalStore } from 'react';

// Bare den fokuserte søkesiden leverer forslag. Ingen ekstra nettverkskall.
let treff: { q: string; navn: string[] } | undefined;
const lyttere = new Set<() => void>();
function abonner(fn: () => void) {
  lyttere.add(fn);
  return () => { lyttere.delete(fn); };
}
export function delForslag(q: string, navn: string[]) {
  const side = { q, navn };
  treff = side;
  lyttere.forEach(fn => fn());
  return () => {
    if (treff !== side) return;
    treff = undefined;
    lyttere.forEach(fn => fn());
  };
}
export const useForslag = () => useSyncExternalStore(abonner, () => treff, () => undefined);
