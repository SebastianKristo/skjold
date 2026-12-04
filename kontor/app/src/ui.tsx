import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { Pressable } from './components/Trykk';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SLAG, slagFor, type Slag } from './logikk/filtyper';
import type { AppId } from './logikk/variant';
import { colors, currentScheme, fonts, themed } from './theme';
import { VARIANT } from './variant';

// Byggeklossene i appen: tekst, knapper, felt, ikoner og logoen. Originale Skjold-tegninger (ingen ikoner fra andre).

type Vekt = 'regular' | 'medium' | 'semibold' | 'bold' | 'extrabold';

export function T({ size = 15, weight = 'regular', color, mono, style, ...rest }: TextProps & { size?: number; weight?: Vekt; color?: string; mono?: boolean }) {
  return <Text {...rest} style={[{ fontFamily: mono ? fonts.mono : fonts[weight], fontSize: size, color: color ?? colors.text }, style]} />;
}

// ---------- ikonene ----------
const STI: Record<string, string> = {
  hjem: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z',
  mappe: 'M3.5 7.5a1 1 0 0 1 1-1h4.2l2 2h8.8a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5',
  pluss: 'M12 5v14M5 12h14',
  last: 'M12 15V4M8 8l4-4 4 4M6 12v6.5a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V12',
  tilbake: 'M15 5 8 12l7 7',
  pil: 'm9 6 6 6-6 6',
  server: 'M5 5h14v5H5zM5 14h14v5H5zM8 7.5h.01M8 16.5h.01',
  lås: 'M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13z',
  info: 'M12 8h.01M11 12h1v5h1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  klokke: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 7.5V12l3 2',
  delt: 'M9 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8M17 10.4a2.4 2.4 0 1 0 0-4.8M15.8 13.6c2.3.2 3.9 1.8 4.4 4.4',
  ut: 'M15 4h3.5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H15M10 8l-4 4 4 4M6 12h10',
  sjekk: 'm5 12.5 4.5 4.5L19 7.5',
  lukk: 'M6 6l12 12M18 6 6 18',
  rutenett: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  liste: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01',
  søk: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20 20',
  mal: 'M5 4.5h6v6H5zM13 4.5h6v6h-6zM5 13.5h6v6H5zM13 13.5h6v6h-6z',
  blyant: 'M4.5 19.5l1-4L15.8 5.2a2 2 0 0 1 2.9 0l.1.1a2 2 0 0 1 0 2.9L8.5 18.5zM13.5 7.5l3 3',
};
export type Ikonnavn = keyof typeof STI;
export function Ikon({ navn, size = 20, color = colors.text, strek = 1.7 }: { navn: Ikonnavn; size?: number; color?: string; strek?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strek} strokeLinecap="round" strokeLinejoin="round">
      <Path d={STI[navn]!} />
    </Svg>
  );
}

const FIL: Record<Slag, string> = {
  dokument: 'M7 3.5h7l4.5 4.5v12a.5.5 0 0 1-.5.5H7a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5zM14 3.5V8h4.5M9.5 11h5M9.5 14h5M9.5 17h3',
  regneark: 'M6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5zM4.5 9.5h15M4.5 14.5h15M10 4.5v15',
  presentasjon: 'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 5zM12 16v3.5M8.5 19.5h7M8 12.5l2.5-2.5 2 2 3-3.5',
};
/** Ikonet for en fil (eller et slag): fargen til programmet på en svak flate. */
export function FilIkon({ navn, slag, size = 38 }: { navn?: string; slag?: Slag; size?: number }) {
  const sl = slag ?? slagFor(navn ?? '');
  const farge = SLAG[sl].farge;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.27, backgroundColor: `${farge}26`, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none" stroke={farge} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
        <Path d={FIL[sl]} />
      </Svg>
    </View>
  );
}

/** Mappe i appen: enkel strektegning i dempet farge. */
export function MappeIkon({ size = 38 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.27, backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' }}>
      <Ikon navn="mappe" size={size * 0.56} color={colors.dim} />
    </View>
  );
}

// ---------- logoen ----------
/**
 * Logoen til appen (kontor/merke/skjold-<app>-ikon.svg): Skjold Kontor er tre ark i vifte (oransje, grønt rutenett og
 * blå linjer), Dokument et ark med tekst, Regneark et rutenett og Presentasjon et lysbilde med en kurve. Originale tegninger.
 * Skjold Kontor vises som bilde (assets/merke.png fra kontor/merke/lag-merke.mjs), fordi logoen har skygge og glans.
 */
