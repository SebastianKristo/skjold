import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { getJson, setJson } from '../storage';
import { InnloggingFeil, velgDomene } from '../logikk/innlogging';
import { DOMENE_NØKKEL } from './plassholder';
import { osVert } from '../logikk/studio';

// Skjold-domenet (kontraktens punkt 5): én lagret verdi, domenet slik brukeren skrev det. Adressene som regnes ut
// fra det, står i ./plassholder.ts. Verdien ligger i
// lageret som deles mellom Skjold-appene på enheten, så domenet bare skrives i den første appen.
//   iPhone og iPad: delt nøkkelring (gruppen i extra.domeneGruppe). Rettigheten keychain-access-groups settes av den
//     delte innloggingsmodulen ved bygging (sdk/android-login/withPasskey.js); uten den brukes appens egen nøkkelring.
//   Android: appens eget lager. Den delte modulen (SkjoldPasskey.domene) kan bare lese og skrive gjennom sin egen
//     dialog, så den er ikke koblet til domenefeltet før den får stille lesing og skriving.
//   Web: nettleserens lager, per nettleser.
// Bare domenet deles. Tilgang, økter og passord ligger aldri her.

const EGEN = 'studio-os';
const delt = {
  accessGroup: (Constants.expoConfig?.extra as { domeneGruppe?: string } | undefined)?.domeneGruppe,
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

async function les(nøkkel: string): Promise<string | null> {
  if (Platform.OS === 'web') { try { return globalThis.localStorage?.getItem(nøkkel) ?? null; } catch { return null; } }
  if (Platform.OS === 'ios') {
    const fraGruppen = await SecureStore.getItemAsync(nøkkel, delt).catch(() => null);
    if (fraGruppen) return fraGruppen;
  }
  return SecureStore.getItemAsync(nøkkel).catch(() => null);
}

async function skriv(nøkkel: string, verdi: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (verdi === null) globalThis.localStorage?.removeItem(nøkkel); else globalThis.localStorage?.setItem(nøkkel, verdi);
    return;
  }
  const sett = (valg?: SecureStore.SecureStoreOptions) => (verdi === null ? SecureStore.deleteItemAsync(nøkkel, valg) : SecureStore.setItemAsync(nøkkel, verdi, valg));
  // Den delte gruppen først; uten rettigheten feiler den, og da brukes appens egen nøkkelring.
  if (Platform.OS === 'ios' && (await sett(delt).then(() => true, () => false))) return;
  await sett();
}

/** Domenet som er lagret (tomt når ingen Skjold-app har fått et). En verdi appen husket selv fra før, flyttes til det delte lageret. */
export async function lesDomene(): Promise<string> {
  const delt = await les(DOMENE_NØKKEL);
  if (delt && osVert(delt)) return osVert(delt)!;
  const egen = await getJson<{ vert?: unknown }>(EGEN, {});
  const vert = velgDomene({ egen: typeof egen.vert === 'string' ? egen.vert : '' }, osVert);
  if (vert) await skriv(DOMENE_NØKKEL, vert).catch(() => undefined);
  return vert;
}

/** F5: lagrer domenet for alle Skjold-appene på enheten. */
export async function lagreDomene(vert: string): Promise<void> {
  try { await skriv(DOMENE_NØKKEL, vert); } catch { throw new InnloggingFeil('lagring-feilet'); }
}

/** Har denne appen vært logget inn med Skjold på enheten før (F8)? Bare et merke, aldri en nøkkel eller en konto. */
export async function harKonto(): Promise<boolean> {
  const v = await getJson<{ vert?: unknown; konto?: unknown }>(EGEN, {});
  return v.konto === true || typeof v.vert === 'string';
}
export const merkKonto = (konto: boolean): Promise<void> => setJson(EGEN, konto ? { konto: true } : {});
