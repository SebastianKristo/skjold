// Native welcome and sign-in for Skjold Pakker, built after the Studio
// originals Velkomst.html and Innlogging.html. The account password is never
// typed here: Skjold OS approves the device in the system browser.
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowLeft, ChevronRight, MapPin } from "lucide-react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import Mark from "./Mark";
import { feedback } from "./feedback";
import { auth, skjoldDomain, type AuthFault } from "./skjoldAuth";

const accent = "#ff5847";
const headline = "Alle pakkene på ett sted";
const about = "Følg leveringen fra første skanning til pakken er fremme.";
type Step =
  "welcome" | "start" | "server" | "cloud" | "code" | "failed" | "resume";
const invalid =
  "Bruk et domene eller en IP-adresse, eventuelt med port. Ikke ta med sti.";
// One message for each fault the sign-in layer can give.
const faults: Record<AuthFault, [string, string]> = {
  avslatt: ["Innlogging avvist", "Skjold OS avslo forespørselen."],
  utlopt: [
    "Forespørselen er utløpt",
    "Koden ble ikke godkjent i tide. Start på nytt for å få en ny kode.",
  ],
  "feil-kode": [
    "Feil kode",
    "Innloggingen ble stoppet. Be om en ny kode hvis det var deg.",
  ],
  "ingen-kontakt": [
    "Kunne ikke koble til",
    "Sjekk adressen, nettet og HTTPS-sertifikatet.",
  ],
  "ingen-tilgang": [
    "Appen har ikke tilgang",
    "Kontoen eller serveren gir ikke Skjold Pakker tilgang. Spør servereieren.",
  ],
  "for-mange-forsok": ["For mange forsøk", "Vent litt før du prøver igjen."],
  "ugyldig-adresse": ["Ugyldig adresse", invalid],
  "ugyldig-svar": [
    "Ugyldig svar fra serveren",
    "Adressen svarte ikke som Skjold OS. Sjekk domenet.",
  ],
  "lagring-feilet": [
    "Lagring feilet",
    "Enheten kunne ikke lagre dette. Du må kanskje skrive det inn på nytt neste gang.",
  ],
};
type Challenge = {
  code: string;
  deadline: number;
  answer: (open: boolean) => void;
};

function SkjoldBars({
  width,
  ink,
  gold = "#f0c46a",
}: {
  width: number;
  ink: string;
  gold?: string;
}) {
  return (
    <Svg width={width} height={width * 0.696} viewBox="0 0 169.12 117.65">
      {[58.82, 88.24, 117.65, 88.24, 58.82].map((h, i) => (
        <Rect
          key={i}
          x={i * 36.765}
          width={22.06}
          height={h}
          rx={11.03}
          fill={i === 2 ? gold : ink}
        />
      ))}
    </Svg>
  );
}

