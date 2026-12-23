import React from "react";
import { View, ScrollView, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  Package,
  Bell,
  Archive,
  Plus,
  ChevronRight,
  PanelLeft,
} from "lucide-react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import Glass from "./Glass";
import Mark from "./Mark";
import Avatar from "./Avatar";
import { T, Tap, lime, blue } from "./ui";
import { useTheme } from "./theme";

export default function PadSidebar({
  close,
  compact,
  canToggle,
  toggle,
  tab,
  go,
  count,
}: {
  close: () => void;
  compact: boolean;
  canToggle: boolean;
  toggle: () => void;
  tab: number;
  go: (i: number) => void;
  count: number;
}) {
  const safe = useSafeAreaInsets(),
    { ink, dark, muted } = useTheme();
  const y = useSharedValue(tab * 57),
    reduced = useReducedMotion();
  React.useEffect(() => {
    y.set(
      reduced
        ? tab * 57
        : withTiming(tab * 57, {
            duration: 280,
            easing: Easing.out(Easing.cubic),
          }),
    );
  }, [tab, reduced]);
  const marker = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() }],
  }));
  const accent = dark ? lime : blue;
  const center = { alignItems: "center", justifyContent: "center" } as const;
  const line = {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    justifyContent: compact ? "center" : "flex-start",
    paddingHorizontal: compact ? 0 : 13,
    height: 50,
  } as const;
  return (
    <View
      style={{
        width: compact ? 88 : 211,
        paddingLeft: 12,
        paddingRight: 4,
        paddingTop: safe.top + 10,
        paddingBottom: safe.bottom + 10,
      }}
    >
      <LinearGradient
        pointerEvents="none"
        colors={
          dark
            ? ["#33457477", "#26324800", "#5c4b7733"]
            : ["#bcd3ff99", "#f4f6fa00", "#cec7fa80"]
        }
        style={{ position: "absolute", inset: 0, borderRadius: 32 }}
      />
      <View style={{ flex: 1 }}>
        <Glass radius={32} />
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1, padding: 10, gap: 18 }}
        >
          <View style={{ ...line, paddingHorizontal: compact ? 0 : 6 }}>
            {compact && canToggle ? (
              <Tap
                label="Utvid sidefelt"
                on={toggle}
                style={{ ...center, height: 46, width: 46 }}
              >
                <PanelLeft size={23} color={ink} />
              </Tap>
            ) : (
              <Mark dark={dark} size={32} />
            )}
            {!compact && (
              <>
                <View style={{ flex: 1 }}>
                  <T font="extra" size={19}>
                    Skjold
                  </T>
                </View>
                <Tap
                  label="Minimer sidefelt"
                  on={toggle}
                  style={{ ...center, height: 44, width: 44 }}
                >
                  <PanelLeft size={21} color={muted} />
                </Tap>
              </>
            )}
          </View>
          <Tap
            label="Legg til pakke"
            on={() => router.push("/edit")}
            style={{
              ...line,
              justifyContent: "center",
              backgroundColor: lime,
              borderRadius: 26,
            }}
          >
            <Plus color="#101319" size={24} />
            {!compact && (
              <T color="#101319" font="extra" size={15}>
                Legg til pakke
              </T>
            )}
          </Tap>
          <View style={{ gap: 7 }}>
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  height: 50,
                  borderRadius: 25,
                  backgroundColor: dark ? "#ffffff20" : "#ffffffdd",
                },
                marker,
              ]}
            />
            {["Pakker", "Varsler", "Arkiv"].map((name, i) => {
              const Icon = [Package, Bell, Archive][i],
                color = tab === i ? accent : ink;
              return (
                <Pressable
                  accessibilityRole="tab"
                  accessibilityLabel={name}
                  accessibilityState={{ selected: i === tab }}
                  key={name}
                  onPress={() => go(i)}
                  style={line}
                >
                  <Icon
                    color={color}
                    size={22}
                    strokeWidth={tab === i ? 2.3 : 1.8}
                  />
                  {!compact && (
                    <View style={{ flex: 1 }}>
                      <T
                        color={color}
                        size={16}
                        font={tab === i ? "extra" : "semi"}
                      >
                        {name}
                      </T>
                    </View>
                  )}
                  {i === 1 && count > 0 && (
                    <View
                      style={{
                        ...center,
                        ...(compact
                          ? { position: "absolute", right: 4, top: 3 }
                          : {}),
                        backgroundColor: "#ee4038",
                        minWidth: compact ? 10 : 21,
                        height: compact ? 10 : 21,
                        borderRadius: 12,
                      }}
                    >
                      {!compact && (
                        <T color="white" size={12} font="bold">
                          {count}
                        </T>
                      )}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
          <Tap label="Vis oversikt" on={close} style={line}>
            <PanelLeft color={muted} size={21} />
            {!compact && <T color={muted}>Oversikt</T>}
          </Tap>
          <View style={{ flex: 1 }} />
          <Tap
            label="Profil"
            on={() => router.push("/profile")}
            style={{ ...line, paddingHorizontal: compact ? 0 : 6 }}
          >
            <Avatar size={39} />
            {!compact && (
              <>
                <View style={{ flex: 1 }}>
                  <T font="bold">Min profil</T>
                </View>
                <ChevronRight color={muted} size={17} />
              </>
            )}
          </Tap>
        </ScrollView>
      </View>
    </View>
  );
}
