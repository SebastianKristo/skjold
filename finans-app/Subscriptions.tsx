import { medFeil, select as tick, success } from "./haptics";
import { PlanImport, reminder } from "./PlanImport";
import { trialDate } from "./schedule";
import { GlimtMerke } from "./GlimtMerke";
import { PlanSheet } from "./PlanSheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderBackdrop } from "./HeaderBackdrop";
import { AppleTabs, AppleInterval } from "./AppleControls";
import { GlassView } from "expo-glass-effect";
import { Frost, liquid } from "./ui";
import { MerchantIcon, FinanceIcon } from "./ui";
import { usePalette } from "./ui";
import Animated, {
  runOnJS,
  FadeInLeft,
  useAnimatedStyle,
  useAnimatedScrollHandler,
  useSharedValue,
  type SharedValue,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { useReducedMotion } from "react-native-reanimated";
import { CalendarPreview } from "./CalendarPreview";
import { annual, period, frequency, next, units, parsePlan } from "./schedule";
import {
  KeyboardAvoidingView,
  PanResponder,
  Pressable,
  type ViewStyle,
  type ViewProps,
  useWindowDimensions,
  Keyboard,
  TextInput,
  Modal,
  Platform,
  GestureResponderEvent,
  StyleSheet,
} from "react-native";
import { Review, Guide, tip } from "./Savings";
import { X } from "lucide-react-native";
import { Round } from "./ui";
import { identify } from "./merchant";
import { services, serviceGroups } from "./services";
import { LinearGradient } from "expo-linear-gradient";
import Svg, {
  Circle,
  Defs,
  LinearGradient as Gradient,
  Stop,
} from "react-native-svg";
import { useId } from "react";
import React, { useState } from "react";
import { Image, View } from "react-native";
import {
  Plus,
  ChevronRight,
  ArrowUpRight,
  Trash2,
  Pause,
  Play,
  Check,
} from "lucide-react-native";
import { Entry, day, money, local, months, sum } from "./ledger";
import {
  Button,
  Action,
  Options,
  Field,
  s,
  T,
  gray,
  white,
  coral,
  pale,
  List,
} from "./ui";
const brands = [
  ["Spotify", "spotify", "#aff1d8", 12900],
  ["Netflix", "netflix", "#e5d4ff", 14900],
  ["Apple TV+", "apple-tv-plus", "#fff08f", 9900],
  ["Proton AG", "proton", "#c6d6ff", 1100],
  ["Dropbox", "dropbox", "#addaff", 119900],
  ["YouTube Premium", "youtube", "#ffc5c2", 17900],
  ["Adobe", "adobe", "#ffd7b4", 23900],
] as const;

const lime = "#d5fa80";
const dark = "#121318";
export type Plan = {
  id: string;
  name: string;
  price: number;
  interval: string;
  date: string;
  paused: boolean;
  trial?: boolean;
  notice?: number;
  every?: number;
  unit?: string;
  use?: "keep" | "rare";
};
const initial: Plan[] = brands.slice(0, 5).map(([name, , , price], i) => ({
  name,
  id: "plan" + i,
  price,
  interval: i === 4 ? "Årlig" : "Månedlig",
  date: day(-[1, 4, 7, 12, 25][i]),
  paused: false,
}));
export const plans: Plan[] = initial;
const tone = (p: Plan) =>
  brands.find(([, id]) => id === identify(p.name)?.id)?.[2] || "#ffd3c8";
function GlassClose({ on }: { on: () => void }) {
  const rim = useId().replace(/[^a-zA-Z0-9]/g, "");
  const surface = { width: 44, height: 44, borderRadius: 22 };
  const webGlass =
    Platform.OS === "web"
      ? ({
          backdropFilter: "blur(9px) saturate(165%) brightness(1.24)",
          WebkitBackdropFilter: "blur(9px) saturate(165%) brightness(1.24)",
          boxShadow: "0 2px 6px #0003, inset 0 1px 4px #ffffff30",
        } as ViewStyle)
      : undefined;
  const content = (
    <View pointerEvents="none" style={surface}>
      <LinearGradient
        colors={
          liquid
            ? ["#ffffff26", "#ffffff08", "#ffffff00", "#ffffff06", "#ffffff20"]
            : ["#ffffff48", "#ffffff1c", "#ffffff0d", "#ffffff19", "#ffffff42"]
        }
        locations={[0, 0.15, 0.55, 0.86, 1]}
        style={[
          StyleSheet.absoluteFill,
          s.center,
          { borderRadius: 22, overflow: "hidden" },
        ]}
      >
        <X size={24} strokeWidth={2.7} color="#fff" />
      </LinearGradient>
      <Svg width={44} height={44} style={StyleSheet.absoluteFill}>
        <Defs>
          <Gradient id={rim} x1="42%" y1="0%" x2="58%" y2="100%">
            <Stop offset="0" stopColor="#fff" stopOpacity={0.85} />
            <Stop offset="0.29" stopColor="#fff" stopOpacity={0.12} />
            <Stop offset="0.52" stopColor="#000" stopOpacity={0.32} />
            <Stop offset="0.74" stopColor="#fff" stopOpacity={0.1} />
            <Stop offset="1" stopColor="#fff" stopOpacity={0.78} />
          </Gradient>
        </Defs>
        <Circle
          cx={22}
          cy={22}
          r={21.65}
          fill="none"
          stroke="#00000066"
          strokeWidth={0.7}
        />
        <Circle
          cx={22}
          cy={22}
          r={21.25}
          fill="none"
          stroke={`url(#${rim})`}
          strokeWidth={1}
        />
      </Svg>
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Lukk skjema"
      onPress={on}
      hitSlop={2}
    >
      {({ pressed }) =>
        liquid ? (
          <GlassView
            style={surface}
            glassEffectStyle="regular"
            colorScheme="dark"
            isInteractive
          >
            {content}
          </GlassView>
        ) : (
          <View
            style={[
              surface,
              webGlass,
              {
                backgroundColor: pressed ? "#ffffff36" : "#00000038",
                transform: [{ scale: pressed ? 0.94 : 1 }],
              },
            ]}
          >
            {content}
          </View>
        )
      }
    </Pressable>
  );
}
function PlanBackdrop({ name, editor = false }: { name?: string; editor?: boolean }) {
  const { bg } = usePalette();
  const endColor = editor ? "#101327" : bg;
  if (name?.trim()) {
    const id = identify(name)?.id || "";
    const accent =
      (
        {
          netflix: "#e50914",
          spotify: "#19b85a",
          youtube: "#ff3636",
          dropbox: "#1364ff",
          proton: "#7951f8",
          "apple-tv-plus": "#8899bf",
          telia: "#aa27e7",
          telenor: "#006bff",
          ice: "#e2ae19",
          viaplay: "#e80065",
          "tv-2-play": "#6724ff",
        } as Record<string, string>
      )[id] || "#406cca";
    return (
      <View
        style={[
          StyleSheet.absoluteFill,
          { overflow: "hidden", backgroundColor: "#0b0b14" },
        ]}
        pointerEvents="none"
      >
        <LinearGradient
          style={StyleSheet.absoluteFill}
          colors={["#0b0b14", accent + "aa", "#090a18"]}
          start={{ x: 0, y: 1 }}
          end={{ x: 1, y: 0 }}
        />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <LinearGradient
            key={i}
            colors={[accent + "bb", accent + "00"]}
            style={{
              position: "absolute",
              top: -50,
              right: 32 + i * 28,
              width: 24 + i * 3,
              height: 230,
              transform: [{ skewX: i * 7 - 35 + "deg" }],
            }}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0.1 }}
          />
        ))}
        <LinearGradient
          style={StyleSheet.absoluteFill}
          colors={["#00000000", "#00000033", endColor]}
          locations={[0, 0.45, 1]}
        />
      </View>
    );
  }
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { justifyContent: "center", overflow: "hidden" },
      ]}
    >
      <Image
        source={require("./velkomst.jpg")}
        style={{
          width: "100%",
          height: undefined,
          aspectRatio: 2 / 3,
          flexShrink: 0,
          transform: [{ translateY: 38 }],
        }}
        resizeMode="cover"
      />
      <LinearGradient
        colors={["#08142540", "#08142580", endColor]}
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

