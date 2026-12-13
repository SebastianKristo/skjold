import { useSyncExternalStore } from 'react';
import { getJson, setJson } from './storage';
import { normaliser, STANDARD, type BibliotekValg, type Filter, type Sortering } from './bibliotekFilterLogikk';

// Filteret og sorteringen i Bilder-fanen («Skjermbilder», «Eldste først» …). Valget huskes på enheten, som størrelsen
// på rutenettet (grid.ts). Brikkene over rutenettet og arket er i components/FilterBrikker.tsx.

const KEY = 'bilder.filter';
let valg: BibliotekValg = STANDARD;
const ls = new Set<() => void>();
const varsle = () => ls.forEach((l) => l());

getJson<unknown>(KEY, null).then((v) => {
  if (v) { valg = normaliser(v); varsle(); }
}).catch(() => undefined);

function sett(neste: BibliotekValg) {
  if (neste.filter === valg.filter && neste.sortering === valg.sortering) return;
  valg = neste;
  varsle();
  void setJson(KEY, valg as never);
}

export const settFilter = (filter: Filter) => sett({ ...valg, filter });
export const settSortering = (sortering: Sortering) => sett({ ...valg, sortering });
/** «Nullstill»: alle bildene, nyeste først. */
export const nullstillFilter = () => sett(STANDARD);

export function useBibliotekFilter(): BibliotekValg {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => valg);
}
