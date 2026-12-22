import React from "react";
import { Image, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

const mark = require("./glimt-merke.png");
// Skjold lab/public/css/components/glimt.css, w43spin. Keep the star fixed.
export function GlimtMerke({
  size = 23,
  busy = false,
}: {
  size?: number;
  busy?: boolean;
}) {
  const reduced = useReducedMotion();
  const angle = useSharedValue(0);
  React.useEffect(() => {
    if (reduced) return;
    angle.value = 0;
    angle.value = withRepeat(
      withTiming(360, { duration: busy ? 1100 : 4000, easing: Easing.linear }),
      -1,
    );
    return () => cancelAnimation(angle);
  }, [angle, busy, reduced]);
  const spin = useAnimatedStyle(() => ({
    transform: [{ rotate: angle.value + "deg" }],
  }));
  const side = size * 0.63;
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.Image
        source={mark}
        style={[{ width: size, height: size }, spin]}
      />
      <View
        style={{
          position: "absolute",
          width: side,
          height: side,
          borderRadius: side / 2,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#191923",
        }}
      >
        <Image source={mark} style={{ width: size, height: size }} />
      </View>
    </View>
  );
}
