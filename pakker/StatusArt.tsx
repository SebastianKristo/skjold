import React from "react";
import { View, Image } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { Cloud, Check, ScanLine, Package } from "lucide-react-native";
import { kind, Parcel } from "./data";

const cells = {
  plane: 0,
  customs: 1,
  hub: 2,
  home: 3,
  shop: 4,
  label: 5,
  truck: -1,
};
export default function StatusArt({ p, size }: { p: Parcel; size: number }) {
  const type = kind(p),
    cell = cells[type],
    reduce = useReducedMotion();
  const driving = type === "truck",
    fly = type === "plane",
    arrival = type === "home" || type === "shop";
  const Mark = arrival
    ? Check
    : fly
      ? Cloud
      : type === "hub"
        ? Package
        : ScanLine;
  const motion = fly
    ? { translateX: 34, translateY: 24 }
    : driving
      ? { translateX: 42, translateY: -5 }
      : type === "customs"
        ? { translateX: 0, translateY: -13 }
        : type === "hub"
          ? { translateX: 0, translateY: 13 }
          : { translateX: 0, translateY: 8 };
  return (
    <View
      key={type}
      pointerEvents="none"
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Animated.View
        style={[
          { width: size, height: size, overflow: "hidden" },
          !reduce && {
            animationName: {
              from: {
                opacity: 0.3,
                transform: [
                  { translateX: motion.translateX },
                  { translateY: motion.translateY },
                ],
              },
              to: {
                opacity: 1,
                transform: [{ translateX: 0 }, { translateY: 0 }],
              },
            },
            animationDuration: driving || fly ? 550 : 300,
            animationTimingFunction: "ease-out",
          },
        ]}
      >
        {driving ? (
          <Image
            source={require("./assets/truck.png")}
            resizeMode="contain"
            style={{
              width: size,
              height: size,
              transform: [{ rotate: "-7deg" }],
            }}
          />
        ) : (
          <Image
            source={require("./assets/status.png")}
            resizeMode="stretch"
            style={{
              position: "absolute",
              width: size * 3,
              height: size * 2,
              left: -(cell % 3) * size,
              top: -Math.floor(cell / 3) * size,
            }}
          />
        )}
      </Animated.View>
      {!reduce && (
        <Animated.View
          style={{
            position: "absolute",
            top: arrival ? size * 0.68 : size * 0.28,
            right: arrival ? 4 : 10,
            opacity: 0,
            animationName: {
              from: {
                opacity: 0,
                transform: [
                  { translateX: fly || driving ? -20 : 0 },
                  { translateY: arrival ? 12 : 0 },
                ],
              },
              "40%": { opacity: 1 },
              to: {
                opacity: 0,
                transform: [
                  { translateX: fly || driving ? 16 : 0 },
                  { translateY: arrival ? -14 : size * 0.38 },
                ],
              },
            },
            animationDuration: 1200,
            animationTimingFunction: "ease-out",
          }}
        >
          {driving ? (
            <View
              style={{
                width: 15,
                height: 3,
                backgroundColor: "white",
                borderRadius: 5,
              }}
            />
          ) : (
            <View
              style={{
                borderRadius: 24,
                padding: 4,
                backgroundColor: arrival ? "#ceff37" : "#175ae5",
              }}
            >
              <Mark color={arrival ? "#101116" : "white"} size={size * 0.15} />
            </View>
          )}
        </Animated.View>
      )}
    </View>
  );
}
