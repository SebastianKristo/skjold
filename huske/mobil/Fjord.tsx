import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

export function FjordBakgrunn() {
  return <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Image source={require('./fjord.jpg')} style={StyleSheet.absoluteFill} resizeMode="cover" />
    <LinearGradient colors={['#02131655', '#021316b0', '#021316']} style={StyleSheet.absoluteFill} />
  </View>;
}

const valg = [['passkey', 'Passkey'], ['qr', 'QR-kode'], ['passord', 'Passord'], ['reset', 'Glemt Skjold-passordet?']] as const;

export function FjordValg({ velg, opptatt }: { velg: (metode: string) => void; opptatt?: boolean }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
    {valg.map(([id, tekst]) => (
      <Pressable key={id} accessibilityRole="button" disabled={opptatt} onPress={() => velg(id)}
        style={({ pressed }) => [s.knapp, id === 'reset' && s.lenke, { opacity: pressed || opptatt ? 0.6 : 1 }]}>
        <Text style={{ textAlign: 'center', color: id === 'reset' ? '#F0C46A' : '#FFF', fontSize: 14 }}>{tekst}</Text>
      </Pressable>
    ))}
  </View>;
}
const s = StyleSheet.create({
  knapp: { flexGrow: 1, flexBasis: '27%', minHeight: 48, padding: 6, justifyContent: 'center', backgroundColor: '#24383b', borderRadius: 16 },
  lenke: { flexBasis: '100%', backgroundColor: 'transparent' },
});
