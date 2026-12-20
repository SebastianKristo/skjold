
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
  const [filer, settFiler] = useState([
    { navn: 'Pakkeliste.txt', tekst: 'Sovepose\nPrimus\nKart og kompass' },
    { navn: 'Rute.txt', tekst: 'Fra brygga til utsiktspunktet. Retur med ferge kl. 17.' },
  ]);
  const [valgt, velg] = useState<number | null>(null);
  const fil = valgt === null ? null : filer[valgt];
  if (!fil) return <>
    <Text style={tittel}>Mine filer / Fjelltur</Text>
    {filer.map((f, i) => <Valg key={i} tekst={f.navn || 'Uten navn'} velg={() => velg(i)} />)}
    <Valg tekst="Ny tekstfil" velg={() => {
      velg(filer.length);
      settFiler([...filer, { navn: 'Ny fil.txt', tekst: '' }]);
    }} />
  </>;
  function endre(data: Partial<typeof filer[number]>) {
    settFiler(filer.map((f, i) => i === valgt ? { ...f, ...data } : f));
  }
  return <>
    <Valg tekst="‹ Fjelltur" velg={() => velg(null)} />
    <TextInput style={felt} accessibilityLabel="Filnavn" value={fil.navn} onChangeText={navn => endre({ navn })} />
    <TextInput multiline style={[felt, { minHeight: 170 }]} accessibilityLabel="Innhold" value={fil.tekst} onChangeText={tekst => endre({ tekst })} />
    <Valg tekst="Slett fil" velg={() => { settFiler(filer.filter((_, i) => i !== valgt)); velg(null); }} />
  </>;
}
