// Lageret for Skjold-domenet (kontraktens punkt 5). Domenet er ikke hemmelig. Bare domenet deles mellom
// Skjold-appene, aldri tilgang, økter eller passord.
//
// iPhone og iPad: delt nøkkelring (gruppa i app.config.ts, extra.domeneGruppe), nøkkelen skjold.installasjon.v1.
// Android: appens eget lager. Den delte innloggingsmodulen (sdk/android-login) kan bare vise sin egen dialog,
//   så appen kan ikke lese eller skrive det delte lageret der uten den.
// Web: nettleserens lager. Web spør per nettleser.
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { NOKKEL, skjoldAdresse } from './skjoldDomene';

const gruppe = Constants.expoConfig?.extra?.domeneGruppe as string | undefined;
const DELT: SecureStore.SecureStoreOptions = { accessGroup: gruppe, keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const EGET: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
// Bare iOS har delt nøkkelring. Uten gruppe (f.eks. i Expo Go) brukes appens egen.
const valg = Platform.OS === 'ios' && gruppe ? DELT : EGET;

async function les(nokkel: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try { return globalThis.localStorage?.getItem(nokkel) ?? null; } catch { return null; }
  }
  try { return await SecureStore.getItemAsync(nokkel, valg); } catch { return null; }
}

async function skriv(nokkel: string, verdi: string): Promise<void> {
  if (Platform.OS === 'web') { globalThis.localStorage?.setItem(nokkel, verdi); return; }
  await SecureStore.setItemAsync(nokkel, verdi, valg);
}

let husket: string | null | undefined;

/** Det lagrede Skjold-domenet, slik brukeren skrev det, eller null. */
export async function lesDomene(): Promise<string | null> {
  husket = skjoldAdresse((await les(NOKKEL)) ?? '');
  return husket;
}

/** Lagrer Skjold-domenet. Kaster hvis lageret ikke tar imot. */
export async function lagreDomene(domene: string): Promise<void> {
  await skriv(NOKKEL, domene);
  husket = domene;
}

/** Domenet fra forrige lesing, uten å vente. Undefined før første lesing. */
export const husketDomene = () => husket;
