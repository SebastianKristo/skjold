import { api } from './api';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
export function DemoMeny({ direkte = false }) {
  const [meny, settMeny] = useState(direkte);
  const [feil, visFeil] = useState(false);
  const start = () => {
    try { visFeil(false); api.startDemo(); if (!api.demo) visFeil(true); } catch { visFeil(true); }
  };
  return <View style={{ gap: 8 }}>
    {feil && <Text accessibilityRole="alert" style={{color:'#ffb4a6',textAlign:'center'}}>Demoen startet ikke. Trykk for å prøve igjen.</Text>}
    <Pressable accessibilityRole="button" onPress={() => meny ? start() : settMeny(true)}
      style={{padding:14,borderRadius:18,backgroundColor:'#ffffff14'}}>
      <Text style={{color:'#fac763',fontWeight:'600',textAlign:'center'}}>{feil ? 'Prøv demo på nytt' : meny ? 'Prøv demo' : 'Meny'}</Text>
    </Pressable>
  </View>;
}
