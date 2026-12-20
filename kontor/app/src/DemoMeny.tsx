import { VARIANT } from './variant';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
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
  const [rader, sett] = useState(['450', '210', '875']);
  const [sider, skriv] = useState(['Fjordtur i juni', 'Dag 1\nKajakk fra brygga', 'Dag 2\nTopptur ved soloppgang']);
  const [side, velg] = useState(0);
  const [tekst, endre] = useState('Helgetur til fjorden\n\nVi møtes på brygga lørdag klokken ti. Ta med matpakke og gode sko.');
  if (VARIANT.id === 'regneark') return <>
    <Text style={tittel}>Turbudsjett</Text>
    {['Mat', 'Ferge', 'Overnatting'].map((navn, i) => <View key={navn}>
      <Text style={{ color: 'white' }}>{navn} · B{i + 1}</Text>
      <TextInput accessibilityLabel={navn} keyboardType="number-pad" style={felt} value={rader[i]}
        onChangeText={v => sett(rader.map((r, j) => i === j ? v.replace(/[^0-9]/g, '').slice(0, 7) : r))} />
    </View>)}
    <Text style={tittel}>SUM(B1:B3) = {rader.reduce((s, n) => s + Number(n), 0)} kr</Text>
  </>;
  if (VARIANT.id === 'presentasjon') return <>
    <Text style={tittel}>Lysbilde {side + 1} av {sider.length}</Text>
    <TextInput accessibilityLabel="Lysbildetekst" multiline style={[felt, tittel, { minHeight: 180, textAlign: 'center' }]}
      value={sider[side]} onChangeText={v => skriv(sider.map((s, i) => i === side ? v : s))} />
    {sider.map((s, i) => <Valg key={i} tekst={(i + 1) + ' · ' + (s.split('\n')[0] || 'Uten tittel')} velg={() => velg(i)} />)}
    <Valg tekst="Nytt lysbilde" velg={() => { velg(sider.length); skriv([...sider, 'Nytt lysbilde']); }} />
  </>;
  return <>
    <Text style={tittel}>Reisebrev · {tekst.match(/\S+/g)?.length || 0} ord</Text>
    <TextInput accessibilityLabel="Dokument" multiline style={[felt, { minHeight: 240 }]} value={tekst} onChangeText={endre} />
  </>;
}
