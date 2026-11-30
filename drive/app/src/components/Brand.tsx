import { Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors, fonts } from '../theme';

/**
 * Midlertidig Skjold Drive-merke: en avrundet flis med Skjold-gradienten og tre lagdelte ark.
 * Den ekte logoen kommer i drive/merke/ (skjold-drive-ikon.svg). Når den finnes, lager
 * `npm run icons` (scripts/ikoner.mjs) app-ikonene av den; denne komponenten kan da byttes til samme tegning.
 */
export function DriveMark({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityIgnoresInvertColors>
      <Defs>
        <LinearGradient id="dg" x1="0" y1="0" x2="1" y2="1">
          {colors.gradient.map((c, i) => <Stop key={c} offset={i / (colors.gradient.length - 1)} stopColor={c} />)}
        </LinearGradient>
      </Defs>
      <Rect x="2" y="2" width="60" height="60" rx="16" fill="url(#dg)" />
      <Path d="M17 25.5 32 18l15 7.5-15 7.5z" fill="#0b0b0c" fillOpacity={0.88} />
      <Path d="M17 32.5 32 40l15-7.5" stroke="#0b0b0c" strokeOpacity={0.7} strokeWidth={3.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M17 39.5 32 47l15-7.5" stroke="#0b0b0c" strokeOpacity={0.5} strokeWidth={3.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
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
