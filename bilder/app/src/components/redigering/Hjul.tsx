import { useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { hjulVerdi } from '../../redigering/justering';
import { colors } from '../../theme';

// Hjulet med streker under bildet: dra til siden for å endre verdien. Et lite dunk for hvert femte trinn,
// og et tydeligere dunk når verdien snapper til 0. Dobbelttrykk (eller trykk på verdien over) setter den til 0.

const PX = 4; // punkter per enhet
const TRINN = 5; // én strek per fem enheter

export function dunk(sterk = false) {
  if (Platform.OS === 'web') return;
  try {
    if (sterk) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    else void Haptics.selectionAsync();
  } catch { /* uten haptikk */ }
}

export function Hjul({ verdi, min = -100, max = 100, onChange, label }: { verdi: number; min?: number; max?: number; onChange: (v: number) => void; label: string }) {
  const [bredde, setBredde] = useState(0);
  const start = useRef(0);
  const siste = useRef(verdi);
  const sisteTrykk = useRef(0);
  const ref = useRef({ verdi, min, max, onChange });
  ref.current = { verdi, min, max, onChange };

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      start.current = ref.current.verdi;
      siste.current = ref.current.verdi;
      const na = Date.now();
      if (na - sisteTrykk.current < 300 && ref.current.verdi !== 0) { ref.current.onChange(0); dunk(true); }
      sisteTrykk.current = na;
    },
    onPanResponderMove: (_e, g) => {
      const v = hjulVerdi(start.current, g.dx, PX, ref.current.min, ref.current.max);
      if (v === siste.current) return;
      if (v === 0) dunk(true);
      else if (Math.floor(v / TRINN) !== Math.floor(siste.current / TRINN)) dunk();
      siste.current = v;
      ref.current.onChange(v);
    },
  }), []);

  const streker = useMemo(() => {
    const ut: { v: number; lang: boolean }[] = [];
    for (let v = min; v <= max; v += TRINN) ut.push({ v, lang: v % 25 === 0 });
    return ut;
  }, [min, max]);

  const forskyv = bredde / 2 - (verdi - min) * PX;
  const onLayout = (e: LayoutChangeEvent) => setBredde(e.nativeEvent.layout.width);

  return (
    <View style={s.hjul} onLayout={onLayout} {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: verdi }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(Math.max(min, Math.min(max, verdi + (e.nativeEvent.actionName === 'increment' ? 5 : -5))))}>
      {bredde ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateX: forskyv }] }]}>
          {streker.map((st) => {
            const avstand = Math.abs((st.v - min) * PX + forskyv - bredde / 2);
            const fade = Math.max(0.15, 1 - avstand / (bredde / 2));
            const hoyde = st.v === 0 ? 22 : st.lang ? 16 : 10;
            return (
              <View key={st.v} style={[s.strek, { left: (st.v - min) * PX - 0.75, top: (40 - hoyde) / 2, height: hoyde, opacity: fade, backgroundColor: st.v === 0 ? colors.gold : 'rgba(242,242,238,0.8)' }]} />
            );
          })}
        </View>
      ) : null}
      <View pointerEvents="none" style={s.midt} />
    </View>
  );
}

const s = StyleSheet.create({
  hjul: { height: 40, justifyContent: 'center', overflow: 'hidden', cursor: 'ew-resize' } as never,
  strek: { position: 'absolute', width: 1.5, borderRadius: 1 },
  midt: { position: 'absolute', left: '50%', marginLeft: -1.25, top: 4, width: 2.5, height: 32, borderRadius: 2, backgroundColor: colors.accent },
});
