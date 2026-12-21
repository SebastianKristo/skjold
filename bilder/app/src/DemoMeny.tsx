import { api } from './api';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
export function DemoMeny({ direkte = false }) {
  const [meny, settMeny] = useState(direkte);
  return <Pressable accessibilityRole="button" onPress={() => meny ? api.startDemo() : settMeny(true)}
    style={{padding:14,borderRadius:18,backgroundColor:'#ffffff14'}}>
    <Text style={{color:'#fac763',fontWeight:'600',textAlign:'center'}}>{meny ? 'Prøv demo' : 'Meny'}</Text>
  </Pressable>;
}
