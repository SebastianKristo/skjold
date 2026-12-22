import React, { useEffect } from "react";
import Animated, {
  useReducedMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
  type SharedValue,
} from "react-native-reanimated";
import { useTheme } from "./theme";
import { View, useWindowDimensions, Pressable } from "react-native";
import { Package, Bell, Archive, Plus, Search } from "lucide-react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tap } from "./ui";
import Avatar from "./Avatar";
import Mark from "./Mark";
export const tabs = ["Pakker", "Varsler", "Arkiv"];
const icons = [Package, Bell, Archive];
const coral = "#ff8977",
  ink = "#11141b";
export function AndroidSearch() {
  const { dark, s } = useTheme();
  return (
    <Tap
      label="Søk i pakker"
      on={() => router.push("/search")}
      style={{ ...s.circle, backgroundColor: dark ? "#292d37" : "#ffe4df" }}
    >
      <Search color={dark ? "#ffb4a7" : "#8c3026"} size={22} />
    </Tap>
  );
}
type Layout = {
  rail: boolean;
  side: number;
  extra: number;
  gap: number;
  position: SharedValue<number>;
};
function Destination({
  rail,
  side,
  extra,
  gap,
  position,
  i,
  active,
  on,
  unread,
}: Layout & { i: number; active: boolean; on: () => void; unread: boolean }) {
  const Icon = icons[i];
  const size = useAnimatedStyle(() => {
    const amount = Math.max(0, 1 - Math.abs(position.get() - i));
    return rail
      ? { height: side + extra * amount, width: side }
      : { width: side + extra * amount, height: side };
  });
  const content = useAnimatedStyle(() => {
    const amount = Math.max(0, 1 - Math.abs(position.get() - i));
    return {
      transform: rail
        ? [{ translateY: -11 * amount }]
        : [{ translateX: -extra * 0.43 * amount }],
    };
  });
  const label = useAnimatedStyle(() => {
    const amount = Math.max(0, 1 - Math.abs(position.get() - i));
    return {
      opacity: Math.max(0, amount * 3 - 2),
      transform: [{ scale: 0.85 + 0.15 * amount }],
    };
  });
  const tint = useAnimatedStyle(() => {
    const distance = Math.abs(position.get() - i);
    const amount = Math.max(0, 1 - distance);
    const offset = distance * (side + gap) + ((1 - amount) * extra) / 2;
    return {
      opacity: Math.min(1, Math.max(0, ((side + extra) / 2 - offset) / 10)),
    };
  });
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={tabs[i]}
      accessibilityState={{ selected: active }}
      accessibilityHint={unread ? "Uleste varsler" : undefined}
      onPress={on}
    >
      <Animated.View
        style={[
          {
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          },
          size,
        ]}
      >
        <Animated.View style={content}>
          <Icon size={23} color="white" strokeWidth={1.85} />
          <Animated.View style={[{ position: "absolute" }, tint]}>
            <Icon size={23} color={ink} strokeWidth={1.85} />
          </Animated.View>
          {unread && (
            <View
              style={{
                position: "absolute",
                right: -3,
                top: -2,
                width: 8,
                height: 8,
                borderRadius: 5,
                backgroundColor: coral,
              }}
            />
          )}
        </Animated.View>
        <Animated.View
          style={[
            {
              position: "absolute",
              alignItems: "center",
              justifyContent: "center",
            },
            rail ? { top: "55%", width: side } : { left: "42%", width: "53%" },
            label,
          ]}
        >
          <Animated.Text
            maxFontSizeMultiplier={1.1}
            numberOfLines={1}
            style={{
              color: ink,
              fontFamily: "extra",
              fontSize: rail ? 11 : extra < 64 ? 13 : 15,
              letterSpacing: -0.3,
            }}
          >
            {tabs[i]}
          </Animated.Text>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}
export default function AndroidNav({
  rail = false,
  tab,
  go,
  unread,
}: {
  rail?: boolean;
  tab: number;
  go: (i: number) => void;
  unread: boolean;
}) {
  const safe = useSafeAreaInsets(),
    { dark } = useTheme(),
    { width, height } = useWindowDimensions();
  const reduce = useReducedMotion(),
    position = useSharedValue(tab);
  const short = rail && height < 465;
  const side = rail
      ? short
        ? 44
        : 50
      : Math.max(44, Math.min(54, (width - 112) / 4)),
    gap = rail ? 5 : 8,
    extra = rail
      ? short
        ? 30
        : 44
      : Math.min(72, Math.max(52, width - 4 * side - 66));
  useEffect(() => {
    position.set(
      reduce
        ? tab
        : withTiming(tab, {
            duration: 365,
            easing: Easing.bezier(0.22, 0.78, 0.22, 1),
          }),
    );
  }, [tab, reduce, position]);
  const marker = useAnimatedStyle(() => {
    const pos = position.get();
    const stretch = 9 * Math.pow(Math.sin(Math.PI * pos), 2);
    const start = 7 + pos * (side + gap) - stretch;
    return rail
      ? { top: start, left: 7, width: side, height: side + extra + 2 * stretch }
      : {
          left: start,
          top: 7,
          height: side,
          width: side + extra + 2 * stretch,
        };
  });
  const nav = (
    <View
      style={{
        flexDirection: rail ? "column" : "row",
        padding: 7,
        gap,
        borderRadius: 60,
        alignItems: "center",
        backgroundColor: dark ? "#282c35" : "#23252a",
        boxShadow: "0 8px 20px #0003",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          { position: "absolute", borderRadius: 50, backgroundColor: "white" },
          marker,
        ]}
      />
      {tabs.map((name, i) => (
        <Destination
          key={name}
          {...{ position, rail, side, extra, gap, i }}
          active={tab === i}
          on={() => go(i)}
          unread={i === 1 && unread}
        />
      ))}
      <Tap
        label="Legg til pakke"
        on={() => router.push("/edit")}
        style={{
          width: side,
          height: side,
          borderRadius: side / 2,
          backgroundColor: coral,
          marginTop: rail ? 10 : 0,
          marginLeft: rail ? 0 : 7,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Plus color="#35150f" size={29} strokeWidth={1.85} />
      </Tap>
    </View>
  );
  return rail ? (
    <View
      style={{
        width: 78,
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: safe.top + (short ? 2 : 20),
        paddingBottom: Math.max(8, safe.bottom),
      }}
    >
      {!short && <Mark size={34} dark={dark} />}
      {nav}
      <Tap label="Profil" on={() => router.push("/profile")}>
        <Avatar size={short ? 36 : 46} />
      </Tap>
    </View>
  ) : (
    <View
      style={{
        position: "absolute",
        bottom: Math.max(18, safe.bottom + 4),
        alignSelf: "center",
      }}
    >
      {nav}
    </View>
  );
}
