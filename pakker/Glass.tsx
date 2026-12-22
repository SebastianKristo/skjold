import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "./theme";

const nativeGlass =
  Platform.OS === "ios" &&
  isGlassEffectAPIAvailable() &&
  isLiquidGlassAvailable();

export default function Glass({
  radius,
  interactive = false,
  tint,
  target,
}: {
  radius: number;
  interactive?: boolean;
  tint?: string;
  target?: React.RefObject<View | null>;
}) {
  const { dark } = useTheme();
  const style = [StyleSheet.absoluteFill, { borderRadius: radius }];
  if (nativeGlass)
    return (
      <GlassView
        style={style}
        glassEffectStyle="regular"
        colorScheme={dark ? "dark" : "light"}
        isInteractive={interactive}
        tintColor={tint}
      />
    );
  const android = Platform.OS === "android";
  return (
    <View
      pointerEvents="none"
      style={[
        style,
        {
          overflow: "hidden",
          backgroundColor:
            tint ??
            (android ? (dark ? "#162338eb" : "#ffffffed") : "transparent"),
        },
      ]}
    >
      {!android || target ? (
        <BlurView
          style={style}
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          tint={dark ? "dark" : "light"}
          intensity={42}
        />
      ) : null}
      <LinearGradient
        colors={
          tint
            ? ["#ffffff88", tint, tint]
            : dark
              ? ["#a2b8d04d", "#29375555", "#7383a641"]
              : ["#ffffffcc", "#ffffff66", "#f0f6ff88"]
        }
        locations={[0, 0.42, 1]}
        style={[
          style,
          {
            borderWidth: 1,
            borderColor: dark ? "#ffffff35" : "#ffffffa6",
            borderTopColor: "#ffffff88",
            borderBottomColor: dark ? "#ffffff22" : "#ffffff77",
          },
        ]}
      />
    </View>
  );
}
