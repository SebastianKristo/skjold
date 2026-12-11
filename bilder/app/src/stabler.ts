import { useSyncExternalStore } from 'react';
import { getJson, setJson } from './storage';

// «Slå sammen like bilder» (Innstillinger → Visning): tidslinjen viser bare forsidebildet i hver stabel, med antall.
// Valget huskes på enheten, som «Spill av levende bilder». Av betyr bare at alle bildene vises hver for seg: ingenting
// endres eller slettes på serveren.

const KEY = 'bilder.stabler';
let paa = true;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());
getJson<boolean>(KEY, true).then((v) => { if (typeof v === 'boolean' && v !== paa) { paa = v; emit(); } });

export function getStabler() { return paa; }

export function setStabler(v: boolean) {
  if (v === paa) return;
  paa = v;
  emit();
  void setJson(KEY, v);
}

export function useStabler() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => paa);
}
