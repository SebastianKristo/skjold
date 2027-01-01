import { FirstRun } from "./FirstRun";
import React, { useEffect, useLayoutEffect, useState, useRef } from "react";
import { kanToneUt, starttider, MERKE_MS, oppstart } from "../oppstart";
import { Platform, StyleSheet, Text, useColorScheme, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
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
    const start = 24 + index * 32;
    const p = reduced ? 1 : phase(time.value, start, start + 220);
    const rest = (1 - p) ** 3;
    return {
      opacity: fadeIn ? smooth(phase(p, 0, 0.62)) : 1,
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
  const klar = useSharedValue(false);
  const ventet = useSharedValue(0);
  const [intro, setIntro] = useState(false);
  const finishIntro = React.useCallback(() => setIntro(false), []);
  const [visible, show] = useState(!played);
  const ios = Platform.OS === "ios";
  const utTid = starttider(ios, 0).ut;
  const callbacks = useRef({ onReady, onDone });
  useEffect(() => {
    callbacks.current = { onReady, onDone };
  }, [onReady, onDone]);
  useLayoutEffect(() => {
    if (!visible) {
      if (intro) return;
      callbacks.current.onDone?.();
      return;
    }
    if (!ready) return;
    const tider = starttider(ios, oppstart.brukt());
    callbacks.current.onReady?.();
    // Ingen React-oppdatering mellom tegning av merket og uttoning.
    const meld = () => { klar.value = true; };
    const avmeld = oppstart.abonner(meld);
    if (oppstart.klar()) meld();
    const lineær = { easing: Easing.linear, reduceMotion: ReduceMotion.Never };
    time.value = ios ? MERKE_MS : withTiming(MERKE_MS, { ...lineær, duration: reduced ? 0 : tider.merke });
    ventet.value = withDelay(tider.vent, withTiming(1, { ...lineær, duration: 0 }), ReduceMotion.Never);
    return () => {
      avmeld();
      cancelAnimation(time);
      cancelAnimation(ventet);
      cancelAnimation(ut);
    };
  }, [intro, visible, ios, ready, reduced, time, klar, ventet, ut]);

  const finish = React.useCallback(() => {
    played = true;
    show(false);
    oppstart.meldFerdig();
  }, []);

  useAnimatedReaction(
    () => kanToneUt(time.value, klar.value, ventet.value === 1),
    (slipp, forrige) => {
      if (!slipp || forrige || ut.value > 0) return;
      ut.value = withTiming(1, {
        duration: reduced ? 0 : utTid,
        easing: Easing.linear,
        reduceMotion: ReduceMotion.Never,
      }, (ok) => {
        if (ok) scheduleOnRN(finish);
      });
    },
  );
  const screen = useAnimatedStyle(() => ({
    opacity: 1 - smooth(ut.value),
    pointerEvents: ut.value > 0 ? "none" as const : "auto" as const,
  }));
  const mark = useAnimatedStyle(() => {
    const t = time.value;
    if (ios) return { transform: [{ scale: reduced ? 1 : 1 + 0.055 * smooth(ut.value) }] };
    const scale = reduced ? 1 : 1 - 0.14 * (1 - phase(t, 0, 285)) ** 3 + 0.025 * smooth(ut.value);
    return { transform: [{ scale }] };
  });
  const caption = useAnimatedStyle(() => {
    const p = reduced || ios ? 1 : 1 - (1 - phase(time.value, 112, MERKE_MS)) ** 3;
    return { opacity: p, transform: [{ translateY: 5 * (1 - p) }] };
  });
  if (!visible) return intro ? <FirstRun name={name} done={finishIntro} /> : null;
  return (
    <Animated.View
      testID="skjold-launch"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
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
