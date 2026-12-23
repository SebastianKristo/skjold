import React from "react";
import { View, Image, StyleSheet } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  Easing,
  useReducedMotion,
  cancelAnimation,
} from "react-native-reanimated";
import Svg, {
  Path,
  Defs,
  LinearGradient,
  RadialGradient,
  Stop,
  Ellipse,
} from "react-native-svg";

export function Aurora({
  dark,
  still,
  size = 108,
}: {
  dark: boolean;
  still: boolean;
  size?: number;
}) {
  const phase = useSharedValue(0),
    reduced = useReducedMotion();
  React.useEffect(() => {
    if (!reduced && !still)
      phase.value = withRepeat(
        withTiming(1, { duration: 3400, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    else phase.value = 0;
    return () => cancelAnimation(phase);
  }, [reduced, still, phase]);
  const flow = useAnimatedStyle(() => ({
    transform: [
      { translateX: -10 + 20 * phase.value },
      { scaleY: 1 + phase.value * 0.32 },
    ],
  }));
  const light = useAnimatedStyle(() => ({
    transform: [
      { scale: 1 + phase.value * 0.055 },
      { rotate: phase.value * 9 - 4.5 + "deg" },
    ],
  }));
  return (
    <View
      pointerEvents="none"
      style={{
        height: size + 38,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { left: -62, right: -62, top: -32, bottom: -32 },
          flow,
        ]}
      >
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 480 200"
          preserveAspectRatio="none"
        >
          <Defs>
            <LinearGradient id="prism" x1="0%" x2="100%" y1="0%" y2="0%">
              <Stop offset="0" stopColor="#4483ff" />
              <Stop offset=".32" stopColor="#9762ff" />
              <Stop offset=".54" stopColor="#ff81e1" />
              <Stop offset=".8" stopColor="#ff7050" />
              <Stop offset="1" stopColor="#ffb742" />
            </LinearGradient>
            <RadialGradient id="halo" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#ff588d" stopOpacity=".48" />
              <Stop offset=".54" stopColor="#873eff" stopOpacity=".14" />
              <Stop offset="1" stopColor="#993aee" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse cx="240" cy="100" rx="236" ry="100" fill="url(#halo)" />
          {Array.from({ length: 36 }, (_, i) => (
            <Path
              key={i}
              d={`M-10 ${80 + i * 1.8} C95 ${-50 + i * 4.8} 127 ${215 - i * 2.7} 240 103 S390 ${-40 + i * 5.8} 498 ${95 + i * 1.3}`}
              stroke="url(#prism)"
              strokeWidth=".85"
              fill="none"
              opacity={(dark ? 0.38 : 0.27) - i * 0.006}
            />
          ))}
        </Svg>
      </Animated.View>
      <Animated.View
        style={[{ borderRadius: size, boxShadow: "0 0 32px #e0689866" }, light]}
      >
        <Image
          source={require("./glimt.png")}
          style={{ width: size, height: size, borderRadius: size }}
        />
      </Animated.View>
    </View>
  );
}
