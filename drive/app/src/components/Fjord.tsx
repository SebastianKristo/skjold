import type { ReactNode } from 'react';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Trykk';
import { SkjoldEller } from './SkjoldLoginKnapp';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';

export function FjordBakgrunn({ delt = false }: { delt?: boolean }) {
  return <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Image source={require('./fjord.jpg')} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} resizeMode="cover" />
    <LinearGradient locations={delt ? [0, 0.27, 0.63, 1] : [0, 0.26, 0.59, 0.84]} colors={['#02131650', '#02131608', '#021316c9', '#021316']} style={StyleSheet.absoluteFill} />
    {delt && <LinearGradient start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
      colors={['#02131645', '#02131600', '#02131688']} style={StyleSheet.absoluteFill} />}
  </View>;
}

const valg = [
  ['passkey', 'Passkey', 'M14 13a5.6 5.6 0 1 0-3-3L2 19v3h4v-3h3v-3h2zM16.5 7h.1'],
  ['qr', 'QR-kode', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4M14 21v-2m6 2h1m0-7h.01'],
  ['passord', 'Passord', 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2'],
] as const;

export function FjordValg({ velg, opptatt }: { velg: (metode: string) => void; opptatt?: boolean }) {
  return (
    <View>
      <SkjoldEller tekst="eller logg inn med" farge="#b5c7c9" strek="#ffffff38" />
      <View style={s.rad}>
        {valg.map(([id, tekst, d]) => (
          <Pressable key={id} accessibilityRole="button" disabled={opptatt} onPress={() => velg(id)}
            style={({ pressed }) => [s.knapp, { opacity: pressed || opptatt ? 0.65 : 1 }]}>
            <Svg width={23} height={23} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
              <Path d={d} />
            </Svg>
            <Text style={s.tekst}>{tekst}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" disabled={opptatt} onPress={() => velg('reset')} style={s.lenke}>
        <Text style={[s.tekst, { fontSize: 15, color: '#f0c46a' }]}>Glemt passordet?</Text>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  rad: { flexDirection: 'row', gap: 10 },
  knapp: { flex: 1, minHeight: 80, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 17, borderWidth: 1, borderColor: 'rgba(255,255,255,0.23)' },
  tekst: { textAlign: 'center', color: '#fff', fontSize: 13, fontFamily: 'Sora_600SemiBold' },
  lenke: { marginTop: 12, minHeight: 48, justifyContent: 'center' },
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
