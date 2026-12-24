import { api } from './api';
import { router } from 'expo-router';

import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

function Valg({ tekst, velg }: { tekst: string; velg: () => void }) {
  return <Pressable accessibilityRole="button" onPress={velg} style={({ pressed }) => ({
    padding: 13, borderRadius: 18, backgroundColor: pressed ? '#425150' : '#ffffff14', marginVertical: 3,
  })}><Text style={{ color: '#fac763', fontWeight: '600', textAlign: 'center' }}>{tekst}</Text></Pressable>;
}

const felt = { backgroundColor: '#203335', color: 'white', padding: 14, borderRadius: 14, fontSize: 17 };
const tittel = { color: 'white', fontSize: 23, fontWeight: '700' as const };



export function DemoMeny({ direkte = false }) {
  return <Pressable accessibilityRole="button" accessibilityHint="Åpner appen med eksempeldata uten server"
    onPress={() => api.startDemo()} style={({pressed}) => ({minHeight:44,justifyContent:'center',paddingHorizontal:12,opacity:pressed ? 0.6:1})}>
    <Text style={{color:'#fac763',fontWeight:'600',textAlign:'center'}}>{direkte?'Prøv demo':'Prøv demo uten konto'}</Text>
  </Pressable>;
}

export function DemoFil({id,navn}:{id:string;navn:string}) {
  return <SafeAreaView style={{flex:1,backgroundColor:'#07191d'}}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':'height'}>
      <Valg tekst="Tilbake til filer" velg={()=>router.back()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{width:'100%',maxWidth:660,padding:20,alignSelf:'center',gap:12,paddingBottom:90}}>
        <Text style={tittel}>{navn}</Text>
        <Text style={{color:'#bdd3d5'}}>Lokal øvingsfil. Full redigering i Collabora krever en tilkoblet server.</Text>
        <Eksempel key={id} id={id} navn={navn} />
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function Eksempel({id,navn}:{id:string;navn:string}) {
  const lager=api.demo;
  const lagret=lager?.get(id);
  const ny=id.startsWith('ny-');
  const [rader, sett] = useState(lagret?.rader ?? (ny?['','','']:['450', '210', '875']));
  const [sider, skriv] = useState(lagret?.sider ?? (ny?['']:['Fjordtur i juni', 'Dag 1\nKajakk fra brygga', 'Dag 2\nTopptur ved soloppgang']));
  const [side, velg] = useState(0);
  const [tekst, endre] = useState(lagret?.tekst ?? (ny?'':'Helgetur til fjorden\n\nVi møtes på brygga lørdag klokken ti. Ta med matpakke og gode sko.'));
  React.useEffect(()=>{lager?.set(id,{tekst,rader,sider});},[lager,id,tekst,rader,sider]);
  if (navn.endsWith('.xlsx')) return <>
    <Text style={tittel}>Turbudsjett</Text>
    {['Mat', 'Ferge', 'Overnatting'].map((navn, i) => <View key={navn}>
      <Text style={{ color: 'white' }}>{navn} · B{i + 1}</Text>
      <TextInput accessibilityLabel={navn} keyboardType="number-pad" style={felt} value={rader[i]}
        onChangeText={v => sett(rader.map((r, j) => i === j ? v.replace(/[^0-9]/g, '').slice(0, 7) : r))} />
    </View>)}
    <Text style={tittel}>SUM(B1:B3) = {rader.reduce((s, n) => s + Number(n), 0)} kr</Text>
  </>;
  if (navn.endsWith('.pptx')) return <>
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
