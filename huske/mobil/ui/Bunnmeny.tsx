// Bunnmenyen: fire faner med en linse som flytter seg, og en egen gul pluss.
import React, { useEffect, useState } from 'react'
import { View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ik, T, Trykk, midt, rad, useTema } from './sett'
const FANER = [['sol', 'I dag'], ['kal', 'Planlagt'], ['liste', 'Lister'], ['sok', 'Søk']]
export function Bunnmeny({ fane, velg, ny, rolig }: { fane: number; velg: (n: number) => void; ny: () => void; rolig: boolean }) {
  const t = useTema(), safe = useSafeAreaInsets(), [b, maal] = useState(0), x = useSharedValue(fane), w = (b - 12) / 4
  useEffect(() => { x.value = rolig ? fane : withTiming(fane, { duration: 460, easing: Easing.bezier(0.22, 1, 0.36, 1) }) }, [fane, rolig])
  const s = useAnimatedStyle(() => ({ width: Math.max(0, w), transform: [{ translateX: x.value * w }] }))
  const skygge = { elevation: 8, boxShadow: '0 6px 24px #0000002A' }
  return (
    <View pointerEvents="box-none" style={[rad, { position: 'absolute', left: 14, right: 14, bottom: safe.bottom + 14, maxWidth: 520, alignSelf: 'center', gap: 10 }]}>
      <View accessibilityRole="tablist" onLayout={(e) => maal(e.nativeEvent.layout.width)} style={[rad, { flex: 1, height: 64, borderRadius: 32, padding: 6, backgroundColor: t.nav }, skygge]}>
        <Animated.View style={[{ position: 'absolute', left: 6, top: 6, height: 52, borderRadius: 26, backgroundColor: t.felt }, s]} />
        {FANER.map(([ik, navn], i) => <Trykk key={navn} rolle="tab" navn={navn} valgt={fane === i} go={() => velg(i)} stil={[midt, { flex: 1, height: 52, gap: 1 }]}><Ik n={ik} c={fane === i ? t.tone : t.ink} /><T s={w && w < 58 ? 10.5 : 12} h c={fane === i ? t.tone : t.ink} maxFontSizeMultiplier={w && w < 66 ? 1 : 1.15} numberOfLines={1}>{navn}</T></Trykk>)}
      </View>
      <Trykk navn="Ny oppgave" go={ny} stil={[midt, { width: 64, height: 64, borderRadius: 32, backgroundColor: t.acc }, skygge]}><Ik n="pluss" s={26} c={t.paaAcc} v={2.4} /></Trykk>
    </View>
  )
}
