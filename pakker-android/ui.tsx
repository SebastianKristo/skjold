import StatusArt from "./StatusArt";
import { feedback } from "./feedback";
import { CarrierLogo } from "./CarrierLogo";
import { Entrance } from "./Motion";
import React, { useState, ReactNode } from "react";
import {
  Image,
  Pressable,
  Text,
  View,
  ViewStyle,
  StyleSheet,
  ScrollView,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useReducedMotion,
  cubicBezier,
} from "react-native-reanimated";
import { router } from "expo-router";
import { ArrowLeft, Package, ChevronRight } from "lucide-react-native";
import Svg, { Path } from "react-native-svg";
import { Parcel, status, eta, history } from "./data";
import { useTheme } from "./theme";
export const blue = "#1059ef";
export {lime} from "./theme";
export function T({
  children,
  size = 15,
  color,
  font = "semi",
  lines,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
  font?: string;
  lines?: number;
}) {
  const { ink } = useTheme();
  return (
    <Text
      numberOfLines={lines}
      style={{
        fontFamily: font,
        color: color ?? ink,
        fontSize: size,
        letterSpacing: size > 20 ? -size * 0.038 : -size * 0.014,
      }}
    >
      {children}
    </Text>
  );
}
export function Tap({
  children,
  on,
  label,
  style,
  flex,
  selected,
}: {
  children: ReactNode;
  on: () => void;
  label?: string;
  style?: ViewStyle;
  flex?: boolean;
  selected?: boolean;
}) {
  const { s } = useTheme();
  const [down, press] = useState(false),
    reduce = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={flex ? s.grow : undefined}
      hitSlop={3}
      pressRetentionOffset={16}
      onPress={on}
      onPressIn={() => press(true)}
      onPressOut={() => press(false)}
    >
      <Animated.View
        style={[
          style,
          {
            transitionProperty: ["transform", "opacity"],
            transitionDuration: "120ms",
            transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
            opacity: down ? 0.75 : 1,
            transform: [{ scale: down && !reduce ? 0.97 : 1 }],
          },
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}
export function Logo({ brand, carrier }: { brand?: string; carrier?: string }) {
  const { s } = useTheme();
  if (!brand && carrier) return <CarrierLogo name={carrier} />;
  const dark = ["Apple", "adidas", "Zara"].includes(brand || "");
  return (
    <View
      style={{
        ...s.circle,
        width: 50,
        height: 50,
        backgroundColor: dark
          ? "#191d25"
          : brand === "Amazon"
            ? "#ffce54"
            : "white",
      }}
    >
      {brand === "Nike" ? (
        <Svg width={34} height={34} viewBox="0 0 24 24">
          <Path d="M24 7.8 6.45 15.37C4.58 16.17 2.12 17 .72 15.4c-1.56-1.75-.44-4.59 1.68-6.95-1.06 3.21.47 4.75 3.94 3.85Z" />
        </Svg>
      ) : brand === "Apple" ? (
        <Svg width={25} height={27} viewBox="0 0 24 24">
          <Path
            fill="white"
            d="M17 0c.1 2.6-2 5.3-4.8 5.2C12 2.9 14.3.3 17 0M21.7 17.6c-.5 1.5-2.9 6.3-5.2 6.3-1.4 0-2.3-.9-4.2-.9-1.8 0-3 1-4.3.9-3.1-.2-6.1-7-6.1-11.2 0-4.1 2.6-7 6.1-7 1.7 0 3.3 1.1 4.3 1.1 1 0 3-1.3 5-1.2 1.9.1 3.5.9 4.6 2.5-4 2.3-3.9 7.2-.2 9.5"
          />
        </Svg>
      ) : brand === "adidas" ? (
        <Svg width={31} height={24} viewBox="0 0 32 24">
          <Path
            fill="white"
            d="M0 16l5-3 5 9H3zM8 10l5-3 9 15h-7zM16 4l5-3 11 21h-7z"
          />
        </Svg>
      ) : brand === "Amazon" ? (
        <View style={{ alignItems: "center" }}>
          <Text
            style={{
              color: "#101116",
              fontFamily: Platform.OS === "android" ? "serif" : "Georgia",
              fontSize: 33,
              fontWeight: "bold",
              lineHeight: 33,
              marginTop: -6,
            }}
          >
            a
          </Text>
          <Svg width={31} height={9} viewBox="0 0 31 9">
            <Path d="M0 0Q14 8 27 2Q15 14 0 0M24 1Q29 -1 30 1Q30 5 27 7L28 2Z" />
          </Svg>
        </View>
      ) : brand ? (
        <T font="extra" size={13} color={dark ? "white" : blue}>
          {brand.toUpperCase()}
        </T>
      ) : (
        <Package color="#101116" size={25} />
      )}
    </View>
  );
}
export function open(p: Parcel) {
  feedback("tap");
  router.push({ pathname: "/detail", params: { id: p.id } });
}
export function Row({ p, update = false }: { p: Parcel; update?: boolean }) {
  const { s, muted } = useTheme();
  return (
    <Tap
      on={() => open(p)}
      style={{ ...s.row, ...s.line, paddingVertical: 17 }}
    >
      <Logo brand={p.brand} carrier={p.carrier} />
      <View style={{ flex: 1, gap: 4 }}>
        {update ? (
          <>
            <T size={13} color={muted} lines={1}>
              {p.name} · {p.carrier}
            </T>
            <T size={16} font={p.seen ? "bold" : "extra"} lines={2}>
              {status(p)}
            </T>
          </>
        ) : (
          <>
            <T size={17} font="extra" lines={1}>
              {p.name}
            </T>
            <T size={13} color={muted}>
              {p.carrier} · {status(p)}
            </T>
          </>
        )}
        {update && (
          <T size={12} color={muted}>
            {history(p)[0]?.[2] ?? status(p)}
            {p.deliveryPhoto ? " · Leveringsbilde" : ""}
          </T>
        )}
      </View>
      {update ? (
        !p.seen && (
          <View
            style={{
              width: 9,
              height: 9,
              borderRadius: 5,
              backgroundColor: blue,
            }}
          />
        )
      ) : (
        <T size={14} font="bold">
          {eta(p)}
        </T>
      )}
      {update ? (
        p.deliveryPhoto ? (
          <Image
            source={require("./assets/door.png")}
            style={{ width: 49, height: 49, borderRadius: 12 }}
          />
        ) : (
          <StatusArt p={p} size={47} />
        )
      ) : (
        <ChevronRight size={17} color={muted} />
      )}
    </Tap>
  );
}
export function Page({
  title,
  children,
  action,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  wide?: boolean;
}) {
  const { s, ink } = useTheme();
  const safe = useSafeAreaInsets();
  return (
    <Entrance
      kind={
        title === "Søk i pakker"
          ? "search"
          : title === "Legg til pakke" || title === "Rediger pakke"
            ? "sheet"
            : "page"
      }
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: Math.max(safe.top, 16) + 10,
          paddingBottom: 60 + safe.bottom,
          width: "100%",
          maxWidth: wide ? 1100 : 620,
          alignSelf: "center",
          paddingHorizontal: 20,
          gap: 18,
        }}
      >
        <View style={{ ...s.row, marginBottom: 8 }}>
          <Tap
            label="Tilbake"
            style={s.circle}
            on={() =>
              router.canGoBack() ? router.back() : router.replace("/")
            }
          >
            <ArrowLeft color={ink} />
          </Tap>
          <View style={s.grow}>
            <T size={24} font="extra">
              {title}
            </T>
          </View>
          {action}
        </View>
        {children}
      </ScrollView>
    </Entrance>
  );
}
