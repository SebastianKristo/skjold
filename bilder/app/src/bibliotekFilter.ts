import { useSyncExternalStore } from 'react';
import { getJson, setJson } from './storage';
import { GAMMEL_NOKKEL, LAGRET_NOKKEL, startValg, STANDARD, type BibliotekValg, type Filter, type Sortering } from './bibliotekFilterLogikk';

// Filteret og sorteringen i Søk-fanen («Skjermbilder», «Eldste først» …). Valget huskes på enheten, som størrelsen
// på rutenettet (grid.ts). Brikkene under søkefeltet og arket er i components/FilterBrikker.tsx.
// Brikkene lå før over tidslinjen på Hjem. Det som ble lagret der, brukes ikke lengre (startValg), og slettes.

const KEY = LAGRET_NOKKEL;
let valg: BibliotekValg = STANDARD;
let endret = false;
const ls = new Set<() => void>();
const varsle = () => ls.forEach((l) => l());

getJson<unknown>(KEY, null).then((v) => {
  if (!endret && v) { valg = startValg(v); varsle(); }
}).catch(() => undefined);
getJson<unknown>(GAMMEL_NOKKEL, null).then((v) => { if (v) void setJson(GAMMEL_NOKKEL, null); }).catch(() => undefined);

function sett(neste: BibliotekValg) {
  if (neste.filter === valg.filter && neste.sortering === valg.sortering) return;
  valg = neste;
  endret = true;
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
