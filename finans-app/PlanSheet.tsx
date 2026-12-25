import { select as tick } from "./haptics";
import React from "react";
import {
  Modal,
  View,
  StyleSheet,
  Keyboard,
  useWindowDimensions,
} from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  withTiming,
  runOnJS,
  Easing,
  useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { liquid, usePalette } from "./ui";

export function PlanSheet({
  origin,
  close,
  children,
  editor,
}: {
  origin: [number, number, number];
  close: () => void;
  children: (dismiss: () => void) => React.ReactNode;
  editor: React.ReactNode;
}) {
  const { height, width } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const { bg } = usePalette();
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const pull = useSharedValue(0);
  const leaving = React.useRef(false);
  function dismiss() {
    if (leaving.current) return;
    leaving.current = true;
    Keyboard.dismiss();
    progress.value = withTiming(
      0,
      { duration: reduced ? 100 : 260, easing: Easing.inOut(Easing.cubic) },
      (done) => {
        if (done) runOnJS(close)();
      },
    );
  }
  const scroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      pull.value = Math.max(0, -e.contentOffset.y);
    },
    onEndDrag: (e) => {
      if (
        -e.contentOffset.y > Math.min(96, height * 0.12) ||
        (-e.contentOffset.y > 35 && (e.velocity?.y ?? 0) < -1.1)
      ) {
        runOnJS(tick)();
        runOnJS(dismiss)();
      }
    },
  });
  const shade = useAnimatedStyle(() => ({
    opacity: progress.value * Math.max(0.12, 0.52 - pull.value / height),
  }));
  const style = useAnimatedStyle(() => ({
    opacity: liquid ? 1 : Math.min(1, progress.value * 4),
    transform: [{ scale: reduced ? 1 : 0.05 + 0.95 * progress.value }],
  }));
  return (
    <Modal
      transparent
      animationType="none"
      onRequestClose={editor ? close : dismiss}
      onShow={() => {
        if (!leaving.current)
          progress.value = withTiming(1, {
            duration: reduced ? 100 : 400,
            easing: Easing.bezier(0.19, 0.88, 0.25, 1),
          });
      }}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: "black" }, shade]}
      />
      <Animated.View
        style={[StyleSheet.absoluteFill, { transformOrigin: origin }, style]}
      >
        {editor || (
          <Animated.ScrollView
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            alwaysBounceVertical
            showsVerticalScrollIndicator={false}
            onScroll={scroll}
            scrollEventThrottle={16}
            style={{
              marginTop: top,
              borderTopLeftRadius: 38,
              borderTopRightRadius: 38,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                minHeight: height - top,
                width,
                paddingHorizontal: 21,
                paddingBottom: bottom + 36,
                backgroundColor: bg,
                borderTopLeftRadius: 38,
                borderTopRightRadius: 38,
                overflow: "hidden",
              }}
            >
              {children(dismiss)}
            </View>
          </Animated.ScrollView>
        )}
      </Animated.View>
    </Modal>
  );
}
