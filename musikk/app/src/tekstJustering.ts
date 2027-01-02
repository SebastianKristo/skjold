// Tidsjustering av sangtekst per sang. Lagres på enheten, så teksten er i takt neste gang også.
import { useSyncExternalStore } from 'react';
import { lesJusteringer, nyJustering } from './ordtid';
import { getItem, setItem } from './storage';

const NOKKEL = 'klang.tekstJustering';
let kart: Record<string, number> = {};
const lyttere = new Set<() => void>();
void getItem(NOKKEL).then((t) => { kart = { ...lesJusteringer(t), ...kart }; lyttere.forEach((f) => f()); }, () => undefined);

export function juster(id: string, endring: number) {
  kart = nyJustering(kart, id, endring);
  lyttere.forEach((f) => f());
  void setItem(NOKKEL, Object.keys(kart).length ? JSON.stringify(kart) : null).catch(() => undefined);
}

const abonner = (f: () => void) => { lyttere.add(f); return () => { lyttere.delete(f); }; };
/** Millisekunder teksten er flyttet for denne sangen. */
export function useTekstJustering(id: string | undefined) {
  return useSyncExternalStore(abonner, () => (id ? kart[id] ?? 0 : 0), () => 0);
}
