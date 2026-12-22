import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import { getJson, setJson } from './storage';
import { WIDE } from './theme';
import type { Utforming } from './utforming';

// Hvor tett rutenettet er. Nivå 0 = størst bilder. På telefon er det 2–7 kolonner; på iPad og web
// regnes kolonnene ut fra bredden, så rutenettet blir bredere (flere kolonner) på store skjermer.

export const MAX_LEVEL = 5;
const WIDE_SIZES = [300, 230, 180, 140, 112, 90];
const KEY = 'bilder.grid';

let level = Platform.OS === 'web' ? 0 : 2;
const ls = new Set<() => void>();
getJson<number>(KEY, level).then((v) => { if (typeof v === 'number') { level = Math.max(0, Math.min(MAX_LEVEL, v)); ls.forEach((l) => l()); } });

export function setGridLevel(next: number) {
  const v = Math.max(0, Math.min(MAX_LEVEL, next));
  if (v === level) return;
  level = v;
  ls.forEach((l) => l());
  void setJson(KEY, v);
}

export function zoomGrid(dir: 'in' | 'out') {
  setGridLevel(level + (dir === 'in' ? -1 : 1));
}

export function useGridLevel() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => level);
}

export function columnsFor(width: number, lvl: number): number {
  if (width < WIDE) return lvl + 2;
  return Math.max(3, Math.round(width / WIDE_SIZES[lvl]));
}

export function useColumns(width: number) {
  const lvl = useGridLevel();
  return columnsFor(width, lvl);
}

// ---------- Rutenettet på nettbrett: utforming og valgene i «⋯»-menyen ----------

export interface Rutenettvalg {
  /** Grupper på dag, uke eller måned. */
  utforming: Utforming;
  /** Månedsoverskrifter og datoene for hver gruppe. Uten dem blir rutenettet tett fra kant til kant. */
  visDatoer: boolean;
  /** Store ruter (2 × 2) for favoritter og et utvalg av bildene. */
  utvalgte: boolean;
}

const VALG_KEY = 'bilder.rutenett';
let valg: Rutenettvalg = { utforming: 'uke', visDatoer: true, utvalgte: true };
const vl = new Set<() => void>();
getJson<Partial<Rutenettvalg>>(VALG_KEY, {}).then((v) => {
  if (!v || typeof v !== 'object') return;
  valg = {
    utforming: v.utforming === 'dag' || v.utforming === 'maned' ? v.utforming : 'uke',
    visDatoer: v.visDatoer !== false,
    utvalgte: v.utvalgte !== false,
  };
  vl.forEach((l) => l());
}).catch(() => undefined);

export function settRutenettvalg(patch: Partial<Rutenettvalg>) {
  valg = { ...valg, ...patch };
  vl.forEach((l) => l());
  void setJson(VALG_KEY, valg as never);
}

export function useRutenettvalg() {
  return useSyncExternalStore((l) => { vl.add(l); return () => { vl.delete(l); }; }, () => valg);
}

// Et nytt trykk på Bilder skal også nå tidslinjen når fanen har vært inaktiv.
let toppTrykk = 0;
const toppLyttere = new Set<() => void>();
function lyttTilTopp(lytter: () => void) {
  toppLyttere.add(lytter);
  return () => { toppLyttere.delete(lytter); };
}
export function tilBildetoppen() {
  toppTrykk++;
  toppLyttere.forEach(lytter => lytter());
}
export function useBildetoppen() {
  return useSyncExternalStore(lyttTilTopp, () => toppTrykk, () => 0);
}
