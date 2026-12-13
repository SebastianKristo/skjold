import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/** En tjeneste funnet med mDNS/Bonjour på nettet appen er på. */
export type LanTjeneste = { type: string; name: string; host: string; port: number; txt?: Record<string, string> };
/** Svar på Lyrions UDP-oppdagelse (port 3483). */
export type LanLyrion = { host: string; port: number; name?: string };

type Native = {
  browse(types: string[], ms: number): Promise<LanTjeneste[]>;
  udpLyrion(ms: number): Promise<LanLyrion[]>;
};

const native = Platform.OS === 'ios' || Platform.OS === 'android' ? requireOptionalNativeModule<Native>('KlangLan') : null;

/** Kan appen lete på nettet den er på? (iPhone/iPad/Android bygget med modulen; ikke nettleseren) */
export const LAN_SOK = Boolean(native?.browse);

/** Bonjour/mDNS: Skjold-enhetene (_kipultamp._tcp) og Lyrion (_slimhttp._tcp). */
export async function browse(types: string[], ms = 2500): Promise<LanTjeneste[]> {
  if (!native?.browse) return [];
  try { return (await native.browse(types, ms)) ?? []; } catch { return []; }
}

/** Lyrions UDP-oppdagelse. Bare Android (iOS krever et eget multicast-tillegg fra Apple). */
export async function udpLyrion(ms = 1500): Promise<LanLyrion[]> {
  if (!native?.udpLyrion) return [];
  try { return (await native.udpLyrion(ms)) ?? []; } catch { return []; }
}
