import { Connect } from "./Lab";
import Start from "./Start";
import React, { useState } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  useWindowDimensions,
  ScrollView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { KeyRound, QrCode, LockKeyhole, Menu } from "lucide-react-native";
import Svg, { Rect } from "react-native-svg";
import Mark from "./Mark";
import { T, Tap } from "./ui";

const methods = [
  ["Passkey", KeyRound],
  ["QR-kode", QrCode],
  ["Passord", LockKeyhole],
] as const;
const glass = {
  backgroundColor: "#ffffff10",
  borderWidth: 1,
  borderColor: "#ffffff44",
  alignItems: "center",
  justifyContent: "center",
} as const;
const row = { flexDirection: "row", alignItems: "center", gap: 10 } as const;
const gold = "#f5c970";
function Skjold() {
  return (
    <Svg width={24} height={18} viewBox="0 0 169.12 117.65">
      {[58.82, 88.24, 117.65, 88.24, 58.82].map((h, i) => (
        <Rect
          key={i}
          x={i * 36.765}
          y={0}
          width={22.06}
          height={h}
          rx={11}
          fill="#130f09"
        />
      ))}
    </Svg>
  );
}
// Positions are in the original 898 × 1751 photograph, before cover cropping.
function Road() {
  const [frame, measure] = useState({ width: 0, height: 0 });
  const scale = Math.max(frame.width / 898, frame.height / 1751);
  const left = (frame.width - 898 * scale) / 2,
    top = (frame.height - 1751 * scale) / 2;
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}
      onLayout={(e) => measure(e.nativeEvent.layout)}
    >
      <Image
        source={require("./assets/road.png")}
        resizeMode="cover"
        style={{ width: "100%", height: "100%" }}
      />
      {scale > 0 && (
        <>
          <View
            style={{
              position: "absolute",
              left: left + 327 * scale,
              top: top + 664 * scale,
              opacity: 0.91,
              transform: [{ rotate: "1deg" }],
            }}
          >
            <Mark size={36 * scale} color="white" />
          </View>
          <View
            style={{
              position: "absolute",
              left: left + 517 * scale,
              top: top + 584 * scale,
              opacity: 0.88,
              transform: [{ scaleX: 0.63 }, { skewY: "-8deg" }],
            }}
          >
            <Mark size={31 * scale} color="white" />
          </View>
        </>
      )}
    </View>
  );
}
export default function Welcome({ finish }: { finish: () => void }) {
  const connect = React.useContext(Connect);
  const { width, height } = useWindowDimensions(),
    safe = useSafeAreaInsets();
  const [panel, set] = useState("");
  if (panel === "start") return <Start finish={finish} />;
  const wide = width >= 720;
  const w = wide ? Math.min(width * 0.5, 490) : Math.min(width, 480),
    size = Math.min(44, w * 0.103);
  const reset = panel === "Glemt passordet?",
    menu = panel === "Meny";
  const action = panel
    ? reset
      ? "Tilbake til innlogging"
      : menu
        ? "Utforsk demoen"
        : "Fortsett med demo"
    : "Logg inn med Skjold";
  return (
    <ScrollView
      testID="welcome"
      style={{ flex: 1, backgroundColor: "#021316" }}
      contentContainerStyle={{ alignItems: "center", minHeight: height }}
      bounces={false}
    >
      <View style={[StyleSheet.absoluteFill, wide && { right: w }]}>
        <Road />
      </View>
      <LinearGradient
        colors={["#02131650", "#02131608", "#021316c9", "#021316"]}
        locations={[0, 0.39, 0.56, 0.84]}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={{
          width: w,
          alignSelf: wide ? "flex-end" : "center",
          flexGrow: 1,
          paddingHorizontal: w * 0.059,
          paddingTop: Math.max(24, safe.top + 6),
          paddingBottom: Math.max(22, safe.bottom),
        }}
      >
        <View style={{ ...row, justifyContent: "space-between" }}>
          <View style={row}>
            <Mark size={30} />
            <T color="white" font="extra" size={23}>
              Pakker
            </T>
          </View>
          <Tap
            label="Meny"
            on={() => set(menu ? "" : "Meny")}
            style={{ ...glass, width: 44, height: 44, borderRadius: 22 }}
          >
            <Menu size={21} color="white" />
          </Tap>
        </View>
        <View style={{ flexGrow: 1, minHeight: wide ? 24 : 200 }} />
        <View
          style={{
            minHeight: Math.min(425, w * 1.07),
            justifyContent: "flex-end",
            gap: 18,
          }}
        >
          <Text
            style={{
              fontFamily: "extra",
              fontSize: size,
              lineHeight: size * 1.09,
              color: "white",
              letterSpacing: -size * 0.047,
            }}
          >
            {panel || "Velkommen til\nSkjold Pakker"}
          </Text>
          <T color="#edf3f3" size={16}>
            {!panel
              ? connect
                ? "Følg sendingene dine med Skjold Lab."
                : "Prøv Pakker med en lokal demokonto."
              : reset
                ? "Du kan tilbakestille passordet via Skjold-kontoen din. Denne demoen sender ingen e-post."
                : menu
                  ? "Prøv Pakker med eksempelsendinger uten å logge inn."
                  : "Dette er en demo. Du kan fortsette med en eksempelkonto uten å logge inn."}
          </T>
          <Tap
            label={action}
            on={() =>
              !panel
                ? connect
                  ? connect()
                  : set("Skjold-konto")
                : reset
                  ? set("")
                  : menu
                    ? finish()
                    : set("start")
            }
          >
            <LinearGradient
              colors={[gold, "#dfa843"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{
                ...row,
                justifyContent: "center",
                height: 54,
                borderRadius: 30,
                marginTop: 8,
              }}
            >
              {!panel && <Skjold />}
              <T size={17} font="extra" color="#161009">
                {action}
              </T>
            </LinearGradient>
          </Tap>
          {!panel && (
            <>
              <View style={row}>
                <View style={styles.rule} />
                <T size={13} color="#d0dada">
                  eller logg inn med
                </T>
                <View style={styles.rule} />
              </View>
              <View style={row}>
                {methods.map(([name, Icon]) => (
                  <Tap
                    key={name}
                    flex
                    label={name}
                    on={() => set(name)}
                    style={{ ...glass, gap: 9, height: 82, borderRadius: 18 }}
                  >
                    <Icon color="white" size={23} />
                    <T size={14} color="white">
                      {name}
                    </T>
                  </Tap>
                ))}
              </View>
            </>
          )}
          {!reset && (
            <Tap
              on={() => set(panel ? "" : "Glemt passordet?")}
              style={{
                alignItems: "center",
                justifyContent: "center",
                height: 44,
              }}
            >
              <T size={15} color={gold}>
                {panel ? "Tilbake" : "Glemt passordet?"}
              </T>
            </Tap>
          )}
        </View>
      </View>
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  rule: { height: 1, flex: 1, backgroundColor: "#ffffff24" },
});
