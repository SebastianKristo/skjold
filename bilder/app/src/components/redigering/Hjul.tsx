import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Haptics } from '../../haptikk';
import { LinearGradient } from 'expo-linear-gradient';
import { hjulVerdi } from '../../redigering/justering';
import { colors } from '../../theme';

// Hjulet med streker under bildet: dra til siden for å endre verdien. Et lite dunk for hvert femte trinn,
// og et tydeligere dunk når verdien snapper til 0. Dobbelttrykk setter den til 0.
//
// Strekene tegnes én gang. Mens du drar, flyttes de med en Animated-verdi, så hjulet følger fingeren uten at
// React tegner noe på nytt. Verdien sendes videre med onChange; den som eier verdien, bestemmer hvor ofte
// bildet tegnes. onStart og onSlutt sier fra når fingeren kommer og går (da kan bildet tegnes enklere mens du drar).

const PX = 4; // punkter per enhet
const TRINN = 5; // én strek per fem enheter
const HOYDE = 44;

export function dunk(sterk = false) {
  if (Platform.OS === 'web') return;
  try {
    if (sterk) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    else void Haptics.selectionAsync();
  } catch { /* uten haptikk */ }
}

type Props = {
  verdi: number; min?: number; max?: number; label: string;
  onChange: (v: number) => void; onStart?: () => void; onSlutt?: () => void;
};

export const Hjul = memo(function Hjul({ verdi, min = -100, max = 100, onChange, onStart, onSlutt, label }: Props) {
  const [bredde, setBredde] = useState(0);
  const forskyv = useRef(new Animated.Value(0)).current;
  const start = useRef(0);
  const siste = useRef(verdi);
  const drar = useRef(false);
  const sisteTrykk = useRef(0);
  const ref = useRef({ verdi, min, max, onChange, onStart, onSlutt, bredde });
  ref.current = { verdi, min, max, onChange, onStart, onSlutt, bredde };

  const plasser = (v: number) => forskyv.setValue(ref.current.bredde / 2 - (v - ref.current.min) * PX);

  // Verdien kan endres utenfra (Tilbakestill, en stil, et annet valg i Juster). Ikke mens du drar.
  useEffect(() => {
    if (drar.current) return;
    siste.current = verdi;
    plasser(verdi);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verdi, min, bredde]);

  const pan = useMemo(() => {
    const slipp = () => {
      if (!drar.current) return;
      drar.current = false;
      ref.current.onSlutt?.();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = siste.current;
        const na = Date.now();
        if (na - sisteTrykk.current < 300 && siste.current !== 0) {
          siste.current = 0;
          plasser(0);
          ref.current.onChange(0);
          dunk(true);
        }
        sisteTrykk.current = na;
      },
      onPanResponderMove: (_e, g) => {
        if (!drar.current && Math.abs(g.dx) > 2) { drar.current = true; ref.current.onStart?.(); }
        const v = hjulVerdi(start.current, g.dx, PX, ref.current.min, ref.current.max);
        if (v === siste.current) return;
        if (v === 0) dunk(true);
        else if (Math.floor(v / TRINN) !== Math.floor(siste.current / TRINN)) dunk();
        siste.current = v;
        plasser(v);
        ref.current.onChange(v);
      },
      onPanResponderRelease: slipp,
      onPanResponderTerminate: slipp,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const streker = useMemo(() => {
    const ut: { v: number; lang: boolean }[] = [];
    for (let v = min; v <= max; v += TRINN) ut.push({ v, lang: v % 25 === 0 });
    return ut;
  }, [min, max]);

  const onLayout = (e: LayoutChangeEvent) => {
    const b = e.nativeEvent.layout.width;
    ref.current.bredde = b;
    setBredde(b);
  };

  return (
    <View style={s.hjul} onLayout={onLayout} {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: verdi }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(Math.max(min, Math.min(max, verdi + (e.nativeEvent.actionName === 'increment' ? 5 : -5))))}>
      {bredde ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateX: forskyv }] }]}>
          {streker.map((st) => {
            const h = st.v === 0 ? 24 : st.lang ? 16 : 10;
            return (
              <View key={st.v} style={[s.strek, { left: (st.v - min) * PX - 0.75, top: (HOYDE - h) / 2, height: h, backgroundColor: st.v === 0 ? colors.gold : 'rgba(242,242,238,0.78)' }]} />
            );
          })}
        </Animated.View>
      ) : null}
      {/* Strekene tones ut mot kantene. */}
      <LinearGradient pointerEvents="none" colors={[colors.bg, 'rgba(29,29,30,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[s.kant, { left: 0 }]} />
      <LinearGradient pointerEvents="none" colors={['rgba(29,29,30,0)', colors.bg]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[s.kant, { right: 0 }]} />
      <View pointerEvents="none" style={s.midt} />
    </View>
  );
});

const s = StyleSheet.create({
  hjul: { height: HOYDE, justifyContent: 'center', overflow: 'hidden', cursor: 'ew-resize' } as never,
  strek: { position: 'absolute', width: 1.5, borderRadius: 1 },
  kant: { position: 'absolute', top: 0, bottom: 0, width: '30%' },
  midt: { position: 'absolute', left: '50%', marginLeft: -1.25, top: 6, width: 2.5, height: 32, borderRadius: 2, backgroundColor: colors.accent },
});
