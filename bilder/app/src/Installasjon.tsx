import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Alert, Linking, NativeModules, Platform, Pressable, Text } from 'react-native';

const key = 'skjold.installasjon.v1';
const options = { accessGroup: Constants.expoConfig?.extra?.domeneGruppe,
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

function velg(gammelt: string) {
  const tekst = 'Skriv hoveddomenet uten hjem. Det brukes i Skjold-appene på enheten.';
  return new Promise<string | null>(resolve => {
    if (Platform.OS === 'web') return resolve(window.prompt(tekst, gammelt));
    Alert.prompt('Ditt Skjold-domene', tekst, [
      { text: 'Avbryt', style: 'cancel', onPress: () => resolve(null) },
      { text: 'Lagre', onPress: verdi => resolve(verdi ?? '') },
    ], 'plain-text', gammelt, 'url');
  });
}

export async function hentCloud(endre = false): Promise<string> {
  const android = Platform.OS === 'android', web = Platform.OS === 'web';
  const gammel = android ? '' : (web ? localStorage.getItem(key) : await SecureStore.getItemAsync(key, options)) || '';
  const d = android ? await NativeModules.SkjoldPasskey.domene(endre)
    : (!endre && gammel) || await velg(gammel);
  if (d == null) throw new Error('Avbrutt');
  const navn = String(d).trim().toLowerCase();
  if (navn.length > 248 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(navn))
    throw new Error('Skriv et domene som eksempel.no');
  if (!android && gammel !== navn) {
    if (web) localStorage.setItem(key, navn);
    else await SecureStore.setItemAsync(key, navn, options);
  }
  return 'https://hjem.' + navn;
}

export function endreDomene() {
  void hentCloud(true).then(url => Alert.alert('Skjold Cloud', url)).catch(e => {
    if (e.message !== 'Avbrutt') Alert.alert('Ditt Skjold-domene', e.message);
  });
}

export function beOmKonto() {
  void hentCloud().then(url => Linking.openURL(url + '/inn?soknad=1')).catch(e => {
    if (e.message !== 'Avbrutt') Alert.alert('Be om konto', e.message);
  });
}

export function DomeneKnapp() {
  return <>
    <Pressable accessibilityRole="button" onPress={beOmKonto} style={{ minHeight:44, justifyContent:'center' }}>
      <Text style={{ textAlign:'center', color:'#f0c46a', fontWeight:'600' }}>Be om konto</Text>
    </Pressable>
    <Pressable accessibilityRole="button" onPress={endreDomene} style={{ minHeight:44, justifyContent:'center' }}>
    <Text style={{ textAlign:'center', color:'#f0c46a', fontWeight:'600' }}>Endre Skjold-domene</Text>
  </Pressable></>;
}
