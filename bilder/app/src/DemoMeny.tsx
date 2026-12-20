
import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

function Valg({ tekst, velg }: { tekst: string; velg: () => void }) {
  return <Pressable accessibilityRole="button" onPress={velg} style={({ pressed }) => ({
    padding: 13, borderRadius: 18, backgroundColor: pressed ? '#425150' : '#ffffff14', marginVertical: 3,
  })}><Text style={{ color: '#fac763', fontWeight: '600', textAlign: 'center' }}>{tekst}</Text></Pressable>;
}

const felt = { backgroundColor: '#203335', color: 'white', padding: 14, borderRadius: 14, fontSize: 17 };
const tittel = { color: 'white', fontSize: 23, fontWeight: '700' as const };

export function DemoMeny({ direkte = false }) {
  const [meny, settMeny] = useState(direkte);
  const [vis, settVis] = useState(false);
  return <>
    {!direkte && <Valg tekst={meny ? 'Lukk meny' : 'Meny'} velg={() => settMeny(!meny)} />}
    {meny && <Valg tekst="Prøv demo" velg={() => settVis(true)} />}
    {vis && <Modal animationType="slide" onRequestClose={() => settVis(false)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: '#07191d' }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Valg tekst="Avslutt demo" velg={() => settVis(false)} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{
            width: '100%', maxWidth: 660, padding: 20, alignSelf: 'center', gap: 12, paddingBottom: 90,
          }}>
            <Text style={{ color: '#bdd3d5' }}>Demo med eksempeldata. Endringer forsvinner når du avslutter. Tilkobling og synkronisering krever egen server.</Text>
            <Eksempel />
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>}
  </>;
}

function Eksempel() {
  const [favoritt, merk] = useState<number[]>([1]);
  const [filter, filtrer] = useState(false);
  const [stor, vis] = useState<number | null>(null);
  return <>
    <Text style={tittel}>Album · Tre utsnitt av fjorden</Text>
    <Valg tekst={stor !== null ? '‹ Album' : filter ? 'Vis alle' : 'Mine favoritter (' + favoritt.length + ')'}
      velg={() => stor !== null ? vis(null) : filtrer(!filter)} />
    {filter && !favoritt.length && stor === null && <Text style={felt}>Ingen favoritter ennå</Text>}
    {['Fjelltoppene', 'Dalen', 'Vannspeil'].map((navn, i) =>
      (stor !== null ? i === stor : !filter || favoritt.includes(i)) && <View key={navn}>
        <Pressable accessibilityRole="button" accessibilityLabel={navn} onPress={() => vis(stor === null ? i : null)}
          style={{ aspectRatio: stor === null ? 2.8 : 1, overflow: 'hidden', borderRadius: 20 }}>
          <Image source={require('./components/fjord.jpg')} style={{ width: '100%', height: '300%', top: i === 0 ? '0%' : i === 1 ? '-100%' : '-200%' }} />
        </Pressable>
        <Valg tekst={(favoritt.includes(i) ? '♥ ' : '♡ ') + navn}
          velg={() => merk(favoritt.includes(i) ? favoritt.filter(n => n !== i) : [...favoritt, i])} />
      </View>)}
  </>;
}
