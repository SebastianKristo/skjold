import { useFarger } from '../Palett';
import { Text, View } from 'react-native';
import Svg, { G, Rect } from 'react-native-svg';
import { colors, fonts } from '../theme';

// Skjold Bilder-merket «vifta» (bilder/merke/lag-merke.mjs): Skjold-merkets fem stolper
// (kort, lang, lengst, lang, kort) vifter ut fra ett punkt, som lys gjennom en blender.
const L = [46, 62, 74, 62, 46];

export function BilderMark({ size = 24, mono = false, lag }: { size?: number; mono?: boolean; lag?: number }) {
  const fill = mono ? [colors.text, colors.text, colors.accent, colors.text, colors.text] : colors.fan;
  // viewBox -64 -38 128 100: 1,28 ganger så bred som høy.
  return (
    <Svg width={size * 1.28} height={size} viewBox="-64 -38 128 100" accessibilityIgnoresInvertColors>
      <G transform="translate(0 41)">
        {L.map((l, i) => lag == null || lag === i ? (
          <Rect key={i} x={-13} y={-l} width={26} height={l + 4} rx={13} fill={fill[i]} fillOpacity={0.88} transform={`rotate(${(i - 2) * 36})`} />
        ) : null)}
      </G>
    </Svg>
  );
}

/** Skjold-merket (skjold/design/merke): fem streker som henger fra en felles topplinje. Brukes på «Logg inn med Skjold». */
export function SkjoldMark({ size = 16, color = colors.text, accent = colors.goldDeep }: { size?: number; color?: string; accent?: string }) {
  const bars: [number, number][] = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]];
  return (
    <Svg width={(size * 169.12) / 117.65} height={size} viewBox="0 0 169.12 117.65" accessibilityIgnoresInvertColors>
      {bars.map(([x, h], i) => <Rect key={x} x={x} y={0} width={22.06} height={h} rx={11.03} fill={i === 2 ? accent : color} />)}
    </Svg>
  );
}

/** Ordmerket «Skjold Bilder» med «Bilder» i aksentfargen. */
export function Wordmark({ size = 18, mark = true, markScale = 1.25, fast = false }: { fast?: boolean; size?: number; mark?: boolean; /** Vifta i forhold til teksten. */ markScale?: number }) {
  const colors = useFarger();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.5 }} accessible accessibilityRole="header" accessibilityLabel="Skjold Bilder">
      {mark ? <BilderMark size={size * markScale} /> : null}
      <Text numberOfLines={1} allowFontScaling={!fast} adjustsFontSizeToFit={!fast} style={{ flexShrink: 1, fontFamily: fonts.extrabold, fontSize: size, letterSpacing: -size * 0.03, color: colors.text, includeFontPadding: false }}>
        Skjold <Text style={{ color: colors.accent }}>Bilder</Text>
      </Text>
    </View>
  );
}
