import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Animated, PanResponder, View, type StyleProp, type ViewStyle } from 'react-native';
import { FJAER, fart, fjaer, reduceMotion, utAnim } from '../motion';
import { useRomarkStil } from './romark';

export function DraArk({ lukk, last = false, style, grep, children, glirInn = true }: {
  /** Av når Modal selv lar arket gli inn. */ glirInn?: boolean;
  lukk: () => void; last?: boolean; style: StyleProp<ViewStyle>; children: ReactNode;
  /** Annen strek øverst enn romarkets, f.eks. sangmenyens. */ grep?: StyleProp<ViewStyle>;
}) {
  const romark = useRomarkStil();
  // Arket glir opp fra bunnen når det åpnes, som sangmenyen. «Reduser bevegelse»: det står der med en gang.
  const y = useRef(new Animated.Value(reduceMotion() || !glirInn ? 0 : 420)).current;
  const hoyde = useRef(0);
  useEffect(() => {
    const a = fjaer(y, 0, 0, FJAER.ark);
    a.start();
    return () => a.stop();
  }, [y]);
  // Romstatus kan oppdateres mens fingeren ligger på håndtaket.
  const siste = useRef({ lukk, last });
  siste.current = { lukk, last };
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => !siste.current.last && g.dy > 5 && g.dy > Math.abs(g.dx),
    onPanResponderGrant: () => y.stopAnimation(),
    onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
    onPanResponderTerminate: () => fjaer(y, 0).start(),
    onPanResponderRelease: (_, g) => {
      const nok = g.dy > Math.min(100, hoyde.current * 0.3) || (g.dy > 20 && g.vy > 0.9);
      if (siste.current.last || !nok) {
        fjaer(y, 0, fart(Math.min(0, g.vy))).start();
        return;
      }
      if (reduceMotion()) return siste.current.lukk();
      utAnim(y, Math.max(hoyde.current, g.dy)).start(({ finished }) => { if (finished) siste.current.lukk(); });
    },
  }), [y]);
  return <Animated.View accessibilityViewIsModal onAccessibilityEscape={last ? undefined : lukk}
    onLayout={e => { hoyde.current = e.nativeEvent.layout.height; }}
    style={[style, { transform: [{ translateY: y }] }]}>
    {grep ? <View hitSlop={{ bottom: 10 }} {...pan.panHandlers}><View style={grep} /></View> : <View hitSlop={{ bottom: 10 }} {...pan.panHandlers} style={{ marginHorizontal: -20, marginTop: -9, paddingTop: 9, paddingBottom: 12, marginBottom: -12 }}>
      <View style={romark.grep} />
    </View>}
    {children}
  </Animated.View>;
}
