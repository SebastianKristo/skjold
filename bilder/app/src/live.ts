import { useSyncExternalStore } from 'react';
import { getJson, setJson } from './storage';

// «Spill av levende bilder automatisk»: valget huskes på enheten (localStorage på web, en JSON-fil i appens
// dokumentmappe på telefonen; samme lagring som rutenettet bruker). LIVE-knappen i visningen og bryteren i
// Innstillinger endrer den samme verdien.

const KEY = 'bilder.live.auto';
let auto = true;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());
getJson<boolean>(KEY, true).then((v) => { if (typeof v === 'boolean' && v !== auto) { auto = v; emit(); } });

export function getLiveAuto() { return auto; }

export function setLiveAuto(v: boolean) {
  if (v === auto) return;
  auto = v;
  emit();
  void setJson(KEY, v);
}

export function useLiveAuto() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => auto);
}