function Slide({
  cq,
  light,
  on,
}: {
  cq: number;
  light: boolean;
  on: () => void;
}) {
  const [width, measure] = useState(0);
  const height = Math.max(60, 17 * cq),
    pad = Math.max(4, 1.2 * cq);
  const travel = Math.max(0, (width - 2 * pad) * 0.28);
  const x = useSharedValue(0),
    hint = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    hint.value = withRepeat(
      withTiming(1, { duration: 2300, easing: Easing.linear }),
      -1,
    );
    return () => cancelAnimation(hint);
  }, [reduced, hint]);
  const drag = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-8, 8])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
          x.value = Math.min(travel, Math.max(0, e.translationX));
        })
        .onEnd(() => {
          const done = travel > 0 && x.value >= travel * 0.8;
          x.value = reduced
            ? 0
            : withSpring(0, { duration: 400, dampingRatio: 0.8 });
          if (done) scheduleOnRN(on);
        }),
    [travel, reduced, on, x],
  );
  const handle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
  }));
  return (
    <GestureDetector gesture={drag}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Logg inn med Skjold"
        onLayout={(e) => measure(e.nativeEvent.layout.width)}
        onPress={on}
        style={{
          height,
          padding: pad,
          borderRadius: height,
          backgroundColor: light ? "#202127" : "#ffffff32",
          flexDirection: "row",
          alignItems: "center",
        }}
      >
        <View
          style={{
            position: "absolute",
            right: 5.5 * cq,
            flexDirection: "row",
          }}
        >
          {[0, 1, 2].map((i) => (
            <Arrow
              key={i}
              index={i}
              time={hint}
              reduced={reduced}
              size={Math.max(18, 5.4 * cq)}
            />
          ))}
        </View>
        <Animated.View
          style={[
            {
              width: "72%",
              height: "100%",
              borderRadius: height,
              backgroundColor: "white",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 2 * cq,
              paddingHorizontal: 8,
            },
            handle,
          ]}
        >
          <SkjoldBars width={Math.max(24, 7.5 * cq)} ink="#111219" />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.25}
            style={{
              flexShrink: 1,
              fontFamily: "bold",
              fontSize: Math.max(15, 4.25 * cq),
              letterSpacing: -0.6,
              color: "#101014",
            }}
          >
            Logg inn med Skjold
          </Text>
        </Animated.View>
      </Pressable>
    </GestureDetector>
  );
}
function Arrow({
  index,
  time,
  reduced,
  size,
}: {
  index: number;
  time: SharedValue<number>;
  reduced: boolean;
  size: number;
}) {
  const style = useAnimatedStyle(() => {
    if (reduced) return { opacity: 1 };
    // 2.3 s loop: each arrow peaks at 16 % of its own cycle, 180 ms apart.
    const t = (time.value - (index * 0.18) / 2.3 + 1) % 1;
    const rise = t < 0.16 ? t / 0.16 : t < 0.34 ? 1 - (t - 0.16) / 0.18 : 0;
    return { opacity: 0.42 + 0.58 * rise };
  });
  return (
    <Animated.View style={[{ marginLeft: -size * 0.28 }, style]}>
      <ChevronRight color="white" size={size} strokeWidth={2.4} />
    </Animated.View>
  );
}

