import React from "react";
import { Platform, View, StyleProp, ViewStyle } from "react-native";
import {
  GlassView,
  isLiquidGlassAvailable,
  isGlassEffectAPIAvailable,
} from "expo-glass-effect";
const nativeGlass =
  Platform.OS === "ios" &&
  isGlassEffectAPIAvailable() &&
  isLiquidGlassAvailable();
export function Glass({
  dark,
  style,
  children,
  interactive = false,
}: React.PropsWithChildren<{
  dark: boolean;
  style: StyleProp<ViewStyle>;
  interactive?: boolean;
}>) {
  if (nativeGlass)
    return (
      <GlassView
        style={style}
        glassEffectStyle="regular"
        colorScheme={dark ? "dark" : "light"}
        isInteractive={interactive}
      >
        {children}
      </GlassView>
    );
  const web =
    Platform.OS === "web"
      ? {
          backdropFilter: "blur(22px) saturate(155%)",
          WebkitBackdropFilter: "blur(22px) saturate(155%)",
          backgroundImage: dark
            ? "linear-gradient(150deg,rgba(255,255,255,.095),transparent 55%,rgba(255,255,255,.04))"
            : "linear-gradient(150deg,#ffffffbb,transparent)",
          boxShadow: dark
            ? "inset 0 1px 0 #ffffff28, inset 0 0 0 1px #ffffff15, 0 4px 12px #0002"
            : "inset 0 1px 0 white, inset 0 0 0 1px #0001, 0 4px 14px #0001",
        }
      : {};
  return (
    <View
      style={[
        {
          backgroundColor: dark ? "#36363888" : "#ffffffbb",
          overflow: "hidden",
        },
        web,
        style,
      ]}
    >
      {children}
    </View>
  );
}
