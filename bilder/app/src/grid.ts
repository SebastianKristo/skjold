import { useSyncExternalStore } from 'react';
import { getJson, setJson } from './storage';
import { WIDE } from './theme';

// Hvor tett rutenettet er. Nivå 0 = størst bilder. På telefon er det 2–7 kolonner; på iPad og web
// regnes kolonnene ut fra bredden, så rutenettet blir bredere (flere kolonner) på store skjermer.

export const MAX_LEVEL = 5;
const WIDE_SIZES = [300, 230, 180, 140, 112, 90];
const KEY = 'bilder.grid';

let level = 2;
const ls = new Set<() => void>();
getJson<number>(KEY, 2).then((v) => { if (typeof v === 'number') { level = Math.max(0, Math.min(MAX_LEVEL, v)); ls.forEach((l) => l()); } });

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
