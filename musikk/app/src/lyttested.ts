import { Platform } from 'react-native';
import { api } from './api';
import { getItem, setItem } from './storage';
import type { Output, PlaceSignal } from './types';

// Lyttekartet («Hva du hørte hvor»): av til du slår det på under Innstillinger → Lyttekart.
// Når det er på, sendes stedet med hver avspilling: hvilken Lyrion-spiller (rom) det spilte på, og en
// nøkkel for wifi-nettverket telefonen er på. Nøkkelen er en hash av nettverkets adresseområde; selve
// adressen og wifi-navnet sendes aldri. Ingen GPS.

const KEY = 'klang.lyttekart';
let pa: boolean | null = null;

/** Er lyttekartet slått på (husket på telefonen; serveren sjekker det også)? */
export async function lyttekartPa(): Promise<boolean> {
  if (pa === null) pa = (await getItem(KEY).catch(() => null)) === 'true';
  return pa;
}

export function huskLyttekart(on: boolean) {
  pa = on;
  void setItem(KEY, on ? 'true' : null);
}

/** FNV-1a (32 bit), base36: kort og stabil, men gir ikke tilbake adressen. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

let nettCache: { at: number; v: string | null } | null = null;

/** Nøkkelen for wifi-/kablet nett telefonen er på nå (nett-xxxx), eller null (mobilnett, web, ukjent). */
export async function nettverksnokkel(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  if (nettCache && Date.now() - nettCache.at < 60_000) return nettCache.v;
  let v: string | null = null;
  try {
    const Network = await import('expo-network');
    const st = await Network.getNetworkStateAsync();
    if (st.type === Network.NetworkStateType.WIFI || st.type === Network.NetworkStateType.ETHERNET) {
      const ip = await Network.getIpAddressAsync();
      const m = ip?.match(/^(\d+\.\d+\.\d+)\.\d+$/);
      // Samme hjemmenett gir samme nøkkel; serveren den er koblet til, skiller to nett med like adresser.
      if (m && ip !== '0.0.0.0') v = `nett-${hash(`${m[1]}|${api.serverUrl}`)}`;
    }
  } catch {
    v = null;
  }
  nettCache = { at: Date.now(), v };
  return v;
}

/** Stedet for en avspilling nå, eller null når lyttekartet er av. */
export async function stedNa(output: Output | null | undefined): Promise<PlaceSignal | null> {
  if (!(await lyttekartPa())) return null;
  const sig: PlaceSignal = {};
  if (output?.id.startsWith('lms:')) {
    sig.outputId = output.id;
    sig.room = output.name;
  }
  const net = await nettverksnokkel();
  if (net) sig.net = net;
  return sig.outputId || sig.net ? sig : null;
}
