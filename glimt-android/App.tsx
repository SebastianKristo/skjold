import {Core,Cards,run,SaveNote} from "./Core";
import AndroidPhone from "./AndroidPhone";
import { framed, useLayout } from "./layout";
import { Activity, steps, stageDuration } from "./activity";
import { Aurora } from "./aurora";
import {
  completeTurn,
  type Chat,
  type Turn,
  uid,
  result,
  snippets,
} from "./conversations";
import {
  PanelLeft,
  Maximize2,
  Minimize2,
  PanelRightOpen,
  Clock3,
  Gauge,
  MoreHorizontal,
  ArrowUpRight,
  Cloud,
  Pin,
  Trash2,
  Image as ImageIcon,
} from "lucide-react-native";
import { FadeInDown } from "react-native-reanimated";
import { modelList } from "./models";
import { ServiceCard, serviceIndex, examples } from "./ServiceCard";
import React, { useState, useRef } from "react";
import {
  KeyboardAvoidingView,
  BackHandler,
  Keyboard,
  Platform,
  View,
  Text,
  TextInput,
  Pressable,
  Image,
  ScrollView,
  StyleSheet as S,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Glass } from "./Glass";
import { Mark, Preferences, usePrefs } from "./Preferences";
import { useColorScheme } from "react-native";
import { useFonts } from "expo-font";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  type SharedValue,
  FadeIn,
  SlideInDown,
  SlideOutDown,
  SlideInLeft,
  SlideOutLeft,
  Easing,
  useReducedMotion,
} from "react-native-reanimated";
import {
  Settings,
  SquarePen,
  MessagesSquare,
  FolderClosed,
  SquareCode,
  Layers,
  AlignLeft,
  Shield,
  Palette,
  UserRound,
  Boxes,
  ChevronLeft,
  Search,
  Menu,
  Package,
  Truck,
  CalendarDays,
  CloudSun,
  ChartPie,
  MapPin,
  ChartColumn,
  ArrowUp,
  Plus,
  ChevronDown,
  ChevronRight,
  SlidersHorizontal,
  X,
  Copy,
  Check,
  Bookmark,
  ChartLine,
  MessageCirclePlus,
  AudioLines,
  RotateCw,
} from "lucide-react-native";
import Svg, { Polyline, Circle } from "react-native-svg";
import Frame from "./Frame";
import { answer, packages, prompts, totals } from "./data";
const web = Platform.OS === "web";
const serif =
  Platform.OS === "ios" ? "Georgia" : web ? "Georgia, serif" : "serif";
function theme(dark: boolean) {
  const bg = dark ? "#090910" : "#fcfaf9",
    panel = dark ? "#201f29" : "#fff",
    ink = dark ? "#f4f2ef" : "#212025",
    muted = dark ? "#b9b7b6" : "#606575",
    accent = dark ? "#ff986e" : "#ea5928";
  const shadow = { boxShadow: "0 2px 5px #3921150c, 0 1px 2px #291a1110" };
  const s = S.create({
    row: { flexDirection: "row", alignItems: "center", gap: 9 },
    title: {
      fontFamily: "Manrope",
      color: ink,
      fontSize: 18,
      letterSpacing: -0.45,
    },
    body: { color: muted, fontSize: 16, lineHeight: 24 },
    small: { fontSize: 13, color: muted },
    glass: {
      backgroundColor: panel,
      borderRadius: 15,
      ...shadow,
      overflow: "hidden",
    },
    btn: {
      minHeight: 44,
      minWidth: 44,
      justifyContent: "center",
      alignItems: "center",
      borderRadius: 14,
    },
    sheet: {
      borderTopLeftRadius: 30,
      borderTopRightRadius: 30,
      padding: 22,
      paddingBottom: 32,
      backgroundColor: bg,
      maxHeight: "85%",
      gap: 15,
    },
    line: {
      borderBottomWidth: 1,
      borderColor: dark ? "#ffffff15" : "#19182212",
      paddingVertical: 12,
    },
    box: {
      marginHorizontal: 16,
      marginVertical: 9,
      borderRadius: 24,
      boxShadow: "0 5px 24px #622e1512,0 1px 5px #23151212",
    },
    field: {
      fontSize: 17,
      color: ink,
      padding: 6,
      minHeight: 46,
      outlineWidth: 0,
    },
    pill: { paddingHorizontal: 13, backgroundColor: panel, ...shadow },
  });
  return { s, bg, panel, ink, muted, accent };
}
const light = theme(false),
  night = theme(true);
