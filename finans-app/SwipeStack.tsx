import React, { useLayoutEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  useSharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

type Page = { key: string; content: React.ReactNode };

function Layer({
  page,
  active,
  canPop,
  back,
}: {
  page: Page;
  active: boolean;
  canPop: boolean;
  back: () => void;
}) {
  const reduced = useReducedMotion();
  const width = useSharedValue(0);
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  const finishing = useSharedValue(false);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: reduced ? 0 : x.get() }],
    opacity: reduced
      ? 1 - Math.min(0.25, x.get() / Math.max(1, width.get()))
      : 1,
  }));
  const edge = Gesture.Pan()
    .enabled(active && canPop)
    .hitSlop({ left: 0, width: 26 })
    .maxPointers(1)
    .activeOffsetX(9)
    .failOffsetY([-13, 13])
    .onStart(() => {
      if (finishing.get()) return;
      cancelAnimation(x);
      start.set(x.get());
    })
    .onUpdate((e) => {
      if (!finishing.get())
        x.set(Math.min(width.get(), Math.max(0, start.get() + e.translationX)));
    })
    .onEnd((e, success) => {
      if (finishing.get()) return;
      const w = width.get();
      const pop =
        success &&
        w > 0 &&
        e.velocityX > -450 &&
        (x.get() > w * 0.36 || (x.get() > 32 && e.velocityX > 700));
      finishing.set(pop);
      if (reduced) {
        x.set(0);
        if (pop) scheduleOnRN(back);
        return;
      }
      x.set(
        withSpring(
          pop ? w : 0,
          {
            duration: 400,
            dampingRatio: pop ? 1 : 0.8,
            velocity: e.velocityX,
            overshootClamping: true,
          },
          (done) => {
            if (done && pop) scheduleOnRN(back);
          },
        ),
      );
    });
  return (
    <GestureDetector gesture={edge} touchAction={canPop ? "pan-y" : "auto"}>
      <Animated.View
        onLayout={(e) => width.set(e.nativeEvent.layout.width)}
        pointerEvents={active ? "auto" : "none"}
        accessibilityElementsHidden={!active}
        importantForAccessibility={active ? "auto" : "no-hide-descendants"}
        aria-hidden={!active}
        style={[StyleSheet.absoluteFill, style]}
      >
        {page.content}
        {!active && (
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: "#0002" }]}
          />
        )}
      </Animated.View>
    </GestureDetector>
  );
}

// Keep the actual list mounted while inspecting a purchase, including its week and scroll offset.
export function SwipeStack({
  path,
  enabled,
  back,
  children,
}: {
  path: string[];
  enabled: boolean;
  back: () => void;
  children: React.ReactNode;
}) {
  const pages = useRef<Page[]>([]);
  const depth = path.length - 1;
  const current = { key: JSON.stringify(path), content: children };
  const stack = enabled
    ? pages.current
        .slice(0, depth)
        .filter((page, i) => page.key === JSON.stringify(path.slice(0, i + 1)))
    : [];
  stack.push(current);
  useLayoutEffect(() => {
    pages.current = stack;
  });
  if (!enabled)
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        {children}
      </GestureHandlerRootView>
    );
  return (
    <GestureHandlerRootView style={{ flex: 1, overflow: "hidden" }}>
      {stack.map((page, i) => (
        <Layer
          key={page.key}
          page={page}
          active={i === stack.length - 1}
          canPop={i > 0}
          back={back}
        />
      ))}
    </GestureHandlerRootView>
  );
}
