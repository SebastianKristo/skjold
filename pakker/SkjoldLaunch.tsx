import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View, Text } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import Animated, {
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Defs, RadialGradient, Stop, Circle } from "react-native-svg";

void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 0, fade: false });
let finished = false;
const duration = 1350,
  exitStart = 1120;
export type LaunchMarkProps = {
  time: SharedValue<number>;
  dark: boolean;
  reduced: boolean;
  accent: string;
};
export function phase(t: number, start: number, end: number) {
  "worklet";
  return Math.max(0, Math.min(1, (t - start) / (end - start)));
}
function smooth(t: number) {
  "worklet";
  return t * t * (3 - 2 * t);
}

export function SkjoldLaunch({
  name,
  accent,
  Mark,
  dark,
  ready,
  children,
}: {
  name: string;
  accent: string;
  Mark: React.ComponentType<LaunchMarkProps>;
  dark: boolean;
  ready: boolean;
  children: React.ReactNode;
}) {
  const [visible, setVisible] = useState(!finished);
  const complete = useCallback(() => {
    finished = true;
    setVisible(false);
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: dark ? "#0C0C0E" : "white" }}>
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={visible}
        importantForAccessibility={visible ? "no-hide-descendants" : "auto"}
      >
        {children}
      </View>
      {visible && (
        <LaunchOverlay {...{ name, accent, Mark, dark, ready, complete }} />
      )}
    </View>
  );
}
function LaunchOverlay({
  name,
  accent,
  Mark,
  dark,
  ready,
  complete,
}: {
  name: string;
  accent: string;
  Mark: React.ComponentType<LaunchMarkProps>;
  dark: boolean;
  ready: boolean;
  complete: () => void;
}) {
  const reduced = useReducedMotion();
  const time = useSharedValue(0),
    canExit = useSharedValue(false),
    started = useSharedValue(false);
  useEffect(() => {
    canExit.set(ready);
  }, [ready, canExit]);
  // Advance one UI-thread clock for every layer. A slow boot can only extend the still frame.
  useFrameCallback(
    useCallback(
      ({
        timeSincePreviousFrame,
      }: {
        timeSincePreviousFrame: number | null;
      }) => {
        "worklet";
        if (!started.get() || time.get() >= duration) return;
        const next = Math.min(
          canExit.get() ? duration : exitStart,
          time.get() + (timeSincePreviousFrame ?? 0),
        );
        time.set(next);
        if (next === duration) scheduleOnRN(complete);
      },
      [time, canExit, started, complete],
    ),
  );
  const begin = useCallback(() => {
    if (started.get()) return;
    SplashScreen.hide();
    started.set(true);
  }, [started]);
  const curtain = useAnimatedStyle(() => ({
    opacity: 1 - smooth(phase(time.get(), exitStart, duration)),
  }));
  const logo = useAnimatedStyle(() => {
    const t = time.get();
    const grow = 1 - Math.pow(1 - phase(t, 0, 440), 3);
    const scale =
      0.65 +
      0.395 * grow -
      0.045 * smooth(phase(t, 440, 710)) +
      0.08 * smooth(phase(t, exitStart, duration));
    return { transform: [{ scale: reduced ? 1 : scale }] };
  });
  const caption = useAnimatedStyle(() => {
    const f = 1 - Math.pow(1 - phase(time.get(), 530, 860), 3);
    return {
      opacity: reduced ? 1 : f,
      transform: [{ translateY: reduced ? 0 : 12 * (1 - f) }],
    };
  });
  const halo = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : smooth(phase(time.get(), 0, 510)),
  }));
  return (
    <Animated.View
      onLayout={begin}
      testID="skjold-launch"
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: dark ? "#0C0C0E" : "#FFFFFF",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 100,
        },
        curtain,
      ]}
    >
      <StatusBar style={dark ? "light" : "dark"} />
      <Animated.View
        style={[
          {
            width: 116,
            height: 116,
            alignItems: "center",
            justifyContent: "center",
          },
          logo,
        ]}
      >
        <Animated.View
          style={[{ position: "absolute", width: 320, height: 320 }, halo]}
        >
          <Svg width={320} height={320}>
            <Defs>
              <RadialGradient id="halo" cx="50%" cy="50%" r="50%">
                <Stop
                  offset="0%"
                  stopColor={accent}
                  stopOpacity={dark ? 0.2 : 0.13}
                />
                <Stop offset="100%" stopColor={accent} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={160} cy={160} r={160} fill="url(#halo)" />
          </Svg>
        </Animated.View>
        <Mark {...{ time, dark, reduced, accent }} />
      </Animated.View>
      <Animated.View style={[{ marginTop: 16 }, caption]}>
        <Text
          maxFontSizeMultiplier={1.4}
          style={{
            fontSize: 25,
            letterSpacing: -0.85,
            fontWeight: "800",
            color: dark ? "#f6f7fb" : "#101116",
          }}
        >
          SKJOLD <Text style={{ color: accent }}>{name}</Text>
        </Text>
      </Animated.View>
    </Animated.View>
  );
}
