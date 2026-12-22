import React, { useEffect } from "react";
import { Platform } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
export function Entrance({
  children,
  kind = "page",
}: {
  children: React.ReactNode;
  kind?: "tab" | "sheet" | "page" | "search";
}) {
  const reduced = useReducedMotion();
  const enabled = !reduced && (Platform.OS === "web" || kind === "tab");
  const progress = useSharedValue(enabled ? 0 : 1);
  useEffect(() => {
    progress.set(
      enabled
        ? withTiming(1, {
            duration: kind === "tab" ? 205 : 285,
            easing: Easing.out(Easing.cubic),
          })
        : 1,
    );
  }, [progress, enabled, kind]);
  const style = useAnimatedStyle(() => {
    const t = progress.get();
    return {
      opacity: t,
      transform: [
        { translateX: kind === "page" ? 22 * (1 - t) : 0 },
        {
          translateY:
            (kind === "tab"
              ? 10
              : kind === "sheet"
                ? 32
                : kind === "search"
                  ? -12
                  : 0) *
            (1 - t),
        },
      ],
    };
  });
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}