// Header art from Innlogging.html: a route between two points with the van.
function Cover({
  width,
  height,
  top,
}: {
  width: number;
  height: number;
  top: number;
}) {
  const reduced = useReducedMotion();
  const move = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    move.value = withRepeat(
      withTiming(1, { duration: 4000, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
    return () => cancelAnimation(move);
  }, [reduced, move]);
  const art = height - top;
  const van = Math.min(width * 0.31, art * 0.72);
  const travel = useAnimatedStyle(() => ({
    transform: [
      { translateX: reduced ? 0 : (move.value - 0.5) * width * 0.2 },
      { translateY: reduced ? 0 : 3 - move.value * 5 },
    ],
  }));
  const y = top + art * 0.56;
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width,
        height,
        overflow: "hidden",
        borderBottomLeftRadius: 32,
        borderBottomRightRadius: 32,
      }}
    >
      <LinearGradient
        colors={["#11296b", "#0e1836"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="glow" cx="40%" cy="105%" rx="76%" ry="76%">
            <Stop offset="0" stopColor={accent} stopOpacity={0.95} />
            <Stop offset="1" stopColor={accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#glow)" />
        <Ellipse
          cx={width * 0.5}
          cy={height * 0.95}
          rx={width * 0.75}
          ry={height * 0.75}
          stroke="#ffffff25"
          fill="none"
          transform={`rotate(-16 ${width / 2} ${height / 2})`}
        />
        <Path
          d={`M${width * 0.08} ${y + art * 0.16} C${width * 0.22} ${y - art * 0.34} ${width * 0.36} ${y - art * 0.02} ${width * 0.52} ${y + art * 0.04} S${width * 0.76} ${y - art * 0.06} ${width * 0.9} ${y - art * 0.14}`}
          stroke="#ffffff50"
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
        <Circle cx={width * 0.08} cy={y + art * 0.16} r={6} fill="white" />
        <Circle cx={width * 0.9} cy={y - art * 0.14} r={6} fill="#e9c46a" />
      </Svg>
      <Animated.View
        style={[
          {
            position: "absolute",
            left: (width - van) / 2,
            top: y - van * 0.52,
          },
          travel,
        ]}
      >
        <Image
          source={require("./assets/truck.png")}
          resizeMode="contain"
          style={{ width: van, height: van * 0.8 }}
        />
      </Animated.View>
    </View>
  );
}

export default function SkjoldEntry({
  local,
  demo,
  connected,
}: {
  // Continue with packages kept on this device. No account is contacted.
  local: () => void;
  // Opens the isolated demo. Given on iPhone and iPad only.
  demo?: () => void;
  // Called after Skjold OS has approved this device.
  connected?: () => void;
}) {
  // Welcome and sign-in follow the system theme, whatever the app is set to.
  const dark = useColorScheme() === "dark";
  const { width, height } = useWindowDimensions();
  const safe = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [step, go] = useState<Step>("welcome");
  const [saved, remember] = useState<string | null>(null);
  const [server, type] = useState("");
  const [fault, report] = useState("");
  const [busy, setBusy] = useState(false);
  const [challenge, ask] = useState<Challenge | null>(null);
  const [opened, open] = useState(false);
  const [left, count] = useState(0);
  const [failure, fail] = useState<AuthFault>("ingen-kontakt");
  const working = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      auth.cancel();
    };
  }, []);
  const jumped = useRef(false);
  useEffect(() => {
    const sync = () => {
      const host = auth.domain;
      if (!host) return;
      remember(auth.remembered);
      type((old) => old || host);
      // A stored domain and account go straight to «Velkommen tilbake».
      if (auth.remembered && !jumped.current) {
        jumped.current = true;
        go((old) => (old === "welcome" ? "resume" : old));
      }
    };
    sync();
    return auth.subscribe(sync);
  }, []);
  useEffect(() => {
    if (step !== "code" || !challenge) return;
    const tick = () =>
      count(Math.max(0, Math.ceil((challenge.deadline - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [step, challenge]);

  const arrive = useSharedValue(1);
  useEffect(() => {
    if (reduced) {
      arrive.value = 1;
      return;
    }
    arrive.value = 0;
    arrive.value = withTiming(1, {
      duration: 220,
      easing: Easing.out(Easing.ease),
    });
  }, [step, reduced, arrive]);
  const arriving = useAnimatedStyle(() => ({
    opacity: arrive.value,
    transform: [{ translateY: 6 * (1 - arrive.value) }],
  }));

  function cancel(next: Step) {
    auth.cancel();
    challenge?.answer(false);
    ask(null);
    open(false);
    setBusy(false);
    go(next);
  }
  async function connect() {
    if (working.current) return;
    if (!auth.domain) return go("server");
    report("");
    working.current = true;
    setBusy(true);
    const result = await auth.signIn(
      (code, deadline) =>
        new Promise<boolean>((answer) => {
          if (!alive.current) return answer(false);
          ask({ code, deadline, answer });
          open(false);
          go("code");
        }),
    );
    working.current = false;
    if (!alive.current) return;
    setBusy(false);
    if (result.ok) {
      feedback("success");
      connected?.();
    } else if (result.fault) {
      feedback("error");
      ask(null);
      fail(result.fault);
      go("failed");
    }
  }
  const next = async () => {
    const fault = await auth.setDomain(server);
    if (fault === "ugyldig-adresse") return report(invalid);
    report(fault ? faults[fault][1] : "");
    go("cloud");
  };
  const signIn = () => {
    feedback("tap");
    go(!auth.domain ? "server" : auth.remembered ? "resume" : "cloud");
  };

  const wide = width >= 680;
  const w = wide ? Math.min(width * 0.46, 520) : Math.min(width, 480);
  const cq = Math.min(w, 480) / 100;
  const ink = dark ? "#fafafa" : "#17171d",
    muted = dark ? "#bcbcc6" : "#615d66";
  const page = dark
    ? (["#17171b", "#17171b", "#2e1d1f"] as const)
    : (["#fffcf8", "#fff8f3", "#ffdbd5"] as const);

  if (step === "welcome" && !wide) {
    const light = !dark;
    const size = 14 * cq;
    const word = {
      fontFamily: "extra",
      fontSize: size,
      lineHeight: size * 1.07,
      letterSpacing: -size * 0.068,
      color: "white",
    } as const;
    const brand = (
      <View
        style={[
          {
            flexDirection: "row",
            alignItems: "center",
            gap: 2 * cq,
            alignSelf: "flex-start",
          },
          light && {
            backgroundColor: "#111321eb",
            borderRadius: 40,
            paddingVertical: 1.6 * cq,
            paddingLeft: 2 * cq,
            paddingRight: 3.5 * cq,
          },
        ]}
      >
        <Mark size={(light ? 7 : 9) * cq} />
        <Text
          maxFontSizeMultiplier={1.3}
          style={{
            fontFamily: "extra",
            fontSize: (light ? 4.5 : 5.6) * cq,
            letterSpacing: -0.9,
            color: "white",
          }}
        >
          Pakker
        </Text>
      </View>
    );
    const tryDemo = demo && (
      <Pressable
        accessibilityRole="button"
        onPress={demo}
        style={{
          minHeight: 44,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Text
          maxFontSizeMultiplier={1.4}
          style={{
            fontFamily: "medium",
            fontSize: 13,
            color: light ? "#535362" : "#ffffffb8",
          }}
        >
          Prøv demo
        </Text>
      </Pressable>
    );
    const other = (
      <Pressable
        accessibilityRole="button"
        onPress={() => go("start")}
        style={{
          minHeight: 44,
          justifyContent: "center",
          alignItems: "center",
          padding: 2.5 * cq,
        }}
      >
        <Text
          maxFontSizeMultiplier={1.4}
          style={[
            {
              fontFamily: "bold",
              fontSize: Math.max(14, 3.7 * cq),
              color: light ? "#141419" : "white",
            },
            !light && {
              textShadowColor: "#000",
              textShadowRadius: 5,
              textShadowOffset: { width: 0, height: 1 },
            },
          ]}
        >
          Andre måter å komme i gang på
        </Text>
      </Pressable>
    );
    const artHeight = Math.max(
      150,
      Math.min(110 * cq + safe.top * 0.5, height * 0.54, height - 300),
    );
    return (
      <View
        testID="welcome"
        style={{ flex: 1, backgroundColor: light ? "#fffcf8" : "#010511" }}
      >
        {!light && (
          <>
            <Image
              source={require("./assets/dusk.png")}
              resizeMode="cover"
              style={[
                StyleSheet.absoluteFill,
                { width: "100%", height: "100%" },
              ]}
            />
            <LinearGradient
              colors={["#01051100", "#01051100", "#010511"]}
              locations={[0, 0.65, 1]}
              style={StyleSheet.absoluteFill}
            />
          </>
        )}
        <ScrollView
          bounces={false}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{ minHeight: height, alignItems: "center" }}
        >
          {light && (
            <View
              style={{
                width: "100%",
                height: artHeight,
                overflow: "hidden",
                backgroundColor: "#0e2349",
                borderBottomLeftRadius: 9 * cq,
                borderBottomRightRadius: 9 * cq,
              }}
            >
              <Image
                source={require("./assets/dusk.png")}
                resizeMode="cover"
                style={{ width: "100%", height: "100%" }}
              />
              <LinearGradient
                colors={["#00000022", "#00000000"]}
                style={StyleSheet.absoluteFill}
              />
              <View
                style={{
                  position: "absolute",
                  top: Math.max(5 * cq, safe.top + 6),
                  left: Math.max(6 * cq, safe.left + 12),
                }}
              >
                {brand}
              </View>
            </View>
          )}
          <View
            style={{
              width: w,
              flexGrow: 1,
              paddingLeft: Math.max(6 * cq, safe.left + 12),
              paddingRight: Math.max(6 * cq, safe.right + 12),
              paddingTop: light ? 7 * cq : Math.max(8 * cq, safe.top + 10),
              paddingBottom: light
                ? Math.max(5 * cq, safe.bottom + 4)
                : Math.max(12 * cq, safe.bottom + 16),
            }}
          >
            {light ? (
              <View accessibilityRole="header">
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={{
                    fontFamily: "extra",
                    fontSize: 8.5 * cq,
                    lineHeight: 8.5 * cq * 1.06,
                    letterSpacing: -8.5 * cq * 0.05,
                    color: "#141419",
                    maxWidth: 76 * cq,
                  }}
                >
                  {headline}
                </Text>
                <Text
                  maxFontSizeMultiplier={1.5}
                  style={{
                    fontFamily: "medium",
                    fontSize: Math.max(15, 3.7 * cq),
                    lineHeight: Math.max(15, 3.7 * cq) * 1.45,
                    color: "#535362",
                    marginTop: 3 * cq,
                  }}
                >
                  {about}
                </Text>
              </View>
            ) : (
              <>
                {brand}
                <View
                  accessible
                  accessibilityRole="header"
                  accessibilityLabel={headline}
                  style={{ marginTop: 7 * cq, gap: 1 }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 3 * cq,
                    }}
                  >
                    <Text maxFontSizeMultiplier={1} style={word}>
                      Alle
                    </Text>
                    <View
                      style={{
                        width: 31 * cq,
                        height: 13 * cq,
                        borderRadius: 18 * cq,
                        backgroundColor: "#a4d4ff",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      <Image
                        source={require("./assets/truck.png")}
                        resizeMode="contain"
                        style={{ width: 23 * cq, height: 14 * cq }}
                      />
                    </View>
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 3 * cq,
                    }}
                  >
                    <View
                      style={{
                        width: 13 * cq,
                        height: 13 * cq,
                        borderRadius: 18 * cq,
                        backgroundColor: "#ceff38",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <MapPin color="#11131a" size={8 * cq} strokeWidth={2.4} />
                    </View>
                    <Text maxFontSizeMultiplier={1} style={word}>
                      pakkene
                    </Text>
                  </View>
                  <Text maxFontSizeMultiplier={1} style={word}>
                    på ett sted
                  </Text>
                </View>
              </>
            )}
            <View style={{ flexGrow: 1, minHeight: 10 * cq }} />
            {!light && other}
            <View
              style={{
                marginTop: light ? 0 : 2 * cq,
                marginBottom: light ? 4 * cq : 0,
              }}
            >
              <Slide cq={cq} light={light} on={signIn} />
            </View>
            {light && other}
            {tryDemo}
          </View>
        </ScrollView>
      </View>
    );
  }

  const primary = (label: string, on: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={on}
      style={({ pressed }) => ({
        minHeight: 54,
        borderRadius: 28,
        paddingHorizontal: 18,
        paddingVertical: 12,
        flexDirection: "row",
        gap: 12,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: dark ? "#fafafa" : "#202127",
        opacity: disabled ? 0.6 : pressed ? 0.85 : 1,
      })}
    >
      {label === "Logg inn med Skjold" && (
        <SkjoldBars width={26} ink={dark ? "#18181d" : "white"} />
      )}
      <Text
        maxFontSizeMultiplier={1.5}
        style={{
          fontFamily: "bold",
          fontSize: 16,
          color: dark ? "#17171b" : "white",
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  const link = (label: string, on: () => void) => (
    <Pressable
      accessibilityRole="button"
      onPress={on}
      style={{
        minHeight: 44,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 8,
      }}
    >
      <Text
        maxFontSizeMultiplier={1.5}
        style={{
          fontFamily: "bold",
          fontSize: 14,
          color: ink,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
  const choice = (label: string, note: string, on: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={on}
      style={({ pressed }) => ({
        minHeight: 56,
        borderRadius: 28,
        paddingVertical: 12,
        paddingHorizontal: 19,
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        borderWidth: 1,
        borderColor: dark ? "#ffffff14" : "#22222211",
        backgroundColor: dark ? "#29292f" : "#ffffff90",
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <View style={{ flex: 1 }}>
        <Text
          maxFontSizeMultiplier={1.5}
          style={{ fontFamily: "bold", fontSize: 15, color: ink }}
        >
          {label}
        </Text>
        {!!note && (
          <Text
            maxFontSizeMultiplier={1.5}
            style={{
              fontFamily: "medium",
              fontSize: 12.5,
              color: muted,
              marginTop: 2,
            }}
          >
            {note}
          </Text>
        )}
      </View>
      <ChevronRight color={ink} size={20} />
    </Pressable>
  );
  const back = (on: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Tilbake"
      onPress={on}
      style={{
        alignSelf: "flex-start",
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        paddingLeft: 12,
        paddingRight: 16,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: dark ? "#ffffff18" : "#16162215",
        backgroundColor: dark ? "#ffffff10" : "#fff0eed4",
        marginBottom: 14,
      }}
    >
      <ArrowLeft color={ink} size={19} />
      <Text
        maxFontSizeMultiplier={1.4}
        style={{ fontFamily: "bold", fontSize: 14, color: ink }}
      >
        Tilbake
      </Text>
    </Pressable>
  );
  const title = (text: string, note: string) => (
    <>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={1.4}
        style={{
          fontFamily: "extra",
          fontSize: Math.min(35, Math.max(27, 7.6 * cq)),
          lineHeight: Math.min(35, Math.max(27, 7.6 * cq)) * 1.12,
          letterSpacing: -1.4,
          color: ink,
        }}
      >
        {text}
      </Text>
      <Text
        style={{
          fontFamily: "medium",
          fontSize: 15,
          lineHeight: 22,
          color: muted,
          marginTop: 9,
          marginBottom: 18,
        }}
      >
        {note}
      </Text>
    </>
  );
  const address = (
    <View style={{ gap: 7 }}>
      <Text style={{ fontFamily: "bold", fontSize: 13, color: ink }}>
        Skjold-domene
      </Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 3,
          minHeight: 54,
          borderRadius: 17,
          borderWidth: 1,
          borderColor: fault ? "#c2374a" : "#88888844",
          backgroundColor: dark ? "#29292f" : "#ffffffdc",
          paddingHorizontal: 14,
        }}
      >
        <Text
          style={{
            fontFamily: "semi",
            fontSize: 16,
            color: ink,
            opacity: 0.65,
          }}
        >
          https://
        </Text>
        <TextInput
          accessibilityLabel="Skjold OS-adresse"
          value={server}
          onChangeText={(value) => {
            type(value);
            if (fault) report("");
          }}
          editable={!busy}
          placeholder="sky.eksempel.no"
          placeholderTextColor={dark ? "#ffffff66" : "#17171b66"}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          keyboardType="url"
          returnKeyType="go"
          maxLength={160}
          onSubmitEditing={() => void next()}
          style={{
            flex: 1,
            minWidth: 0,
            paddingVertical: 14,
            fontFamily: "semi",
            fontSize: 16,
            color: ink,
          }}
        />
      </View>
      {!!fault && (
        <Text
          accessibilityRole="alert"
          style={{
            fontFamily: "bold",
            fontSize: 14,
            color: dark ? "#ffafa6" : "#9b2435",
          }}
        >
          {fault}
        </Text>
      )}
    </View>
  );
  const minutes =
    Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
  let body: React.ReactNode;
  if (step === "welcome")
    body = (
      <>
        {title("Velkommen til\nSkjold Pakker", about)}
        <View style={{ gap: 6 }}>
          {primary("Logg inn med Skjold", signIn)}
          {link("Andre måter å komme i gang på", () => go("start"))}
          {demo && link("Prøv demo", demo)}
        </View>
      </>
    );
  else if (step === "start")
    body = (
      <>
        {back(() => go("welcome"))}
        {title(
          "Velg innlogging",
          "Velg hvordan du vil koble til Skjold Pakker.",
        )}
        <View style={{ gap: 12 }}>
          {choice("Logg inn med Skjold", "", signIn)}
          {choice("Finn eller bytt server", "", () => go("server"))}
          {choice("Fortsett lokalt", "", local)}
        </View>
      </>
    );
  else if (step === "server")
    body = (
      <>
        {back(() => cancel(saved ? "resume" : "welcome"))}
        {title(
          "Finn din Skjold Cloud",
          "Skriv inn adressen du fikk av servereieren.",
        )}
        <View style={{ gap: 13 }}>
          {address}
          {primary("Fortsett", () => void next())}
        </View>
      </>
    );
  else if (step === "cloud")
    body = (
      <>
        {back(() => cancel("server"))}
        {title(
          "Logg inn med Skjold",
          "Fortsett til Skjold Pakker på " + skjoldDomain(server) + ".",
        )}
        <View style={{ gap: 13 }}>
          <Text
            style={{
              fontFamily: "medium",
              fontSize: 13,
              lineHeight: 19,
              color: muted,
            }}
          >
            Du godkjenner Pakker i nettleseren med en kode. Passordet skrives
            aldri inn i appen.
          </Text>
          {!!fault && (
            <Text
              accessibilityRole="alert"
              style={{
                fontFamily: "bold",
                fontSize: 14,
                color: dark ? "#ffafa6" : "#9b2435",
              }}
            >
              {fault}
            </Text>
          )}
          {primary(
            busy ? "Kobler til …" : "Fortsett",
            () => void connect(),
            busy,
          )}
        </View>
      </>
    );
  else if (step === "code")
    body = (
      <>
        {back(() => cancel("server"))}
        {title(
          "Godkjenn i Skjold OS",
          "Logg inn på " +
            (skjoldDomain(server) ?? "serveren") +
            " i nettleseren og skriv inn koden. Kom deretter tilbake til appen.",
        )}
        <View style={{ gap: 13 }}>
          <View
            accessible
            accessibilityLabel={
              "Koden din er " + (challenge?.code ?? "").split("").join(" ")
            }
            style={{
              minHeight: 122,
              borderRadius: 24,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "#ff584733",
              padding: 12,
            }}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.2}
              style={{
                fontFamily: "extra",
                fontSize: 52,
                letterSpacing: 5,
                color: ink,
                fontVariant: ["tabular-nums"],
              }}
            >
              {challenge?.code}
            </Text>
          </View>
          <Text
            style={{
              fontFamily: "medium",
              fontSize: 13,
              color: muted,
              textAlign: "center",
            }}
          >
            {left > 0 ? "Koden utløper om " + minutes : "Koden er utløpt"}
          </Text>
          {primary(
            opened ? "Venter på godkjenning …" : "Åpne Skjold OS",
            () => {
              open(true);
              challenge?.answer(true);
            },
            opened,
          )}
          {link("Avbryt", () => cancel("server"))}
        </View>
      </>
    );
  else if (step === "resume")
    body = (
      <>
        {back(() => go("welcome"))}
        {title(
          "Velkommen tilbake",
          "Skjold Pakker kan bruke kontoen fra " + saved + ".",
        )}
        <View style={{ gap: 6 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              minHeight: 52,
              marginBottom: 8,
            }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "#ffbfb8",
              }}
            >
              <Mark size={24} dark={false} />
            </View>
            <Text
              style={{ flex: 1, fontFamily: "semi", fontSize: 14, color: ink }}
            >
              {saved}
            </Text>
          </View>
          {primary(
            busy ? "Kobler til …" : "Fortsett med " + saved,
            () => void connect(),
            busy,
          )}
          {!!fault && (
            <Text
              accessibilityRole="alert"
              style={{
                fontFamily: "bold",
                fontSize: 14,
                color: dark ? "#ffafa6" : "#9b2435",
              }}
            >
              {fault}
            </Text>
          )}
          {link("Bytt domene", () => cancel("server"))}
        </View>
      </>
    );
  else
    body = (
      <>
        {back(() => go("server"))}
        {title(faults[failure][0], faults[failure][1])}
        <View style={{ gap: 6 }}>
          {primary("Prøv igjen", () => go("server"))}
        </View>
      </>
    );

  const coverHeight = Math.min(215, Math.max(115, height * 0.23)) + safe.top;
  const pill = { backgroundColor: "#090916a8", borderRadius: 40 } as const;
  const identity = (onArt: boolean) => (
    <View
      style={[
        { flexDirection: "row", alignItems: "center", gap: 9 },
        onArt && {
          ...pill,
          paddingVertical: 6,
          paddingLeft: 9,
          paddingRight: 14,
        },
      ]}
    >
      <Mark size={onArt ? 28 : 34} dark={onArt || dark} />
      <Text
        maxFontSizeMultiplier={1.3}
        style={{
          fontFamily: "extra",
          fontSize: onArt ? 17 : 21,
          letterSpacing: -0.8,
          color: onArt ? "white" : ink,
        }}
      >
        Pakker
      </Text>
    </View>
  );
  const form = <Animated.View style={arriving}>{body}</Animated.View>;
  return (
    <View testID="welcome" style={{ flex: 1, backgroundColor: page[0] }}>
      <LinearGradient
        colors={page}
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {wide ? (
          <View style={{ flex: 1, flexDirection: "row" }}>
            <ScrollView
              style={{ flex: 1 }}
              keyboardShouldPersistTaps="handled"
              contentInsetAdjustmentBehavior="never"
              contentContainerStyle={{
                flexGrow: 1,
                paddingTop: safe.top + 24,
                paddingBottom: safe.bottom + 24,
                paddingLeft: Math.max(safe.left, 0) + w * 0.07,
                paddingRight: w * 0.07,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                {identity(false)}
              </View>
              <View
                style={{
                  flexGrow: 1,
                  justifyContent: "center",
                  paddingVertical: 28,
                }}
              >
                <View
                  style={{ width: "100%", maxWidth: 450, alignSelf: "center" }}
                >
                  {form}
                </View>
              </View>
            </ScrollView>
            <View
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              style={{
                width: "54%",
                paddingTop: safe.top + 14,
                paddingBottom: safe.bottom + 14,
                paddingRight: safe.right + 14,
              }}
            >
              <View
                style={{
                  flex: 1,
                  borderRadius: 26,
                  overflow: "hidden",
                  backgroundColor: "#0e2349",
                }}
              >
                <Image
                  source={require("./assets/dusk.png")}
                  resizeMode="cover"
                  style={{ width: "100%", height: "100%" }}
                />
                <LinearGradient
                  colors={["#01051100", "#010511aa"]}
                  locations={[0.6, 1]}
                  style={StyleSheet.absoluteFill}
                />
              </View>
            </View>
          </View>
        ) : (
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={{
              flexGrow: 1,
              alignItems: "center",
              paddingBottom: Math.max(24, safe.bottom + 12),
            }}
          >
            <View style={{ width: "100%" }}>
              <Cover width={width} height={coverHeight} top={safe.top} />
              <View
                style={{
                  position: "absolute",
                  top: Math.max(15, safe.top + 6),
                  left: Math.max(width * 0.05, safe.left + 12),
                  right: Math.max(width * 0.05, safe.right + 12),
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                {identity(true)}
              </View>
            </View>
            <View
              style={{
                width: w,
                paddingLeft: Math.max(w * 0.06, safe.left + 12),
                paddingRight: Math.max(w * 0.06, safe.right + 12),
                paddingTop: 18,
              }}
            >
              {form}
            </View>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
