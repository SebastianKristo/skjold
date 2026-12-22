import React from "react";
import { StyleSheet } from "react-native";
import Animated, {
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";

// Zoom around the bottom edge. Keep the original image and gradient bounds
// fixed so overscroll doesn't resize and decode the photo on every frame.
export function HeaderBackdrop({
  pull,
  children,
  clip = false,
}: {
  pull: SharedValue<number>;
  children: React.ReactNode;
  clip?: boolean;
}) {
  const height = useSharedValue(0);
  const stretch = useAnimatedStyle(() => {
    const distance = pull.value;
    const scale = height.value > 0 ? 1 + distance / height.value : 1;
    return { transform: [{ translateY: -distance / 2 }, { scale }] };
  });
  return (
    <Animated.View
      pointerEvents="none"
      onLayout={(e) => {
        height.value = e.nativeEvent.layout.height;
      }}
      style={[StyleSheet.absoluteFill, clip && { overflow: "hidden" }, stretch]}
    >
      {children}
    </Animated.View>
  );
}
