import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Rect } from 'react-native-svg';

/*
 * «Logg inn med Skjold» – den felles knappen i alle Skjold-appene (docs/logg-inn-med-skjold.md).
 * Den viser Skjold-kontomerket, aldri logoen til appen. Samme fil ligger i musikk/app, bilder/app, drive/app og
 * kontor/app. Endrer du én, endre alle.
 */

export const SKJOLD_KNAPP = { gull: '#F0C46A', gullDyp: '#D9A441', mork: '#0B0B0C', lys: '#F2F2EE' } as const;

const B = 169.12;
const H = 117.65;
const STAVER: [number, number][] = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]];

/** Skjold-kontomerket: fem stolper som henger fra en felles topp. `hoyde` er høyden; bredden følger merket. */
export function SkjoldKontoMerke({ hoyde = 16, farge = SKJOLD_KNAPP.lys, midt = SKJOLD_KNAPP.gull }: { hoyde?: number; farge?: string; midt?: string }) {
  return (
    <Svg width={(hoyde * B) / H} height={hoyde} viewBox={`0 0 ${B} ${H}`} accessibilityElementsHidden importantForAccessibility="no">
      {STAVER.map(([x, h], i) => <Rect key={x} x={x} y={0} width={22.06} height={h} rx={11.03} fill={i === 2 ? midt : farge} />)}
    </Svg>
  );
}

export type SkjoldKnappVariant = 'primaer' | 'sekundaer';

/**
 * Knappen. Primær: gull med mørk tekst. Sekundær: mørk med gull kant, når en annen knapp er hovedknappen.
 * `laster` bytter merket med en spinner og slår av knappen.
 */
export function SkjoldLoginKnapp({ onPress, laster, deaktivert, variant = 'primaer', tittel = 'Logg inn med Skjold', hint, style }: {
  onPress: () => void; laster?: boolean; deaktivert?: boolean; variant?: SkjoldKnappVariant; tittel?: string; hint?: string; style?: StyleProp<ViewStyle>;
}) {
  const [fokus, setFokus] = useState(false);
  const web = Platform.OS === 'web';
  const h = web ? 44 : 52;
  const primaer = variant === 'primaer';
  const tekst = primaer ? SKJOLD_KNAPP.mork : SKJOLD_KNAPP.lys;
  const av = !!deaktivert || !!laster;
  const innhold = (pressed: boolean) => (
    <>
      {laster
        ? <ActivityIndicator size="small" color={tekst} style={{ width: (16 * B) / H, height: 16 }} />
        : <SkjoldKontoMerke hoyde={web ? 14 : 16} farge={tekst} midt={primaer ? SKJOLD_KNAPP.mork : SKJOLD_KNAPP.gull} />}
      <Text style={[s.tekst, { color: tekst, fontSize: web ? 15 : 16 }]} numberOfLines={1}>{tittel}</Text>
      {pressed ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: h / 2, backgroundColor: primaer ? 'rgba(11,11,12,0.10)' : 'rgba(217,164,65,0.08)' }]} /> : null}
    </>
  );
  return (
    <Pressable
      onPress={onPress}
      disabled={av}
      onFocus={() => setFokus(true)}
      onBlur={() => setFokus(false)}
      accessibilityRole="button"
      accessibilityLabel={tittel}
      accessibilityHint={hint}
      accessibilityState={{ disabled: av, busy: !!laster }}
      style={({ pressed }) => [
        s.ytre,
        { borderRadius: h / 2 + 5, opacity: deaktivert ? 0.45 : 1 },
        fokus && s.fokus,
        pressed && { transform: [{ scale: 0.98 }] },
        style,
      ]}
    >
      {({ pressed }) => primaer ? (
        <LinearGradient colors={[SKJOLD_KNAPP.gull, SKJOLD_KNAPP.gullDyp]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.knapp, { height: h, borderRadius: h / 2, gap: web ? 8 : 10 }]}>
          {innhold(pressed)}
        </LinearGradient>
      ) : (
        <View style={[s.knapp, s.sekundaer, { height: h, borderRadius: h / 2, gap: web ? 8 : 10 }]}>{innhold(pressed)}</View>
      )}
    </Pressable>
  );
}

/**
 * Skillet under knappen: «eller med brukernavn og passord», med 16 luft over og under.
 * Står det i en View med `gap`, gi `gap` her, så blir luften fortsatt 16.
 */
export function SkjoldEller({ tekst = 'eller med brukernavn og passord', strek = 'rgba(242,242,238,0.14)', farge = 'rgba(242,242,238,0.5)', gap = 0 }: { tekst?: string; strek?: string; farge?: string; gap?: number }) {
  return (
    <View style={[s.eller, { marginVertical: Math.max(0, 16 - gap) }]}>
      <View style={[s.ellerStrek, { backgroundColor: strek }]} />
      <Text style={[s.ellerTekst, { color: farge }]}>{tekst}</Text>
      <View style={[s.ellerStrek, { backgroundColor: strek }]} />
    </View>
  );
}

const s = StyleSheet.create({
  // Fokusringen: 2 tykk, 3 utenfor knappen. Den negative margen gjør at ringen ikke tar plass.
  ytre: { alignSelf: 'stretch', padding: 3, margin: -5, borderWidth: 2, borderColor: 'transparent' },
  fokus: { borderColor: SKJOLD_KNAPP.gull },
  knapp: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22, overflow: 'hidden' },
  sekundaer: { backgroundColor: SKJOLD_KNAPP.mork, borderWidth: 1.5, borderColor: SKJOLD_KNAPP.gullDyp },
  tekst: { fontFamily: 'Sora_600SemiBold', includeFontPadding: false, flexShrink: 1 },
  eller: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ellerStrek: { flex: 1, height: StyleSheet.hairlineWidth * 2 },
  ellerTekst: { fontFamily: 'Sora_600SemiBold', fontSize: 12, includeFontPadding: false },
});
