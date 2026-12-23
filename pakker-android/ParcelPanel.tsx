import React, { useState } from "react";
import { View, ScrollView, useWindowDimensions, Pressable } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  ArrowLeft,
  Check,
  Ellipsis,
  Package,
  Truck,
  MapPin,
  ChevronDown,
} from "lucide-react-native";
import { Parcel, eta, status } from "./data";
import { useTheme } from "./theme";
import { T, Tap, Logo, lime } from "./ui";
import Glass from "./Glass";
import RouteMap from "./RouteMap";

export default function ParcelPanel({
  p,
  actions,
  children,
}: {
  p: Parcel;
  actions: React.ReactNode;
  children: React.ReactNode;
}) {
  const { bg, ink, muted, dark, s, soft } = useTheme();
  const safe = useSafeAreaInsets(),
    { height } = useWindowDimensions();
  const [menu, show] = useState(false);
  const top = safe.top + 61,
    bottom = Math.max(top, height - safe.bottom - 196);
  const middle = Math.max(top, Math.min(bottom, height * 0.395));
  const reduced = useReducedMotion(),
    lastDrag = useSharedValue(0),
    pos = useSharedValue(middle),
    start = useSharedValue(middle);
  React.useEffect(() => {
    pos.set(middle);
  }, [middle, pos]);
  const pan = Gesture.Pan()
    .activeOffsetY([-4, 4])
    .onBegin(() => {
      start.set(pos.get());
    })
    .onUpdate((e) => {
      pos.set(Math.min(bottom, Math.max(top, start.get() + e.translationY)));
    })
    .onEnd((e) => {
      lastDrag.set(Date.now());
      const target = pos.get() + e.velocityY * 0.14;
      const to =
        target < (middle + top) / 2
          ? top
          : target > (bottom + middle) / 2
            ? bottom
            : middle;
      pos.set(
        reduced
          ? to
          : withSpring(to, {
              damping: 32,
              stiffness: 325,
              overshootClamping: true,
            }),
      );
    });
  const panel = useAnimatedStyle(() => ({ top: pos.get() }));
  const map = useAnimatedStyle(() => ({ height: pos.get() + 26 }));
  const toggle = () => {
    if (Date.now() - lastDrag.get() < 220) return;
    const to =
      pos.get() > middle + 4 ? middle : pos.get() < middle - 4 ? bottom : top;
    pos.set(reduced ? to : withSpring(to, { damping: 32, stiffness: 325 }));
  };
  const shade = dark ? lime : "#177a45";
  const point = p.posten?.scans.find((e) => e.point);
  const button = {
    ...s.circle,
    backgroundColor: dark ? "#10131a77" : "#ffffff88",
  };
  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <Animated.View
        style={[{ position: "absolute", top: 0, left: 0, right: 0 }, map]}
      >
        <RouteMap p={p} banner />
      </Animated.View>
      <Animated.View
        style={[
          {
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: bg,
            borderTopLeftRadius: 30,
            borderTopRightRadius: 30,
            boxShadow: "0 -5px 24px #0002",
          },
          panel,
        ]}
      >
        <GestureDetector gesture={pan}>
          <Animated.View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Endre høyde på pakkedetaljer"
              onPress={toggle}
              style={{
                height: 35,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <View
                style={{
                  width: 43,
                  height: 5,
                  backgroundColor: muted,
                  opacity: 0.5,
                  borderRadius: 5,
                }}
              />
            </Pressable>
            <View
              style={{ ...s.row, paddingHorizontal: 20, paddingBottom: 14 }}
            >
              <Logo brand={p.brand} carrier={p.carrier} />
              <View style={{ flex: 1, gap: 3 }}>
                <T size={15} color={muted} font="bold" lines={1}>
                  {p.name}
                </T>
                <T size={23} lines={2} font="extra">
                  {status(p)}
                </T>
                <T size={14} color={muted} lines={2}>
                  {p.posten?.scans[0]?.time ??
                    (p.stage === 2 ? "I dag kl. " : "") + eta(p)}
                </T>
              </View>
            </View>
            <View
              style={{
                flexDirection: "row",
                marginHorizontal: 21,
                alignItems: "center",
                marginBottom: 17,
              }}
            >
              {[Package, MapPin, Truck, Check].map((Icon, i) => (
                <React.Fragment key={i}>
                  {i > 0 && (
                    <View
                      style={{
                        flex: 1,
                        height: 4,
                        backgroundColor: i <= p.stage ? shade : soft,
                      }}
                    />
                  )}
                  <View
                    style={{
                      height: 29,
                      width: 29,
                      borderRadius: 15,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: i <= p.stage ? shade : soft,
                    }}
                  >
                    {i < p.stage ? (
                      <Check size={15} color={bg} />
                    ) : (
                      <Icon size={16} color={i === p.stage ? bg : muted} />
                    )}
                  </View>
                </React.Fragment>
              ))}
            </View>
          </Animated.View>
        </GestureDetector>
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 18,
            paddingBottom: safe.bottom + 26,
            gap: 18,
          }}
          showsVerticalScrollIndicator={false}
        >
          {point && (
            <T size={13} color={muted}>
              Sist registrert i {point.place}
            </T>
          )}
          {children}
        </ScrollView>
      </Animated.View>
      {menu && (
        <Pressable
          accessibilityLabel="Lukk meny"
          onPress={() => show(false)}
          style={{ position: "absolute", inset: 0, backgroundColor: "#0002" }}
        />
      )}
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: safe.top + 6,
          left: 16,
          right: 16,
          ...s.row,
          justifyContent: "space-between",
        }}
      >
        <Tap
          label="Tilbake"
          on={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          style={button}
        >
          <Glass radius={23} interactive />
          <View>
            <ArrowLeft size={21} color={ink} />
          </View>
        </Tap>
        <Tap label="Flere valg" on={() => show(!menu)} style={button}>
          <Glass radius={23} interactive />
          <View>
            {menu ? (
              <ChevronDown size={22} color={ink} />
            ) : (
              <Ellipsis size={22} color={ink} />
            )}
          </View>
        </Tap>
      </View>
      {menu && (
        <View
          style={{
            position: "absolute",
            right: 16,
            top: safe.top + 62,
            padding: 10,
            borderRadius: 30,
            backgroundColor: bg,
          }}
        >
          <Glass radius={30} />
          {actions}
        </View>
      )}
    </View>
  );
}