function Brand({ name, size = 39 }: { name: string; size?: number }) {
  const brand = identify(name);
  if (brand)
    return <MerchantIcon name={brand.navn} id={brand.id} size={size} />;
  return (
    <View
      style={[
        s.center,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: "#d7e3ff",
        },
      ]}
    >
      <T bold color={dark}>
        {name[0]?.toUpperCase() || "+"}
      </T>
    </View>
  );
}
function OrbitIcon({
  offset,
  size,
  index,
  span,
  time,
  children,
}: {
  offset: number;
  size: number;
  index: number;
  span: SharedValue<number>;
  time: SharedValue<number>;
  children: React.ReactNode;
}) {
  const flight = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(1, (time.value - index * 50) / 460));
    const remaining = (1 - t) ** 3;
    const lift = 4 * t * (1 - t);
    return {
      opacity: Math.min(1, t * 5),
      transform: [
        { translateX: -offset * 0.2 * span.value * remaining },
        {
          translateY:
            (98 - 6 - offset * offset * 14 - size / 2) * remaining - 10 * lift,
        },
        { scale: 1 - 0.74 * remaining + 0.06 * lift },
        { rotate: offset * 8 * (1 - remaining) + "deg" },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          top: 6 + offset * offset * 14,
          left: (50 + offset * 20 + "%") as `${number}%`,
          marginLeft: -size / 2,
        },
        flight,
      ]}
    >
      {children}
    </Animated.View>
  );
}
export function Subscriptions({
  initialPlan, handled,
  pull,
  refreshError,
  top,
  profile,
  data,
  save,
  entries,
  open,

  note,
  write,
  jump,
  editing,
  startNew,
  plusOrigin,
  done,
}: {
  pull: import("react-native-reanimated").SharedValue<number>;
  refreshError: string;
  top: number;
  profile: React.ReactNode;
  data: Plan[];
  save: (d: Plan[]) => void;
  entries: Entry[];
  open: (e: Entry) => void;

  note: string;
  write: (v: string) => void;
  jump: () => void;
  editing: (editing: boolean) => void;
  initialPlan?:string; handled?:()=>void;
  startNew: boolean;
  plusOrigin: [number, number, number];
  done: () => void;
}) {
  const { s, ink, pale, gray, coral, green, light, bg, card } = usePalette();
  const insets = useSafeAreaInsets();
  const [year, toggle] = useState(false),
    [paused, show] = useState(false),
    [more, expand] = useState(false);
  const [trialMode, trialModeSet] = useState(false);
  const [imported, markImport] = useState(false);
  const [showAssistant, toggleAssistant] = useState(!!note.trim());
  const [serviceQuery, findService] = useState("");
  const [groupsOpen, showGroups] = useState(false);
  const [serviceGroup, chooseGroup] = useState(serviceGroups[0]);
  const returning = React.useRef(false);
  const [draft, set] = useState<Plan | undefined>(),
    [price, amount] = useState(""),
    [date, when] = useState(""),
    [error, showError] = useState(""),
    [del, confirm] = useState(false);
  const fail = medFeil(showError);
  const [tab, choose] = useState(0),
    [review, check] = useState(false);
  const span = useSharedValue(0);
  const flightTime = useSharedValue(660);
  const collapse = useSharedValue(0);
  const reduced = useReducedMotion();
  React.useEffect(() => {
    if (tab === 0 && !reduced) {
      flightTime.value = 0;
      flightTime.value = withTiming(660, {
        duration: 660,
        easing: Easing.linear,
      });
    } else flightTime.value = 660;
    collapse.value = withTiming(tab, {
      duration: reduced ? 0 : 195,
      easing: Easing.out(Easing.cubic),
    });
  }, [tab, reduced, collapse, flightTime]);

  const backdrop = useAnimatedStyle(() => ({
    height: top + 264,
    transform: [{ translateY: -89 * collapse.value }],
  }));
  const header = useAnimatedStyle(() => ({
    height: 216 * (1 - collapse.value),
  }));
  const content = useAnimatedStyle(() => ({
    opacity: 1 - collapse.value,
    transform: [{ translateY: -98 * collapse.value }],
  }));
  const group = data;
  const [count, changeCount] = useState("1");
  React.useEffect(()=>{
    if(!initialPlan)return;
    const target=data.find(p=>p.id===initialPlan);
    if(target)edit(target);
    handled?.();
  },[initialPlan]);
  const parsedNote = parsePlan(note);
  if (trialMode) {
    const end = trialDate(note);
    parsedNote.plan.trial = true;
    parsedNote.plan.notice = 1;
    if (end && parsedNote.missing.includes("dato")) {
      parsedNote.plan.date = end;
      parsedNote.missing = parsedNote.missing.filter((m) => m !== "dato");
    }
  }
  const [fromNote, markNote] = useState(false);

  const active = group
    .filter((p) => !p.paused)
    .sort((a, b) => next(a).localeCompare(next(b)));
  const total = active
    .filter((p) => !p.trial || p.date <= day())
    .reduce((s, p) => s + annual(p), 0);
  const history = entries
    .filter((e) => e.category === "Abonnementer")
    .sort((a, b) => b.date.localeCompare(a.date));
  const origin = React.useRef<[number, number, number]>([0, 0, 0]);
  const progress = useSharedValue(0);
  const closing = React.useRef(false);
  const zoomStyle = useAnimatedStyle(() => ({
    opacity: liquid ? 1 : Math.min(1, progress.value * 3),
    transform: [{ scale: 0.035 + 0.965 * progress.value }],
    borderRadius: 34 * (1 - progress.value),
  }));
  function openPlan(p: Plan, event: GestureResponderEvent) {
    const { pageX, pageY } = event.nativeEvent;
    origin.current = [pageX, pageY, 0];
    closing.current = false;
    progress.value = reduced ? 1 : 0;
    edit(p);
  }
  const sheet = Platform.OS === "ios" && startNew;
  const zoomEditor = Platform.OS === "ios" && !!draft?.id;
  function edit(p: Plan, fromText = false, scanned = false) {
    slidingOut.value = false;
    drag.value = 0;
    bounce.value = 0;
    markImport(scanned);
    Keyboard.dismiss();
    markNote(fromText);
    changeCount(String(period(p).every));
    if (!p.id || Platform.OS !== "ios") {
      if (!sheet) jump();
      editing(true);
    }
    set(p);
    amount(p.price ? (p.price / 100).toFixed(2).replace(".", ",") : "");
    when(local(p.date));
    fail("");
    confirm(false);
  }
  function dismissZoom() {
    set(undefined);
  }
  function close() {
    if (zoomEditor) {
      if (closing.current) return;
      closing.current = true;
      Keyboard.dismiss();
      if (reduced) dismissZoom();
      else
        progress.value = withTiming(
          0,
          { duration: 210, easing: Easing.inOut(Easing.cubic) },
          (finished) => {
            if (finished) runOnJS(dismissZoom)();
          },
        );
      return;
    }
    if (trialMode) {
      trialModeSet(false);
      toggleAssistant(false);
    }
    returning.current = true;
    editing(false);
    set(undefined);
    done();
  }
  const savingPlan = React.useRef(false);
  async function store(p: Plan, remove = false) {
    if (savingPlan.current) return;
    if (p.trial || data.some((x) => x.id === p.id && x.trial)) {
      savingPlan.current = true;
      const problem = await reminder(p, remove);
      savingPlan.current = false;
      if (problem) return fail(problem);
    }
    success();
    if (remove) {
      save(data.filter((x) => x.id !== p.id));
      close();
      return;
    }
    save([...data.filter((x) => x.id !== p.id), p]);
    show(p.paused);
    choose(0);
    if (fromNote) write("");
    check(false);
    close();
  }
  function submit() {
    if (!draft) return;
    const iso = date.split(".").reverse().join("-"),
      parsed = new Date(iso + "T12:00:00Z"),
      value = Math.round(Number(price.replace(",", ".")) * 100);
    if (
      !draft.name.trim() ||
      !/^\d{1,8}([.,]\d{1,2})?$/.test(price) ||
      value <= 0
    )
      return fail("Oppgi navn og en gyldig pris.");
    if (
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== iso ||
      iso < "1900-01-01"
    )
      return fail("Skriv dato som DD.MM.ÅÅÅÅ.");
    if (!/^[1-9]\d{0,2}$/.test(count))
      return fail("Velg et intervall mellom 1 og 999.");
    const unit = period(draft).unit;
    store({
      ...draft,
      every: Number(count),
      unit,
      interval: frequency(Number(count), unit),
      id: draft.id || String(Date.now()),
      name: draft.name.trim(),
      date: iso,
      price: value,
    });
  }
  function editorAction(
    title: string,
    Icon: typeof Check,
    on: () => void,
    danger = false,
  ) {
    const color = danger ? coral : light ? green : lime;
    return (
      <Button label={title} on={on}>
        <View
          style={[
            s.row,
            s.center,
            {
              borderRadius: 27,
              minHeight: 50,
              borderWidth: 1,
              borderColor: color + "70",
              backgroundColor: color + "14",
            },
          ]}
        >
          <Icon size={19} color={color} />
          <T bold size={15} color={color}>
            {title}
          </T>
        </View>
      </Button>
    );
  }
  const editor = draft && (
    <View style={s.block}>
      {imported && (
        <T size={14} color={gray}>
          Forslag fra dokumentet. Kontroller tjeneste, pris, intervall og neste
          trekk før du lagrer.
        </T>
      )}
      <Field
        name="Tjeneste"
        value={draft.name}
        onChangeText={(name) => set({ ...draft, name })}
      />
      <Field
        name={
          draft.trial ? "Pris etter prøveperioden (kr)" : "Pris per trekk (kr)"
        }
        keyboardType="decimal-pad"
        value={price}
        onChangeText={amount}
      />
      <T bold>Gjenta hver</T>
      <View style={s.row}>
        <TextInput
          accessibilityLabel="Antall intervaller"
          keyboardType="number-pad"
          maxLength={3}
          value={count}
          onChangeText={changeCount}
          style={[s.field, { width: 58, textAlign: "center" }]}
        />
        <View
          style={[
            s.row,
            s.grow,
            { borderRadius: 24, backgroundColor: pale, gap: 0, padding: 3 },
          ]}
        >
          {units.map((u, i) => (
            <Button
              key={u}
              label={u}
              selected={period(draft).unit === u}
              on={() => set({ ...draft, every: Number(count) || 1, unit: u })}
              style={s.grow}
            >
              <View
                style={[
                  s.center,
                  {
                    height: 44,
                    borderRadius: 22,
                    backgroundColor:
                      period(draft).unit === u ? lime : "transparent",
                  },
                ]}
              >
                <T
                  one
                  size={13}
                  bold
                  color={period(draft).unit === u ? dark : ink}
                >
                  {count === "1" ? ["dag", "uke", "måned", "år"][i] : u}
                </T>
              </View>
            </Button>
          ))}
        </View>
      </View>
      <Field
        name={
          draft.trial
            ? "Første betaling (DD.MM.ÅÅÅÅ)"
            : "Trekkdato (DD.MM.ÅÅÅÅ)"
        }
        value={date}
        onChangeText={when}
      />
      {draft.trial && (
        <>
          <T bold>Varsle før første trekk</T>
          <View style={s.row}>
            {[0, 1, 3].map((n) => (
              <Button
                key={n}
                style={s.grow}
                selected={draft.notice === n}
                on={() => {
                  set({ ...draft, notice: n });
                  fail("");
                }}
              >
                <View
                  style={[
                    s.center,
                    {
                      minHeight: 44,
                      borderRadius: 22,
                      backgroundColor: draft.notice === n ? lime : pale,
                    },
                  ]}
                >
                  <T bold size={14} color={draft.notice === n ? dark : ink}>
                    {n === 0 ? "Av" : n === 1 ? "1 dag" : "3 dager"}
                  </T>
                </View>
              </Button>
            ))}
          </View>
          <T color={gray} size={13}>
            Varslet kommer kl. 09.00. Abonnementet må sies opp hos tjenesten.
          </T>
        </>
      )}
      {draft.id && (
        <>
          {editorAction(
            draft.paused
              ? "Aktiver i oversikten"
              : "Sett på pause i oversikten",
            draft.paused ? Play : Pause,
            () =>
              store({
                ...data.find((p) => p.id === draft.id)!,
                paused: !draft.paused,
              }),
          )}
          <T color={gray} size={13}>
            Endringer gjelder bare i appen. Avtalen hos leverandøren påvirkes
            ikke.
          </T>
          {editorAction(
            del ? "Bekreft fjerning" : "Fjern fra oversikten",
            Trash2,
            () => {
              if (!del) return confirm(true);
              void store(draft, true);
            },
            true,
          )}
        </>
      )}
      {draft.id && <Guide name={draft.name} />}
    </View>
  );
  const { height: screenHeight } = useWindowDimensions();
  const drag = useSharedValue(0);
  const bounce = useSharedValue(0);
  const slidingOut = useSharedValue(false);
  // Ett klikk per sveip, idet skjemaet er dratt langt nok til å lukkes.
  const passed = useSharedValue(false);
  function pass() {
    "worklet";
    if (passed.value) return;
    passed.value = true;
    runOnJS(tick)();
  }
  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: drag.value }],
  }));
  // iOS already moves the scroll content on overscroll. Move it only once.
  const compensate = useAnimatedStyle(() => ({
    transform: [{ translateY: -bounce.value }],
  }));
  function finishSwipe() {
    if (zoomEditor) dismissZoom();
    else close();
  }
  function slideAway() {
    "worklet";
    if (slidingOut.value) return;
    slidingOut.value = true;
    pass();
    drag.value = withTiming(
      screenHeight,
      {
        duration: reduced ? 0 : 220,
        easing: Easing.out(Easing.cubic),
      },
      (finished) => {
        if (finished) runOnJS(finishSwipe)();
      },
    );
  }
  const scrollEditor = useAnimatedScrollHandler({
    onBeginDrag() {
      passed.value = false;
    },
    onScroll(event) {
      bounce.value = Math.max(0, -event.contentOffset.y);
      if (!slidingOut.value) drag.value = bounce.value;
    },
    onEndDrag(event) {
      const distance = -event.contentOffset.y;
      if (distance > 70 || (distance > 24 && (event.velocity?.y ?? 0) < -1))
        slideAway();
    },
  });
  const headerPan = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          g.dy > 7 && g.dy > Math.abs(g.dx),
        onPanResponderGrant: () => {
          passed.value = false;
          Keyboard.dismiss();
        },
        onPanResponderMove: (_, g) => {
          if (!slidingOut.value) drag.value = Math.max(0, g.dy);
          if (g.dy > 90) pass();
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 90 || (g.dy > 24 && g.vy > 0.75)) slideAway();
          else drag.value = withTiming(0, { duration: reduced ? 0 : 180 });
        },
        onPanResponderTerminate: () => {
          if (!slidingOut.value) drag.value = withTiming(0, { duration: 150 });
        },
      }),
    [zoomEditor, trialMode, screenHeight, reduced],
  );
  // Capture the pointer so a fast drag can leave the banner or the preview frame.
  const pointer = React.useRef<{
    id: number;
    start: number;
    time: number;
  } | null>(null);
  const webPan: ViewProps = {
    onPointerDown(e) {
      const { pointerId, clientY, button, isPrimary } = e.nativeEvent;
      if (!isPrimary || button !== 0 || slidingOut.value) return;
      const target = e.target as unknown as Element;
      if (target.closest('[role="button"]')) return;
      e.preventDefault();
      (e.currentTarget as unknown as Element).setPointerCapture(pointerId);
      pointer.current = { id: pointerId, start: clientY, time: e.timeStamp };
    },
    onPointerMove(e) {
      const p = pointer.current;
      if (!p || p.id !== e.nativeEvent.pointerId) return;
      drag.value = Math.max(0, e.nativeEvent.clientY - p.start);
    },
    onPointerUp(e) {
      const p = pointer.current;
      if (!p || p.id !== e.nativeEvent.pointerId) return;
      pointer.current = null;
      const dy = e.nativeEvent.clientY - p.start;
      if (dy > 90 || (dy > 24 && dy > 0.75 * (e.timeStamp - p.time)))
        slideAway();
      else drag.value = withTiming(0, { duration: reduced ? 0 : 180 });
    },
    onPointerCancel(e) {
      if (pointer.current?.id !== e.nativeEvent.pointerId) return;
      pointer.current = null;
      drag.value = withTiming(0, { duration: reduced ? 0 : 150 });
    },
  };
  const editorContent = draft && (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: "#00000040",
          overflow: "hidden",
          transformOrigin: zoomEditor ? origin.current : undefined,
        },
        zoomEditor && zoomStyle,
      ]}
    >
      <Animated.View style={[{ flex: 1 }, slideStyle]}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{
            flex: 1,
            marginTop: Math.max(insets.top, top),
            paddingHorizontal: 21,
            overflow: "hidden",
            borderTopLeftRadius: 38,
            borderTopRightRadius: 38,
            borderCurve: "continuous",
            backgroundColor: bg,
          }}
        >
          <View
            {...(Platform.OS === "web" ? webPan : headerPan.panHandlers)}
            style={{
              ...(Platform.OS === "web"
                ? ({
                    touchAction: "none",
                    cursor: "grab",
                    userSelect: "none",
                  } as unknown as ViewStyle)
                : {}),
              marginHorizontal: -21,
              overflow: "hidden",
              padding: 16,
              gap: 12,
            }}
          >
            <PlanBackdrop name={draft.name} editor />
            <View style={s.between}>
              <View style={[s.row, s.grow]}>
                <Brand name={draft.name} />
                <T one bold color={white} size={18} style={s.grow}>
                  {draft.name}
                </T>
              </View>
              <GlassClose on={close} />
            </View>
            <T bold size={25} color={white} style={{ marginLeft: 5 }}>
              {draft.id ? "Rediger abonnement" : "Nytt abonnement"}
            </T>
          </View>
          <Animated.ScrollView
            alwaysBounceVertical
            indicatorStyle={light ? "black" : "white"}
            onScroll={scrollEditor}
            scrollEventThrottle={16}
            contentInsetAdjustmentBehavior="never"
            style={{ flex: 1 }}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 24 }}
          >
            <Animated.View style={compensate}>{editor}</Animated.View>
          </Animated.ScrollView>
          <View
            style={{
              paddingTop: 12,
              paddingBottom: Math.max(insets.bottom, 12),
              gap: 8,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: gray,
            }}
          >
            {error && <T color={coral}>{error}</T>}
            <Button label="Lagre abonnement" on={submit}>
              <View
                style={[
                  s.row,
                  s.center,
                  { backgroundColor: lime, borderRadius: 28, minHeight: 54 },
                ]}
              >
                <Check color="#141818" size={21} />
                <T bold color="#141818">
                  Lagre abonnement
                </T>
              </View>
            </Button>
          </View>
        </KeyboardAvoidingView>
      </Animated.View>
    </Animated.View>
  );
  const editorModal = draft && (
    <Modal
      transparent
      animationType={zoomEditor || reduced ? "none" : "slide"}
      onRequestClose={close}
      onShow={() => {
        if (zoomEditor && !reduced && !closing.current)
          progress.value = withTiming(1, {
            duration: 320,
            easing: Easing.out(Easing.cubic),
          });
      }}
    >
      {editorContent}
    </Modal>
  );
  if (editor && !zoomEditor && !sheet) return editorModal;
  let picker: React.ReactNode = null;
  if (startNew) {
    const choices = services(serviceGroup, serviceQuery);
    const catalog = (dismiss: () => void) => (
      <View style={[s.block, { marginTop: sheet ? 0 : top }]}>
        <View
          style={{
            marginHorizontal: -21,
            borderTopLeftRadius: 38,
            borderTopRightRadius: 38,
            borderCurve: "continuous",
            overflow: "hidden",
            padding: 16,
            paddingBottom: 8,
            gap: 24,
          }}
        >
          <PlanBackdrop />
          <View style={s.between}>
            <Button
              label={showAssistant ? "Skjul Glimt" : "Fyll ut med Glimt"}
              selected={showAssistant}
              haptikk="ingen"
              on={() => {
                Keyboard.dismiss();
                trialModeSet(false);
                toggleAssistant(!showAssistant);
              }}
            >
              <View
                style={[
                  s.row,
                  s.center,
                  {
                    height: 44,
                    paddingHorizontal: 14,
                    borderRadius: 22,
                    backgroundColor: "#10182066",
                    gap: 7,
                  },
                ]}
              >
                <Frost
                  dark
                  radius={22}
                  tint={showAssistant ? "#d5fa8025" : undefined}
                />
                <GlimtMerke size={25} />
                <T bold size={15} color={white}>
                  Glimt
                </T>
                <ChevronRight
                  color={white}
                  size={15}
                  style={{
                    transform: [{ rotate: showAssistant ? "-90deg" : "90deg" }],
                  }}
                />
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      borderWidth: 1,
                      borderColor: "#ffffff38",
                      borderRadius: 22,
                    },
                  ]}
                />
              </View>
            </Button>
            <GlassClose on={dismiss} />
          </View>
          <T
            bold
            size={26}
            color={light ? ink : white}
            style={{ marginLeft: 5 }}
          >
            Nytt abonnement
          </T>
        </View>
        {!serviceQuery.trim() && !showAssistant && (
          <PlanImport
            startTrial={() => {
              trialModeSet(true);
              toggleAssistant(true);
            }}
            review={(p) => edit(p, false, true)}
          />
        )}
        {showAssistant && (
          <View
            style={{
              backgroundColor: card,
              padding: 16,
              borderRadius: 23,
              gap: 12,
            }}
          >
            <T bold size={18}>
              {trialMode ? "Gratis prøveperiode" : "Fyll ut med Glimt"}
            </T>
            <TextInput
              value={note}
              onChangeText={write}
              multiline
              maxLength={500}
              accessibilityLabel="Beskriv abonnementet"
              placeholder={
                trialMode
                  ? "Netflix, 14 dager gratis, deretter 149 kr per måned"
                  : "YouTube Premium, 179 kr hver måned den andre"
              }
              placeholderTextColor={gray}
              style={[
                s.field,
                {
                  minHeight: 92,
                  paddingVertical: 12,
                  lineHeight: 22,
                  backgroundColor: bg,
                },
              ]}
            />
            {trialMode && (
              <Action
                title="Fyll ut selv"
                on={() =>
                  edit({
                    name: "",
                    id: "",
                    price: 0,
                    interval: "Månedlig",
                    date: "",
                    trial: true,
                    notice: 1,
                    paused: false,
                  })
                }
              />
            )}
            {note.trim() ? (
              <>
                <View style={s.row}>
                  <Brand name={parsedNote.plan.name} />
                  <View style={s.grow}>
                    <T bold one>
                      {parsedNote.plan.name}
                    </T>
                    <T size={14} color={gray}>
                      {money(parsedNote.plan.price)} ·{" "}
                      {parsedNote.plan.interval}
                    </T>
                  </View>
                </View>
                <T size={14} color={light ? green : lime}>
                  {parsedNote.missing.length
                    ? "Kontroller " + parsedNote.missing.join(", ")
                    : "Neste trekk " + local(next(parsedNote.plan))}
                </T>
                <Action
                  title="Kontroller forslag"
                  on={() =>
                    edit(
                      {
                        ...parsedNote.plan,
                        date:
                          trialMode && parsedNote.missing.includes("dato")
                            ? ""
                            : next(parsedNote.plan),
                      },
                      true,
                    )
                  }
                />
                <Button on={() => write("")}>
                  <T
                    color={gray}
                    size={14}
                    style={{ textAlign: "center", padding: 6 }}
                  >
                    Fjern utkast
                  </T>
                </Button>
              </>
            ) : (
              <T color={gray} size={13}>
                Skriv navn, pris og når du betaler. Utkastet lagres lokalt.
              </T>
            )}
          </View>
        )}
        <TextInput
          value={serviceQuery}
          onChangeText={findService}
          accessibilityLabel="Søk i tjenester"
          placeholder="Søk etter en tjeneste"
          placeholderTextColor={gray}
          style={[s.field, { color: ink }]}
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
        {!serviceQuery.trim() && (
          <View style={{ gap: 10 }}>
            <Button label="Velg kategori" on={() => showGroups(!groupsOpen)}>
              <View style={[s.between, { minHeight: 44 }]}>
                <T bold size={18}>
                  {serviceGroup}
                </T>
                <View
                  style={[
                    s.row,
                    {
                      borderRadius: 22,
                      backgroundColor: pale,
                      paddingHorizontal: 14,
                      minHeight: 44,
                      gap: 6,
                    },
                  ]}
                >
                  <T bold size={14}>
                    Kategorier
                  </T>
                  <ChevronRight
                    size={16}
                    color={ink}
                    style={{
                      transform: [{ rotate: groupsOpen ? "-90deg" : "90deg" }],
                    }}
                  />
                </View>
              </View>
            </Button>
            {groupsOpen && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {serviceGroups.map((group) => (
                  <Button
                    key={group}
                    selected={serviceGroup === group}
                    on={() => {
                      chooseGroup(group);
                      showGroups(false);
                    }}
                  >
                    <View
                      style={[
                        s.center,
                        {
                          paddingHorizontal: 14,
                          minHeight: 44,
                          borderRadius: 22,
                          backgroundColor: serviceGroup === group ? lime : pale,
                        },
                      ]}
                    >
                      <T
                        bold
                        size={14}
                        color={serviceGroup === group ? dark : ink}
                      >
                        {group}
                      </T>
                    </View>
                  </Button>
                ))}
              </View>
            )}
          </View>
        )}
        {!choices.length && (
          <T color={gray}>Ingen treff. Legg til tjenesten selv.</T>
        )}
        {choices.map(({ name }) => (
          <Button
            key={name}
            on={() =>
              edit({
                name,
                price: 0,
                id: "",
                paused: false,
                date: day(-1),
                interval: name === "Dropbox" ? "Årlig" : "Månedlig",
              })
            }
          >
            <View style={[s.row, s.line, { paddingBottom: 10 }]}>
              <Brand name={name} />
              <T style={s.grow} bold>
                {name}
              </T>
              <Plus color={coral} size={21} />
            </View>
          </Button>
        ))}
        <Action
          icon={Plus}
          title="Annen tjeneste"
          on={() =>
            edit({
              name: "",

              price: 0,
              id: "",
              paused: false,
              date: day(),
              interval: "Månedlig",
            })
          }
        />
      </View>
    );
    if (!sheet) return catalog(close);
    picker = (
      <PlanSheet origin={plusOrigin} close={close} editor={editorContent}>
        {catalog}
      </PlanSheet>
    );
  }
  const visible = paused ? group.filter((p) => p.paused) : active;

  const { items: suggestions, text } = tip(active);
  const reviewed = !review && active.every((p) => p.use);
  const saving = suggestions.reduce((t, p) => t + annual(p), 0) / 12;
  const savingsCard = tab === 0 && active.length > 0 && (
    <LinearGradient
      colors={
        light
          ? ["#e4fac7", "#eff9dc", "#e0f2de"]
          : ["#2d3427", "#20241f", "#191b1c"]
      }
      start={{ x: 1, y: 0 }}
      end={{ x: 0, y: 0.8 }}
      style={{ borderRadius: 26, padding: 17, gap: 8 }}
    >
      <View style={s.between}>
        <T bold color={light ? green : lime} size={14}>
          ✦ Glimt · Smart sparing
        </T>
        <T color={gray} size={13}>
          {active.filter((p) => p.use).length} av {active.length} vurdert
        </T>
      </View>
      <T size={24} bold>
        {saving
          ? "Spar opptil " +
            money(Math.round(saving)).replace(",00", "") +
            " i måneden"
          : active.length && active.every((p) => p.use)
            ? "Du bruker alle"
            : "Trenger du alle?"}
      </T>
      <T size={15} color={light ? gray : "#cdd2c9"}>
        {text}
      </T>
      {active.length > 0 && (
        <Button
          on={() => check(true)}
          style={{ alignSelf: "flex-start", height: 44 }}
        >
          <View
            style={[
              s.center,
              {
                height: 44,
                backgroundColor: lime,
                borderRadius: 25,
                paddingHorizontal: 20,
              },
            ]}
          >
            <T bold color={dark} size={15}>
              Gå gjennom
            </T>
          </View>
        </Button>
      )}
      {review && (
        <Review
          plans={active}
          date={next}
          brand={(name) => <Brand name={name} />}
          save={(plan) => save(data.map((p) => (p.id === plan.id ? plan : p)))}
          close={() => check(false)}
        />
      )}
    </LinearGradient>
  );
  return (
    <Animated.View
      key="plans"
      entering={
        returning.current && !reduced
          ? FadeInLeft.withInitialValues({
              transform: [{ translateX: -22 }],
            }).duration(180)
          : undefined
      }
      style={{ gap: 15 }}
    >
      <View
        style={{
          marginHorizontal: -21,
          paddingTop: top,
          paddingHorizontal: 21,
        }}
      >
        <HeaderBackdrop pull={pull} clip>
          <Animated.Image
            source={require("./velkomst.jpg")}
            style={[
              backdrop,
              {
                position: "absolute",
                right: 0,
                width: undefined,

                top: 0,
                left: 0,
              },
            ]}
          />
          <LinearGradient
            colors={["#14142088", "#18101750", "#0c0c0e"]}
            locations={[0, 0.33, 1]}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
            }}
          />
        </HeaderBackdrop>
        <View style={s.between}>
          <T color={white} bold size={23}>
            Abonnement
          </T>
          {profile}
        </View>
        <Animated.View
          pointerEvents={tab ? "none" : "auto"}
          accessibilityElementsHidden={tab === 1}
          importantForAccessibility={tab ? "no-hide-descendants" : "auto"}
          style={[header, { overflow: "hidden" }]}
        >
          <Animated.View style={content}>
            <View
              onLayout={(e) => {
                span.value = e.nativeEvent.layout.width;
              }}
              style={{ height: 128, marginTop: 8, overflow: "hidden" }}
            >
              {[0, 1, 2].map((i) => (
                <View
                  key={i}
                  style={{
                    position: "absolute",
                    top: 30 + 32 * i,
                    left: (i * 10 - 5 + "%") as `${number}%`,
                    width: (110 - i * 20 + "%") as `${number}%`,
                    height: 250,
                    borderWidth: 1,
                    borderColor: "#ffffff44",
                    borderRadius: 250,
                  }}
                />
              ))}
              {active.slice(0, 5).map((p, i, arr) => {
                const offset = i - (arr.length - 1) / 2,
                  size = offset === 0 ? 54 : 41;
                return (
                  <OrbitIcon
                    key={p.id}
                    index={i}
                    offset={offset}
                    size={size}
                    span={span}
                    time={flightTime}
                  >
                    <Button
                      label={"Åpne " + p.name}
                      on={(event) => openPlan(p, event)}
                    >
                      <Brand name={p.name} size={size} />
                    </Button>
                  </OrbitIcon>
                );
              })}
              <View
                pointerEvents="none"
                style={[
                  s.center,
                  { position: "absolute", left: 0, right: 0, bottom: 12 },
                ]}
              >
                <FinanceIcon size={36} />
              </View>
            </View>
            <View style={[s.between, { gap: 10 }]}>
              <View style={s.grow}>
                <T color="#dce5ff" size={14}>
                  {active.length} aktive · {year ? "per år" : "snitt per måned"}
                </T>
                <T color={white} one bold size={36}>
                  {money(year ? total : Math.round(total / 12))}
                </T>
              </View>
              {liquid ? (
                <AppleInterval
                  current={Number(year)}
                  onPick={(e) => toggle(!!e.nativeEvent.index)}
                  style={{ width: 114, height: 34 }}
                />
              ) : (
                <View
                  style={[
                    s.row,
                    {
                      backgroundColor: liquid ? "transparent" : "#ffffff25",
                      height: 48,
                      alignSelf: "center",
                      padding: 4,
                      borderRadius: 30,
                      gap: 0,
                    },
                  ]}
                >
                  {liquid && <Frost dark radius={24} />}
                  {["Mnd.", "År"].map((v, i) => (
                    <Button
                      key={v}
                      selected={year === !!i}
                      on={() => toggle(!!i)}
                    >
                      <View
                        style={[
                          s.center,
                          {
                            width: 51,
                            height: 40,
                            borderRadius: 23,
                            backgroundColor:
                              year === !!i ? lime : "transparent",
                          },
                        ]}
                      >
                        <T bold size={14} color={year === !!i ? dark : white}>
                          {v}
                        </T>
                      </View>
                    </Button>
                  ))}
                </View>
              )}
            </View>
          </Animated.View>
        </Animated.View>
      </View>
      <View
        style={[
          s.row,
          {
            backgroundColor: pale,
            borderRadius: 28,
            padding: 3,
            gap: 0,
            marginHorizontal: -7,
          },
        ]}
      >
        {["Oversikt", "Planlagte trekk"].map((name, i) => (
          <Button
            key={name}
            style={s.grow}
            label={i === 0 ? "Abonnementsoversikt" : "Planlagte trekk"}
            selected={tab === i}
            on={() => {
              choose(i);
              show(false);
              check(false);
            }}
          >
            <View
              style={[
                s.center,
                {
                  backgroundColor: tab === i ? lime : "transparent",
                  height: 42,
                  borderRadius: 24,
                  paddingHorizontal: 3,
                },
              ]}
            >
              <T bold one size={13} color={tab === i ? dark : ink}>
                {name}
              </T>
            </View>
          </Button>
        ))}
      </View>
      {!!refreshError && <T>{refreshError}</T>}
      {!reviewed && savingsCard}
      {tab === 1 ? (
        <CalendarPreview
          history={history}
          open={open}
          Brand={Brand}
          plans={active}
          edit={openPlan}
        />
      ) : (
        <>
          <View style={{ gap: 10 }}>
            <View style={s.between}>
              <T size={19} bold>
                Kommende trekk
              </T>
              {active.length > 3 && (
                <Button on={() => expand(!more)}>
                  <View style={[s.center, { minHeight: 44 }]}>
                    <T color={coral} bold size={14}>
                      {more ? "Vis færre" : "Vis alle"}
                    </T>
                  </View>
                </Button>
              )}
            </View>
            <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
              {active.slice(0, more ? active.length : 3).map((p) => {
                const n = next(p);
                return (
                  <Button
                    key={p.id}
                    style={{ width: "31.6%" }}
                    label={"Neste trekk " + p.name}
                    on={(event) => openPlan(p, event)}
                  >
                    <View
                      style={{
                        padding: 11,
                        borderRadius: 18,
                        backgroundColor: tone(p),
                        gap: 4,
                      }}
                    >
                      <View style={[s.between, { marginBottom: 7 }]}>
                        <Brand name={p.name} size={30} />
                        <ArrowUpRight color={dark} size={16} />
                      </View>
                      <T color={dark} size={13} one>
                        {p.name}
                      </T>
                      <T one bold color={dark} size={15}>
                        {money(p.price)}
                      </T>
                      <T color={dark} size={12}>
                        {n === day()
                          ? "I dag"
                          : n === day(-1)
                            ? "I morgen"
                            : Number(n.slice(8)) +
                              ". " +
                              months[Number(n.slice(5, 7)) - 1]
                                .slice(0, 3)
                                .toLowerCase() +
                              "."}
                      </T>
                    </View>
                  </Button>
                );
              })}
            </View>
            {!active.length && <T color={gray}>Ingen planlagte trekk.</T>}
          </View>
          <View>
            <View style={s.between}>
              <T bold size={19}>
                {paused ? "På pause" : "Aktive"} · {visible.length}
              </T>
              <Button on={() => show(!paused)}>
                <View style={[s.center, { minHeight: 44 }]}>
                  <T size={14} color={coral} bold>
                    {paused
                      ? "Vis aktive"
                      : "På pause · " + (group.length - active.length)}
                  </T>
                </View>
              </Button>
            </View>
            {visible.map((p) => (
              <Button
                key={p.id}
                label={"Rediger " + p.name}
                on={(event) => openPlan(p, event)}
              >
                <View style={[s.row, s.line, { paddingVertical: 12 }]}>
                  <Brand name={p.name} />
                  <View style={s.grow}>
                    <T bold one>
                      {p.name}
                    </T>
                    <T color={gray} size={13}>
                      {p.paused ? "På pause" : local(next(p))}
                    </T>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <T bold size={15}>
                      {money(p.price)}
                    </T>
                    <T color={gray} size={13}>
                      {p.trial && p.date > day() ? "Prøveperiode" : p.interval}
                    </T>
                  </View>
                  <ChevronRight color={gray} size={16} />
                </View>
              </Button>
            ))}
            {!visible.length && <T color={gray}>Ingen abonnementer her.</T>}
          </View>
        </>
      )}
      {tab === 0 && (
        <View>
          <T bold size={19}>
            Registrerte betalinger
          </T>
          <T color={gray} size={14}>
            Denne måneden ·{" "}
            {money(
              sum(history.filter((e) => e.date.startsWith(day().slice(0, 7)))),
            )}
          </T>
          <List data={history} open={open} />
        </View>
      )}
      {reviewed && savingsCard}
      {picker}
      {zoomEditor && editorModal}
    </Animated.View>
  );
}
