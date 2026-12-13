import { useSyncExternalStore } from 'react';
import { lesSidepanel, STANDARD_SIDEPANEL, veksle, type Sidepanelvalg } from './sidepanelLogikk';
import { getJson, setJson } from './storage';

// Valgene for sidepanelet på iPad (skjult, sammenlagte seksjoner), husket på enheten.

const KEY = 'drive.sidepanel';
let valg: Sidepanelvalg = { ...STANDARD_SIDEPANEL };
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());

getJson<unknown>(KEY, null).then((v) => { if (v) { valg = lesSidepanel(v); emit(); } }).catch(() => undefined);

function sett(patch: Partial<Sidepanelvalg>) {
  valg = { ...valg, ...patch };
  emit();
  void setJson(KEY, valg);
}

export const sidepanel = {
  vis: (vis: boolean) => sett({ skjult: !vis }),
  veksleSeksjon: (id: string) => sett({ lukket: veksle(valg.lukket, id) }),
};

export function useSidepanel(): Sidepanelvalg {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => valg, () => valg);
}
