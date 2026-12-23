import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Pressable,
  ScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { useTheme } from "./theme";

// One offset drives finger scrolling, mouse wheels and the grab handle.
export function useSheet(enabled: boolean) {
  const ref = useRef<ScrollView>(null);
  const [hidden, hide] = useState(false);
  const distance = useRef(0),
    offset = useRef(0),
    start = useRef(0);
  const pullDistance = useSharedValue(0);
  const progress = useSharedValue(0),
    reduced = useReducedMotion();
  const dragging = useRef(false),
    touching = useRef(false),
    moving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function update(y: number) {
    pullDistance.set(Math.max(0, -y));
    offset.current = Math.max(0, y);
    const t = Math.min(1, offset.current / Math.max(1, distance.current));
    progress.set(t);
    hide(t >= 0.72);
  }
  function settle(up: boolean) {
    clearTimeout(timer.current);
    ref.current?.scrollTo({ y: up ? distance.current : 0, animated: !reduced });
  }
  function snap() {
    clearTimeout(timer.current);
    if (!enabled || moving.current || touching.current) return;
    timer.current = setTimeout(() => {
      if (offset.current > 1 && offset.current < distance.current - 1)
        settle(offset.current > distance.current * 0.42);
    }, 135);
  }
  useEffect(() => {
    update(0);
    return () => {
      clearTimeout(timer.current);
      moving.current = false;
      touching.current = false;
    };
  }, [enabled]);
  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    update(e.nativeEvent.contentOffset.y);
    snap();
  }
  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetY([-5, 5])
    .failOffsetX([-22, 22])
    .onBegin(() => {
      dragging.current = false;
    })
    .onStart(() => {
      clearTimeout(timer.current);
      moving.current = true;
      dragging.current = true;
      start.current = offset.current;
    })
    .onUpdate((e) => {
      ref.current?.scrollTo({
        y: Math.max(
          0,
          Math.min(distance.current, start.current - e.translationY),
        ),
        animated: false,
      });
    })
    .onEnd((e) => {
      moving.current = false;
      settle(
        Math.abs(e.velocityY) > 480
          ? e.velocityY < 0
          : start.current - e.translationY > distance.current * 0.5,
      );
    })
    .onFinalize((_, ok) => {
      if (!ok && moving.current) {
        moving.current = false;
        snap();
      }
    });
  const card = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : 1 - progress.get() ** 2,
    transform: [{ scale: reduced ? 1 : 1 - progress.get() * 0.08 }],
  }));
  const grip = useAnimatedStyle(() => ({
    width: 40 + (reduced ? 0 : 24 * Math.sin(Math.PI * progress.get())),
  }));
  return {
    hidden,
    pullDistance,
    pan,
    card,
    grip,
    measure: (h: number) => {
      distance.current = h;
    },
    scrollProps: enabled
      ? {
          ref,
          onScroll,
          scrollEventThrottle: 16,
          onScrollBeginDrag: () => {
            clearTimeout(timer.current);
            touching.current = true;
          },
          onScrollEndDrag: () => {
            touching.current = false;
            snap();
          },
          onTouchStart: () => {
            clearTimeout(timer.current);
            touching.current = true;
          },
          onTouchEnd: () => {
            touching.current = false;
            snap();
          },
          onTouchCancel: () => {
            touching.current = false;
            snap();
          },
        }
      : {},
    align: () =>
      ref.current?.scrollTo({ y: distance.current, animated: false }),
    toggle: () => {
      if (!dragging.current) settle(!hidden);
      dragging.current = false;
    },
  };
}
export function Handle({ sheet }: { sheet: ReturnType<typeof useSheet> }) {
  const { dark } = useTheme();
  return (
    <GestureDetector gesture={sheet.pan} touchAction="none">
      <View
        style={{
          alignSelf: "center",
          width: "62%",
          height: 44,
          marginBottom: -10,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            sheet.hidden ? "Vis sporingskort" : "Skjul sporingskort"
          }
          onPress={sheet.toggle}
          style={{ flex: 1, alignItems: "center", paddingTop: 13 }}
        >
          <Animated.View
            style={[
              {
                height: 5,
                borderRadius: 5,
                backgroundColor: dark ? "#737b8a" : "#a1aaba",
              },
              sheet.grip,
            ]}
          />
        </Pressable>
      </View>
    </GestureDetector>
  );
}
