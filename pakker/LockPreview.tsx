import React, { useState } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  Pressable,
  useWindowDimensions,
} from "react-native";
import { BlurView, BlurTargetView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { LockKeyhole, Flashlight, Camera } from "lucide-react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { Parcel } from "./data";
export default function LockPreview({
  p,
  close,
  show,
  large,
}: {
  p: Parcel;
  close: () => void;
  show: () => void;
  large: boolean;
}) {
  const [expanded, toggle] = useState(large);
  const { height, width } = useWindowDimensions(),
    safe = useSafeAreaInsets();
  const target = React.useRef<View>(null);
  const date = new Date();
  date.setDate(date.getDate() + p.day);
  const day = date.toLocaleDateString("nb-NO", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const scale = Math.min(height / 874, width / 402, 1.2);
  return (
    <View testID="lockPreview" style={{ flex: 1, backgroundColor: "#112237" }}>
      <StatusBar style="light" />
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        <Image
          source={require("./assets/fjord.jpg")}
          style={{ width: "100%", height: "100%" }}
        />
        <LinearGradient
          colors={["#08162c88", "#11162a16", "#04182855", "#010e17aa"]}
          style={StyleSheet.absoluteFill}
        />
      </BlurTargetView>
      <Pressable
        accessibilityLabel="Tilbake til Pakker"
        accessibilityRole="button"
        onPress={close}
        style={[
          StyleSheet.absoluteFill,
          { paddingTop: Math.max(safe.top, 54) + 6, alignItems: "center" },
        ]}
      >
        <LockKeyhole size={22} color="white" />
        <Text
          style={[
            s.text,
            { fontSize: 22 * scale, fontWeight: "600", marginTop: 12 },
          ]}
        >
          {day.charAt(0).toUpperCase() + day.slice(1)}
        </Text>
        <Text
          style={{
            color: "#ffefdb",
            fontWeight: "700",
            fontSize: 107 * scale,
            lineHeight: 116 * scale,
            letterSpacing: -6 * scale,
            fontVariant: ["tabular-nums"],
          }}
        >
          14:17
        </Text>
      </Pressable>
      <View
        pointerEvents="box-none"
        style={{
          flex: 1,
          justifyContent: "flex-end",
          paddingHorizontal: 12,
          paddingBottom: Math.max(safe.bottom, 22) + 12,
        }}
      >
        <Animated.View
          entering={FadeInUp.duration(320).reduceMotion(ReduceMotion.System)}
          style={s.glass}
        >
          <BlurView
            style={[
              StyleSheet.absoluteFill,
              { borderRadius: 28, overflow: "hidden" },
            ]}
            blurTarget={target}
            intensity={65}
            tint="dark"
            blurMethod="dimezisBlurViewSdk31Plus"
          />
          <View style={{ backgroundColor: "#a6bcc634", padding: 13, gap: 12 }}>
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Åpne levert pakke"
                onPress={show}
                onLongPress={() => toggle(!expanded)}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <Image
                  source={require("./assets/icon.png")}
                  style={{ height: 40, width: 40, borderRadius: 10 }}
                />
                <View style={{ flex: 1, gap: 3 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Text style={[s.text, { fontWeight: "700" }]}>
                      Pakken er levert
                    </Text>
                    <Text style={{ color: "#ffffffcf", fontSize: 13 }}>nå</Text>
                  </View>
                  <Text style={[s.text, { lineHeight: 20 }]}>
                    {p.carrier} har lagt pakken fra {p.name} på dørmatten.
                  </Text>
                </View>
              </Pressable>
              {!expanded && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Utvid leveringsbilde"
                  onPress={() => toggle(true)}
                >
                  <Image
                    source={require("./assets/door.png")}
                    style={{ width: 56, height: 56, borderRadius: 11 }}
                  />
                </Pressable>
              )}
            </View>
            {expanded && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Skjul stort bilde"
                onPress={() => toggle(false)}
              >
                <Image
                  source={require("./assets/door.png")}
                  style={{
                    width: "100%",
                    height: Math.min(249 * scale, height * 0.28),
                    borderRadius: 17,
                  }}
                />
              </Pressable>
            )}
          </View>
        </Animated.View>
        <View
          pointerEvents="none"
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            marginTop: 36 * scale,
            paddingHorizontal: 28,
          }}
        >
          {[Flashlight, Camera].map((Icon, i) => (
            <View
              key={i}
              style={[
                s.glass,
                {
                  width: 52,
                  height: 52,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#ffffff22",
                },
              ]}
            >
              <Icon color="white" size={24} />
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  text: { fontSize: 16, color: "white", letterSpacing: -0.25 },
  glass: {
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "#ffffff38",
    overflow: "hidden",
    backgroundColor: "#23374175",
  },
});
