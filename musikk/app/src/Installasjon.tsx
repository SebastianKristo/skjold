import { Alert, Linking, NativeModules, Platform, Pressable, Text } from 'react-native';
import { domenelager } from './innlogging/domene';
import { skjoldDomene } from './innlogging/kontrakt';
import { PLASSHOLDER as P } from './innlogging/plassholder';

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

/** Adressen til Skjold Cloud på domenet enheten kjenner. Spør bare når ingen Skjold-app har det, eller ved `endre`. */
export async function hentCloud(endre = false): Promise<string> {
  const gammelt = await domenelager.les();
  const svar = (!endre && gammelt) || await (Platform.OS === 'android' ? NativeModules.SkjoldPasskey.domene(true) : velg(gammelt ?? ''));
  if (svar == null) throw new Error('Avbrutt');
  const navn = skjoldDomene(String(svar));
  if (!navn) throw new Error('Skriv et domene som eksempel.no');
  if (navn !== gammelt && !(await domenelager.skriv(navn))) throw new Error('Domenet kunne ikke lagres.');
  return P.cloud(navn);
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
