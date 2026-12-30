import { FirstRun } from "./FirstRun";
import { Platform } from "react-native";
import React, { useEffect, useState, useRef, useSyncExternalStore } from "react";
import { LENGST_MS, oppstart } from "../oppstart";
import { StyleSheet, Text, useColorScheme, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Defs, RadialGradient, Stop, Rect } from "react-native-svg";

export type MarkProps = {
  time: SharedValue<number>;
  accent: string;
  dark: boolean;
  reduced: boolean;
};
export function phase(t: number, a: number, b: number) {
  "worklet";
  return Math.min(1, Math.max(0, (t - a) / (b - a)));
}
function smooth(p: number) {
  "worklet";
  return p * p * (3 - 2 * p);
}
export function Layer({
  time,
  reduced,
  index,
  children,
  x = 0,
  y = 0,
  turn = 0,
  zoom = 0,
  fadeIn = false,
}: MarkProps & {
  index: number;
  children: React.ReactNode;
  x?: number;
  y?: number;
  turn?: number;
  zoom?: number;
  fadeIn?: boolean;
}) {
  const style = useAnimatedStyle(() => {
    const start = 135 + index * 60;
    const p = reduced ? 1 : phase(time.value, start, start + 420);
    const rest = (1 - p) ** 2 * (1 - 2.2 * p);
    return {
      opacity: fadeIn ? Math.min(1,p*3) : 1,
      transform: [
        { translateX: x * rest },
        { translateY: y * rest },
        { rotate: turn * rest + "deg" },
        { scale: 1 + zoom * rest },
      ],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.center, style]}>
      {children}
    </Animated.View>
  );
}

let played = false;
type Props = {
  name: string;
  accent: string;
  Mark: React.ComponentType<MarkProps>;
  dark?: boolean;
  ready?: boolean;
  onReady?: () => void;
  onDone?: () => void;
};
export function FamilyLaunch({
  name,
  accent,
  Mark,
  dark,
  ready = true,
  onReady,
  onDone,
}: Props) {
  const scheme = useColorScheme();
  const night = dark ?? scheme === "dark";
  const reduced = useReducedMotion();
  const time = useSharedValue(0);
  const ut = useSharedValue(0);
  const [vist, settVist] = useState(false);
  const [ventet, settVentet] = useState(false);
  const klar = useSyncExternalStore(oppstart.abonner, oppstart.klar, oppstart.klar);
  const [intro, setIntro] = useState(false);
  const finishIntro = React.useCallback(() => setIntro(false), []);
  const [visible, show] = useState(!played);
  const [mounted, mount] = useState(false);
  const callbacks = useRef({ onReady, onDone });
  useEffect(() => {
    callbacks.current = { onReady, onDone };
  }, [onReady, onDone]);
  useEffect(() => {
    if (!visible) {
      if (intro) return;
      callbacks.current.onDone?.();
      return;
    }
    if (!mounted || !ready) return;
    callbacks.current.onReady?.();
    // Merket tegnes ferdig først. Så blir det stående til siden under har noe å vise.
    const finish = () => settVist(true);
    time.value = withTiming(
      756,
      {
        duration: reduced ? 1 : 560,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.Never,
      },
      (ok) => {
        if (ok) scheduleOnRN(finish);
      },
    );
    return () => cancelAnimation(time);
  }, [intro, visible, mounted, ready, reduced, time]);
  useEffect(() => {
    if (!mounted) return;
    const t = setTimeout(() => settVentet(true), LENGST_MS);
    return () => clearTimeout(t);
  }, [mounted]);
  const slipp = visible && vist && (klar || ventet);
  useEffect(() => {
    if (!slipp) return;
    const finish = () => {
      played = true;
      show(false);
      oppstart.meldFerdig();
    };
    ut.value = withTiming(1, { duration: 200, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (ok) => {
      if (ok) scheduleOnRN(finish);
    });
    return () => cancelAnimation(ut);
  }, [slipp, ut]);
  const screen = useAnimatedStyle(() => ({ opacity: 1 - smooth(ut.value) }));
  const mark = useAnimatedStyle(() => {
    const t = time.value;
    const scale = reduced
      ? 1
      : 1.045 -
        0.395 * (1 - phase(t, 0, 310)) ** 3 -
        0.045 * smooth(phase(t, 310, 486)) +
        0.08 * smooth(ut.value);
    return { transform: [{ scale }] };
  });
  const caption = useAnimatedStyle(() => {
    const p = reduced ? 1 : 1 - (1 - phase(time.value, 459, 756)) ** 3;
    return { opacity: p, transform: [{ translateY: 9 * (1 - p) }] };
  });
  if (!visible) return intro ? <FirstRun name={name} done={finishIntro} /> : null;
  return (
    <Animated.View
      testID="skjold-launch"
      accessibilityElementsHidden
      pointerEvents={slipp ? "none" : "auto"}
      importantForAccessibility="no-hide-descendants"
      onLayout={() => mount(true)}
      style={[
        StyleSheet.absoluteFill,
        styles.center,
        { zIndex: 9999, backgroundColor: night ? "#0C0C0E" : "#FFFFFF" },
        screen,
      ]}
    >
      <View style={{ position: "absolute", width: 380, height: 380 }}>
        <Svg width={380} height={380}>
          <Defs>
            <RadialGradient id="mist" cx="50%" cy="50%" rx="50%" ry="50%">
              {[1, 0.88, 0.59, 0.29, 0.075, 0].map((v, i) => (
                <Stop
                  key={i}
                  offset={i / 5}
                  stopColor={accent}
                  stopOpacity={v * (night ? 0.18 : 0.12)}
                />
              ))}
            </RadialGradient>
          </Defs>
          <Rect width={380} height={380} fill="url(#mist)" />
        </Svg>
      </View>
      <Animated.View style={[styles.center, { width: 136, height: 136 }, mark]}>
        <Mark time={time} reduced={reduced} dark={night} accent={accent} />
      </Animated.View>
      <Animated.View
        style={[{ position: "absolute", top: "50%", marginTop: 80 }, caption]}
      >
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
          style={{
            fontSize: 16,
            fontWeight: "700",
            letterSpacing: 3,
            color: night ? "white" : "#151519",
          }}
        >
          SKJOLD <Text style={{ color: accent }}>{name.toUpperCase()}</Text>
        </Text>
      </Animated.View>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
});
