import type { ReactNode } from 'react';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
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

/** Gjennomgående flate for valg, meny og skjema på store skjermer. */
export function FjordPanel({ polstring, children }: { polstring: number; children: ReactNode }) {
  if (!polstring) return <>{children}</>;
  const stil = { padding: polstring, borderRadius: 34 };
  if (Platform.OS === 'ios' && isLiquidGlassAvailable()) {
    return <GlassView glassEffectStyle="regular" colorScheme="dark" tintColor="#02131655" style={stil}>
      {children}
    </GlassView>;
  }
  return <View style={[stil, { backgroundColor: '#021316b8', borderColor: '#ffffff38', borderWidth: 1 }]}>
    {children}
  </View>;
}

// Bruk bredden på vinduet, også med delt skjerm og åpent tastatur.
export function fjordBrett(width: number, height: number, fontScale: number) {
  const ipad = Platform.OS === 'ios' && Platform.isPad;
  const kant = Math.min(64, Math.round(width * 0.045));
  const gap = Math.max(32, Math.round(width * 0.055));
  const felt = Math.min(460, Math.floor((width - 2 * kant - gap) / 2));
  const delt = width >= 680 && (!ipad || width >= height) && felt >= 100 + 190 * fontScale;
  const polstring = delt ? (felt >= 390 ? 24 : 14) : ipad && width >= 680 ? 22 : 0;
  return { delt, polstring, felt, kant, gap };
}
