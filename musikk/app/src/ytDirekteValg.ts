// Valget «YouTube rett til telefonen». På til brukeren slår det av, og alltid i bruk når serveren mangler eller er nede. Lagres på enheten. Finnes ikke på nettsiden.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { api } from './api';
import { logg } from './feilsok';
import { YUBAL_ENABLED } from './features';
import { getItem, setItem } from './storage';
import { lagYtDirekte } from './ytDirekte';

const NOKKEL = 'klang.ytDirekte';
export const KAN_YT_DIREKTE = YUBAL_ENABLED && (Platform.OS === 'ios' || Platform.OS === 'android');
let paa = KAN_YT_DIREKTE;
let valgt = false;
const lyttere = new Set<() => void>();
const si = () => lyttere.forEach((l) => l());

if (KAN_YT_DIREKTE) void getItem(NOKKEL).then((v) => { if (!valgt && v === '0') { paa = false; si(); } }).catch(() => undefined);

// iPhone spiller HLS med en gang. Android starter like fort på en vanlig m4a.
export const ytDirekte = lagYtDirekte({ hent: (url, o) => fetch(url, o), hls: Platform.OS === 'ios', paa: () => paa || (KAN_YT_DIREKTE && api.utenServer), logg: (t) => logg('youtube', t) });

// Bytter telefonen nett (wifi til mobilnett), virker ikke adressene som alt er hentet.
if (KAN_YT_DIREKTE) {
  void import('expo-network').then((nett) => {
    let type: unknown;
    nett.addNetworkStateListener((s) => {
      if (!s.isConnected) return;
      if (type !== undefined && type !== s.type) ytDirekte.nyttNett();
      type = s.type;
    });
  }).catch(() => undefined);
}

export function settYtDirekte(v: boolean) {
  valgt = true;
  paa = v && KAN_YT_DIREKTE;
  ytDirekte.nullstill();
  si();
  void setItem(NOKKEL, paa ? null : '0').catch(() => undefined);
}
export const useYtDirekte = () => useSyncExternalStore((fn) => { lyttere.add(fn); return () => { lyttere.delete(fn); }; }, () => paa, () => paa);
