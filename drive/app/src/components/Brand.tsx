import { Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors, fonts } from '../theme';

/**
 * Skjold Drive-logoen (drive/merke/skjold-drive-ikon.svg): en avrundet flis med Skjold-gradienten, to ark bak
 * og en mappe foran. Samme tegning som app-ikonene (`npm run icons` lager dem fra drive/merke/).
 */
export function DriveMark({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" accessibilityIgnoresInvertColors>
      <Defs>
        <LinearGradient id="sdg" x1="0" y1="0" x2="1" y2="1">
          {colors.gradient.map((c, i) => <Stop key={c} offset={i / (colors.gradient.length - 1)} stopColor={c} />)}
        </LinearGradient>
        <LinearGradient id="sds" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#fff" stopOpacity={0.22} />
          <Stop offset="0.5" stopColor="#fff" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="1024" height="1024" rx="230" fill="url(#sdg)" />
      <Rect width="1024" height="1024" rx="230" fill="url(#sds)" />
      <Rect x="330" y="214" width="420" height="500" rx="56" fill="#0b0b0c" fillOpacity={0.22} rotation={8} origin="540, 464" />
      <Rect x="300" y="262" width="420" height="500" rx="56" fill="#0b0b0c" fillOpacity={0.4} rotation={-4} origin="510, 512" />
      <Path d="M236 404c0-30 24-54 54-54h132c18 0 34 9 44 24l26 38h228c30 0 54 24 54 54v280c0 30-24 54-54 54H290c-30 0-54-24-54-54z" fill="#141415" />
      <Path d="M300 520h300" stroke="#f0c46a" strokeWidth={30} strokeLinecap="round" />
      <Path d="M300 592h190" stroke="#f0c46a" strokeWidth={30} strokeLinecap="round" strokeOpacity={0.55} />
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
        <Text style={{ fontFamily: fonts.bold, fontSize: size, letterSpacing: -size * 0.02, color: colors.accent, includeFontPadding: false }}>Drive</Text>
      </View>
    </View>
  );
}
