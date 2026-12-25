import React, { useEffect, useState } from "react";
import { View, Text, Pressable } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
  withRepeat,
  cancelAnimation,
  Easing,
  FadeIn,
  FadeInDown,
} from "react-native-reanimated";
import {
  Check,
  ChevronDown,
  ChevronRight,
  LockKeyhole,
} from "lucide-react-native";
import Svg, { Path } from "react-native-svg";
import { result, type Turn } from "./conversations";

export const stageDuration = 1150;
export function steps(t: Turn) {
  if(t.reply!==undefined)return [t.stageText||"Kobler til"];
  const { idx, code, graph } = result(t);
  if (t.blocked) return ["Sjekker valgte kilder", t.blocked + " er slått av"];
  if (code)
    return [
      "Ser på kodeeksempelet",
      "Finner språk · " + code[1],
      "Forklarer koden",
    ];
  if (graph) return ["Ser på pakkene", "Summerer per måned", "Tegner grafen"];
  const tasks = [
    ["Sjekker kalenderen", "Henter dagens avtaler", "Lager dagsoversikt"],
    ["Sjekker pakkestatus", "Samler leveringer", "Lager pakkeoversikt"],
    ["Sjekker været i Oslo", "Henter timevarselet", "Lager værkort"],
    ["Søker i Drive", "Sorterer etter endringsdato", "Viser de siste filene"],
    ["Sjekker Finans", "Summerer matkjøp", "Lager forbruksoversikt"],
  ];
  return (
    tasks[idx] ??
    (t.file
      ? ["Viser vedleggsnavn", "Gjør svaret klart"]
      : ["Tenker", "Formulerer et svar"])
  );
}
function Spark({
  still,
  dark,
  running,
}: {
  still: boolean;
  dark: boolean;
  running: boolean;
}) {
  const phase = useSharedValue(0);
  useEffect(() => {
    if (!still && running)
      phase.value = withRepeat(
        withTiming(1, { duration: 1250, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    else phase.value = 0;
    return () => cancelAnimation(phase);
  }, [still, running, phase]);
  const motion = useAnimatedStyle(() => ({
    opacity: 0.75 + 0.25 * phase.value,
    transform: [
      { rotate: phase.value * 90 + "deg" },
      { scale: 0.82 + 0.18 * phase.value },
    ],
  }));
  return (
    <Animated.View style={motion}>
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Path
          fill={
            running
              ? dark
                ? "#e2bbff"
                : "#8551b6"
              : dark
                ? "#aeacba"
                : "#706e7b"
          }
          d="M12 0 C13.6 9 15 10.4 24 12 C15 13.6 13.6 15 12 24 C10.4 15 9 13.6 0 12 C9 10.4 10.4 9 12 0Z"
        />
      </Svg>
    </Animated.View>
  );
}
function Time({ start, muted }: { start: number; muted: string }) {
  const [seconds, set] = useState(0);
  useEffect(() => {
    const tick = () => set(Math.floor((Date.now() - start) / 1000));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [start]);
  return seconds > 0 ? (
    <Text style={{ fontSize: 13, color: muted, fontVariant: ["tabular-nums"] }}>
      {seconds} s
    </Text>
  ) : null;
}
export function Activity({
  turn,
  stage,
  dark,
  still,
  details,
  started,
  seconds,
}: {
  turn: Turn;
  stage: number | null;
  dark: boolean;
  still: boolean;
  details: boolean;
  started: number;
  seconds?: number;
}) {
  const reduced = useReducedMotion() || still;
  const [expanded, setExpanded] = useState<boolean | undefined>();
  const running = stage !== null,
    open = expanded ?? (running && details),
    list = steps(turn);
  const ink = dark ? "#f4f2fa" : "#201b28",
    muted = dark ? "#aca9b6" : "#686675",
    accent = dark ? "#ccacf6" : "#7544a8";
  const label = running
    ? list[stage]
    : turn.blocked
      ? "Tilgang mangler"
      : seconds === undefined
        ? turn.generation
          ? turn.model
          : "Vis aktivitet"
        : seconds === 0
          ? "Svar klart"
          : "Jobbet i " + seconds + " s";
  return (
    <View style={{ gap: 3 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Aktivitet"
        accessibilityState={{ expanded: open }}
        onPress={() => setExpanded(!open)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 44,
        }}
      >
        <Spark still={reduced} running={running} dark={dark} />
        <Animated.Text
          accessibilityLiveRegion="polite"
          key={label}
          entering={reduced ? undefined : FadeIn.duration(200)}
          style={{
            fontSize: 15,
            color: running ? ink : muted,
            flexShrink: 1,
            fontWeight: "500",
          }}
        >
          {label}
        </Animated.Text>
        {running && <Time start={started} muted={muted} />}
        {open ? (
          <ChevronDown color={muted} size={15} />
        ) : (
          <ChevronRight color={muted} size={15} />
        )}
      </Pressable>
      {open && (
        <Animated.View
          entering={reduced ? undefined : FadeIn.duration(160)}
          style={{
            paddingLeft: 15,
            marginLeft: 10,
            borderLeftWidth: 1,
            borderColor: "#988aa949",
            gap: 10,
            paddingVertical: 4,
          }}
        >
          <Text style={{ color: muted, fontSize: 12 }}>
            {turn.model === "Auto" ? "Glimt" : turn.model}{turn.reply===undefined?" · Demo":""}
          </Text>
          {list.map((text, i) => {
            if (running && i > stage) return null;
            const active = stage === i,
              locked = turn.blocked && i === list.length - 1 && !running;
            return (
              <Animated.View
                key={i}
                entering={reduced ? undefined : FadeInDown.duration(180)}
                style={{ flexDirection: "row", alignItems: "center", gap: 9 }}
              >
                {locked ? (
                  <LockKeyhole size={14} color={accent} />
                ) : active ? (
                  <View
                    style={{
                      marginHorizontal: 4,
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: accent,
                    }}
                  />
                ) : (
                  <Check color={muted} size={14} />
                )}
                <Text
                  style={{ color: active ? ink : muted, fontSize: 14, flex: 1 }}
                >
                  {text}
                </Text>
              </Animated.View>
            );
          })}
        </Animated.View>
      )}
    </View>
  );
}
