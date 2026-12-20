import { PermissionsAndroid, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

import { lanFetchVia, macLanFra, type LanFetch, type MacLan } from './mac';
import type { LanLyrion, LanTjeneste } from './typer';

export type { LanFetch, LanInit, LanSvar, MacLan } from './mac';
export type { LanLyrion, LanTjeneste } from './typer';

type Native = {
  bliMed?(ssid: string, passord: string): Promise<boolean>;
  forlat?(): Promise<void>;
  browse(types: string[], ms: number): Promise<LanTjeneste[]>;
  ssdp?(ms: number): Promise<string[]>;
  udpLyrion(ms: number): Promise<LanLyrion[]>;
};

const native = Platform.OS === 'ios' || Platform.OS === 'android' ? requireOptionalNativeModule<Native>('KlangLan') : null;

const mac = Platform.OS === 'web' && typeof window !== 'undefined' ? macLanFra(window) : null;

/** Kan appen lete på nettet den er på? (iPhone/iPad/Android med modulen, og Mac-appen; ikke en vanlig nettleser) */
export const LAN_SOK = Boolean(native?.browse) || Boolean(mac);
/** Web-appen i Mac-appen (søket og styringen går via programmet). */
export const I_MAC_APPEN = Boolean(mac);

/** Ett søk i Mac-appen gir alt (mDNS, UDP og SSDP): de som spør samtidig, deler det. */
let sokPagar: { at: number; ms: number; p: ReturnType<MacLan['sok']> } | null = null;
function macSok(m: MacLan, ms: number) {
  if (!sokPagar || Date.now() - sokPagar.at > 3000 || sokPagar.ms < ms) {
    sokPagar = { at: Date.now(), ms, p: m.sok(ms).catch(() => ({})) };
  }
  return sokPagar.p;
}

/** Bonjour/mDNS: Skjold-enhetene (_kipultamp._tcp) og Lyrion (_slimhttp._tcp). */
export async function browse(types: string[], ms = 2500): Promise<LanTjeneste[]> {
  if (mac) {
    const r = await macSok(mac, ms);
    return (r.tjenester ?? []).filter((t) => types.some((ty) => t.type.startsWith(ty)));
  }
  if (!native?.browse) return [];
  try { return (await native.browse(types, ms)) ?? []; } catch { return []; }
}

/** Lyrions UDP-oppdagelse. Android og Mac-appen (iOS krever et eget multicast-tillegg fra Apple). */
export async function udpLyrion(ms = 1500): Promise<LanLyrion[]> {
  if (mac) return (await macSok(mac, Math.max(ms, 2500))).udp ?? [];
  if (!native?.udpLyrion) return [];
  try { return (await native.udpLyrion(ms)) ?? []; } catch { return []; }
}

/** SSDP: adressene til beskrivelsene til DLNA-spillerne (MediaRenderer). iOS, Android og Mac. */
export async function ssdp(ms = 2500): Promise<string[]> {
  if (mac) return (await macSok(mac, ms)).ssdp ?? [];
  if (native?.ssdp) {
    try { return (await native.ssdp(ms)) ?? []; } catch { return []; }
  }
  return [];
}

/** fetch til enhetene på nettet: via Mac-appen når den finnes, ellers vanlig fetch (iPhone, iPad, Android). */
export const lanFetch: LanFetch = mac ? lanFetchVia(mac) : (url, init) => fetch(url, init);

export async function bliMed(ssid: string, passord: string) {
  if (!native?.bliMed || !/^Skjold-oppsett-[a-zA-Z0-9]{0,16}$/.test(ssid) || passord.length < 8 || passord.length > 63)
    throw Error('Sjekk oppsettkoden, eller koble til manuelt.');
  if (Platform.OS === 'android') {
    const p = PermissionsAndroid.PERMISSIONS;
    const krav = Number(Platform.Version) >= 33 ? [p.NEARBY_WIFI_DEVICES] : [p.ACCESS_COARSE_LOCATION, p.ACCESS_FINE_LOCATION];
    const svar = await PermissionsAndroid.requestMultiple(krav);
    if (krav.some(k => svar[k] !== PermissionsAndroid.RESULTS.GRANTED)) throw Error('Gi tilgang for å koble til, eller velg nettet manuelt.');
  }
  await native.bliMed(ssid, passord);
}

export async function forlat() {
  await native?.forlat?.().catch(() => undefined);
}
