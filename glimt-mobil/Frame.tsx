import { framed } from "./layout";
import React from "react";
import { View, Text, useWindowDimensions, Platform } from "react-native";
import { Wifi, Signal, BatteryFull } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
export default function Frame({
  children,
  dark,
}: {
  dark: boolean;
  children: React.ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  if (!framed) return <>{children}</>;
  const ink = dark ? "white" : "#17171b";
  const frame = width > 500;
  const scale = Math.min(1, (height - 38) / 898, (width - 30) / 420);
  return (
    <LinearGradient
      colors={["#100e1c", "#38234c", "#994b56"]}
      start={{ x: 0.25, y: 0 }}
      end={{ x: 0.78, y: 1 }}
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <View
        style={
          frame
            ? {
                width: 418,
                height: 886,
                borderRadius: 65,
                padding: 8,
                backgroundColor: "#111",
                borderWidth: 2,
                borderColor: "#8c8584",
                transform: [{ scale }],
                boxShadow: "0 26px 65px #11091280",
              }
            : { width: "100%", height: "100%" }
        }
      >
        <View
          style={{
            flex: 1,
            borderRadius: frame ? 55 : 0,
            overflow: "hidden",
            backgroundColor: dark ? "#090910" : "#fcfaf9",
          }}
        >
          <View
            style={{
              height: 55,
              alignItems: "center",
              flexDirection: "row",
              justifyContent: "space-between",
              paddingHorizontal: 31,
            }}
          >
            <Text style={{ color: ink, fontSize: 16, fontWeight: "700" }}>
              9:41
            </Text>
            <View
              style={{
                position: "absolute",
                left: "50%",
                marginLeft: -60,
                top: 11,
                width: 120,
                height: 34,
                borderRadius: 25,
                backgroundColor: "#080808",
              }}
            />
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Signal color={ink} size={16} />
              <Wifi color={ink} size={16} />
              <BatteryFull color={ink} size={21} />
            </View>
          </View>
          {children}
          <View
            style={{
              width: 129,
              height: 5,
              borderRadius: 4,
              backgroundColor: ink,
              marginVertical: 9,
              alignSelf: "center",
            }}
          />
        </View>
      </View>
    </LinearGradient>
  );
}
