import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  Image,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  ScrollView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView, BlurTargetView } from "expo-blur";
import { ChevronRight, MapPin } from "lucide-react-native";
import { GestureDetector, Gesture } from "react-native-gesture-handler";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  useReducedMotion,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { T, lime } from "./ui";
import Mark from "./Mark";

function Slide({
  finish,
  target,
}: {
  finish: () => void;
  target: React.RefObject<View | null>;
}) {
  const [width, measure] = useState(0);
  const travel = Math.max(0, (width - 10) * 0.39);
  const x = useSharedValue(0),
    start = useSharedValue(0);
  const reduced = useReducedMotion();
  const drag = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-8, 8])
        .failOffsetY([-12, 12])
        .onStart(() => {
          start.set(x.get());
        })
        .onUpdate((e) => {
          x.set(Math.min(travel, Math.max(0, start.get() + e.translationX)));
        })
        .onEnd((e) => {
          const accepted = x.get() > travel * 0.62 || e.velocityX > 700;
          if (accepted) {
            scheduleOnRN(finish);
            return;
          }
          x.set(
            reduced
              ? 0
              : withSpring(0, {
                  duration: 400,
                  dampingRatio: 0.8,
                  velocity: e.velocityX,
                  overshootClamping: true,
                }),
          );
        })
        .onFinalize((_, ok) => {
          if (!ok) x.set(0);
        }),
    [travel, finish, reduced, x, start],
  );
  const motion = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }],
  }));
  return (
    <GestureDetector gesture={drag} touchAction="pan-y">
      <View
        onLayout={(e) => measure(e.nativeEvent.layout.width)}
        style={{ borderRadius: 50, overflow: "hidden" }}
      >
        <BlurView
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          tint="dark"
          intensity={50}
          style={StyleSheet.absoluteFill}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kom i gang"
          accessibilityHint="Trykk eller dra mot høyre"
          onPress={finish}
          style={({ pressed }) => ({
            backgroundColor: pressed ? "#ffffff45" : "#ffffff32",
            padding: 5,
            borderRadius: 50,
            justifyContent: "center",
          })}
        >
          <View
            style={{ position: "absolute", right: 19, flexDirection: "row" }}
          >
            {[0.32, 0.65, 1].map((opacity) => (
              <ChevronRight
                key={opacity}
                size={26}
                strokeWidth={1.7}
                color="white"
                style={{ opacity }}
              />
            ))}
          </View>
          <Animated.View
            style={[
              {
                backgroundColor: "white",
                borderRadius: 40,
                width: "61%",
                minHeight: 62,
                justifyContent: "center",
                alignItems: "center",
                padding: 8,
              },
              motion,
            ]}
          >
            <T color="#101116" font="bold" size={20}>
              Kom i gang
            </T>
          </Animated.View>
        </Pressable>
      </View>
    </GestureDetector>
  );
}

export default function Start({ finish }: { finish: () => void }) {
  const { width, height } = useWindowDimensions(),
    safe = useSafeAreaInsets();

  const target = React.useRef<View>(null);
  const w = Math.min(width, 480),
    h = Math.max(height, 650, w * 1.9),
    size = Math.min((w - 46) * 0.195, h * 0.082);
  const row = { flexDirection: "row", alignItems: "center", gap: 14 } as const;
  const headline = {
    color: "white",
    fontFamily: "extra",
    fontSize: size,
    lineHeight: size * 1.16,
    letterSpacing: -size * 0.038,
  } as const;
  return (
    <ScrollView
      testID="welcome"
      style={{ flex: 1, backgroundColor: "#071329" }}
      contentContainerStyle={{ alignItems: "center" }}
      bounces={false}
    >
      <View style={{ width: w, minHeight: h, overflow: "hidden" }}>
        <BlurTargetView style={StyleSheet.absoluteFill} ref={target}>
          <Image
            source={require("./assets/dusk.png")}
            style={{
              width: "100%",
              height: "100%",
              transform: [{ translateY: -Math.max(15, 167 - h * 0.175) }],
            }}
            resizeMode="cover"
          />
          <LinearGradient
            colors={[
              "#020c22a0",
              "#06163444",
              "#07142a00",
              "#020815de",
              "#020915",
            ]}
            locations={[0, 0.38, 0.65, 0.88, 1]}
            style={StyleSheet.absoluteFill}
          />
        </BlurTargetView>
        <View
          style={{
            flex: 1,
            paddingHorizontal: 22,
            paddingTop: Math.max(30, safe.top + 8),
            paddingBottom: Math.max(safe.bottom, 18),
          }}
        >
          <View style={{ ...row, gap: 9 }}>
            <Mark size={30} />
            <T font="extra" size={23} color="white">
              Pakker
            </T>
          </View>

          <View
            accessible
            accessibilityLabel="Alle pakkene på ett sted"
            style={{
              marginTop: Math.max(
                16,
                h * 0.15 - Math.max(30, safe.top + 8) - 30,
              ),
              gap: 4,
            }}
          >
            <View style={row}>
              <Text maxFontSizeMultiplier={1} style={headline}>
                Alle
              </Text>
              <View
                style={{
                  height: size * 0.91,
                  width: size * 2.2,
                  borderRadius: 56,
                  backgroundColor: "#a6d5ff",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                }}
              >
                <Image
                  source={require("./assets/truck.png")}
                  resizeMode="contain"
                  style={{
                    width: "82%",
                    height: "88%",
                    transform: [{ rotate: "-6deg" }],
                  }}
                />
              </View>
            </View>
            <View style={row}>
              <View
                style={{
                  width: size * 0.93,
                  height: size * 0.93,
                  borderRadius: 50,
                  backgroundColor: lime,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <MapPin color="#12243e" size={size * 0.57} strokeWidth={2.5} />
              </View>
              <Text maxFontSizeMultiplier={1} style={headline}>
                pakkene
              </Text>
            </View>
            <Text maxFontSizeMultiplier={1} style={headline}>
              på ett sted
            </Text>
          </View>
          <View style={{ flex: 1, minHeight: 120 }} />
          <Slide finish={finish} target={target} />
        </View>
      </View>
    </ScrollView>
  );
}
