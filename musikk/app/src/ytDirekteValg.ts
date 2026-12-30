// Valget «YouTube rett til telefonen» (prøve). Av til brukeren slår det på, men brukes alltid når serveren er nede. Lagres på enheten. Finnes ikke på nettsiden.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { api } from './api';
import { logg } from './feilsok';
import { getItem, setItem } from './storage';
import { lagYtDirekte } from './ytDirekte';

const NOKKEL = 'klang.ytDirekte';
export const KAN_YT_DIREKTE = Platform.OS === 'ios' || Platform.OS === 'android';
let paa = false;
let valgt = false;
const lyttere = new Set<() => void>();
const si = () => lyttere.forEach((l) => l());

if (KAN_YT_DIREKTE) void getItem(NOKKEL).then((v) => { if (!valgt && v === '1') { paa = true; si(); } }).catch(() => undefined);

// iPhone spiller HLS med en gang. Android starter like fort på en vanlig m4a.
export const ytDirekte = lagYtDirekte({ hent: (url, o) => fetch(url, o), hls: Platform.OS === 'ios', paa: () => paa || (KAN_YT_DIREKTE && api.utenServer), logg: (t) => logg('youtube', t) });

export function settYtDirekte(v: boolean) {
  valgt = true;
  paa = v && KAN_YT_DIREKTE;
  ytDirekte.nullstill();
  si();
  void setItem(NOKKEL, paa ? '1' : null).catch(() => undefined);
}
export const useYtDirekte = () => useSyncExternalStore((fn) => { lyttere.add(fn); return () => { lyttere.delete(fn); }; }, () => paa, () => paa);
