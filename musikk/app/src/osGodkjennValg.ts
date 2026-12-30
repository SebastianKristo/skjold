// Valget «Godkjenn fra Skjold OS» (prøve, OS-020). Gjelder bare prøven, ikke innlogging (OS-026). Av til brukeren slår det på. Lagres på enheten.
import { useSyncExternalStore } from 'react';
import { getItem, setItem } from './storage';

const NOKKEL = 'klang.osGodkjenning';
let paa = false;
let startet = false;
const lyttere = new Set<() => void>();
const si = () => lyttere.forEach((l) => l());

function abonner(fn: () => void) {
  lyttere.add(fn);
  if (!startet) {
    startet = true;
    void getItem(NOKKEL).then((v) => { if (v === '1') { paa = true; si(); } }).catch(() => undefined);
  }
  return () => { lyttere.delete(fn); };
}

export function settOsGodkjenning(v: boolean) {
  startet = true;
  paa = v;
  si();
  void setItem(NOKKEL, v ? '1' : null).catch(() => undefined);
}
export const useOsGodkjenning = () => useSyncExternalStore(abonner, () => paa, () => paa);
