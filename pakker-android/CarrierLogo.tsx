import React from "react";
import { View, Image, Text } from "react-native";
import { SvgXml } from "react-native-svg";
import { icons, porter } from "./carrierIcons";
export function CarrierLogo({
  name,
  size = 50,
}: {
  name: string;
  size?: number;
}) {
  const key = /^DHL\b/.test(name)
    ? "DHL Express"
    : /^PostNord\b/.test(name)
      ? "PostNord"
      : /^(DPD|InPost)\b/.test(name)
        ? name.split(" ")[0]
        : name;
  const src = Object.hasOwn(icons, key) ? icons[key] : null;
  const full = ["PostNord", "DHL Express", "Posten"].includes(key);
  const n = size * (full ? 1 : 0.74);
  return (
    <View
      accessible
      accessibilityLabel={name + " logo"}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        backgroundColor:
          key === "DHL Express"
            ? "#ffcc00"
            : key === "Porterbuddy"
              ? "#eee7ff"
              : "white",
      }}
    >
      {key === "Porterbuddy" ? (
        <SvgXml xml={porter} width={size * 0.95} height={size * 0.4} />
      ) : src ? (
        <Image
          source={src}
          style={{ width: n, height: n }}
          resizeMode="contain"
        />
      ) : (
        <Text
          style={{
            fontFamily: "extra",
            fontSize: size * 0.32,
            color: "#193973",
          }}
        >
          {key.slice(0, 2).toUpperCase()}
        </Text>
      )}
    </View>
  );
}
