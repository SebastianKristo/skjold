import React from "react";
import { StyleSheet, View, Text, useColorScheme } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  interpolate,
  Extrapolation,
} from "react-native-reanimated";
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Stop,
  Rect,
  Path,
  Circle,
} from "react-native-svg";

export function LaunchLogo({ finish }: { finish: () => void }) {
  const light = useColorScheme() === "light";
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  React.useEffect(() => {
    t.value = withTiming(
      1,
      { duration: reduced ? 180 : 1350, easing: Easing.linear },
      (done) => {
        if (done) runOnJS(finish)();
      },
    );
  }, [finish, t, reduced]);
  const screen = useAnimatedStyle(() => ({
    opacity: reduced
      ? 1 - t.value
      : interpolate(t.value, [0.78, 1], [1, 0], Extrapolation.CLAMP),
  }));
  const wallet = useAnimatedStyle(() => ({
    transform: [
      {
        scale: reduced
          ? 1
          : interpolate(
              t.value,
              [0, 0.23, 0.36, 0.78, 1],
              [0.65, 1.045, 1, 1, 1.08],
            ),
      },
    ],
  }));
  const gold = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: reduced
          ? 0
          : interpolate(
              t.value,
              [0.1, 0.32, 0.42],
              [23, -3, 0],
              Extrapolation.CLAMP,
            ),
      },
    ],
  }));
  const teal = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: reduced
          ? 0
          : interpolate(
              t.value,
              [0.18, 0.4, 0.5],
              [18, -3, 0],
              Extrapolation.CLAMP,
            ),
      },
    ],
  }));
  const title = useAnimatedStyle(() => ({
    opacity: reduced
      ? 1
      : interpolate(t.value, [0.34, 0.55], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: reduced
          ? 0
          : interpolate(t.value, [0.34, 0.56], [9, 0], Extrapolation.CLAMP),
      },
    ],
  }));
  const frame = { width: 136, height: 136, viewBox: "0 0 1024 1024" };
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: light ? "#fff" : "#0c0c0e",
          alignItems: "center",
          justifyContent: "center",
        },
        screen,
      ]}
    >
      <View style={{ position: "absolute" }}>
        <Svg width={380} height={380}>
          <Defs>
            <RadialGradient id="glow" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#fe674c" stopOpacity=".18" />
              <Stop offset="1" stopColor="#fe674c" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width={380} height={380} fill="url(#glow)" />
        </Svg>
      </View>
      <Animated.View style={[{ width: 136, height: 136 }, wallet]}>
        <Svg {...frame}>
          <Path
            d="M168 442Q168 381 232 359L655 199Q717 179 717 247V591H168Z"
            fill="#c84638"
          />
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, gold]}>
          <Svg {...frame}>
            <Rect
              x={233}
              y={292}
              width={516}
              height={245}
              rx={41}
              transform="rotate(-13 491 414)"
              fill="#f4c260"
            />
          </Svg>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, teal]}>
          <Svg {...frame}>
            <Rect
              x={262}
              y={325}
              width={530}
              height={240}
              rx={42}
              transform="rotate(-6 527 445)"
              fill="#61b9ae"
            />
          </Svg>
        </Animated.View>
        <Svg {...frame} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="leather" x2="15%" y2="100%">
              <Stop offset="0" stopColor="#ffab86" />
              <Stop offset=".28" stopColor="#fa7558" />
              <Stop offset="1" stopColor="#c33731" />
            </LinearGradient>
          </Defs>
          <Rect
            x={168}
            y={378}
            width={681}
            height={426}
            rx={87}
            fill="url(#leather)"
          />
          <Path
            d="M849 506H698a75 75 0 0 0 0 150H849q27 0 27-27v-96q0-27-27-27Z"
            fill="#45212a"
          />
          <Circle cx={704} cy={581} r={29} fill="#ffce81" />
        </Svg>
      </Animated.View>
      <Animated.View
        style={[{ position: "absolute", top: "50%", marginTop: 63 }, title]}
      >
        <Text
          style={{
            fontSize: 16,
            fontWeight: "700",
            letterSpacing: 3,
            color: light ? "#181820" : "white",
          }}
        >
          SKJOLD{" "}
          <Text style={{ color: light ? "#bc3929" : "#ff9078" }}>FINANS</Text>
        </Text>
      </Animated.View>
    </Animated.View>
  );
}
