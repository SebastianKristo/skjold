import React, { useRef, useState, useEffect } from "react";
import { RefreshControl, Platform, View } from "react-native";
import Animated, {
  type SharedValue,
  useSharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withRepeat,
  withTiming,
  cancelAnimation,
  Easing,
} from "react-native-reanimated";
import { Check, AlertCircle } from "lucide-react-native";
import Mark from "./Mark";
import { useTheme } from "./theme";
import { useStore } from "./store";
import { feedback } from "./feedback";
import { integrated } from "./tracking";
import type { Parcel } from "./data";

type Phase = "idle" | "busy" | "done" | "error" | "demo";
function RefreshMark({
  phase,
  distance,
}: {
  phase: Phase;
  distance: SharedValue<number>;
}) {
  const { dark, bg, accent } = useTheme();
  const reduced = useReducedMotion(),
    angle = useSharedValue(0);
  useEffect(() => {
    if (phase === "busy" && !reduced)
      angle.set(
        withRepeat(
          withTiming(360, { duration: 850, easing: Easing.linear }),
          -1,
        ),
      );
    else angle.set(0);
    return () => cancelAnimation(angle);
  }, [phase, reduced]);
  const follow = useAnimatedStyle(() => {
    const y = distance.get();
    return {
      transform: [
        { translateY: Math.min(0, (60 - y) * 0.5) },
        { scale: reduced ? 1 : Math.min(1, 0.55 + y / 140) },
      ],
    };
  });
  const ring = useAnimatedStyle(() => ({
    transform: [
      {
        rotate:
          (phase === "idle" && !reduced
            ? Math.min(270, distance.get() * 3)
            : angle.get()) + "deg",
      },
    ],
  }));
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: -500,
        height: 500,
        alignItems: "center",
        justifyContent: "flex-end",
        paddingBottom: 10,
        backgroundColor: bg,
      }}
    >
      <Animated.View
        style={[
          follow,
          {
            alignItems: "center",
            justifyContent: "center",
            width: 40,
            height: 40,
          },
        ]}
      >
        <Animated.View
          style={[
            {
              position: "absolute",
              width: 40,
              height: 40,
              borderRadius: 20,
              borderWidth: 2,
              borderColor: phase === "error" ? "#ff5847" : accent,
              borderLeftColor:
                phase === "busy" || phase === "idle"
                  ? "transparent"
                  : undefined,
              opacity: phase === "idle" ? 0.45 : 1,
            },
            ring,
          ]}
        />
        <Animated.View
          key={phase}
          style={
            reduced
              ? {}
              : {
                  animationName: {
                    from: { opacity: 0.5, transform: [{ scale: 0.78 }] },
                    to: { opacity: 1, transform: [{ scale: 1 }] },
                  },
                  animationDuration: 150,
                }
          }
        >
          {phase === "error" ? (
            <AlertCircle color="#ff5847" size={24} />
          ) : phase === "done" ? (
            <Check color={accent} size={24} />
          ) : (
            <Mark size={25} dark={dark} />
          )}
        </Animated.View>
      </Animated.View>
    </View>
  );
}
export function useParcelRefresh(
  list: Parcel[],
  enabled: boolean,
  custom: boolean,
  distance: SharedValue<number>,
) {
  const { refresh } = useStore();
  const { accent, soft } = useTheme();
  const [phase, set] = useState<Phase>("idle");
  const working = useRef(false);
  async function start() {
    if (working.current) return;
    working.current = true;
    feedback("tap");
    set("busy");
    const targets = list.filter(
      (p) => p.posten && !p.local && !p.archived && integrated(p.carrier),
    );
    const [results] = await Promise.all([
      Promise.all(targets.map((p) => refresh(p.id))),
      new Promise((resolve) => setTimeout(resolve, 650)),
    ]);
    const failed = results.some((r) => r === false);
    set(failed ? "error" : results.some(Boolean) ? "done" : "demo");
    if (targets.length) feedback(failed ? "error" : "success");
    await new Promise((resolve) => setTimeout(resolve, failed ? 900 : 380));
    set("idle");
    working.current = false;
  }
  const ios = Platform.OS === "ios" && custom;
  const show = enabled && Platform.OS !== "web";
  return {
    indicator:
      show && ios ? <RefreshMark distance={distance} phase={phase} /> : null,
    control: show ? (
      <RefreshControl
        refreshing={phase !== "idle"}
        onRefresh={start}
        tintColor={ios ? "transparent" : accent}
        colors={[failedColor(phase, accent)]}
        progressBackgroundColor={soft}
        accessibilityLabel={
          phase === "error"
            ? "Kunne ikke oppdatere alle pakkene"
            : phase === "done"
              ? "Oppdatert"
              : "Oppdater pakker"
        }
      />
    ) : undefined,
  };
}
function failedColor(phase: Phase, accent: string) {
  return phase === "error" ? "#ff5847" : accent;
}
