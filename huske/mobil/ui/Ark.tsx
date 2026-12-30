// Ark fra bunnen, menyer, dialog og beskjeder. Alt ligger i samme vindu, så Angre og tilbakeknappen virker overalt.
import React, { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import Animated, { Easing, FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useH, type Dialog, type Valgpunkt } from './kontekst'
import { Ik, MappeIk, Rk, Stor, T, Trykk, midt, rad, useTema } from './sett'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

const INN = SlideInDown.duration(340).easing(Easing.bezier(0.2, 0.85, 0.25, 1)), UT = SlideOutDown.duration(200)
/** Lukkeknapp, tittel og handling til høyre. Dra håndtaket ned for å lukke. */
export function Ark({ tittel, children, ferdig, bunn, lukk, fast }: { tittel: string; children: React.ReactNode; ferdig?: { navn: string; go: () => void; av?: boolean; ik?: string }; bunn?: React.ReactNode; lukk?: () => void; fast?: boolean }) {
  const h = useH(), t = useTema(), safe = useSafeAreaInsets(), v = useWindowDimensions(), ut = lukk ?? h.lukk
  const y = useSharedValue(0)
  const pan = usePanGesture({
    activeOffsetY: [-10, 10],
    onUpdate: (e) => { 'worklet'; y.value = Math.max(0, e.translationY) },
    onDeactivate: (e) => { 'worklet'; if (!e.canceled && (y.value > 110 || e.velocityY > 900)) scheduleOnRN(ut); y.value = withTiming(0, { duration: 180 }) },
  })
  const s = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }))
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]} accessibilityViewIsModal onAccessibilityEscape={ut}>
      <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(160)} style={StyleSheet.absoluteFill}><Pressable accessibilityLabel="Lukk" accessibilityRole="button" onPress={ut} style={[StyleSheet.absoluteFill, { backgroundColor: '#00000080' }]} /></Animated.View>
      <Animated.View entering={h.rolig ? FadeIn.duration(120) : INN} exiting={h.rolig ? FadeOut.duration(80) : UT} style={{ maxHeight: '100%', width: '100%', maxWidth: 640, alignSelf: 'center', paddingTop: safe.top + 24 }} pointerEvents="box-none">
        <Animated.View testID="ark" style={[{ flexShrink: 1, backgroundColor: t.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' }, s]}>
          <GestureDetector gesture={pan}>
            <View collapsable={false} style={{ paddingTop: 9, paddingHorizontal: 18 }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: t.dim, opacity: 0.5, alignSelf: 'center', marginBottom: 10 }} />
              <View style={[rad, { gap: 10 }]}><Rk ik="lukk" navn="Lukk" art="felt" go={ut} /><T s={17} h accessibilityRole="header" stil={{ flex: 1, textAlign: 'center' }}>{tittel}</T>{ferdig ? <Rk ik={ferdig.ik ?? 'hake'} navn={ferdig.navn} art="gul" go={ferdig.go} av={ferdig.av} /> : <View style={{ width: 46 }} />}</View>
            </View>
          </GestureDetector>
          {fast ? <View style={{ flexShrink: 1, padding: 18 }}>{children}</View> : <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ padding: 18, paddingBottom: bunn ? 12 : safe.bottom + 22, gap: 12, minHeight: Math.min(160, v.height * 0.3) }}>{children}</ScrollView>}
          {bunn && <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: safe.bottom + 16, gap: 8 }}>{bunn}</View>}
        </Animated.View>
      </Animated.View>
    </Animated.View>
  )
}
export function MenyArk({ tittel, valg }: { tittel: string; valg: Valgpunkt[] }) {
  const h = useH(), t = useTema()
  return (
    <Ark tittel={tittel}>
      <View style={{ backgroundColor: t.kort, borderRadius: 24, overflow: 'hidden' }}>
        {valg.map((v, i) => (
          <View key={v.tekst + i} style={v.skille ? { borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.linje } : null}>
            <Trykk navn={v.tekst + (v.verdi ? ', ' + v.verdi : '')} rolle={v.paa !== undefined ? 'radio' : 'menuitem'} hake={v.paa} go={() => { h.lukk(); v.go() }} stil={[rad, { minHeight: 54, paddingVertical: 10, paddingHorizontal: 16, gap: 14 }]}>
              {v.mappe ? <MappeIk s={22} /> : v.ik ? <Ik n={v.ik} c={v.fare ? t.fare : t.ink} /> : null}
              <T h c={v.fare ? t.fare : t.ink} stil={{ flex: 1 }}>{v.tekst}</T>
              {!!v.verdi && <T s={15} c={t.dim}>{v.verdi}</T>}{v.paa && <Ik n="hake" s={20} c={t.tone} v={2.2} />}
            </Trykk>
          </View>
        ))}
      </View>
    </Ark>
  )
}
export function DialogVindu({ d, lukk }: { d: Dialog; lukk: () => void }) {
  const t = useTema()
  return (
    <Animated.View entering={FadeIn.duration(140)} exiting={FadeOut.duration(120)} accessibilityViewIsModal style={[StyleSheet.absoluteFill, midt, { padding: 26, backgroundColor: '#00000080' }]}>
      <View style={{ width: '100%', maxWidth: 420, maxHeight: '90%', borderRadius: 28, padding: 20, gap: 8, backgroundColor: t.kort }}>
        <ScrollView style={{ flexGrow: 0 }}><T s={20} f accessibilityRole="header">{d.tittel}</T>{!!d.tekst && <T c={t.dim} stil={{ marginTop: 6 }}>{d.tekst}</T>}</ScrollView>
        <View style={[d.knapper.length < 3 ? { flexDirection: 'row' } : null, { gap: 10, marginTop: 10 }]}>{d.knapper.map((k) => <Stor key={k.tekst} tekst={k.tekst} art={k.art ?? 'felt'} stil={d.knapper.length < 3 ? { flex: 1, minHeight: 50 } : { minHeight: 50 }} go={() => { lukk(); k.go?.() }} />)}</View>
      </View>
    </Animated.View>
  )
}
export type Beskjed = { nr: number; tekst: string; angre?: () => void }
export function Toast({ b, lukk, bunn, topp }: { b: Beskjed; lukk: () => void; bunn: number; /** Settes når et ark er åpent, så beskjeden ikke dekker knappene. */ topp?: number }) {
  const t = useTema()
  useEffect(() => { const x = setTimeout(lukk, 5000); return () => clearTimeout(x) }, [b.nr])
  return (
    <Animated.View key={b.nr} testID="toast" entering={FadeIn.duration(160)} exiting={FadeOut.duration(140)} accessibilityLiveRegion="polite" style={[rad, { position: 'absolute', left: 18, right: 18, ...(topp === undefined ? { bottom: bunn } : { top: topp }), maxWidth: 604, alignSelf: 'center', minHeight: 54, borderRadius: 27, paddingLeft: 20, paddingRight: 6, backgroundColor: t.toast, elevation: 6 }]}>
      <T s={15.5} h c="#FFFFFF" stil={{ flex: 1, paddingVertical: 8 }}>{b.tekst}</T>
      {b.angre ? <Trykk navn="Angre" go={() => { b.angre!(); lukk() }} stil={[midt, { minHeight: 46, paddingHorizontal: 16 }]}><T s={15.5} f c="#FFD84A">Angre</T></Trykk> : <View style={{ width: 12 }} />}
    </Animated.View>
  )
}
/** Ett tekstfelt: nytt navn, ny liste, ny seksjon. */
export function NavnArk({ tittel, start = '', hint, lagre, maks = 60 }: { tittel: string; start?: string; hint: string; lagre: (s: string) => void; maks?: number }) {
  const h = useH(), [v, sett] = useState(start)
  const ok = !!v.trim(), go = () => { if (ok) { h.lukk(); lagre(v.trim()) } }
  return <Ark tittel={tittel} ferdig={{ navn: 'Lagre', go, av: !ok }}><FeltAuto value={v} onChangeText={sett} placeholder={hint} accessibilityLabel={hint} maxLength={maks} onSubmitEditing={go} returnKeyType="done" /></Ark>
}
import { Felt } from './sett'
/** Fokus rett etter at arket er på plass, ellers hopper tastaturet. */
export function FeltAuto(p: React.ComponentProps<typeof Felt>) {
  const r = React.useRef<React.ComponentRef<typeof Felt>>(null)
  useEffect(() => { const x = setTimeout(() => r.current?.focus(), 320); return () => clearTimeout(x) }, [])
  return <Felt ref={r} {...p} />
}
