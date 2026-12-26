// Kobler domenelageret (domenelager.ts) til plattformene:
//  - iPhone, iPad og Mac: den delte nøkkelringen.
//  - Android: den delte innloggingsmodulen (mobil-start/sdk/android-login), med stille kall uten dialog.
//  - Nett: nettleserens eget lager, som før. Der deles ingenting med andre apper.
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { NativeModules, Platform } from 'react-native';
import { lagDomenelager, type Lager } from './domenelager';
import { PLASSHOLDER as P } from './plassholder';

/** Appens egen kopi. Android har brukt denne nøkkelen siden 0.3.66. */
const EGEN_NOKKEL = 'skjold.musikk.domene';
const delt = () => ({ accessGroup: Constants.expoConfig?.extra?.domeneGruppe as string | undefined, keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });

const nett: Lager = {
  les: async () => globalThis.localStorage?.getItem(P.deltNokkel),
  skriv: async (domene) => { globalThis.localStorage.setItem(P.deltNokkel, domene); },
};
const egen: Lager = {
  les: () => SecureStore.getItemAsync(EGEN_NOKKEL),
  skriv: (domene) => SecureStore.setItemAsync(EGEN_NOKKEL, domene),
};
const nokkelring: Lager = {
  les: () => SecureStore.getItemAsync(P.deltNokkel, delt()),
  skriv: (domene) => SecureStore.setItemAsync(P.deltNokkel, domene, delt()),
};
const modul: Lager = {
  les: async () => NativeModules.SkjoldPasskey.lesDomene() as Promise<string>,
  skriv: async (domene) => NativeModules.SkjoldPasskey.lagreDomene(domene) as Promise<boolean>,
  leggInn: async (domene) => NativeModules.SkjoldPasskey.leggInnDomene(domene) as Promise<boolean>,
};

export const domenelager = Platform.OS === 'web' ? lagDomenelager(nett, nett)
  : lagDomenelager(egen, Platform.OS === 'android' ? modul : nokkelring);
