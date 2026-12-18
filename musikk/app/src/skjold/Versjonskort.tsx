import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { SkjoldMark } from '../components/SkjoldMark';
import { T } from '../components/ui';
import { colors, fonts } from '../theme';

// Lyset langs to buer er inspirert av sporene på en plate.
function Lys() {
  return <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Svg width="100%" height="100%" viewBox="0 0 360 270" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id="kveld" x1="0%" y1="0%" x2="95%" y2="100%">
          <Stop offset="0" stopColor="#792B37" /><Stop offset="0.46" stopColor="#352549" /><Stop offset="1" stopColor="#102737" />
        </LinearGradient>
        <LinearGradient id="bue" x1="0%" y1="0%" x2="80%" y2="100%">
          <Stop offset="0" stopColor="#F0C46A" /><Stop offset="0.28" stopColor="#F47760" /><Stop offset="0.65" stopColor="#A53456" /><Stop offset="1" stopColor="#301C43" />
        </LinearGradient>
        <LinearGradient id="natt" x1="10%" y1="0%" x2="84%" y2="90%">
          <Stop offset="0" stopColor="#86E9D1" /><Stop offset="0.3" stopColor="#39858E" /><Stop offset="0.7" stopColor="#20435A" /><Stop offset="1" stopColor="#101A36" />
        </LinearGradient>
      </Defs>
      <Rect width={360} height={270} fill="url(#kveld)" />
      <Path d="M-20 0Q35 173 314 307H-20Z" fill="url(#bue)" />
      <Path d="M-25 88Q94 247 375 239V282H-25Z" fill="#411E39" fillOpacity={0.45} />
      <Path d="M385 8Q314 172 28 292H385Z" fill="url(#natt)" />
      {Array.from({ length: 15 }, (_, i) => <Path key={i} d={`M383 ${9+i*6}Q${314+i*5} 172 ${28+i*10} 292`}
        fill="none" stroke="#FFFFFF" strokeOpacity={0.32 - i*0.02} strokeWidth={0.8} />)}
      <Path d="M-20 0Q35 173 314 307" fill="none" stroke="#FFE4AD" strokeOpacity={0.56} />
    </Svg>
  </View>;
}

export function Versjonskort({ versjon, modell, status }: { versjon: string; modell: string; status: string }) {
  return <View style={s.kort}>
    <Lys />
    <SkjoldMark size={24} />
    <T weight="bold" size={53} adjustsFontSizeToFit numberOfLines={1} style={s.tall}>{versjon.replace(/^(skjold-)?v(?=\d)/i, '')}</T>
    <T size={16} weight="semibold" style={{ textAlign: 'center' }}>{modell}</T>
    <View style={s.status}>
      <T size={13} weight="semibold" color={colors.text} style={{ textAlign: 'center' }}>{status}</T>
    </View>
  </View>;
}

const s = StyleSheet.create({
  kort: { borderRadius: 28, padding: 22, minHeight: 240, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.surface2 },
  tall: { fontFamily: fonts.bold, letterSpacing: -2, marginTop: 16, textAlign: 'center', width: '100%' },
  status: { marginTop: 26, paddingHorizontal: 15, paddingVertical: 9, borderRadius: 22, backgroundColor: colors.bgDeep + 'BA' },
});