const KONTOR_MERKE = require('../assets/merke.png') as number;
export function KontorMerke({ size = 40, app = VARIANT.id }: { size?: number; app?: AppId }) {
  if (app === 'kontor') return <Image source={KONTOR_MERKE} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />;
  const farge = SLAG[app].farge;
  const hvit = { stroke: '#f2f2ee', strokeOpacity: 0.92 };
  return (
    <Svg width={size} height={size} viewBox="0 0 200 200">
      <Defs>
        <LinearGradient id={`kg-${app}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={farge} stopOpacity={0.5} />
          <Stop offset="0.55" stopColor="#18181a" />
          <Stop offset="1" stopColor="#0b0b0c" />
        </LinearGradient>
      </Defs>
      <Rect width="200" height="200" rx="45" fill="#0b0b0c" />
      <Rect width="200" height="200" rx="45" fill={`url(#kg-${app})`} />
      {app === 'dokument' ? (
        <>
          <Path d="M56 56a14 14 0 0 1 14-14h40l34 34v68a14 14 0 0 1-14 14H70a14 14 0 0 1-14-14z" fill="#f2f2ee" fillOpacity={0.07} {...hvit} strokeWidth={7} strokeLinejoin="round" />
          <Path d="M110 42v24a10 10 0 0 0 10 10h24" fill="none" {...hvit} strokeWidth={7} strokeLinejoin="round" />
          <Path d="M74 96 h40" stroke="#a9b4ff" strokeWidth={9} strokeLinecap="round" />
          <Path d="M74 116 h52 M74 132 h52 M74 148 h30" stroke="#f2f2ee" strokeWidth={6} strokeLinecap="round" />
        </>
      ) : app === 'regneark' ? (
        <>
          <Path d="M46 70v-6a14 14 0 0 1 14-14h80a14 14 0 0 1 14 14v6z" fill="#5fb3a1" fillOpacity={0.55} />
          <Rect x="46" y="50" width="108" height="100" rx="14" fill="#f2f2ee" fillOpacity={0.07} {...hvit} strokeWidth={7} />
          <Path d="M46 76 h108 M46 101 h108 M46 126 h108 M82 50 v100" {...hvit} strokeWidth={5} />
          <Rect x="88" y="105" width="60" height="17" rx="3" fill="none" stroke="#8fd6c5" strokeWidth={5} />
        </>
      ) : app === 'presentasjon' ? (
        <>
          <Rect x="38" y="50" width="124" height="80" rx="14" fill="#f2f2ee" fillOpacity={0.07} {...hvit} strokeWidth={7} />
          <Path d="M100 130 v20 M78 152 h44" {...hvit} strokeWidth={7} strokeLinecap="round" />
          <Path d="M60 112 l20 -18 l16 12 l26 -28" fill="none" stroke="#f0c46a" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx="138" cy="72" r="6" fill="#f0c46a" />
        </>
      ) : null}
    </Svg>
  );
}

/** Ordmerket «SKJOLD Kontor» (eller Dokument, Regneark, Presentasjon). */
export function Ordmerke({ size = 18 }: { size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.5 }} accessible accessibilityRole="header" accessibilityLabel={VARIANT.navn}>
      <KontorMerke size={size * 1.6} />
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: size * 0.32 }}>
        <Text style={{ fontFamily: fonts.monoMedium, fontSize: size * 0.78, letterSpacing: size * 0.16, color: colors.text }}>SKJOLD</Text>
        <Text style={{ fontFamily: fonts.bold, fontSize: size, color: colors.accent }}>{VARIANT.ord}</Text>
      </View>
    </View>
  );
}

/** Skjold-merket (fem streker) på «Logg inn med Skjold». */
export function SkjoldMerke({ size = 15, color = colors.onPill, accent = colors.accentDeep }: { size?: number; color?: string; accent?: string }) {
  const bars: [number, number][] = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]];
  return (
    <Svg width={(size * 169.12) / 117.65} height={size} viewBox="0 0 169.12 117.65">
      {bars.map(([x, h], i) => <Rect key={x} x={x} y={0} width={22.06} height={h} rx={11.03} fill={i === 2 ? accent : color} />)}
    </Svg>
  );
}

