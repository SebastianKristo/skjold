import { useSyncExternalStore } from 'react';
import { getItem, setItem } from './storage';

// «Radio: Kjent / Balansert / Utforsk»: hvor mye nytt radio og autospill skal ha.
// Lagres på enheten og sendes til serveren som `?utforsk=0|1|2` (se /api/mix).

export type RadioNiva = 0 | 1 | 2;

export const RADIO_NIVAER: { niva: RadioNiva; navn: string }[] = [
  { niva: 0, navn: 'Kjent' },
  { niva: 1, navn: 'Balansert' },
  { niva: 2, navn: 'Utforsk' },
];

const NOKKEL = 'klang.radioUtforsk';
let niva: RadioNiva = 1;
const subs = new Set<() => void>();

void getItem(NOKKEL).then((v) => {
  if (v === '0' || v === '2') {
    niva = Number(v) as RadioNiva;
    subs.forEach((f) => f());
  }
}).catch(() => undefined);

export const radioNiva = () => niva;

export function settRadioNiva(n: RadioNiva) {
  niva = n;
  subs.forEach((f) => f());
  void setItem(NOKKEL, String(n)).catch(() => undefined);
}

export function useRadioNiva(): RadioNiva {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => niva, () => niva);
}
