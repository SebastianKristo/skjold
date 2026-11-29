import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

// Skjold Cast-ikonet (fra skjold-cast-ikon): skjold med lydbølger, 24×24 med 1,7 strek.
// av = omriss i knappens farge · kobler til = bølgene blinker etter tur · koblet = gullfylt skjold.

const SHIELD = 'M5.6 2.6h12.8a2.4 2.4 0 0 1 2.4 2.4v5.2c0 5.6-3.7 9.6-8.8 11.6c-5.1-2-8.8-6-8.8-11.6V5a2.4 2.4 0 0 1 2.4-2.4z';
const ARC_OUT = 'M7.24 11.32A6.4 6.4 0 0 1 16.76 11.32';
const ARC_IN = 'M9.40 13.26A3.5 3.5 0 0 1 14.60 13.26';
export const SKJOLD_GOLD = '#D9A441';
const SIGNAL = '#151516';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export type CastState = 'off' | 'connecting' | 'connected';

export function SkjoldCastIcon({ state = 'off', size = 24, color = '#FFFFFF' }: { state?: CastState; size?: number; color?: string }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (state !== 'connecting') { t.stopAnimation(); t.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: false }));
    loop.start();
    return () => loop.stop();
  }, [state, t]);
  // Punktet først, så den indre og den ytre buen (0 / 0,2 / 0,4 s forsinkelse av 1,4 s).
  const blink = (delay: number) => {
    const d = delay / 1.4;
    const pts = [0, 0.5, 1].map((x) => (x + d) % 1).map((x, i) => ({ x, v: [0.2, 1, 0.2][i] })).sort((a, b) => a.x - b.x);
    const inputRange = [0, ...pts.map((p) => p.x), 1].filter((x, i, a) => i === 0 || x > a[i - 1]);
    const at = (x: number) => {
      // lineær tone mellom 0,2 og 1 med periode 1, forskjøvet
      const u = (((x - d) % 1) + 1) % 1;
      return u < 0.5 ? 0.2 + 1.6 * u : 1 - 1.6 * (u - 0.5);
    };
    return t.interpolate({ inputRange, outputRange: inputRange.map(at) });
  };
  const on = state === 'connected';
  const stroke = on ? SIGNAL : color;
  const live = state === 'connecting';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={SHIELD} fill={on ? SKJOLD_GOLD : 'none'} stroke={on ? SKJOLD_GOLD : color} strokeWidth={1.7} strokeLinejoin="round" />
      <G fill="none" stroke={stroke} strokeWidth={1.7} strokeLinecap="round">
        <AnimatedPath d={ARC_OUT} opacity={live ? blink(0.4) : 1} />
        <AnimatedPath d={ARC_IN} opacity={live ? blink(0.2) : 1} />
      </G>
      <AnimatedCircle cx={12} cy={15.6} r={1.35} fill={stroke} opacity={live ? blink(0) : 1} />
    </Svg>
  );
}
