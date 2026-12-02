import { useSyncExternalStore } from 'react';
import { lesSidepanel, STANDARD_SIDEPANEL, veksle, type Sidepanelvalg } from './sidepanelLogikk';
import { getJson, setJson } from './storage';

// Valgene for sidepanelet på nettbrett (skjult, sammenlagte seksjoner, festede snarveier), husket på enheten.

const KEY = 'bilder.sidepanel';
let valg: Sidepanelvalg = { ...STANDARD_SIDEPANEL };
let kjente: readonly string[] = STANDARD_SIDEPANEL.festede;
const ls = new Set<() => void>();
const emit = () => ls.forEach((l) => l());
let lest: unknown = null;

getJson<unknown>(KEY, null).then((v) => { lest = v; if (v) { valg = lesSidepanel(v, kjente); emit(); } }).catch(() => undefined);

/** Snarveiene panelet kjenner (kalles av skallet, så lagrede, ukjente id-er ryddes bort). */
export function kjenteFestede(ids: readonly string[]) {
  kjente = ids;
  if (lest) valg = lesSidepanel(lest, ids);
}

function sett(patch: Partial<Sidepanelvalg>) {
  valg = { ...valg, ...patch };
  lest = valg;
  emit();
  void setJson(KEY, valg as never);
}

export const sidepanel = {
  vis: (vis: boolean) => sett({ skjult: !vis }),
  veksleSeksjon: (id: string) => sett({ lukket: veksle(valg.lukket, id) }),
  veksleFestet: (id: string) => sett({ festede: veksle(valg.festede, id) }),
};

export function useSidepanel() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => valg);
}
