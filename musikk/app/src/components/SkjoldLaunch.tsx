import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import Animated, { type SharedValue, cancelAnimation, Easing, Extrapolation, interpolate, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

export type LaunchLayer = { art: ReactNode; x: number; y: number };
type Props = { name: string; accent: string; layers: readonly LaunchLayer[]; size: number };
const ease = Easing.bezierFn(0.23, 1, 0.32, 1);
const settle = Easing.bezierFn(0.77, 0, 0.175, 1);
let completed = false;

// Hvert lag har samme koordinatsystem. Kun transform og opasitet endres på UI-tråden.
function Layer({ layer, delay, reduced, clock }: { clock: SharedValue<number>; layer: LaunchLayer; delay: number; reduced: boolean }) {
  const { x, y, art } = layer;
  const style = useAnimatedStyle(() => {
    const p = reduced ? 1 : interpolate(clock.value, [delay, delay + 420], [0, 1], Extrapolation.CLAMP);
    const distance = p < 0.72 ? 1 - 1.045 * ease(p / 0.72) : -0.045 * (1 - settle((p - 0.72) / 0.28));
    return {
      opacity: Math.min(1, p * 3),
      transform: [{ translateX: x * distance }, { translateY: y * distance }],
    };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{art}</Animated.View>;
}

export function SkjoldLaunch(props: Props) {
  const [done, setDone] = useState(completed);
  const finish = useCallback(() => { completed = true; setDone(true); }, []);
  if (done) return null;
  return <Launch {...props} finish={finish} />;
}

function Launch({ name, accent, layers, size, finish }: Props & { finish: () => void }) {
  const light = useColorScheme() === 'light';
  const reduced = useReducedMotion();
  const clock = useSharedValue(0);
  const [laidOut, setLaidOut] = useState(false);
  useEffect(() => {
    if (!laidOut) return;
    SplashScreen.hide();
    clock.value = withTiming(1350, {
      duration: reduced ? 180 : 1350, easing: Easing.linear, reduceMotion: ReduceMotion.Never,
    }, finished => { if (finished) scheduleOnRN(finish); });
    return () => cancelAnimation(clock);
  }, [clock, laidOut, reduced, finish]);

  const screen = useAnimatedStyle(() => ({
    opacity: interpolate(clock.value, [reduced ? 0 : 1053, 1350], [1, 0], Extrapolation.CLAMP),
  }));
  const mark = useAnimatedStyle(() => {
    const t = clock.value;
    const scale = reduced ? 1 : t < 310 ? 0.65 + 0.395 * ease(t / 310)
      : t < 486 ? 1.045 - 0.045 * settle((t - 310) / 176)
      : 1 + 0.08 * ease(Math.max(0, t - 1053) / 297);
    return { transform: [{ scale }] };
  });
  const title = useAnimatedStyle(() => {
    const p = reduced ? 1 : ease(interpolate(clock.value, [540, 930], [0, 1], Extrapolation.CLAMP));
    return { opacity: p, transform: [{ translateY: 10 * (1 - p) }] };
  });
  return (
    <Animated.View onLayout={() => setLaidOut(true)} pointerEvents="none" accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[s.screen, { backgroundColor: light ? '#FFFFFF' : '#0C0C0E' }, screen]}>
      <StatusBar style={light ? 'dark' : 'light'} />
      <View style={{ width: size, height: size, marginBottom: 32 }}>
        <Svg width={size * 3} height={size * 3} style={{ position: 'absolute', top: -size, left: -size }}>
          <Defs><RadialGradient id="halo" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={accent} stopOpacity={light ? 0.15 : 0.22} />
            <Stop offset="1" stopColor={accent} stopOpacity={0} />
          </RadialGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#halo)" />
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, mark]}>
          {layers.map((layer, i) => <Layer key={i} layer={layer} delay={95 * i} reduced={reduced} clock={clock} />)}
        </Animated.View>
      </View>
      <Animated.View style={[{ position: 'absolute', top: '50%', marginTop: size / 2 + 6 }, title]}>
        <Text maxFontSizeMultiplier={1.35} style={[s.text, { color: light ? '#181820' : '#FFFFFF' }]}>
          SKJOLD <Text style={{ color: accent }}>{name}</Text>
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, zIndex: 1000, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 16, fontWeight: '700', letterSpacing: 3 },
});