/** Profilbildet med initialene (gull). */
export function Initialer({ navn, size = 36 }: { navn: string; size?: number }) {
  const d = navn.trim().split(/\s+/).filter(Boolean);
  const t = ((d[0]?.[0] ?? '?') + (d.length > 1 ? d[d.length - 1]![0] : '')).toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <T size={size * 0.38} weight="semibold" color={colors.onAccent}>{t}</T>
    </View>
  );
}

// ---------- knapper og felt ----------
export function Knapp({ tittel, onPress, variant = 'gull', laster, disabled, ikon, style }: {
  tittel: string; onPress: () => void; variant?: 'gull' | 'kapsel' | 'flate'; laster?: boolean; disabled?: boolean; ikon?: ReactNode; style?: ViewStyle;
}) {
  const bg = variant === 'gull' ? colors.accent : variant === 'kapsel' ? colors.pill : colors.card2;
  const fg = variant === 'gull' ? colors.onAccent : variant === 'kapsel' ? colors.onPill : colors.text;
  return (
    <Pressable onPress={onPress} disabled={disabled || laster} accessibilityRole="button" accessibilityLabel={tittel}
      style={(p) => [{ height: 50, borderRadius: 25, backgroundColor: bg, borderWidth: variant === 'flate' ? 1 : 0, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20, opacity: disabled ? 0.45 : p.pressed ? 0.85 : 1 }, style]}>
      {laster ? <ActivityIndicator color={fg} /> : <>{ikon}<T size={15.5} weight="semibold" color={fg}>{tittel}</T></>}
    </Pressable>
  );
}

export function Felt({ etikett, ikon, ...rest }: TextInputProps & { etikett?: string; ikon?: Ikonnavn }) {
  const s = S();
  const [fokus, setFokus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {etikett ? <T size={11.5} mono color={colors.dim} style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}>{etikett}</T> : null}
      <View style={[s.felt, fokus && { borderColor: colors.accent }]}>
        {ikon ? <Ikon navn={ikon} size={18} color={fokus ? colors.accent : colors.dim} /> : null}
        <TextInput keyboardAppearance={currentScheme()} placeholderTextColor={colors.faint} {...rest}
          onFocus={(e) => { setFokus(true); rest.onFocus?.(e); }} onBlur={(e) => { setFokus(false); rest.onBlur?.(e); }} style={s.input} />
      </View>
    </View>
  );
}

export function Feil({ tekst }: { tekst: string }) {
  if (!tekst) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <Ikon navn="info" size={16} color={colors.danger} />
      <T size={13} color={colors.danger} style={{ flex: 1 }}>{tekst}</T>
    </View>
  );
}

export function Laster({ tekst }: { tekst?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 }}>
      <ActivityIndicator color={colors.accent} />
      {tekst ? <T size={13} color={colors.dim}>{tekst}</T> : null}
    </View>
  );
}

let glass = false;
try { glass = Platform.OS === 'ios' && isLiquidGlassAvailable(); } catch { glass = false; }
/** Sant når enheten har Liquid Glass (iOS 26 og nyere). */
export const harGlass = glass;

/** Rund knapp øverst: interaktivt Liquid Glass på iOS 26, ellers et kort med kant. */
export function GlassKnapp({ ikon, etikett, onPress }: { ikon: Ikonnavn; etikett: string; onPress: () => void }) {
  const inner = (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etikett} hitSlop={4} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Ikon navn={ikon} size={21} />
    </Pressable>
  );
  if (glass) return <GlassView glassEffectStyle="regular" isInteractive colorScheme={currentScheme()} style={{ width: 42, height: 42, borderRadius: 21, overflow: 'hidden' }}>{inner}</GlassView>;
  return <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}>{inner}</View>;
}

/** Glassflate under en gruppe knapper (iOS 26), ellers et kort. */
export function GlassFlate({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  if (glass) return <GlassView glassEffectStyle="regular" colorScheme={currentScheme()} style={[{ borderRadius: 22, overflow: 'hidden' }, style]}>{children}</GlassView>;
  return <View style={[{ borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }, style]}>{children}</View>;
}

const S = themed(() => StyleSheet.create({
  felt: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, borderRadius: 14, paddingHorizontal: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, height: '100%' },
}));

