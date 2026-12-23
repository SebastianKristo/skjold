import React, { useEffect } from "react";
import Animated, {
  useReducedMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
  type SharedValue,
} from "react-native-reanimated";
import { lime, onLime, useTheme } from "./theme";
import { Platform, View, useWindowDimensions, Pressable } from "react-native";
import { Package, Bell, Archive, Plus, Search } from "lucide-react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tap } from "./ui";
import Avatar from "./Avatar";
import Mark from "./Mark";
export const tabs = ["Pakker", "Varsler", "Arkiv"];
const icons = [Package, Bell, Archive];
const unreadDot = "#ff5644",
  ink = onLime;
export function AndroidSearch() {
  const { dark, s, accent } = useTheme();
  return (
    <Tap
      label="Søk i pakker"
      on={() => router.push("/search")}
      style={{ ...s.circle, backgroundColor: dark ? "#30391f" : "#e9f9bc" }}
    >
      <Search color={accent} size={22} />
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
                backgroundColor: unreadDot,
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
  const [variant, choose] = React.useState(() =>
    Platform.OS === "web" && typeof location !== "undefined"
      ? new URLSearchParams(location.search).get("meny")
      : null,
  );
  useEffect(() => {
    if (!variant || Platform.OS !== "web") return;
    function change(e: MessageEvent) {
      if (
        e.origin === location.origin &&
        e.source === window.parent &&
        ["A", "B", "C"].includes(e.data?.foldMenu)
      ) {
        choose(e.data.foldMenu);
        const url = new URL(location.href);
        url.searchParams.set("meny", e.data.foldMenu);
        history.replaceState(history.state, "", url);
      }
    }
    window.addEventListener("message", change);
    return () => window.removeEventListener("message", change);
  }, [variant]);
  if (rail && !short)
    return (
      <SideRail variant={variant || "A"} {...{ tab, go, unread, position }} />
    );
  const nav = (
    <View
      style={{
        flexDirection: rail ? "column" : "row",
        padding: 7,
        gap,
        borderRadius: 60,
        alignItems: "center",
        backgroundColor: "#06080d",
        boxShadow: "0 8px 20px #0003",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          { position: "absolute", borderRadius: 50, backgroundColor: lime },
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
          backgroundColor: lime,
          marginTop: rail ? 10 : 0,
          marginLeft: rail ? 0 : 7,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Plus color={onLime} size={29} strokeWidth={1.85} />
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

// B and C are alternate layouts in the web simulator.
function SideRail({
  variant,
  tab,
  go,
  unread,
  position,
}: {
  variant: string;
  tab: number;
  go: (i: number) => void;
  unread: boolean;
  position: SharedValue<number>;
}) {
  const { dark, ink, muted } = useTheme(),
    safe = useSafeAreaInsets();
  const fixed = variant === "B",
    discs = variant === "C";
  const surface = dark ? "#292e39" : "#fff";
  const step = fixed ? 76 : discs ? 64 : 58;
  const active = onLime;
  const center = { alignItems: "center", justifyContent: "center" } as const;
  const indicator = useAnimatedStyle(
    () => ({ transform: [{ translateY: step * position.get() }] }),
    [step],
  );
  const add = (
    <Tap
      label="Legg til pakke"
      on={() => router.push("/edit")}
      style={{
        ...center,
        width: 52,
        height: 52,
        borderRadius: fixed ? 17 : 26,
        backgroundColor: lime,
      }}
    >
      <Plus size={27} color={onLime} />
    </Tap>
  );
  return (
    <View
      style={{
        width: 78,
        alignItems: "center",
        paddingTop: safe.top + 20,
        paddingBottom: Math.max(16, safe.bottom),
        backgroundColor: fixed ? (dark ? "#0d0f15" : "white") : "transparent",
      }}
    >
      <Mark size={34} dark={dark} />
      {fixed && <View style={{ marginTop: 38, marginBottom: 24 }}>{add}</View>}
      <View
        style={{
          flex: fixed ? undefined : 1,
          justifyContent: "center",
          alignItems: "center",
          gap: discs ? 20 : 12,
        }}
      >
        <View
          style={{
            alignItems: "center",
            padding: fixed || discs ? 0 : 5,
            backgroundColor: fixed || discs ? "transparent" : "#06080d",
            borderRadius: 40,
            borderWidth: fixed || discs ? 0 : 1,
            borderColor: "#353947",
          }}
        >
          {!discs && (
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  top: fixed ? 4 : 8,
                  height: fixed ? 68 : 52,
                  width: fixed ? 66 : 52,
                  borderRadius: fixed ? 21 : 26,
                  backgroundColor: lime,
                },
                indicator,
              ]}
            />
          )}
          {icons.map((Icon, i) => {
            const selected = tab === i;
            const color = selected
              ? active
              : fixed
                ? muted
                : discs
                  ? ink
                  : "#c4c9d4";
            return (
              <Pressable
                key={tabs[i]}
                accessibilityRole="tab"
                accessibilityLabel={tabs[i]}
                accessibilityState={{ selected }}
                onPress={() => go(i)}
                style={{ ...center, height: step, width: fixed ? 70 : 52 }}
              >
                <View
                  style={{
                    ...center,
                    width: 52,
                    height: 52,
                    gap: 5,
                    borderRadius: 26,
                    backgroundColor: discs
                      ? selected
                        ? lime
                        : dark
                          ? surface
                          : "#e2e6f2"
                      : "transparent",
                  }}
                >
                  <Icon
                    size={23}
                    color={color}
                    strokeWidth={selected ? 2.2 : 1.85}
                  />
                  {fixed && (
                    <Animated.Text
                      style={{ fontFamily: "extra", fontSize: 11, color }}
                    >
                      {tabs[i]}
                    </Animated.Text>
                  )}
                  {i === 1 && unread && (
                    <View
                      style={{
                        position: "absolute",
                        top: fixed ? 1 : 10,
                        right: 10,
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: unreadDot,
                      }}
                    />
                  )}
                </View>
              </Pressable>
            );
          })}
          {discs && (
            <Animated.View
              style={[
                {
                  position: "absolute",
                  top: 23,
                  left: -13,
                  width: 4,
                  height: 18,
                  borderRadius: 4,
                  backgroundColor: dark ? lime : "#426000",
                },
                indicator,
              ]}
            />
          )}
        </View>
        {!fixed && add}
      </View>
      {fixed && <View style={{ flex: 1 }} />}
      <Tap label="Profil" on={() => router.push("/profile")}>
        <Avatar size={42} />
      </Tap>
    </View>
  );
}
