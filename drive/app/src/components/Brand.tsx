import { Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors, fonts } from '../theme';

/**
 * Skjold Drive-logoen (drive/merke/skjold-drive-ikon.svg): en avrundet flis med Skjold-gradienten, to ark bak
 * og en mappe foran. Samme tegning som app-ikonene (`npm run icons` lager dem fra drive/merke/).
 */
export function DriveMark({ size = 28 }: { size?: number }) {
  // Samme tegning som drive/merke/skjold-drive-ikon.svg: mørk flis med korall i hjørnet og et skjold med mappefane.
  return (
    <Svg width={size} height={size} viewBox="0 0 200 200" accessibilityIgnoresInvertColors>
      <Defs>
        <LinearGradient id="sdg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#e0705a" stopOpacity={0.38} />
          <Stop offset="0.55" stopColor="#18181a" />
          <Stop offset="1" stopColor="#0b0b0c" />
        </LinearGradient>
      </Defs>
      <Rect width="200" height="200" rx="45" fill="#0b0b0c" />
      <Rect width="200" height="200" rx="45" fill="url(#sdg)" />
      <Path d="M52 58 a8 8 0 0 1 8 -8 h26 a8 8 0 0 1 6.4 3.2 l6 8 h41.6 a8 8 0 0 1 8 8 v34 c0 26 -20 42 -48 52 c-28 -10 -48 -26 -48 -52 z" fill="#f2f2ee" fillOpacity={0.06} stroke="#f2f2ee" strokeOpacity={0.92} strokeWidth={5} strokeLinejoin="round" />
      <Path d="M76 92 h48 M76 110 h34" stroke="#e0705a" strokeWidth={7} strokeLinecap="round" />
    </Svg>
  );
}

/** Skjold-merket (fem streker fra en felles topplinje). Brukes på «Logg inn med Skjold». */
export function SkjoldMark({ size = 16, color = colors.text, accent = colors.accentDeep }: { size?: number; color?: string; accent?: string }) {
  const bars: [number, number][] = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]];
  return (
    <Svg width={(size * 169.12) / 117.65} height={size} viewBox="0 0 169.12 117.65" accessibilityIgnoresInvertColors>
      {bars.map(([x, h], i) => <Rect key={x} x={x} y={0} width={22.06} height={h} rx={11.03} fill={i === 2 ? accent : color} />)}
    </Svg>
  );
}

/** Ordmerket «SKJOLD Drive»: SKJOLD i IBM Plex Mono med sperring, «Drive» i Sora og gull. */
export function Wordmark({ size = 18, mark = true }: { size?: number; mark?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.5 }} accessible accessibilityRole="header" accessibilityLabel="Skjold Drive">
      {mark ? <DriveMark size={size * 1.6} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: size * 0.32 }}>
        <Text style={{ fontFamily: fonts.monoMedium, fontSize: size * 0.78, letterSpacing: size * 0.16, color: colors.text, includeFontPadding: false }}>SKJOLD</Text>
        <Text style={{ fontFamily: fonts.bold, fontSize: size, letterSpacing: -size * 0.02, color: colors.accentText, includeFontPadding: false }}>Drive</Text>
      </View>
    </View>
  );
}