const s = light.s;
function Tap({
  name,
  go,
  children,
  style,
}: React.PropsWithChildren<{ name: string; go: () => void; style?: any }>) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={go}
      style={({ pressed }) => [s.btn, style, pressed && { opacity: 0.65 }]}
    >
      {children}
    </Pressable>
  );
}
function Graph({ dark }: { dark: boolean }) {
  const { ink, s, accent } = dark ? night : light;
  const [line, toggle] = useState(false);
  return (
    <View style={[s.glass, { padding: 15, gap: 12 }]}>
      <View style={s.row}>
        <Text style={[s.title, { flex: 1, fontSize: 16 }]}>
          Leveringer per måned
        </Text>
        <Tap name="Bytt diagram" go={() => toggle(!line)}>
          {line ? <ChartColumn color={ink} /> : <ChartLine color={ink} />}
        </Tap>
      </View>
      {line ? (
        <Svg width="100%" height={118} viewBox="0 0 300 118">
          <Polyline
            fill="none"
            stroke={accent}
            strokeWidth="3"
            points={totals
              .map((n, i) => [25 + i * 50, 115 - n * 15].join(","))
              .join(" ")}
          />
          {totals.map((n, i) => (
            <Circle
              key={i}
              cx={25 + i * 50}
              cy={115 - n * 15}
              r={5}
              fill={accent}
            />
          ))}
        </Svg>
      ) : null}
      <View style={[s.row, { alignItems: "flex-end" }]}>
        {totals.map((n, i) => (
          <View key={i} style={{ alignItems: "center", gap: 6, flex: 1 }}>
            <Text style={{ color: ink }}>{n}</Text>
            {!line && (
              <LinearGradient
                colors={["#ff7343", "#ffddc7"]}
                style={{ width: "75%", height: n * 15, borderRadius: 5 }}
              />
            )}
            <Text style={s.small}>
              {["Jan", "Feb", "Mar", "Apr", "Mai", "Jun"][i]}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
function Demo({
  dark,
  prefs,
}: {
  dark: boolean;
  prefs: ReturnType<typeof usePrefs>;
}) {
  const { values: v, change } = prefs,
    { s, bg, ink, muted, panel, accent } = dark ? night : light;
  const [tab, setTab] = useState(0),
    [sheet, open] = useState(""),
    [draft, write] = useState(""),
    [file, attach] = useState(""),
    [term, search] = useState(""),
    [current, setCurrent] = useState(""),
    [busy, wait] = useState(""),
    [stage, setStage] = useState(0),
    [started, start] = useState(0),
    [focus, setFocus] = useState(false),
    [copied, copy] = useState(""),
    [target, setTarget] = useState(""),
    [temporary, temp] = useState(false),
    [scratch, setScratch] = useState<Chat>(),
    [title, rename] = useState(""),
    [code, pick] = useState(0);
  const reduce = useReducedMotion(),
    scroll = useRef<ScrollView>(null),
    anchor = useRef(""),
    input = useRef<TextInput>(null),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const chat = temporary ? scratch : v.chats.find((c) => c.id === current),
    selected = v.chats.find((c) => c.id === target);
  const client=React.useContext(Core),request=useRef<AbortController|null>(null);
  React.useEffect(()=>()=>request.current?.abort(),[]);
  const options = client?.options??modelList(v.services),
    model = options.find((o) => o.name === v.model) ?? options[0]??{name:"Velg modell",group:"",provider:"Glimt"};
  const tabs = ["Chat", "Tjenester", "Code", "Bibliotek"];
  const stars = v.chats
    .flatMap((c) => c.turns.map((t) => ({ t, c })))
    .filter(({ t }) => v.stars.includes(t.id));
  const name = v.nickname.trim() || v.name.trim().split(" ")[0] || "";
  const show = (n = "") => {
    Keyboard.dismiss();
    search("");
    open(n);
  };
  const jump = (i: number) => {
    show();
    setTab(i);
  };
  function visit(id = "", privateChat = false, turn = "") {
    closePreview();
    anchor.current = turn;
    jump(0);
    temp(privateChat);
    setScratch(undefined);
    setCurrent(id);
    write("");
    attach("");
    clearTimeout(timer.current);
    request.current?.abort();
    wait("");
  }
  function finish(id: string, begin: number) {
    if(client){request.current?.abort();return}
    clearTimeout(timer.current);
    const elapsedMs = Math.max(0, Date.now() - begin);
    if (temporary) setScratch((c) => c && completeTurn(c, id, elapsedMs));
    else prefs.complete(id, elapsedMs);
    wait("");
  }
  function ask(q: string, sample = false, retry?: Turn) {
    q = q.trim();
    if (!q || busy) return;
    if (q === "/code") {
      jump(2);
      write("");
      return;
    }
    const source = ["Kalender", "", "", "Drive", "Finans"][serviceIndex(q)];
    const t: Turn = {
      id: retry?.id || uid(),
      q,
      sample,
      ...(phone &&
        !file &&
        /^(hei|hallo)[.! ]*$/i.test(q) && {
          greeting:
            chat?.turns.length && !retry
              ? "Hei igjen! Hva har du på hjertet?"
              : retry?.greeting ||
                (v.greet && name ? "Hei, " + name : "Hei") +
                  "! Hva kan jeg hjelpe deg med?",
        }),
      ...(client?{reply:"",stageText:"Kobler til"}:{}),
      model: model.name,
      local: model.group === "Lokalt",
      file: retry?.file || file,
      blocked:
        !client && !sample && source && !v.cloud.includes(source) ? source : undefined,
    };
    anchor.current = "";
    const c = chat ?? { id: uid(), title: q.slice(0, 72), turns: [] };
    const next = {
      ...c,
      turns: retry
        ? c.turns.map((a) => (a.id === retry.id ? t : a))
        : [...c.turns, t],
    };
    if (temporary) setScratch(next);
    else change({ chats: [next, ...v.chats.filter((a) => a.id !== c.id)] });
    if (rail && !t.blocked && (result(t).graph || result(t).code))
      openPreview(t.id);
    else if (previewId === t.id && t.blocked) closePreview();
    setCurrent(c.id);
    jump(0);
    if (!retry) {
      write("");
      attach("");
    }
    const begin = Date.now();
    start(begin);
    wait(t.id);
    setStage(0);
    if(client){
      const ac=new AbortController();request.current=ac;
      const patch=(p:Partial<Turn>)=>{
        if(temporary)setScratch(old=>old&&old.id===c.id?{...old,turns:old.turns.map(x=>x.id===t.id?{...x,...p}:x)}:old)
        else prefs.updateTurn(t.id,p)
      }
      const prior=retry?c.turns.slice(0,c.turns.findIndex(x=>x.id===retry.id)):c.turns
      run(client,t,prior,temporary?[]:v.cloud,!temporary&&v.useMemory,v.useWeb,ac.signal,p=>{if(!ac.signal.aborted)patch(p)})
       .catch(e=>patch({failed:true,reply:ac.signal.aborted?"Avbrutt.":e.message||"Kunne ikke hente svar."}))
       .finally(()=>{if(request.current===ac){request.current=null;wait("")}})
      return
    }
    const length = steps(t).length;
    function advance(next: number) {
      timer.current = setTimeout(() => {
        if (next < length) {
          setStage(next);
          advance(next + 1);
        } else {
          finish(t.id, begin);
          if (!web && v.haptics) Haptics.selectionAsync().catch(() => {});
        }
      }, stageDuration);
    }
    advance(1);
  }
  function manage(c: Chat) {
    setTarget(c.id);
    rename(c.title);
    show("Samtale");
  }
  function update(p: Partial<Chat>) {
    change({
      chats: v.chats.map((c) => (c.id === target ? { ...c, ...p } : c)),
    });
    show("Meny");
  }
  async function clipboard(text: string, id: string) {
    try {
      await Clipboard.setStringAsync(text);
      copy(id);
      setTimeout(() => copy(""), 1500);
    } catch {
      show("Kunne ikke kopiere");
    }
  }
  const action = (label: string, go: () => void, child: React.ReactNode) => (
    <Glass dark={dark} interactive style={{ borderRadius: 24 }}>
      <Tap name={label} go={go} style={{ width: 44 }}>
        {child}
      </Tap>
    </Glass>
  );
  const row = (
    label: string,
    Icon: typeof Settings,
    go: () => void,
    sub = "",
    color = muted,
    key = label,
  ) => (
    <Tap key={key} name={label} go={go} style={[s.row, s.line, { gap: 13 }]}>
      <Icon size={20} color={color} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text numberOfLines={2} style={[s.title, { fontSize: 16 }]}>
          {label}
        </Text>
        {!!sub && (
          <Text numberOfLines={2} style={s.small}>
            {sub}
          </Text>
        )}
      </View>
      <ChevronRight color={muted} size={16} />
    </Tap>
  );
  const heading = (label: string) => (
    <Text
      style={[s.small, { marginTop: 18, marginBottom: 6, fontWeight: "600" }]}
    >
      {label}
    </Text>
  );
  const field = (label: string, value: string, fn: (x: string) => void) => (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={muted}
      value={value}
      onChangeText={fn}
      style={[
        s.field,
        {
          backgroundColor: panel,
          borderRadius: 16,
          paddingHorizontal: 14,
          marginVertical: 6,
        },
      ]}
    />
  );
  const sourceIcons = [CalendarDays, Package, CloudSun, FolderClosed, ChartPie];
  const colors = dark
    ? ["#c8aaff", "#ff9d73", "#ffcd6b", "#89baff", "#76dbba"]
    : ["#7245c4", "#bc491c", "#976312", "#276bcc", "#008067"];
  const matches = (t: string) =>
    t.toLowerCase().includes(term.trim().toLowerCase());
  const results = v.chats.filter(
    (c) =>
      matches(c.title) ||
      c.turns.some((t) => matches(t.q + " " + result(t).text)),
  );
  const detail = packages.find((p) => p.name === sheet);
  const chatRow = (c: Chat) => (
    <View
      key={c.id}
      style={[
        s.row,
        rail && {
          backgroundColor: chat?.id === c.id ? "#8882" : "transparent",
          borderRadius: 10,
          gap: 1,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={c.title}
        onPress={() => visit(c.id)}
        onLongPress={() => manage(c)}
        {...(web
          ? {
              onContextMenu: (e: any) => {
                e.preventDefault();
                manage(c);
              },
            }
          : {})}
        style={[s.row, { flex: 1, minHeight: 44, paddingLeft: rail ? 10 : 0 }]}
      >
        {!rail && <MessagesSquare color={muted} size={17} />}
        <Text numberOfLines={1} style={[s.body, { flex: 1, color: ink }]}>
          {c.title}
        </Text>
      </Pressable>
      <Tap name={"Valg for " + c.title} go={() => manage(c)}>
        <MoreHorizontal size={20} color={muted} />
      </Tap>
    </View>
  );
  const brand = (
    <Image
      source={require("./glimt.png")}
      style={{ width: 27, height: 27, borderRadius: 9 }}
    />
  );
  function home() {
    return (
      <Animated.View
        entering={reduce ? undefined : FadeIn.duration(250)}
        style={{
          flexGrow: 1,
          justifyContent: "center",
          gap: 18,
          paddingVertical: 8,
        }}
      >
        <View style={{ alignItems: "center", gap: 5 }}>
          <View style={{ alignSelf: "stretch" }}>
            <Aurora
              size={rail ? 132 : 108}
              dark={dark}
              still={v.still || !!sheet || focus}
            />
          </View>
          <Text
            style={[
              s.title,
              { fontSize: 32, letterSpacing: -1.3, textAlign: "center" },
            ]}
          >
            {temporary
              ? "Midlertidig chat"
              : v.greet && name
                ? "Hei, " + name + "!"
                : "Hei!"}
          </Text>
          <Text style={[s.body, { textAlign: "center" }]}>
            {temporary
              ? "Samtalen lagres ikke på enheten."
              : "Hva skal vi utforske?"}
          </Text>
        </View>
        {v.suggest && (
          <View
            style={{
              marginHorizontal: 6,
              marginTop: 8,
              ...(rail && { maxWidth: 460, width: "90%", alignSelf: "center" }),
            }}
          >
            {[0, 3, 1].map((n, i) => {
              const Icon = sourceIcons[n],
                label = [
                  "Hva skjer i dag?",
                  "Finn de siste filene mine",
                  "Hvor er pakkene mine?",
                ][i];
              return (
                <Animated.View
                  key={n}
                  entering={
                    reduce
                      ? undefined
                      : FadeInDown.delay(70 * i)
                          .duration(260)
                          .easing(Easing.bezier(0.23, 1, 0.32, 1))
                  }
                >
                  <Tap
                    name={label}
                    go={() => ask(label, true)}
                    style={[
                      s.row,
                      {
                        minHeight: 54,
                        borderRadius: 0,
                        gap: 14,
                        borderBottomWidth: i === 2 ? 0 : 1,
                        borderColor: "#8882",
                      },
                    ]}
                  >
                    <View
                      style={{
                        padding: 8,
                        borderRadius: 12,
                        backgroundColor: colors[n] + "1c",
                      }}
                    >
                      <Icon color={colors[n]} size={18} />
                    </View>
                    <Text
                      style={[s.body, { flex: 1, fontSize: 15, color: ink }]}
                    >
                      {label}
                    </Text>
                    <ArrowUpRight color={muted} size={17} />
                  </Tap>
                </Animated.View>
              );
            })}
          </View>
        )}
      </Animated.View>
    );
  }
  function bubble(t: Turn) {
    const r = result(t),
      saved = v.stars.includes(t.id);
    return (
      <View
        key={t.id}
        onLayout={(e) => {
          if (!phone && anchor.current === t.id)
            scroll.current?.scrollTo({
              y: Math.max(0, e.nativeEvent.layout.y - 12),
              animated: false,
            });
        }}
        style={{ gap: 15 }}
      >
        <View
          style={{
            alignSelf: "flex-end",
            maxWidth: "89%",
            padding: 14,
            ...(phone && { paddingVertical: 10, paddingHorizontal: 16 }),
            borderRadius: 22,
            borderBottomRightRadius: phone ? 24 : 6,
            backgroundColor: phone
              ? dark
                ? "#1c2e41"
                : "#dfedff"
              : dark
                ? "#332e42"
                : "#ece5fc",
          }}
        >
          {!!t.file && <Text style={s.small}>{t.file}</Text>}
          <Text
            selectable
            style={[s.body, { color: ink, fontSize: v.large ? 20 : 16 }]}
          >
            {t.q}
          </Text>
        </View>
        {(!phone || busy === t.id || v.details) && (
          <Activity
            key={busy === t.id ? "active" : "finished"}
            turn={t}
            stage={busy === t.id ? stage : null}
            dark={dark}
            still={v.still}
            details={v.details}
            started={started}
            seconds={
              t.elapsedMs === undefined || t.generation
                ? undefined
                : Math.floor(t.elapsedMs / 1000)
            }
          />
        )}
        {client&&busy===t.id&&!!t.reply&&<Text selectable style={[s.body,{color:ink}]}>{t.reply}</Text>}
        {busy !== t.id && (
          <Animated.View
            entering={reduce ? undefined : FadeIn.duration(180)}
            style={{ gap: 12 }}
          >
            {rail && viewing && selectedTurn?.id === t.id ? (
              <Text selectable style={[s.body, { color: ink }]}>
                {r.graph
                  ? r.data.body
                  : r.code
                    ? r.code[3]
                    : r.template
                      ? r.template.slice(2, 4).join(" · ")
                      : r.text}
              </Text>
            ) : r.template && !r.graph && !t.blocked && !r.code ? (
              <ServiceCard
                index={r.idx}
                dark={dark}
                open={show}
                rows={r.data.rows}
              />
            ) : (
              <Text
                selectable
                style={[
                  s.body,
                  {
                    color: ink,
                    fontSize: v.large ? 20 : 16,
                    lineHeight: v.large ? 29 : 24,
                    ...(phone && { fontWeight: "500" }),
                  },
                ]}
              >
                {r.text}
              </Text>
            )}
            {r.graph &&
              !t.blocked &&
              !(viewing && selectedTurn?.id === t.id) && <Graph dark={dark} />}
            {rail && !t.blocked && (r.template || r.graph || r.code) && (
              <Tap
                name="Vis resultat"
                go={() =>
                  viewing && selectedTurn?.id === t.id
                    ? fullscreen(true)
                    : openPreview(t.id)
                }
                style={[
                  s.row,
                  {
                    alignSelf: "flex-start",
                    paddingHorizontal: 12,
                    borderWidth: 1,
                    borderColor: "#8883",
                    borderRadius: 14,
                  },
                ]}
              >
                <PanelRightOpen size={17} color={muted} />
                <Text style={{ fontSize: 14, color: ink }}>
                  {viewing && selectedTurn?.id === t.id
                    ? "Vis i fullskjerm"
                    : r.code
                      ? "Vis kode"
                      : r.graph
                        ? "Vis diagram"
                        : "Vis resultat"}
                </Text>
              </Tap>
            )}
            <Cards hits={t.hits}/>
            {client?.tools.memory&&!temporary&&!!t.reply&&!t.failed&&<SaveNote key={t.id+t.reply.length} client={client} text={t.reply}/>}
            {t.blocked && row("Velg kilder", Cloud, () => show("Skjold Cloud"))}
            {t.generation && t.elapsedMs !== undefined && (
              <View
                testID="local-metrics"
                style={[
                  s.row,
                  { flexWrap: "wrap", gap: 12, paddingHorizontal: 2 },
                ]}
              >
                <View style={[s.row, { gap: 5 }]}>
                  <Clock3 size={14} color={muted} />
                  <Text style={[s.small, { fontVariant: ["tabular-nums"] }]}>
                    Svartid{" "}
                    {t.elapsedMs < 100
                      ? "< 0,1"
                      : (t.elapsedMs / 1000).toFixed(1).replace(".", ",")}{" "}
                    s
                  </Text>
                </View>
                <View style={[s.row, { gap: 5 }]}>
                  <Gauge size={15} color={muted} />
                  <Text style={[s.small, { fontVariant: ["tabular-nums"] }]}>
                    {t.generation.tokensPerSecond.toFixed(1).replace(".", ",")}{" "}
                    tokens/s{t.generation.demo ? " (demo)" : ""}
                  </Text>
                </View>
              </View>
            )}
            <View style={s.row}>
              <Tap name="Kopier" go={() => clipboard(r.text, t.id)}>
                {copied === t.id ? (
                  <Check color={accent} />
                ) : (
                  <Copy color={muted} size={18} />
                )}
              </Tap>
              {!temporary && (
                <Tap
                  name={saved ? "Fjern bokmerke" : "Lagre"}
                  go={() =>
                    change({
                      stars: saved
                        ? v.stars.filter((id) => id !== t.id)
                        : [t.id, ...v.stars],
                    })
                  }
                >
                  <Bookmark
                    color={saved ? accent : muted}
                    fill={saved ? accent : "transparent"}
                    size={19}
                  />
                </Tap>
              )}
              <Tap name="Prøv igjen" go={() => ask(t.q, t.sample, t)}>
                <RotateCw size={18} color={muted} />
              </Tap>
              <Tap
                name="Rediger spørsmål"
                go={() => {
                  write(t.q);
                  attach(t.file || "");
                  input.current?.focus();
                }}
              >
                <SquarePen color={muted} size={18} />
              </Tap>
            </View>
          </Animated.View>
        )}
      </View>
    );
  }
  function pages() {
    return (
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 22, gap: 10 }}
      >
        {!phone && (
          <Text style={[s.title, { fontSize: 32, letterSpacing: -1.3 }]}>
            {tab === 2 ? "Glimt Code" : tabs[tab]}
          </Text>
        )}
        {tab === 1 ? (
          <>
            {row(
              "Skjold Cloud",
              Cloud,
              () => show("Skjold Cloud"),
              v.cloud.join(", ") || "Velg datakilder",
              colors[3],
            )}
            {heading("Prøv med eksempeldata")}
            {examples.map(([n, q], i) =>
              row(n, sourceIcons[i], () => ask(q, true), q, colors[i]),
            )}
            {row(
              "Leveringsstatistikk",
              ChartLine,
              () => ask(prompts[3], true),
              "Seks måneder med pakkedata",
              colors[0],
            )}
          </>
        ) : tab === 2 ? (
          <>
            <Text style={s.body}>Utforsk kode med eksempler fra Skjold.</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: 10 }}
            >
              {snippets.map((x, i) => (
                <Tap
                  name={x[1]}
                  key={x[1]}
                  go={() => pick(i)}
                  style={{
                    borderRadius: 23,
                    paddingHorizontal: 16,
                    backgroundColor: i === code ? ink : panel,
                  }}
                >
                  <Text style={{ color: i === code ? bg : ink }}>{x[1]}</Text>
                </Tap>
              ))}
            </ScrollView>
            <Animated.View
              key={code}
              entering={reduce ? undefined : FadeIn.duration(180)}
              style={{
                backgroundColor: "#17151f",
                borderRadius: 22,
                padding: 18,
                gap: 16,
              }}
            >
              <View style={s.row}>
                <Text style={[s.title, { color: "#fff", flex: 1 }]}>
                  {snippets[code][0]}
                </Text>
                <Tap
                  name="Kopier kode"
                  go={() => clipboard(snippets[code][2], "code")}
                >
                  {copied === "code" ? (
                    <Check color="#ffb58c" />
                  ) : (
                    <Copy size={19} color="#fff" />
                  )}
                </Tap>
              </View>
              <Text
                selectable
                style={{
                  fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
                  fontSize: 14,
                  color: "#cbbfff",
                  lineHeight: 23,
                }}
              >
                {snippets[code][2]}
              </Text>
            </Animated.View>
            {row(
              "Forklar koden",
              SquareCode,
              () => ask("Forklar koden · " + snippets[code][0], true),
              "Åpne i chatten",
              accent,
            )}
          </>
        ) : (
          <>
            {field("Søk i bokmerker", term, search)}
            {heading("Lagrede svar · " + stars.length)}
            {stars
              .filter(({ t }) => matches(t.q + " " + result(t).text))
              .map(({ t, c }) =>
                row(
                  t.q,
                  Bookmark,
                  () => visit(c.id, false, t.id),
                  result(t).text,
                  accent,
                  t.id,
                ),
              )}
            {!stars.length ? (
              <>
                <Text style={s.body}>
                  Trykk på bokmerket under et svar for å samle det her.
                </Text>
                {row("Utforsk tjenester", Layers, () => jump(1))}
              </>
            ) : (
              !stars.some(({ t }) => matches(t.q + " " + result(t).text)) && (
                <Text style={s.body}>Ingen treff.</Text>
              )
            )}
            {heading("Festede samtaler")}
            {v.chats.filter((c) => c.pinned && matches(c.title)).map(chatRow)}
            {!v.chats.some((c) => c.pinned) &&
              row(
                "Åpne samtaler",
                MessagesSquare,
                () => show("Meny"),
                "Fest en samtale fra menyen med tre prikker.",
              )}
          </>
        )}
      </ScrollView>
    );
  }
  function content() {
    switch (sheet) {
      case "Meny":
        return (
          <>
            {field("Søk i samtaler", term, search)}
            {row("Ny samtale", SquarePen, () => visit())}
            {row(
              "Midlertidig chat",
              Shield,
              () => visit("", true),
              "Uten historikk eller bokmerker",
            )}
            {results.some((c) => c.pinned) && heading("Festet")}
            {results.filter((c) => c.pinned).map(chatRow)}
            {heading(term ? "Søkeresultater" : "Siste samtaler")}
            {results.filter((c) => !c.pinned).map(chatRow)}
            {!results.length && (
              <Text style={s.body}>
                {term ? "Ingen treff." : "Samtalene dine vises her."}
              </Text>
            )}
            {row(
              "Innstillinger",
              Settings,
              () => show("Innstillinger"),
              v.name,
            )}
          </>
        );
      case "Samtale":
        return (
          selected && (
            <>
              {field("Navn på samtalen", title, rename)}
              {row("Lagre navn", Check, () =>
                update({ title: title.trim() || selected.title }),
              )}
              {row(selected.pinned ? "Løsne" : "Fest samtalen", Pin, () =>
                update({ pinned: !selected.pinned }),
              )}
              {row(
                "Slett samtale",
                Trash2,
                () => show("Slette samtalen?"),
                "",
                "#ef6565",
              )}
            </>
          )
        );
      case "Slette samtalen?":
        return (
          <>
            <Text style={s.body}>
              «{selected?.title}» og tilhørende bokmerker fjernes fra denne
              enheten.
            </Text>
            {row(
              "Slett",
              Trash2,
              () => {
                change({
                  chats: v.chats.filter((c) => c.id !== target),
                  stars: v.stars.filter(
                    (id) => !selected?.turns.some((t) => t.id === id),
                  ),
                });
                if (current === target) visit();
                else show("Meny");
              },
              "",
              "#ef6565",
            )}
            {row("Avbryt", X, () => show("Meny"))}
          </>
        );
      case "Modell":
        return (
          <>
            <Text style={s.small}>{client?(options.length?client.base:"Ingen modeller. Sjekk Tjenester i Skjold OS."):"Demo · Modellene sender ingen data"}</Text>
            {options.map(({ name: n, provider, group }, i) => (
              <React.Fragment key={n}>
                {i > 0 && options[i - 1].group !== group && heading(group)}
                <Tap
                  name={n}
                  go={() => {
                    change({ model: n });
                    show();
                  }}
                  style={[s.row, s.line, { paddingVertical: 8 }]}
                >
                  {i ? <Mark name={provider} /> : brand}
                  <Text style={[s.body, { flex: 1, color: ink }]}>{n}</Text>
                  {model.name === n && <Check color={accent} size={20} />}
                </Tap>
              </React.Fragment>
            ))}
            {row("Tilkoblinger", SlidersHorizontal, () => show("Tilkoblinger"))}
            {row(
              "Skjold Cloud",
              Cloud,
              () => show("Skjold Cloud"),
              v.cloud.join(", ") || "Velg kilder",
            )}
          </>
        );
      case "Legg til":
        if(client)return <>{row("Skjold Cloud",Cloud,()=>show("Skjold Cloud"),"Kilder og minne")}</>
        return (
          <>
            {row(
              "Skjold Cloud",
              Cloud,
              () => show("Skjold Cloud"),
              "Velg kilder",
            )}
            {row(
              "Fil fra Drive",
              FolderClosed,
              () => show("Eksempelfiler"),
              "Legg ved en eksempel­fil",
            )}
            {row(
              "Bilde",
              ImageIcon,
              () => show("Eksempelbilder"),
              "Velg et eksempelbilde",
            )}
            {row(phone ? "Prosjekter" : "Tjenester", Layers, () => jump(1))}
            {row("Glimt Code", SquareCode, () => jump(2))}
          </>
        );
      case "Eksempelfiler":
      case "Eksempelbilder":
        return (
          <>
            {(sheet === "Eksempelfiler"
              ? ["Reiseplan.pdf", "Budsjett.xlsx"]
              : ["Fjelltur.jpg", "Kvittering.jpg"]
            ).map((f) =>
              row(
                f,
                sheet === "Eksempelfiler" ? FolderClosed : ImageIcon,
                () => {
                  attach(f);
                  show();
                  input.current?.focus();
                },
                "Eksempel",
              ),
            )}
          </>
        );
      case "Diktering":
        return (
          <>
            <Aurora dark={dark} still={v.still} size={82} />
            <Text style={[s.title, { textAlign: "center", fontSize: 23 }]}>
              «Hvordan blir været i Oslo?»
            </Text>
            <Text style={[s.body, { textAlign: "center", marginVertical: 12 }]}>
              Taleeksempel uten mikrofon. Rediger teksten før du sender.
            </Text>
            {row(
              "Sett inn tekst",
              AudioLines,
              () => {
                write((draft + " Hvordan blir været i Oslo?").trim());
                show();
                input.current?.focus();
              },
              "",
              accent,
            )}
          </>
        );
      default:
        return detail ? (
          <>
            <Text style={s.title}>{detail.eta}</Text>
            <Text selectable style={s.body}>
              {detail.detail}
            </Text>
            {heading(detail.carrier + " · " + detail.id)}
            {detail.events.map((e) => (
              <Text key={e} style={[s.body, s.line]}>
                {e}
              </Text>
            ))}
          </>
        ) : (
          <Text style={s.body}>Marker teksten og kopier manuelt.</Text>
        );
    }
  }
  const { rail, width, expanded: startsOpen } = useLayout();
  const phone = !rail && !framed && Platform.OS !== "ios";
  const [sideOpen, setSideOpen] = useState<boolean | undefined>();
  const [sideSize, setSideSize] = useState(266);
  const fold =
    rail &&
    (width < 820 ||
      (width < 1000 && Platform.OS === "android") ||
      (web && width === 840)) &&
    Platform.OS !== "ios";
  const [foldSize, resizeFold] = useState(0);
  const [filter, setFilter] = useState("");
  const [onlyPinned, pinFilter] = useState(false);
  const surface = dark ? "#191919" : "#fff",
    chip = dark ? "#2a2a2a" : "#e8e7e3";
  const round = { borderRadius: 24, backgroundColor: chip };
  const frame = dark ? "#0a0a0a" : "#eeeDE9";
  const [previewId, preview] = useState("");
  const [full, fullscreen] = useState(false);
  const [all, showAll] = useState(false);
  const selectedTurn = chat?.turns.find((t) => t.id === previewId);
  const viewing =
    rail &&
    tab === 0 &&
    selectedTurn &&
    !selectedTurn.blocked &&
    selectedTurn.id !== busy;
  const big = !!viewing && (full || width < 700);
  const expanded =
    (sideOpen ?? (!fold && startsOpen)) && (!viewing || width >= 1100);
  const clampWidth = (n: number) =>
    fold
      ? Math.max(266, Math.min(n, width - 294))
      : Math.max(210, Math.min(n, 350, width - (viewing ? 790 : 390)));
  const sidebar = fold
    ? expanded
      ? clampWidth(foldSize || Math.floor((width + 76) / 2))
      : 76
    : expanded
      ? clampWidth(sideSize)
      : 64;
  const maxChat = width - sidebar;
  const drag = useRef({ x: 0, w: 0 });
  function closePreview() {
    preview("");
    fullscreen(false);
  }
  function openPreview(id: string) {
    preview(id);
    fullscreen(false);
  }
  function toggleSidebar() {
    if (viewing && width < 1100) closePreview();
    setSideOpen(!expanded);
  }
  function adjust(delta: number) {
    const next = drag.current.w + delta;
    (fold ? resizeFold : setSideSize)(clampWidth(next));
  }
  React.useEffect(() => {
    if (!web || !rail) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (sheet) show();
        else if (full && width >= 700) fullscreen(false);
        else closePreview();
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || sheet) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        show("Meny");
      } else if (key === "b") {
        e.preventDefault();
        toggleSidebar();
      } else if (key === "o" && e.shiftKey) {
        e.preventDefault();
        visit();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  React.useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (sheet) show();
        else if (big && width >= 700) fullscreen(false);
        else if (viewing) closePreview();
        else if (tab) setTab(0);
        else if (chat || temporary) visit();
        else return false;
        return true;
      },
    );
    return () => subscription.remove();
  }, [sheet, tab, chat, temporary, big, width, viewing]);
  const grip = (
    <>
      {" "}
      {expanded && (
        <View
          accessible
          {...(web
            ? { onMouseDown: (e: MouseEvent) => e.preventDefault() }
            : {})}
          accessibilityRole="adjustable"
          accessibilityLabel="Bredde på sidepanel"
          accessibilityValue={{
            now: Math.round(sidebar),
            min: fold ? 266 : 210,
            max: clampWidth(fold ? width : 350),
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) =>
            (fold ? resizeFold : setSideSize)(
              clampWidth(
                sidebar + (e.nativeEvent.actionName === "increment" ? 24 : -24),
              ),
            )
          }
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => {
            drag.current = { x: e.nativeEvent.pageX, w: sidebar };
          }}
          onResponderMove={(e) => adjust(e.nativeEvent.pageX - drag.current.x)}
          onResponderRelease={(e) =>
            adjust(e.nativeEvent.pageX - drag.current.x)
          }
          style={{
            position: "absolute",
            top: "16%",
            bottom: "16%",
            width: 18,
            right: fold ? -9 : -8,
            zIndex: 4,
            alignItems: "center",
            justifyContent: "center",
            ...(web
              ? ({ cursor: "col-resize", touchAction: "none" } as any)
              : {}),
          }}
        >
          <View
            style={{
              width: 3,
              height: 40,
              borderRadius: 4,
              backgroundColor: fold ? "#888b" : "#8885",
            }}
          />
        </View>
      )}
    </>
  );
  function foldNavigation() {
    const list = v.chats
      .filter(
        (c) =>
          (!onlyPinned || c.pinned) &&
          c.title.toLowerCase().includes(filter.trim().toLowerCase()),
      )
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
    return (
      <View
        testID="sidebar"
        style={{ width: sidebar, flexDirection: "row", zIndex: 3 }}
      >
        <View
          style={{
            width: 76,
            alignItems: "center",
            paddingVertical: 8,
            gap: 7,
          }}
        >
          <Tap
            name="Ny samtale"
            go={() => visit()}
            style={{ ...round, backgroundColor: ink }}
          >
            <Plus color={frame} size={24} />
          </Tap>
          <Tap name="Søk i samtaler" go={() => show("Meny")} style={round}>
            <Search size={20} color={ink} />
          </Tap>
          {[MessagesSquare, Layers, SquareCode, Bookmark].map((Icon, i) => (
            <Tap
              key={i}
              name={tabs[i]}
              go={() => {
                if (i === 0 && tab === 0) toggleSidebar();
                else jump(i);
              }}
              style={{
                width: 64,
                borderRadius: 26,
                backgroundColor: tab === i ? chip : "transparent",
              }}
            >
              <Icon
                size={21}
                color={tab === i ? ink : muted}
                strokeWidth={tab === i ? 2.5 : 1.6}
              />
            </Tap>
          ))}
          <View style={{ flex: 1 }} />
          <Tap
            name="Innstillinger"
            go={() => show("Innstillinger")}
            style={{ ...round, backgroundColor: "#d97651" }}
          >
            <Text style={{ color: "#fff", fontWeight: "700" }}>
              {name[0]?.toUpperCase() || "G"}
            </Text>
          </Tap>
        </View>
        {expanded && (
          <Animated.View
            entering={reduce ? undefined : FadeIn.duration(170)}
            style={{ flex: 1, marginRight: 6 }}
          >
            <View style={[s.row, { height: 60, gap: 6, paddingHorizontal: 4 }]}>
              <Tap name="Skjul samtaleliste" go={toggleSidebar} style={round}>
                <AlignLeft color={ink} size={19} />
              </Tap>
              <View
                style={[
                  s.row,
                  round,
                  { flex: 1, height: 44, paddingHorizontal: 10, gap: 5 },
                ]}
              >
                <Search color={muted} size={16} />
                <TextInput
                  accessibilityLabel="Filtrer samtaler"
                  placeholder="Søk i samtaler"
                  placeholderTextColor={muted}
                  value={filter}
                  onChangeText={setFilter}
                  style={{ flex: 1, color: ink, fontSize: 14, minWidth: 0 }}
                />
                {!!filter && (
                  <Pressable
                    onPress={() => setFilter("")}
                    accessibilityLabel="Tøm søk"
                  >
                    <X color={ink} size={16} />
                  </Pressable>
                )}
              </View>
              <Tap
                name={onlyPinned ? "Vis alle samtaler" : "Vis festede"}
                go={() => pinFilter(!onlyPinned)}
                style={round}
              >
                <SlidersHorizontal
                  color={onlyPinned ? accent : ink}
                  size={17}
                />
              </Tap>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={{
                backgroundColor: surface,
                borderRadius: 25,
                marginBottom: 10,
              }}
              contentContainerStyle={{ padding: 10, gap: 3 }}
            >
              {list.map((c) => {
                const stamp = parseInt(
                  c.turns.at(-1)?.id.slice(0, 8) || "",
                  36,
                );
                const age = (Date.now() - stamp) / 60000;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={c.title}
                    key={c.id}
                    onPress={() => visit(c.id)}
                    onLongPress={() => manage(c)}
                    style={({ pressed }) => [
                      s.row,
                      {
                        minHeight: 48,
                        paddingHorizontal: 11,
                        borderRadius: 12,
                        backgroundColor:
                          pressed || chat?.id === c.id ? chip : "transparent",
                      },
                    ]}
                  >
                    {c.pinned && <Pin size={14} color={accent} />}
                    <Text
                      style={{
                        color: ink,
                        fontSize: 15,
                        fontWeight: "500",
                        flex: 1,
                      }}
                      numberOfLines={1}
                    >
                      {c.title}
                    </Text>
                    <Text style={s.small}>
                      {age < 1
                        ? "nå"
                        : age < 60
                          ? Math.floor(age) + "m"
                          : age < 1440
                            ? Math.floor(age / 60) + "t"
                            : new Date(stamp).toLocaleDateString("nb-NO", {
                                day: "numeric",
                                month: "short",
                              })}
                    </Text>
                  </Pressable>
                );
              })}
              {!list.length && (
                <Text style={[s.small, { padding: 12 }]}>
                  {filter
                    ? "Ingen treff"
                    : onlyPinned
                      ? "Ingen festede samtaler"
                      : "Nye samtaler vises her."}
                </Text>
              )}
            </ScrollView>
          </Animated.View>
        )}
        {grip}
      </View>
    );
  }
  function navigation() {
    const item = (
      n: string,
      I: typeof Settings,
      fn: () => void,
      active = false,
    ) => (
      <Tap
        key={n}
        name={n}
        go={fn}
        style={[
          s.row,
          {
            paddingHorizontal: expanded ? 10 : 0,
            justifyContent: expanded ? "flex-start" : "center",
            backgroundColor: active ? "#88888820" : "transparent",
            borderRadius: 11,
            gap: 12,
            minHeight: 44,
          },
        ]}
      >
        <I size={20} color={ink} strokeWidth={1.65} />
        {expanded && (
          <Text
            style={{
              fontSize: 15,
              fontWeight: active ? "600" : "400",
              color: ink,
            }}
          >
            {n}
          </Text>
        )}
      </Tap>
    );
    const recent = v.chats.filter((c) => !c.pinned);
    const pinned = v.chats.filter((c) => c.pinned);
    return (
      <View
        testID="sidebar"
        style={{
          width: sidebar,
          backgroundColor: dark ? "#17171a" : "#f2f1ef",
          borderRightWidth: 1,
          borderColor: "#8882",
          paddingHorizontal: expanded ? 12 : 9,
          paddingVertical: 10,
          gap: 6,
        }}
      >
        <View
          style={[
            s.row,
            { justifyContent: expanded ? "space-between" : "center" },
          ]}
        >
          {expanded && (
            <Text
              style={{
                fontFamily: serif,
                fontSize: 26,
                color: ink,
                letterSpacing: -1,
                marginLeft: 10,
              }}
            >
              Glimt
            </Text>
          )}
          <Tap
            name={expanded ? "Skjul sidepanel" : "Vis sidepanel"}
            go={toggleSidebar}
          >
            <PanelLeft size={21} color={muted} />
          </Tap>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Tap
            name="Ny samtale"
            go={() => visit()}
            style={[
              s.row,
              {
                justifyContent: expanded ? "flex-start" : "center",
                paddingHorizontal: expanded ? 8 : 0,
                gap: 10,
                marginBottom: 4,
              },
            ]}
          >
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: 15,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "#d87452",
              }}
            >
              <Plus size={19} color="white" />
            </View>
            {expanded && (
              <Text style={{ fontSize: 15, fontWeight: "500", color: ink }}>
                Ny samtale
              </Text>
            )}
          </Tap>
          {item("Søk i samtaler", Search, () => show("Meny"))}
          {item(
            "Chat",
            MessagesSquare,
            () => {
              if (!expanded && tab === 0) toggleSidebar();
              else jump(0);
            },
            tab === 0,
          )}
          {item("Tjenester", Layers, () => jump(1), tab === 1)}
          {item("Code", SquareCode, () => jump(2), tab === 2)}
          {item("Bibliotek", Bookmark, () => jump(3), tab === 3)}
          {expanded && (
            <>
              {!!pinned.length && (
                <>
                  <View style={{ paddingHorizontal: 10 }}>
                    {heading("Festet")}
                  </View>
                  {pinned.map(chatRow)}
                </>
              )}
              <View style={{ paddingHorizontal: 10 }}>
                {heading("Siste samtaler")}
              </View>
              {recent.slice(0, all ? undefined : 8).map(chatRow)}
              {!recent.length && (
                <Text style={[s.small, { padding: 10, lineHeight: 20 }]}>
                  Nye samtaler vises her.
                </Text>
              )}
              {recent.length > 8 && (
                <Tap name="Vis flere samtaler" go={() => showAll(!all)}>
                  <Text style={s.small}>{all ? "Vis færre" : "Vis alle"}</Text>
                </Tap>
              )}
            </>
          )}
        </ScrollView>
        <Tap
          name="Innstillinger"
          go={() => show("Innstillinger")}
          style={[
            s.row,
            {
              paddingHorizontal: expanded ? 7 : 0,
              justifyContent: expanded ? "flex-start" : "center",
            },
          ]}
        >
          <View
            style={{
              backgroundColor: dark ? "#434246" : "#dfdeda",
              borderRadius: 20,
              width: 34,
              height: 34,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: ink, fontWeight: "600" }}>
              {(name || "G")[0].toUpperCase()}
            </Text>
          </View>
          {expanded && (
            <>
              <Text
                style={{ flex: 1, color: ink, fontSize: 15 }}
                numberOfLines={1}
              >
                {name || "Innstillinger"}
              </Text>
              <ChevronDown size={16} color={muted} />
            </>
          )}
        </Tap>
        {grip}{" "}
      </View>
    );
  }
  function outputPanel(turn: Turn) {
    const r = result(turn);
    const label = r.graph
      ? "Leveringsstatistikk"
      : r.code?.[0] || r.template?.[0] || "Svar";
    return (
      <Animated.View
        entering={reduce ? undefined : FadeIn.duration(180)}
        testID="output-panel"
        style={[
          {
            width: Math.max(296, Math.min(580, Math.floor(maxChat * 0.48))),
            backgroundColor: dark ? "#17171a" : "#f4f3f1",
            borderLeftWidth: 1,
            borderColor: "#8883",
          },
          big && { ...S.absoluteFill, width: "100%", zIndex: 10 },
        ]}
      >
        <View
          style={[
            s.row,
            {
              paddingHorizontal: 14,
              paddingVertical: 8,
              borderBottomWidth: 1,
              borderColor: "#8882",
            },
          ]}
        >
          <Text style={[s.title, { flex: 1, fontSize: 16 }]} numberOfLines={1}>
            {label}
          </Text>
          {width >= 700 && (
            <Tap
              name={full ? "Tilbake til delt visning" : "Fullskjerm"}
              go={() => fullscreen(!full)}
            >
              {full ? (
                <Minimize2 size={18} color={ink} />
              ) : (
                <Maximize2 size={18} color={ink} />
              )}
            </Tap>
          )}
          <Tap name="Lukk resultat" go={closePreview}>
            <X size={20} color={ink} />
          </Tap>
        </View>
        <ScrollView
          contentContainerStyle={{
            padding: big ? 36 : 16,
            gap: 18,
            width: "100%",
            alignSelf: "center",
            maxWidth: 860,
          }}
        >
          <Text style={s.small}>Eksempel · {turn.model}</Text>
          <Text
            style={{
              color: ink,
              fontFamily: serif,
              fontSize: big ? 34 : 24,
              letterSpacing: -0.6,
            }}
          >
            {turn.q}
          </Text>
          {r.graph ? (
            <Graph dark={dark} />
          ) : r.code ? (
            <Text
              selectable
              style={{
                fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
                fontSize: big ? 17 : 14,
                lineHeight: 24,
                color: ink,
                backgroundColor: bg,
                padding: 16,
                borderRadius: 15,
              }}
            >
              {r.code[2]}
            </Text>
          ) : r.template ? (
            <ServiceCard
              index={r.idx}
              dark={dark}
              open={show}
              rows={r.data.rows}
            />
          ) : null}
          <Text selectable style={[s.body, { color: ink }]}>
            {r.text}
          </Text>
          <Tap
            name="Kopier resultat"
            go={() => clipboard(r.code?.[2] || r.text, "output")}
            style={[
              s.row,
              {
                alignSelf: "flex-start",
                paddingHorizontal: 12,
                backgroundColor: bg,
              },
            ]}
          >
            {copied === "output" ? (
              <Check color={muted} size={17} />
            ) : (
              <Copy color={muted} size={17} />
            )}
            <Text style={s.small}>Kopier</Text>
          </Tap>
        </ScrollView>
      </Animated.View>
    );
  }
  function tabletHome() {
    if (fold)
      return (
        <View
          style={{
            flexGrow: 1,
            justifyContent: "center",
            alignItems: "center",
            gap: 15,
            paddingVertical: 14,
          }}
        >
          <Image
            source={require("./glimt.png")}
            style={{ width: 44, height: 44, borderRadius: 22 }}
          />
          <Text
            style={{
              fontFamily: serif,
              color: ink,
              textAlign: "center",
              fontSize: 26,
              lineHeight: 31,
              letterSpacing: -0.65,
              fontWeight: "600",
            }}
          >
            {temporary
              ? "Midlertidig chat"
              : v.greet && name
                ? "Hei, " + name
                : "Velkommen til Glimt"}
          </Text>
          <Tap
            name="Velg eksempel"
            go={() => client?show("Skjold Cloud"):jump(1)}
            style={{
              ...round,
              marginTop: 12,
              paddingHorizontal: 16,
              minHeight: 36,
            }}
          >
            <Text style={{ fontSize: 13, color: ink }}>
              {client?"Skjold Cloud":"Demo · Prøv et eksempel"}
            </Text>
          </Tap>
        </View>
      );
    return (
      <View
        style={{
          flexGrow: 1,
          alignItems: "center",
          justifyContent: "center",
          paddingVertical: 18,
          gap: 26,
        }}
      >
        <View style={{ alignItems: "center", gap: 16 }}>
          <Image
            source={require("./glimt.png")}
            style={{ width: 52, height: 52, borderRadius: 26 }}
          />
          <Text
            style={{
              color: ink,
              fontFamily: serif,
              textAlign: "center",
              fontSize: maxChat > 590 ? 40 : 32,
              lineHeight: maxChat > 590 ? 49 : 40,
              letterSpacing: -1.1,
            }}
          >
            {temporary
              ? "Midlertidig chat"
              : v.greet && name
                ? "Hei, " + name
                : "Hva kan jeg hjelpe med?"}
          </Text>
        </View>
        {temporary && (
          <Text style={s.body}>Samtalen lagres ikke på enheten.</Text>
        )}
        {v.suggest && (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "center",
              maxWidth: 570,
              gap: 9,
            }}
          >
            {[
              ["Dagen min", 0],
              ["Finn filer", 3],
              ["Spor pakker", 1],
              ["Lag et diagram", 5],
            ].map(([text, num]) => {
              const n = Number(num),
                Icon = sourceIcons[n] || ChartColumn;
              return (
                <Tap
                  key={text}
                  name={String(text)}
                  go={() => ask(n === 5 ? prompts[3] : examples[n][1], true)}
                  style={[
                    s.row,
                    {
                      paddingHorizontal: 15,
                      borderWidth: 1,
                      borderColor: "#8884",
                      borderRadius: 23,
                      minHeight: 43,
                    },
                  ]}
                >
                  <Icon size={17} color={muted} />
                  <Text style={{ color: ink, fontSize: 14 }}>{text}</Text>
                </Tap>
              );
            })}
          </View>
        )}
      </View>
    );
  }
  function tabletComposer() {
    return (
      <View
        style={{
          borderRadius: 24,
          paddingTop: 10,
          paddingHorizontal: 12,
          paddingBottom: 9,
          marginHorizontal: fold ? 14 : 18,
          marginVertical: fold ? 14 : 16,
          borderWidth: 1,
          borderColor: dark ? "#ffffff24" : "#0002",
          backgroundColor: dark ? (fold ? "#212121" : "#282828") : "#fff",
          boxShadow: "0 3px 14px #0000000c",
        }}
      >
        {!!file && (
          <Tap name="Fjern vedlegg" go={() => attach("")} style={s.row}>
            <Text style={s.body}>{file}</Text>
            <X size={16} color={muted} />
          </Tap>
        )}
        <TextInput
          ref={input}
          accessibilityLabel="Melding"
          placeholder={
            fold
              ? "Spør Glimt"
              : chat
                ? "Svar Glimt …"
                : "Hva kan jeg hjelpe med?"
          }
          placeholderTextColor={muted}
          value={draft}
          onChangeText={write}
          multiline={!v.enter}
          returnKeyType={v.enter ? "send" : "default"}
          onSubmitEditing={() => {
            if (v.enter) ask(draft);
          }}
          onFocus={() => {
            anchor.current = "";
            setFocus(true);
          }}
          onBlur={() => setFocus(false)}
          style={[
            s.field,
            {
              maxHeight: 110,
              minHeight: 50,
              fontSize: v.large ? 20 : 17,
              paddingHorizontal: 8,
            },
          ]}
        />
        <View style={[s.row, { gap: 3 }]}>
          <Tap
            style={fold ? round : undefined}
            name="Legg til"
            go={() => show("Legg til")}
          >
            <Plus size={22} color={ink} />
          </Tap>
          {!fold && (
            <Tap name="Skjold Cloud" go={() => show("Skjold Cloud")}>
              <Cloud size={20} color={v.cloud.length ? accent : muted} />
            </Tap>
          )}
          {!fold && <View style={{ flex: 1 }} />}
          <Tap
            name="Velg modell"
            go={() => show("Modell")}
            style={[
              s.row,
              {
                maxWidth: "51%",
                gap: 5,
                paddingHorizontal: 6,
                ...(fold && { ...round, paddingHorizontal: 11, flexShrink: 1 }),
              },
            ]}
          >
            <Text
              style={{
                color: ink,
                fontSize: 14,
                flexShrink: 1,
                fontWeight: "500",
              }}
              numberOfLines={1}
            >
              {model.name === "Auto"
                ? "Auto · Demo"
                : fold && maxChat < 410
                  ? model.name.split(" · ").pop()
                  : model.name}
            </Text>
            <ChevronDown size={15} color={muted} />
          </Tap>
          {fold && <View style={{ flex: 1 }} />}
          <Tap
            name={busy ? "Vis svar" : draft.trim() ? "Send" : "Diktering"}
            go={() =>
              busy
                ? finish(busy, started)
                : draft.trim()
                  ? ask(draft)
                  : show("Diktering")
            }
            style={{
              backgroundColor: draft.trim() && !busy ? "#d87452" : ink,
              borderRadius: 23,
            }}
          >
            {busy ? (
              <ChevronDown color={bg} size={22} />
            ) : draft.trim() ? (
              <ArrowUp color="#fff" size={22} />
            ) : (
              <AudioLines color={bg} size={20} />
            )}
          </Tap>
        </View>
      </View>
    );
  }
  const drawer = sheet === "Meny" && !fold;
  const settings = [
    ...(phone
      ? [
          "Konto",
          "Utseende",
          "Personvern",
          "Modeller",
          "Forbruk",
          "Om Glimt",
          "Samtaler",
        ]
      : []),
    "Innstillinger",
    "Skjold Cloud",
    "Tilkoblinger",
  ].includes(sheet);
  return (
    <KeyboardAvoidingView
      style={{
        flex: 1,
        backgroundColor: fold
          ? frame
          : rail
            ? dark
              ? "#202020"
              : "#faf9f6"
            : bg,
      }}
      behavior={web ? undefined : "padding"}
    >
      <View style={{ flex: 1 }}>
      {phone ? (
        <AndroidPhone
          {...{
            prefs,
            dark,
            chat,
            tab,
            temporary,
            jump,
            visit,
            show,
            sheet,
            draft,
            write,
            file,
            ask,
            busy,
            name,
            input,
            scroll,
            anchor,
            bubble,
            pages,
          }}
          detach={() => attach("")}
          model={model.name}
          finish={() => finish(busy, started)}
        />
      ) : (
        <View style={{ flex: 1, flexDirection: "row" }}>
          {rail && (fold ? foldNavigation() : navigation())}
          <View style={{ flex: 1, minWidth: 0, alignItems: "center" }}>
            <View
              style={{
                flex: 1,
                width: "100%",
                maxWidth: 820,
                ...(fold && {
                  paddingRight: 10,
                  paddingLeft: expanded ? 6 : 0,
                  paddingBottom: 10,
                }),
              }}
            >
              {rail ? (
                <View
                  style={[
                    s.row,
                    fold
                      ? { paddingHorizontal: 8, height: 60, gap: 7 }
                      : {
                          paddingHorizontal: 15,
                          paddingVertical: 10,
                          minHeight: 64,
                        },
                  ]}
                >
                  {fold && (
                    <Tap
                      name={expanded ? "Skjul sidepanel" : "Vis sidepanel"}
                      go={toggleSidebar}
                      style={round}
                    >
                      <PanelLeft color={ink} size={20} />
                    </Tap>
                  )}
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      fontSize: 16,
                      color: ink,
                      fontWeight: "500",
                    }}
                  >
                    {tab
                      ? tabs[tab]
                      : temporary
                        ? "Midlertidig chat"
                        : chat?.title || ""}
                  </Text>
                  {chat ? (
                    <Tap
                      name="Samtalevalg"
                      style={fold ? round : undefined}
                      go={() => (temporary ? visit() : manage(chat))}
                    >
                      <MoreHorizontal color={ink} size={21} />
                    </Tap>
                  ) : (
                    <Tap
                      style={fold ? round : undefined}
                      name="Midlertidig chat"
                      go={() => visit("", !temporary)}
                    >
                      <Shield color={temporary ? accent : muted} size={20} />
                    </Tap>
                  )}
                  {fold ? (
                    <Tap
                      name="Skjold Cloud"
                      style={round}
                      go={() => show("Skjold Cloud")}
                    >
                      <Cloud
                        size={19}
                        color={v.cloud.length ? accent : muted}
                      />
                    </Tap>
                  ) : (
                    <Tap name="Start ny chat" go={() => visit()}>
                      <SquarePen color={ink} size={20} />
                    </Tap>
                  )}
                </View>
              ) : (
                <>
                  {" "}
                  <View
                    style={[
                      s.row,
                      { paddingHorizontal: 17, paddingVertical: 7 },
                    ]}
                  >
                    {action(
                      rail ? "Midlertidig chat" : "Meny",
                      () => (rail ? visit("", true) : show("Meny")),
                      rail ? (
                        <Shield size={21} color={ink} />
                      ) : (
                        <AlignLeft size={21} color={ink} />
                      ),
                    )}
                    <Tap
                      name="Velg modell"
                      go={() => show("Modell")}
                      style={{ flex: 1, gap: 2 }}
                    >
                      <View
                        style={{
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={[s.title, { fontSize: 18 }]}>
                          {temporary ? "Midlertidig" : "Glimt"}
                        </Text>
                        <ChevronDown
                          size={14}
                          color={muted}
                          style={{ position: "absolute", right: -19 }}
                        />
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[s.small, { fontSize: 12 }]}
                      >
                        {model.name === "Auto"
                          ? "Auto · Demo"
                          : model.group + " · " + model.name + (client?"":" · Demo")}
                      </Text>
                    </Tap>
                    {rail
                      ? action(
                          "Skjold-kilder",
                          () => show("Skjold Cloud"),
                          <Cloud color={ink} size={21} />,
                        )
                      : chat && tab === 0
                        ? action(
                            "Ny samtale",
                            () => visit(),
                            <SquarePen color={ink} size={20} />,
                          )
                        : action(
                            "Innstillinger",
                            () => show("Innstillinger"),
                            <Settings color={ink} size={20} />,
                          )}
                  </View>
                </>
              )}
              <Animated.View
                key={tab}
                entering={reduce ? undefined : FadeIn.duration(180)}
                style={{
                  flex: 1,
                  ...(fold && {
                    backgroundColor: surface,
                    borderRadius: 26,
                    overflow: "hidden",
                  }),
                }}
              >
                {tab === 0 ? (
                  <>
                    <ScrollView
                      ref={scroll}
                      onLayout={() => {
                        if (focus && chat && !anchor.current)
                          scroll.current?.scrollToEnd({ animated: false });
                      }}
                      keyboardShouldPersistTaps="handled"
                      showsVerticalScrollIndicator={false}
                      contentContainerStyle={{
                        flexGrow: 1,
                        paddingHorizontal: 22,
                        paddingVertical: 12,
                        gap: 22,
                      }}
                      onContentSizeChange={() => {
                        if (chat && !anchor.current)
                          scroll.current?.scrollToEnd({ animated: !reduce });
                      }}
                    >
                      {chat
                        ? chat.turns.map(bubble)
                        : rail
                          ? tabletHome()
                          : home()}
                    </ScrollView>
                    {rail ? (
                      tabletComposer()
                    ) : (
                      <Glass
                        dark={dark}
                        style={{
                          marginHorizontal: 14,
                          ...(!web && {
                            backgroundColor: dark ? "#282732cc" : "#ffffffcc",
                            borderWidth: 1,
                            borderColor: "#9993",
                          }),
                          marginTop: 6,
                          marginBottom: 5,
                          borderRadius: 30,
                          padding: 7,
                        }}
                      >
                        {!!file && (
                          <Tap
                            name="Fjern vedlegg"
                            go={() => attach("")}
                            style={s.row}
                          >
                            <Text style={s.body}>{file}</Text>
                            <X size={16} color={muted} />
                          </Tap>
                        )}
                        <View style={[s.row, { gap: 2 }]}>
                          <Tap name="Legg til" go={() => show("Legg til")}>
                            <Plus size={23} color={ink} />
                          </Tap>
                          <TextInput
                            ref={input}
                            accessibilityLabel="Melding"
                            value={draft}
                            placeholder="Spør Glimt"
                            placeholderTextColor={muted}
                            onChangeText={write}
                            multiline={!v.enter}
                            returnKeyType={v.enter ? "send" : "default"}
                            onSubmitEditing={() => {
                              if (v.enter) ask(draft);
                            }}
                            onFocus={() => setFocus(true)}
                            onBlur={() => setFocus(false)}
                            style={[
                              s.field,
                              {
                                flex: 1,
                                minWidth: 0,
                                maxHeight: 112,
                                fontSize: v.large ? 19 : 16,
                              },
                            ]}
                          />
                          <Tap
                            name="Skjold Cloud"
                            go={() => show("Skjold Cloud")}
                          >
                            <Cloud
                              size={21}
                              color={v.cloud.length ? accent : muted}
                            />
                            {!!v.cloud.length && (
                              <Text
                                style={{
                                  position: "absolute",
                                  right: 2,
                                  top: 2,
                                  color: accent,
                                  fontSize: 11,
                                }}
                              >
                                {v.cloud.length}
                              </Text>
                            )}
                          </Tap>
                          <Tap
                            name={
                              busy
                                ? "Vis svar"
                                : draft.trim()
                                  ? "Send"
                                  : "Diktering"
                            }
                            go={() => {
                              if (busy) {
                                finish(busy, started);
                              } else if (draft.trim()) ask(draft);
                              else show("Diktering");
                            }}
                            style={{ backgroundColor: ink, borderRadius: 24 }}
                          >
                            {busy ? (
                              <ChevronDown size={22} color={bg} />
                            ) : draft.trim() ? (
                              <ArrowUp size={23} color={bg} />
                            ) : (
                              <AudioLines size={21} color={bg} />
                            )}
                          </Tap>
                        </View>
                      </Glass>
                    )}
                  </>
                ) : (
                  pages()
                )}
              </Animated.View>
              {!rail && (web || !focus) && (
                <BottomTabs dark={dark} tabs={tabs} tab={tab} jump={jump} />
              )}
            </View>
          </View>
          {viewing && selectedTurn && outputPanel(selectedTurn)}
        </View>
      )}
      {settings ? (
        <Preferences
          dark={dark}
          initialPage={sheet === "Innstillinger" ? "" : sheet}
          prefs={prefs}
          close={() => show()}
          saved={stars.length}
          count={v.chats.reduce((a, c) => a + c.turns.length, 0)}
        />
      ) : (
        !!sheet && (
          <View
            style={[
              S.absoluteFill,
              {
                justifyContent: drawer
                  ? "flex-start"
                  : rail
                    ? "center"
                    : "flex-end",
                backgroundColor: "#0007",
              },
            ]}
          >
            <Pressable
              accessibilityLabel="Lukk bakgrunn"
              onPress={() => show()}
              style={S.absoluteFill}
            />
            <Animated.View
              key={sheet}
              accessibilityViewIsModal
              entering={
                reduce
                  ? undefined
                  : (drawer ? SlideInLeft : SlideInDown)
                      .duration(300)
                      .easing(Easing.bezier(0.32, 0.72, 0, 1))
              }
              style={[
                s.sheet,
                rail &&
                  !drawer && {
                    width: 480,
                    alignSelf: "center",
                    maxHeight: "90%",
                    borderRadius: 30,
                  },
                drawer && {
                  width: rail ? 380 : "90%",
                  height: "100%",
                  maxHeight: "100%",
                  borderTopLeftRadius: 0,
                  borderBottomRightRadius: 30,
                },
              ]}
            >
              <View style={s.row}>
                {drawer && brand}
                <Text
                  numberOfLines={1}
                  style={[s.title, { fontSize: 22, flex: 1 }]}
                >
                  {drawer ? "Glimt" : sheet}
                </Text>
                <Tap name="Lukk" go={() => show()}>
                  <X color={ink} size={21} />
                </Tap>
              </View>
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {content()}
              </ScrollView>
            </Animated.View>
          </View>
        )
      )}
      </View>
    </KeyboardAvoidingView>
  );
}
export default function App() {
  const prefs = usePrefs();
  const system = useColorScheme();
  const dark =
    prefs.values.theme === "System"
      ? system === "dark"
      : prefs.values.theme === "Mørkt";
  const { rail, width } = useLayout();
  const bg =
    !rail && !framed && Platform.OS !== "ios"
      ? dark
        ? "#0b0b0b"
        : "#f0efed"
      : rail &&
          (width < 820 ||
            (width < 1000 && Platform.OS === "android") ||
            (web && width === 840)) &&
          Platform.OS !== "ios"
        ? dark
          ? "#0a0a0a"
          : "#eeede9"
        : rail
          ? dark
            ? "#202020"
            : "#faf9f6"
          : dark
            ? night.bg
            : light.bg;
  const [ready, error] = useFonts({ Manrope: require("./Manrope.ttf") });
  if (!prefs.ready || (!ready && !error)) return null;
  return (
    <SafeAreaProvider>
      <StatusBar style={dark ? "light" : "dark"} />
      <SafeAreaView style={{ flex: 1, backgroundColor: bg }}>
        <Frame dark={dark}>
          <Demo dark={dark} prefs={prefs} />
        </Frame>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const tabSize = 46,
  tabGap = 20,
  inset = 7;
const icons = [MessagesSquare, Layers, SquareCode, Bookmark];

function TabIcon({
  position,
  index,
  dark,
}: {
  position: SharedValue<number>;
  index: number;
  dark: boolean;
}) {
  const Icon = icons[index];
  const contrast = useAnimatedStyle(() => ({
    opacity: Math.min(
      1,
      Math.max(0, (0.42 - Math.abs(position.value - index)) * 6),
    ),
  }));
  return (
    <View style={{ width: 21, height: 21 }}>
      <Icon size={21} color={dark ? "#f6f6f7" : "#202122"} strokeWidth={1.6} />
      <Animated.View style={[S.absoluteFill, contrast]}>
        <Icon
          size={21}
          color={dark ? "#202122" : "#f6f6f7"}
          strokeWidth={1.6}
        />
      </Animated.View>
    </View>
  );
}

function BottomTabs({
  dark,
  tabs,
  tab,
  jump,
}: {
  dark: boolean;
  tabs: string[];
  tab: number;
  jump: (i: number) => void;
}) {
  const position = useSharedValue(tab);
  const stretch = useSharedValue(0);
  const reduced = useReducedMotion();
  React.useEffect(() => {
    const distance = Math.abs(tab - position.value);
    if (reduced || distance < 0.001) {
      position.value = tab;
      stretch.value = 0;
      return;
    }
    const duration = 300 + Math.min(3, distance) * 35;
    position.value = withTiming(tab, {
      duration,
      easing: Easing.bezier(0.32, 0.72, 0, 1),
    });
    stretch.value = 0;
    stretch.value = withTiming(1, { duration, easing: Easing.linear });
  }, [tab, reduced, position, stretch]);
  const slide = useAnimatedStyle(() => {
    const swell = Math.sin(Math.PI * Math.pow(stretch.value, 0.62));
    return {
      transform: [
        { translateX: position.value * (tabSize + tabGap) },
        { scaleX: 1 + 0.26 * swell },
        { scaleY: 1 - 0.08 * swell },
      ],
    };
  });
  return (
    <Glass
      dark={dark}
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "center",
        marginVertical: 8,
        borderRadius: 34,
        gap: tabGap,
        padding: inset,
      }}
    >
      <Animated.View
        testID="tab-indicator"
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            left: inset,
            top: inset,
            width: tabSize,
            height: tabSize,
            borderRadius: tabSize / 2,
            backgroundColor: dark ? "#fffffff5" : "#242426",
            boxShadow: "0 2px 5px #0002",
            overflow: "hidden",
          },
          slide,
        ]}
      >
        <LinearGradient
          colors={["#ffffff38", "#ffffff00", "#ffffff12"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={S.absoluteFill}
        />
      </Animated.View>
      {tabs.map((title, i) => (
        <Tap
          key={title}
          name={title}
          go={() => jump(i)}
          style={{ width: tabSize, height: tabSize, borderRadius: tabSize / 2 }}
        >
          <TabIcon position={position} index={i} dark={dark} />
        </Tap>
      ))}
    </Glass>
  );
}
