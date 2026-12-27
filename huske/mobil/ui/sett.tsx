// Skjold Huske 6 · byggeklossene: tekst, ikoner, knapper, kort og rader.
import React, { createContext, useContext } from 'react'
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type AccessibilityRole, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { feedback } from '../feedback'
import { IKONER } from '../ikoner'
import { dag, type Tema } from '../tema'

export const TemaKontekst = createContext<Tema>(dag)
export const useTema = () => useContext(TemaKontekst)
export const FONT = { v: 'HankenGrotesk-Regular', h: 'HankenGrotesk-SemiBold', f: 'HankenGrotesk-Bold' }
export const web = Platform.OS === 'web'
export const rad: ViewStyle = { flexDirection: 'row', alignItems: 'center' }
export const midt: ViewStyle = { alignItems: 'center', justifyContent: 'center' }

export function T({ s = 16, c, h, f, stil, ...p }: { s?: number; c?: string; h?: boolean; f?: boolean; stil?: StyleProp<TextStyle> } & TextProps) {
  const t = useTema()
  return <Text maxFontSizeMultiplier={s > 24 ? 1.35 : 2} {...p} style={[{ color: c ?? t.ink, fontSize: s, lineHeight: Math.round(s * (s > 24 ? 1.12 : 1.32)), fontFamily: f ? FONT.f : h ? FONT.h : FONT.v, letterSpacing: s > 24 ? -s * 0.025 : s > 18 ? -0.3 : 0, includeFontPadding: false }, stil]} />
}
export function Ik({ n, s = 22, c, v = 1.8, fyll }: { n: string; s?: number; c?: string; v?: number; fyll?: string }) {
  const t = useTema()
  return <Svg width={s} height={s} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no"><Path d={IKONER[n] ?? IKONER.liste} fill={fyll ?? 'none'} stroke={c ?? t.ink} strokeWidth={v} strokeLinecap="round" strokeLinejoin="round" /></Svg>
}
export const MappeIk = ({ s = 32 }: { s?: number }) => <Ik n="mappe" s={s} fyll="#FFDA56" c="#C59200" v={1.4} />
const STAVER = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]]
export function SkjoldLogo({ h = 18, c }: { h?: number; c?: string }) {
  const t = useTema()
  return <Svg width={(h * 169.12) / 117.65} height={h} viewBox="0 0 169.12 117.65" accessibilityElementsHidden importantForAccessibility="no">{STAVER.map(([x, y]) => <Rect key={x} x={x} y={0} width={22.06} height={y} rx={11.03} fill={c ?? t.ink} />)}</Svg>
}

export function Trykk({ navn, go, stil, children, rolle = 'button', valgt, hake, av, utvidet, hint, slipp, haptikk = true, hold }: {
  navn: string; go: () => void; stil?: StyleProp<ViewStyle>; children?: React.ReactNode; rolle?: AccessibilityRole; valgt?: boolean; hake?: boolean; av?: boolean; utvidet?: boolean; hint?: string; slipp?: number; haptikk?: boolean; hold?: () => void
}) {
  return (
    <Pressable accessibilityRole={rolle} accessibilityLabel={navn} accessibilityHint={hint} accessibilityState={{ selected: valgt, checked: hake, disabled: av, expanded: utvidet }} disabled={av} hitSlop={slipp}
      onPress={() => { if (haptikk) feedback('choice'); go() }} onLongPress={hold} style={({ pressed }) => [stil, av && { opacity: 0.42 }, pressed && { opacity: 0.66 }]}>
      {children}
    </Pressable>
  )
}
export type Art = 'kort' | 'hode' | 'gul' | 'felt' | 'sterk' | 'fare'
const farger = (t: Tema, a: Art): [string, string] =>
  a === 'gul' ? [t.acc, t.paaAcc] : a === 'hode' ? ['#FFFFFF24', '#FFFFFF'] : a === 'felt' ? [t.felt, t.ink] : a === 'sterk' ? [t.sterk, t.paaSterk] : a === 'fare' ? [t.fareFlate, '#FFFFFF'] : [t.kort, t.ink]
