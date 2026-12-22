import { Image, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { colors, fonts } from '../theme';

// Merket som bilde: tegningen har skygge og glans, som react-native-svg ikke tegner likt på alle plattformer.
const MERKE = require('../../assets/merke.png') as number;

/**
 * Skjold Drive-logoen (drive/merke/skjold-drive-ikon.svg): tre stablede kort på skrå trapp (indigo bakerst,
 * grønn i midten, gull forrest) på en mørk flis. assets/merke.png lages av drive/merke/lag-merke.mjs (`npm run icons`), sammen med app-ikonene.
 */
export function DriveMark({ size = 28 }: { size?: number }) {
  return <Image source={MERKE} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />;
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

/** Samme proporsjoner som ordmerket i Skjold Bilder på iPad. */
export function DriveOrdmerke({ size }: { size: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.5 }} accessible accessibilityRole="header" accessibilityLabel="Skjold Drive">
      <DriveMark size={size * 1.25} />
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, fontFamily: fonts.extrabold, fontSize: size, letterSpacing: -size * 0.03, color: colors.text }}>
        Skjold <Text style={{ color: colors.accent }}>Drive</Text>
      </Text>
    </View>
  );
}