/** Rund knapp på 46. */
export function Rk({ ik, navn, go, art = 'kort', av, fyll }: { ik: string; navn: string; go: () => void; art?: Art; av?: boolean; fyll?: boolean }) {
  const t = useTema(), [bg, c] = farger(t, art)
  return <Trykk navn={navn} go={go} av={av} slipp={2} stil={[midt, { width: 46, height: 46, borderRadius: 23, backgroundColor: bg }]}><Ik n={ik} c={fyll ? t.tone : c} fyll={fyll ? t.tone : undefined} /></Trykk>
}
export function Pille({ tekst, ik, paa, go, av, art = 'felt', merket, navn, rolle }: { tekst: string; ik?: string; paa?: boolean; go: () => void; av?: boolean; art?: Art; merket?: boolean; navn?: string; rolle?: AccessibilityRole }) {
  const t = useTema(), [bg, c] = merket ? [t.merket, t.tone] : farger(t, paa ? 'sterk' : art)
  return (
    <Trykk navn={navn ?? tekst} go={go} av={av} valgt={paa} rolle={rolle} stil={[rad, { gap: 7, minHeight: 44, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 22, backgroundColor: bg }]}>
      {ik && <Ik n={ik} s={18} c={c} />}<T s={15} h c={c} stil={{ flexShrink: 1 }}>{tekst}</T>
    </Trykk>
  )
}
export function Stor({ tekst, go, art = 'gul', av, foran, stil, navn }: { tekst: string; go: () => void; art?: Art; av?: boolean; foran?: React.ReactNode; stil?: StyleProp<ViewStyle>; navn?: string }) {
  const t = useTema(), [bg, c] = farger(t, art)
  return <Trykk navn={navn ?? tekst} go={go} av={av} stil={[rad, midt, { gap: 10, minHeight: 56, paddingVertical: 12, paddingHorizontal: 20, borderRadius: 28, backgroundColor: bg }, stil]}>{foran}<T s={17} h c={c} stil={{ textAlign: 'center', flexShrink: 1 }}>{tekst}</T></Trykk>
}
export function TekstKnapp({ tekst, go, ik, c, stil, navn, av }: { tekst: string; go: () => void; ik?: string; c?: string; stil?: StyleProp<ViewStyle>; navn?: string; av?: boolean }) {
  const t = useTema(), f = c ?? t.dim
  return <Trykk navn={navn ?? tekst} go={go} av={av} stil={[rad, { gap: 6, minHeight: 44, paddingHorizontal: 4 }, stil]}>{ik && <Ik n={ik} s={18} c={f} />}<T s={15} h c={f} stil={{ flexShrink: 1 }}>{tekst}</T></Trykk>
}
export function Kort({ children, stil }: { children: React.ReactNode; stil?: StyleProp<ViewStyle> }) {
  return <View style={[{ backgroundColor: useTema().kort, borderRadius: 24, overflow: 'hidden' }, stil]}>{children}</View>
}
export function Bryter({ paa }: { paa: boolean }) {
  const t = useTema()
  const s = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(paa ? 20 : 0, { duration: 180 }) }] }))
  return <View style={{ width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: paa ? t.hak : t.felt }}><Animated.View style={[{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#FFFFFF' }, s]} /></View>
}
/** Rad i et kort: ikon, tekst og verdi, bryter eller pil. */
export function Linje({ ik, tekst, under, verdi, go, bryter, siste, fare, foran, bak, c, pil = true, av }: {
  ik?: string; tekst: string; under?: string; verdi?: string; go?: () => void; bryter?: boolean; siste?: boolean; fare?: boolean; foran?: React.ReactNode; bak?: React.ReactNode; c?: string; pil?: boolean; av?: boolean
}) {
  const t = useTema(), f = fare ? t.fare : c ?? t.ink
  const inni = (
    <View style={[rad, { paddingLeft: 16, gap: 14 }]}>
      {foran ?? (ik ? <Ik n={ik} c={f} /> : null)}
      <View style={[rad, { flex: 1, minHeight: 56, paddingVertical: 10, paddingRight: 14, gap: 10, borderBottomWidth: siste ? 0 : StyleSheet.hairlineWidth, borderColor: t.linje }]}>
        <View style={{ flex: 1, gap: 1 }}><T s={16} h c={f}>{tekst}</T>{!!under && <T s={14} c={t.dim}>{under}</T>}</View>
        {!!verdi && <T s={15.5} c={t.dim} stil={{ maxWidth: '52%', textAlign: 'right' }}>{verdi}</T>}
        {bryter !== undefined ? <Bryter paa={bryter} /> : bak ?? (go && pil && !fare ? <Ik n="fram" s={18} c={t.dim} /> : null)}
      </View>
    </View>
  )
  return go ? <Trykk navn={[tekst, under, verdi].filter(Boolean).join(', ')} go={go} av={av} rolle={bryter !== undefined ? 'switch' : 'button'} hake={bryter}>{inni}</Trykk> : inni
}
export function Skille({ tekst, antall, children, c, stil }: { tekst: string; antall?: number | string; children?: React.ReactNode; c?: string; stil?: StyleProp<ViewStyle> }) {
  const t = useTema()
  return <View style={[rad, { minHeight: 44, marginTop: 14, paddingHorizontal: 4, gap: 10 }, stil]}><T s={17} h c={c} accessibilityRole="header" stil={{ flex: 1 }}>{tekst}</T>{antall !== undefined && <T s={15} c={t.dim}>{antall}</T>}{children}</View>
}
export const Felt = React.forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { flate?: 'felt' | 'kort' }>(function Felt({ style, flate = 'felt', ...p }, ref) {
  const t = useTema()
  return <TextInput ref={ref} placeholderTextColor={t.dim} selectionColor={t.tone} maxFontSizeMultiplier={1.8} {...p} style={[{ backgroundColor: flate === 'felt' ? t.felt : t.kort, color: t.ink, fontFamily: FONT.v, fontSize: 17, borderRadius: 20, minHeight: 56, paddingHorizontal: 16, paddingVertical: 12 }, web ? ({ outlineColor: t.tone } as object) : null, style]} />
})
/** Det blå hodet øverst på fanene. Går helt opp bak statuslinjen. */
export function Hode({ tittel, knapper, children, liten }: { tittel: string; knapper?: React.ReactNode; children?: React.ReactNode; liten?: boolean }) {
  const t = useTema(), safe = useSafeAreaInsets()
  return (
    <View style={{ backgroundColor: t.hode, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, paddingTop: safe.top + 12, paddingHorizontal: 18, paddingBottom: 22 }}>
      <View style={[rad, { minHeight: 48, gap: 8 }]}><T s={liten ? 22 : 31} f c="#FFFFFF" accessibilityRole="header" stil={{ flex: 1 }}>{tittel}</T>{knapper}</View>
      {children}
    </View>
  )
}
/** En vanlig side med rulling. `bunn` er plass til bunnmenyen. */
export function Side({ children, hode, bunn = 110, rullRef, ...p }: { children: React.ReactNode; hode?: React.ReactNode; bunn?: number; rullRef?: React.Ref<React.ComponentRef<typeof ScrollView>> } & React.ComponentProps<typeof ScrollView>) {
  const safe = useSafeAreaInsets()
  return (
    <ScrollView ref={rullRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} {...p} style={{ flex: 1, backgroundColor: useTema().bg }} contentContainerStyle={{ paddingBottom: safe.bottom + bunn }}>
      {hode}
      <View style={{ paddingHorizontal: 18, paddingTop: hode ? 8 : safe.top + 12, width: '100%', maxWidth: 640, alignSelf: 'center' }}>{children}</View>
    </ScrollView>
  )
}
export function Topp({ tilbake, tittel, children }: { tilbake: () => void; tittel?: string; children?: React.ReactNode }) {
  return <View style={[rad, { minHeight: 48, gap: 10 }]}><Rk ik="til" navn="Tilbake" go={tilbake} /><T s={17} h stil={{ flex: 1, textAlign: 'center' }} accessibilityRole={tittel ? 'header' : undefined}>{tittel ?? ''}</T>{children ?? (tittel ? <View style={{ width: 46 }} /> : null)}</View>
}
export function Tomt({ ik, tittel, tekst, children }: { ik: string; tittel: string; tekst?: string; children?: React.ReactNode }) {
  const t = useTema()
  return <View style={[midt, { paddingVertical: 34, paddingHorizontal: 20, gap: 8 }]}><View style={[midt, { width: 60, height: 60, borderRadius: 30, backgroundColor: t.felt, marginBottom: 6 }]}><Ik n={ik} s={26} c={t.tone} /></View><T s={19} f stil={{ textAlign: 'center' }}>{tittel}</T>{!!tekst && <T c={t.dim} stil={{ textAlign: 'center' }}>{tekst}</T>}{children}</View>
}
/** Fremdrift som en ring. */
export function Ring({ s, strek, del, farge, spor, children }: { s: number; strek: number; del: number; farge: string; spor: string; children?: React.ReactNode }) {
  const r = (s - strek) / 2, o = 2 * Math.PI * r
  return (
    <View style={[midt, { width: s, height: s }]}>
      <Svg width={s} height={s} style={StyleSheet.absoluteFill}><Circle cx={s / 2} cy={s / 2} r={r} stroke={spor} strokeWidth={strek} fill="none" />{del > 0 && <Circle cx={s / 2} cy={s / 2} r={r} stroke={farge} strokeWidth={strek} strokeLinecap="round" fill="none" strokeDasharray={[o * Math.min(1, del), o]} transform={`rotate(-90 ${s / 2} ${s / 2})`} />}</Svg>
      {children}
    </View>
  )
}
/** Avkryssing, 28 rund med stor trykkflate. */
export function Hake({ paa, go, navn, stil }: { paa: boolean; go: () => void; navn: string; stil?: StyleProp<ViewStyle> }) {
  const t = useTema()
  return (
    <Trykk navn={navn} rolle="checkbox" hake={paa} go={go} haptikk={false} stil={[midt, { width: 56, minHeight: 56 }, stil]}>
      <View style={[midt, { width: 28, height: 28, borderRadius: 14, borderWidth: paa ? 0 : 2, borderColor: t.dim, backgroundColor: paa ? t.hak : 'transparent' }]}>{paa && <Ik n="hake" s={18} c="#FFFFFF" v={2.4} />}</View>
    </Trykk>
  )
}
export function Piller({ children, stil }: { children: React.ReactNode; stil?: StyleProp<ViewStyle> }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={[{ marginHorizontal: -18, flexGrow: 0 }, stil]} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>{children}</ScrollView>
}
