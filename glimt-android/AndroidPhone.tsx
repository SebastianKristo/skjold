import {Core} from "./Core";
import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  Pressable,
  Image,
  ScrollView,
  TextInput,
  Keyboard,
  Platform,
  Share,
  StyleSheet as S,
  BackHandler,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedStyle,
  withTiming,
  FadeIn,
  SlideInLeft,
  useReducedMotion,
} from "react-native-reanimated";
import {
  AlignLeft,
  Smartphone,
  SquarePen,
  EllipsisVertical,
  Search,
  ListFilter,
  MessagesSquare,
  Archive,
  SquareCode,
  Copy,
  Plus,
  Mic,
  AudioLines,
  ArrowUp,
  ChevronDown,
  Settings,
  Pin,
  Trash2,
  Check,
  X,
  Cloud,
  Layers,
  FolderPlus,
  Folder,
  Share2,
  List,
  Shield,
  UserRound,
  Palette,
  Plug,
  Info,
  Gauge,
  ChevronLeft,
  Code2,
  Terminal,
  GitBranch,
  Braces,
  Square,
  Grid2X2,
} from "lucide-react-native";
import { Chat, Turn, result, snippets } from "./conversations";
import { usePrefs } from "./Preferences";
import { prompts } from "./data";
type Props = {
  dark: boolean;
  prefs: ReturnType<typeof usePrefs>;
  chat?: Chat;
  temporary: boolean;
  tab: number;
  jump: (n: number) => void;
  visit: (id?: string, temp?: boolean, turn?: string) => void;
  show: (s?: string) => void;
  sheet: string;
  draft: string;
  write: (s: string) => void;
  file: string;
  detach: () => void;
  ask: (s: string, sample?: boolean) => void;
  model: string;
  busy: string;
  finish: () => void;
  name: string;
  input: React.RefObject<TextInput | null>;
  scroll: React.RefObject<ScrollView | null>;
  anchor: React.MutableRefObject<string>;
  bubble: (t: Turn) => React.ReactNode;
  pages: () => React.ReactNode;
};
const row = { flexDirection: "row", alignItems: "center" } as const;
const middle = { alignItems: "center", justifyContent: "center" } as const;
const tabs = ["Chat", "Prosjekter", "Code", "Bibliotek"];
export default function AndroidPhone({
  dark,
  prefs,
  chat,
  temporary,
  tab,
  jump,
  visit,
  show,
  sheet,
  draft,
  write,
  file,
  detach,
  ask,
  model,
  busy,
  finish,
  name,
  input,
  scroll,
  anchor,
  bubble,
  pages,
}: Props) {
  const { values: v, change } = prefs;
  const client=React.useContext(Core);
  const ink = dark ? "#efefef" : "#171719",
    muted = dark ? "#a5a5a5" : "#64646a",
    surface = dark ? "#191919" : "#fff",
    frame = dark ? "#0b0b0b" : "#f0efed",
    chip = dark ? "#303030" : "#e5e4e2",
    card = dark ? "#202020" : "#f6f5f3";
  const [panel, setPanel] = useState(""),
    [query, setQuery] = useState(""),
    [searching, enableSearch] = useState(false),
    [selected, select] = useState<string[]>([]),
    [more, expand] = useState(false),
    [reverse, sort] = useState(false),
    [folded, collapse] = useState(false),
    [keyboard, typing] = useState(
      () => Platform.OS === "android" && Keyboard.isVisible(),
    ),
    [writing, setWriting] = useState(false),
    [detail, openDetail] = useState(""),
    [compact, shrink] = useState(false);
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  const drawerOpen = panel === "drawer";
  const backdrop = useAnimatedStyle(() => ({
    transform: [{ scale: withTiming(drawerOpen ? 0.93 : 1, { duration: reduce ? 0 : 220 }) }],
    borderRadius: withTiming(drawerOpen ? 26 : 0, { duration: reduce ? 0 : 220 }),
  }));
  const drawerControl = {
    backgroundColor: dark ? "#343434" : chip,
    borderColor: dark ? "#484848" : "#d6d6d6",
    borderWidth: 1,
  };
  const editing = writing && !panel && !sheet;
  function latest() {
    if (chat && !anchor.current)
      scroll.current?.scrollToEnd({ animated: false });
  }
  function startWriting() {
    setWriting(true);
    anchor.current = "";
    requestAnimationFrame(latest);
  }
  const positions = useRef<Record<string, number>>({});
  const label = { color: ink, fontSize: 16, fontWeight: "600" } as const;
  const sub = { color: muted, fontSize: 14, fontWeight: "500" } as const;
  function open(p = "", q = "") {
    Keyboard.dismiss();
    setWriting(false);
    setQuery(q);
    setPanel(p);
    enableSearch(false);
    if (!p || p === "prefs") select([]);
    shrink(false);
  }
  function close() {
    if (selected.length && panel === "drawer") select([]);
    else if (panel === "prefs") open("drawer");
    else if (panel === "delete" || panel === "project") open("drawer");
    else if (panel) open();
    else {
      openDetail("");
      enableSearch(false);
      setQuery("");
    }
  }
  useEffect(() => {
    if (sheet || (!panel && !detail && !searching)) return;
    const b = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => b.remove();
  });
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", () => {
        typing(true);
        setWriting(!!input.current?.isFocused());
      }),
      b = Keyboard.addListener("keyboardDidHide", () => {
        typing(false);
        setWriting(false);
      });
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  useEffect(() => {
    setWriting(false);
    if (!tab) openDetail("");
    enableSearch(false);
    setQuery("");
  }, [tab]);
  function route(n: number) {
    open();
    openDetail("");
    jump(n);
  }
  function load(c?: Chat) {
    open();
    visit(c?.id);
  }
  function icon(
    n: string,
    I: typeof Plus,
    fn: () => void,
    style: any = {},
    color = ink,
  ) {
    return (
      <Pressable
        key={n}
        accessibilityRole="button"
        accessibilityLabel={n}
        onPress={fn}
        style={({ pressed }) => [
          middle,
          { width: 44, height: 44, borderRadius: 25, backgroundColor: chip },
          style,
          pressed && { opacity: 0.55 },
        ]}
      >
        <I size={21} color={color} strokeWidth={1.9} />
      </Pressable>
    );
  }
  function item(
    n: string,
    I: typeof Plus,
    fn: () => void,
    red = false,
    extra = "",
    id = n,
  ) {
    return (
      <Pressable
        key={id}
        accessibilityLabel={n}
        accessibilityRole="button"
        onPress={fn}
        style={({ pressed }) => [
          row,
          {
            minHeight: 48,
            gap: 12,
            paddingHorizontal: drawerOpen ? 0 : 14,
            backgroundColor: pressed ? "#8883" : "transparent",
          },
        ]}
      >
        <I size={drawerOpen ? 24 : 19} color={red ? "#f67c7c" : muted} />
        <Text
          numberOfLines={1}
          style={{
            ...label,
            flex: 1,
            color: red ? "#ff8585" : ink,
            fontSize: drawerOpen ? 17 : 15,
          }}
        >
          {n}
        </Text>
        {!!extra && <Text style={sub}>{extra}</Text>}
      </Pressable>
    );
  }
  function field(h: string, focus = false) {
    return (
      <TextInput
        autoFocus={focus}
        placeholder={h}
        accessibilityLabel={h}
        placeholderTextColor={muted}
        value={query}
        onChangeText={setQuery}
        style={{
          ...label,
          backgroundColor: chip,
          ...(drawerOpen && drawerControl),
          minHeight: 44,
          borderRadius: 24,
          paddingHorizontal: 16,
          minWidth: 0,
          flexGrow: 1,
          flexShrink: 1,
        }}
      />
    );
  }
  function pill(n: string, fn: () => void) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={n}
        onPress={fn}
        style={[
          middle,
          {
            alignSelf: "center",
            paddingHorizontal: 22,
            height: 44,
            borderRadius: 24,
            backgroundColor: ink,
          },
        ]}
      >
        <Text style={{ ...label, color: frame, fontSize: 15 }}>{n}</Text>
      </Pressable>
    );
  }
  const matches = (s: string) =>
    s.toLowerCase().includes(query.trim().toLowerCase());
  const chosen = v.chats.filter((c) => selected.includes(c.id));
  const patch = (fields: Partial<Chat>) => {
    change({
      chats: v.chats.map((c) =>
        selected.includes(c.id) ? { ...c, ...fields } : c,
      ),
    });
    open();
  };
  const groups = Array.from(
    new Set(v.chats.map((c) => c.project).filter((n): n is string => !!n)),
  );
  const filtered = v.chats.filter((c) =>
    !query || matches(c.title + " " + c.turns.map((t) => t.q).join(" ")),
  );
  const recent = filtered.filter((c) => !c.pinned);
  if (reverse) recent.reverse();
  const pinned = filtered.filter((c) => c.pinned);
  const previewCount = 7;
  function chatItem(c: Chat) {
    const active = chat?.id === c.id && !selected.length;
    const mobile = /\b(android|iphone|ios|mobil|app|mobile)\b/i.test(c.title);
    const SymbolIcon = mobile ? Smartphone
      : c.turns.some((t) => result(t).code) ? Code2
      : c.project ? Folder : Pin;

    const toggle = () =>
      select(
        selected.includes(c.id)
          ? selected.filter((id) => id !== c.id)
          : [...selected, c.id],
      );
    return (
      <Pressable
        key={c.id}
        accessibilityLabel={c.title}
        accessibilityRole="button"
        accessibilityState={{
          selected: selected.length ? selected.includes(c.id) : active,
        }}
        onLongPress={toggle}
        onPress={() =>
          selected.length ? toggle() : active && tab === 0 ? open() : load(c)
        }
        style={({ pressed }) => [
          row,
          {
            gap: 16,
            paddingHorizontal: 12,
            marginHorizontal: -12,
            minHeight: 48,
            borderRadius: 14,
            backgroundColor: pressed
              ? "#8885"
              : active
                ? dark
                  ? "#414141"
                  : "#dededc"
                : "transparent",
          },
        ]}
      >
        {selected.length ? (
          selected.includes(c.id) ? (
            <Check
              size={19}
              color="white"
              style={{ backgroundColor: "#2580df", borderRadius: 5 }}
            />
          ) : (
            <Square color={muted} size={19} />
          )
        ) : c.pinned ? (
          <SymbolIcon size={24} color={mobile ? "#ef7070" : muted} strokeWidth={1.7} />
        ) : null}
        <Text numberOfLines={1} style={{ ...label, flex: 1, fontSize: 17 }}>
          {c.title}
        </Text>
      </Pressable>
    );
  }
  function drawer() {
    const sub = { color: muted, fontSize: 15, fontWeight: "600" } as const;
    const allPinned = chosen.every((c) => c.pinned);
    return (
      <Animated.View
        entering={reduce ? undefined : SlideInLeft.duration(220)}
        style={{
          height: "100%",
          width: "87.5%",
          maxWidth: 410,
          borderTopRightRadius: 16,
          borderBottomRightRadius: 16,
          backgroundColor: dark ? "#111" : surface,
          paddingLeft: insets.left + 12,
          paddingRight: 12,
          paddingTop: insets.top + 4,
          paddingBottom: keyboard ? 8 : Math.max(12, insets.bottom),
          borderRightWidth: S.hairlineWidth,
          borderColor: "#8883",
        }}
      >
        <View style={[row, { minHeight: 58, gap: 3 }]}>
          {selected.length ? (
            <>
              {icon("Avslutt valg", X, () => select([]))}
              <Text style={{ ...label, flex: 1, paddingLeft: 5 }}>
                {selected.length} valgt
              </Text>
              {icon("Legg i prosjekt", Archive, () => open("project"))}
              {icon(
                "Slett valgte",
                Trash2,
                () => open("delete"),
                {},
                "#fa8888",
              )}
              {icon(allPinned ? "Løsne" : "Fest", Pin, () =>
                patch({ pinned: !allPinned }),
              )}
            </>
          ) : (
            <Text
              style={{
                color: ink,
                fontFamily: "serif",
                fontSize: 26,
                paddingLeft: 12,
                fontWeight: "600",
              }}
            >
              Glimt
            </Text>
          )}
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 5, paddingBottom: 20 }}
        >
          {(!query || !!pinned.length) && (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Festet"
                accessibilityState={{ expanded: !!query || !folded }}
                disabled={!!query}
                onPress={() => collapse(!folded)}
                style={[row, { height: 48, justifyContent: "space-between" }]}
              >
                <Text style={sub}>Festet</Text>
                {!query && <ChevronDown
                  color={muted}
                  size={18}
                  style={{
                    marginRight: 3,
                    transform: [{ rotate: folded ? "0deg" : "180deg" }],
                  }}
                />}
              </Pressable>
              {(!folded || !!query) && pinned.map(chatItem)}
              {!folded && !pinned.length && (
                <Text style={{ color: muted, fontSize: 14, lineHeight: 21 }}>
                  Hold inne en samtale og velg «Fest».
                </Text>
              )}
            </>
          )}
          <View
            style={[
              row,
              {
                justifyContent: "space-between",
                marginTop: !query || pinned.length ? 18 : 0,
              },
            ]}
          >
            <Text style={sub}>
              {reverse ? "Eldste først" : "Siste samtaler"}
            </Text>
            {icon("Bytt rekkefølge", ListFilter, () => sort(!reverse), {
              backgroundColor: "transparent", marginRight: -10,
            }, muted)}
          </View>
          {recent.slice(0, more || query ? undefined : previewCount).map(chatItem)}
          {!recent.length && !pinned.length && (
            <Text style={[sub, { marginVertical: 16 }]}>
              {query ? "Ingen treff" : "Nye samtaler vises her."}
            </Text>
          )}
          {recent.length > previewCount && !query && (
            <Pressable onPress={() => expand(!more)}>
              <Text style={[sub, { paddingVertical: 14 }]}>
                {more ? "Vis færre" : "Vis flere"}
              </Text>
            </Pressable>
          )}
          <Text style={[sub, { marginTop: 34, marginBottom: 12 }]}>Mer</Text>
          {item("Tilkoblinger", Plug, () => {
            open();
            show("Tilkoblinger");
          })}
          {item("Tjenester", Layers, () => {
            route(1);
            openDetail("services");
          })}
          {item("Skjold Cloud", Cloud, () => {
            open();
            show("Skjold Cloud");
          })}
          {item("Midlertidig chat", Shield, () => {
            open();
            visit("", true);
          })}
        </ScrollView>
        <View style={[row, { gap: 8, paddingHorizontal: 4, paddingTop: 4 }]}>
          {icon("Innstillinger", Settings, () => open("prefs"), drawerControl)}
          {field("Søk")}
          {icon(
            "Ny samtale",
            SquarePen,
            () => load(),
            { backgroundColor: ink },
            frame,
          )}
        </View>
      </Animated.View>
    );
  }
  function prefsPage() {
    const option = (n: string, I: typeof Plus) => item(n, I, () => show(n));
    return (
      <View style={{ flex: 1, backgroundColor: frame, paddingHorizontal: 12 }}>
        <View style={[row, { height: 62 }]}>
          {icon("Meny", AlignLeft, () => open("drawer"))}
          <Text style={{ ...label, flex: 1, paddingLeft: 12 }}>
            {compact ? "Innstillinger" : ""}
          </Text>
          {icon("Om Glimt", Info, () => show("Om Glimt"))}
        </View>
        <ScrollView
          onScroll={(e) => shrink(e.nativeEvent.contentOffset.y > 38)}
          scrollEventThrottle={32}
          contentContainerStyle={{ gap: 20, paddingBottom: 44 }}
        >
          <Text style={{ ...label, fontSize: 29, paddingLeft: 4 }}>
            Innstillinger
          </Text>
          <Pressable
            accessibilityLabel="Min profil"
            onPress={() => show("Konto")}
            style={[
              row,
              { backgroundColor: card, borderRadius: 17, padding: 15, gap: 12 },
            ]}
          >
            <View
              style={[
                middle,
                {
                  width: 44,
                  height: 44,
                  borderRadius: 24,
                  backgroundColor: chip,
                },
              ]}
            >
              <Text style={label}>{name[0] || "G"}</Text>
            </View>
            <View>
              <Text style={label}>{name || "Glimt"}</Text>
              <Text style={sub}>{client?client.base:"Lokal demoprofil"}</Text>
            </View>
          </Pressable>
          <View
            style={{
              backgroundColor: card,
              padding: 18,
              gap: 12,
              borderRadius: 17,
            }}
          >
            <Text style={label}>Modeller i Glimt</Text>
            <Text style={{ ...sub, lineHeight: 21 }}>
              Velg mellom lokale modeller og skymodeller. Svarene her er
              eksempler.
            </Text>
            <View style={{ alignSelf: "flex-start" }}>
              {pill("Velg modell", () => show("Modell"))}
            </View>
          </View>
          {[
            [option("Konto", UserRound), option("Forbruk", Gauge)],
            [
              option("Utseende", Palette),
              option("Samtaler", MessagesSquare),
              option("Modeller", SquareCode),
              option("Personvern", Shield),
            ],
            [option("Tilkoblinger", Plug), option("Skjold Cloud", Cloud)],
          ].map((g, i) => (
            <View
              key={i}
              style={{ borderRadius: 16, overflow: "hidden", gap: 2 }}
            >
              {g.map((el) => (
                <View
                  key={el.key}
                  style={{ backgroundColor: card, paddingVertical: 4 }}
                >
                  {el}
                </View>
              ))}
            </View>
          ))}
          {pill("Tilbake til Glimt", () => open())}
        </ScrollView>
      </View>
    );
  }
  function context() {
    const c = chat;
    return (
      <ScrollView
        style={{
          position: "absolute",
          top: 61,
          right: 13,
          maxHeight: "82%",
          width: 222,
          borderRadius: 25,
          borderWidth: 1,
          borderColor: "#8884",
          backgroundColor: chip,
        }}
        contentContainerStyle={{ paddingVertical: 10 }}
      >
        <Text
          numberOfLines={1}
          style={[sub, { marginHorizontal: 16, paddingVertical: 8 }]}
        >
          {c?.title || "Glimt"}
        </Text>
        {item("Velg modell", Layers, () => {
          open();
          show("Modell");
        })}
        {item("Skjold Cloud", Cloud, () => {
          open();
          show("Skjold Cloud");
        })}
        {c && !temporary && (
          <>
            <View style={{ height: 1, backgroundColor: "#8886", margin: 10 }} />
            {item(c.pinned ? "Løsne" : "Fest samtalen", Pin, () =>
              patch({ pinned: !c.pinned }),
            )}
            {item("Del", Share2, async () => {
              open();
              const message = c.turns
                .map((t) => t.q + "\n" + result(t).text)
                .join("\n\n");
              try {
                if (Platform.OS === "web") {
                  if (navigator.share) await navigator.share({ text: message });
                  else open("share", message);
                } else await Share.share({ message });
              } catch {}
            })}
            {item("Endre navn", SquarePen, () => open("rename", c.title))}
            {item("Samtaleoversikt", List, () => open("outline"))}
            {item("Søk i samtalen", Search, () => open("find"))}
            {item("Legg i prosjekt", Archive, () => open("project"))}
            <View style={{ height: 1, backgroundColor: "#8886", margin: 10 }} />
            {item("Slett samtale", Trash2, () => open("delete"), true)}
          </>
        )}
      </ScrollView>
    );
  }
  function dialog() {
    return (
      <View
        style={{
          width: "90%",
          maxHeight: "76%",
          alignSelf: "center",
          backgroundColor: card,
          borderRadius: 25,
          padding: 18,
          gap: 14,
        }}
      >
        <View style={row}>
          <Text style={{ ...label, flex: 1, fontSize: 19 }}>
            {
              {
                project: "Legg i prosjekt",
                rename: "Endre navn",
                delete:
                  selected.length === 1
                    ? "Slette samtalen?"
                    : "Slette " + selected.length + " samtaler?",
                outline: "Samtaleoversikt",
                find: "Søk i samtalen",
                share: "Kopier samtalen",
              }[panel]
            }
          </Text>
          {icon("Lukk", X, () => open())}
        </View>
        {["project", "rename", "find"].includes(panel) && (
          <View style={row}>
            {field(
              panel === "project"
                ? "Prosjektnavn"
                : panel === "find"
                  ? "Søk"
                  : "Navn på samtalen",
              true,
            )}
          </View>
        )}
        <ScrollView keyboardShouldPersistTaps="handled">
          {panel === "project" &&
            groups.map((n) => item(n, Folder, () => patch({ project: n })))}
          {panel === "share" && (
            <Text selectable style={label}>
              {query}
            </Text>
          )}
          {["outline", "find"].includes(panel) &&
            chat?.turns
              .filter((t) => matches(t.q + " " + result(t).text))
              .map((t) =>
                item(
                  t.q,
                  MessagesSquare,
                  () => {
                    open();
                    anchor.current = t.id;
                    scroll.current?.scrollTo({
                      y: positions.current[t.id] || 0,
                    });
                  },
                  false,
                  "",
                  t.id,
                ),
              )}
        </ScrollView>
        {panel === "delete" &&
          pill("Slett", () => {
            change({
              chats: v.chats.filter((c) => !selected.includes(c.id)),
              stars: v.stars.filter(
                (id) => !chosen.some((c) => c.turns.some((t) => t.id === id)),
              ),
            });
            if (chat && selected.includes(chat.id)) load();
            else open();
          })}
        {query.trim() && ["project", "rename"].includes(panel)
          ? pill("Lagre", () =>
              patch(
                panel === "project"
                  ? { project: query.trim() }
                  : { title: query.trim() },
              ),
            )
          : null}
      </View>
    );
  }
  function composer() {
    const button = { height: 36, width: 36 };
    return (
      <View
        testID="android-composer"
        style={{
          marginHorizontal: 14,
          marginVertical: editing ? 9 : 10,
          borderColor: editing ? (dark ? "#616161" : "#858585") : "#8885",
          borderWidth: 1,
          borderRadius: editing ? 20 : 32,
          backgroundColor: card,
          padding: 7,
        }}
      >
        {!!file && item(file, X, detach)}
        <View style={{ paddingBottom: editing ? 41 : 0 }}>
          <TextInput
            ref={input}
            accessibilityLabel="Melding"
            placeholder={tab === 3 ? "Lag noe med Glimt" : "Spør Glimt"}
            value={draft}
            onChangeText={write}
            onFocus={startWriting}
            onBlur={() => setWriting(false)}
            multiline={!v.enter}
            onSubmitEditing={() => {
              if (v.enter) ask(draft);
            }}
            returnKeyType={v.enter ? "send" : "default"}
            placeholderTextColor={muted}
            style={{
              ...label,
              fontSize: v.large ? 19 : 16,
              minHeight: editing ? 40 : 36,
              paddingLeft: editing ? 6 : 45,
              paddingRight: editing ? 6 : 87,
              paddingVertical: 7,
              maxHeight: 102,
              ...(Platform.OS === "web" ? { outlineWidth: 0 } : {}),
            }}
          />
          <View
            pointerEvents="box-none"
            style={[
              row,
              { position: "absolute", left: 0, right: 0, bottom: 0, gap: 7 },
            ]}
            {...(Platform.OS === "web"
              ? { onMouseDown: (e: MouseEvent) => e.preventDefault() }
              : {})}
          >
            {icon("Legg til", Plus, () => show("Legg til"), button)}
            {editing && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Velg modell i skrivefeltet"
                onPress={() => show("Modell")}
                style={({ pressed }) => [
                  row,
                  {
                    borderRadius: 22,
                    height: 36,
                    paddingHorizontal: 12,
                    backgroundColor: chip,
                    flexShrink: 1,
                    gap: 5,
                    opacity: pressed ? 0.6 : 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={{ ...label, fontSize: 13, flexShrink: 1 }}
                >
                  {model === "Auto" ? "Auto · Demo" : model.split(" · ").pop()}
                </Text>
                <ChevronDown color={muted} size={13} />
              </Pressable>
            )}
            <View pointerEvents="none" style={{ flex: 1 }} />
            {icon("Diktering", Mic, () => show("Diktering"), button)}
            {icon(
              busy ? "Vis svar" : draft.trim() ? "Send" : "Talemodus",
              busy ? ChevronDown : draft.trim() ? ArrowUp : AudioLines,
              () =>
                busy ? finish() : draft.trim() ? ask(draft) : show("Diktering"),
              { ...button, backgroundColor: ink },
              frame,
            )}
          </View>
        </View>
      </View>
    );
  }
  function projects() {
    if (detail === "services") return pages();
    const entries = groups.filter(matches);
    if (reverse) entries.reverse();
    return (
      <ScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
        <View
          style={{
            backgroundColor: card,
            borderRadius: 18,
            padding: 6,
            borderWidth: 1,
            borderColor: "#8883",
          }}
        >
          {item(
            "Skjold-tjenester",
            Layers,
            () => openDetail("services"),
            false,
            "Åpne",
          )}
        </View>
        {!!pinned.length && (
          <>
            <Text style={[sub, { padding: 9 }]}>Festet</Text>
            {pinned.map((c) =>
              item(c.title, Pin, () => load(c), false, "", c.id),
            )}
          </>
        )}
        <Text style={[sub, { padding: 9 }]}>
          {detail.slice(6) || "Alle prosjekter"}
        </Text>
        {detail
          ? v.chats
              .filter((c) => c.project === detail.slice(6) && matches(c.title))
              .map((c) =>
                item(c.title, MessagesSquare, () => load(c), false, "", c.id),
              )
          : entries.map((n) =>
              item(
                n,
                Folder,
                () => {
                  setQuery("");
                  enableSearch(false);
                  openDetail("group:" + n);
                },
                false,
                String(v.chats.filter((c) => c.project === n).length),
              ),
            )}
        {!groups.length && (
          <Text style={[sub, { lineHeight: 22, padding: 10 }]}>
            Velg «Legg i prosjekt» fra samtalemenyen for å samle samtaler her.
          </Text>
        )}
        {item("Velg samtaler", FolderPlus, () => open("drawer"))}
      </ScrollView>
    );
  }
  function library() {
    const saved = v.chats
      .flatMap((c) =>
        c.turns
          .filter(
            (t) => v.stars.includes(t.id) || result(t).graph || result(t).code,
          )
          .map((t) => ({ c, t })),
      )
      .filter(({ t }) => matches(t.q));
    if (reverse) saved.reverse();
    return (
      <ScrollView contentContainerStyle={{ padding: 14, gap: 12 }}>
        <View style={{ backgroundColor: chip, borderRadius: 23, padding: 5 }}>
          {item("Utforsk eksempler", Grid2X2, () => {
            route(1);
            openDetail("services");
          })}
        </View>
        {saved.map(({ c, t }) => (
          <Pressable
            key={t.id}
            accessibilityLabel={t.q}
            onPress={() => visit(c.id, false, t.id)}
            style={{
              padding: 16,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: "#8884",
              gap: 10,
              backgroundColor: card,
            }}
          >
            <View
              style={{
                padding: 18,
                height: 144,
                borderRadius: 14,
                overflow: "hidden",
                backgroundColor: result(t).code ? "#172333" : "#ece4d1",
              }}
            >
              <Text
                numberOfLines={5}
                style={{
                  lineHeight: 20,
                  fontFamily: result(t).code ? "monospace" : "serif",
                  color: result(t).code ? "#badde1" : "#312d2a",
                }}
              >
                {result(t).text}
              </Text>
            </View>
            <Text numberOfLines={1} style={label}>
              {t.q}
            </Text>
            <Text style={sub}>
              {result(t).code
                ? "Kode"
                : result(t).graph
                  ? "Diagram"
                  : "Bokmerke"}{" "}
              · {t.model}
            </Text>
          </Pressable>
        ))}
        {!saved.length && !query && (
          <Pressable
            accessibilityLabel="Lag et diagram"
            onPress={() => ask(prompts[3], true)}
            style={{
              padding: 16,
              borderRadius: 24,
              borderWidth: 1,
              borderColor: "#8884",
              gap: 12,
              backgroundColor: card,
            }}
          >
            <View
              style={{
                backgroundColor: "#202d40",
                height: 164,
                padding: 20,
                borderRadius: 16,
                gap: 10,
              }}
            >
              <Text style={{ color: "#d9eaff", fontWeight: "600" }}>
                Leveringer per måned
              </Text>
              <View
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "flex-end",
                  gap: 9,
                }}
              >
                {[3, 2, 5, 6, 4, 7].map((n, i) => (
                  <View
                    key={i}
                    style={{
                      height: n * 12,
                      flex: 1,
                      backgroundColor: i === 5 ? "#ffa77c" : "#9fc9ef",
                      borderRadius: 5,
                    }}
                  />
                ))}
              </View>
            </View>
            <Text style={label}>Lag et diagram</Text>
            <Text style={sub}>Eksempel · Pakkestatistikk</Text>
          </Pressable>
        )}
        {!saved.length && !!query && <Text style={sub}>Ingen treff</Text>}
      </ScrollView>
    );
  }
  function codePage() {
    if (detail === "code") return pages();
    return (
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, ...middle, gap: 18, padding: 26 }}
      >
        <View style={[row, { gap: 16 }]}>
          {[Code2, Braces].map((I, i) => (
            <I key={i} color="#8887" style={{ marginTop: i ? 36 : 0 }} />
          ))}
          <Image
            source={require("./glimt.png")}
            style={{ height: 74, width: 74, borderRadius: 37 }}
          />
          {[Terminal, GitBranch].map((I, i) => (
            <I key={i} color="#8887" style={{ marginBottom: i ? 32 : 0 }} />
          ))}
        </View>
        <Text style={{ ...label, fontSize: 19 }}>Bygg med Glimt Code</Text>
        <Text
          style={{ ...sub, fontSize: 16, lineHeight: 24, textAlign: "center" }}
        >
          Utforsk kodeeksempler fra Skjold og få dem forklart i chatten.
        </Text>
        {pill("Se kodeeksempler", () => openDetail("code"))}
      </ScrollView>
    );
  }
  const first = { borderTopRightRadius: 8, borderBottomRightRadius: 8 },
    last = { borderTopLeftRadius: 8, borderBottomLeftRadius: 8 };
  const heading = detail === "services" ? "Tjenester" : tabs[tab];
  return (
    <View style={{ flex: 1, backgroundColor: dark ? "#000" : frame }}>
      <Animated.View
        importantForAccessibility={drawerOpen ? "no-hide-descendants" : "auto"}
        style={[{ flex: 1, backgroundColor: frame, overflow: "hidden" }, backdrop]}
      >
      <View style={[row, { paddingHorizontal: 14, height: 62, gap: 2 }]}>
        {detail
          ? icon("Tilbake", ChevronLeft, () => openDetail(""))
          : icon("Meny", AlignLeft, () => open("drawer"))}
        <View style={{ flex: 1, paddingHorizontal: 10 }}>
          {!tab &&
            (chat || temporary ? (
              <Pressable
                accessibilityLabel="Velg modell"
                onPress={() => show("Modell")}
              >
                <Text numberOfLines={1} style={label}>
                  {temporary ? "Midlertidig chat" : chat?.title}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityLabel="Velg modell"
                onPress={() => show("Modell")}
                style={row}
              >
                <Text numberOfLines={1} style={{ ...label, flexShrink: 1 }}>
                  {model === "Auto" ? "Glimt" : model.split(" · ").pop()}
                </Text>
                <ChevronDown size={16} color={muted} />
              </Pressable>
            ))}
        </View>
        {!tab ? (
          <>
            {icon("Ny samtale", SquarePen, () => load(), first)}
            {icon(
              "Samtalevalg",
              EllipsisVertical,
              () => {
                select(chat ? [chat.id] : []);
                open("menu");
              },
              last,
            )}
          </>
        ) : tab !== 2 && !detail ? (
          <>
            {icon(
              "Søk",
              Search,
              () => {
                enableSearch(!searching);
                setQuery("");
              },
              first,
            )}
            {icon(
              "Bytt rekkefølge",
              ListFilter,
              () => sort(!reverse),
              last,
              reverse ? "#eb895f" : ink,
            )}
          </>
        ) : null}
      </View>
      {!!tab && (
        <Text
          style={{
            ...label,
            fontWeight: "700",
            fontSize: 28,
            paddingHorizontal: 15,
            paddingBottom: 12,
          }}
        >
          {heading}
        </Text>
      )}
      {!!tab && searching && (
        <View style={[row, { marginHorizontal: 14, marginBottom: 10 }]}>
          {field("Søk i " + heading.toLowerCase(), true)}
        </View>
      )}
      <View
        style={{
          flex: 1,
          backgroundColor: surface,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          overflow: "hidden",
          borderTopWidth: 1,
          borderColor: "#8883",
        }}
      >
        <Animated.View
          key={tab}
          entering={reduce ? undefined : FadeIn.duration(160)}
          style={{ flex: 1 }}
        >
          {tab === 0 ? (
            <ScrollView
              ref={scroll}
              onLayout={() => {
                if (editing) latest();
              }}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ flexGrow: 1, padding: 18, gap: 18 }}
              onContentSizeChange={() => {
                if (chat && !anchor.current)
                  scroll.current?.scrollToEnd({ animated: !reduce });
              }}
            >
              {chat ? (
                <>
                  {chat.turns.map((t) => (
                    <View
                      key={t.id}
                      onLayout={(e) => {
                        positions.current[t.id] = e.nativeEvent.layout.y;
                        if (anchor.current === t.id)
                          scroll.current?.scrollTo({
                            y: positions.current[t.id],
                            animated: false,
                          });
                      }}
                    >
                      {bubble(t)}
                    </View>
                  ))}
                  {!busy && (
                    <Text style={{ ...sub, fontSize: 12 }}>
                      Glimt kan ta feil. Svarene er eksempler.
                    </Text>
                  )}
                </>
              ) : (
                <View style={{ flexGrow: 1, ...middle, gap: 15 }}>
                  <Image
                    source={require("./glimt.png")}
                    style={{ width: 56, height: 56, borderRadius: 28 }}
                  />
                  <Text
                    style={{
                      fontFamily: "serif",
                      fontSize: 28,
                      color: ink,
                      textAlign: "center",
                    }}
                  >
                    {temporary
                      ? "Midlertidig chat"
                      : name && v.greet
                        ? "Hei, " + name
                        : "Velkommen til Glimt"}
                  </Text>
                  <Pressable
                    accessibilityLabel="Velg eksempel"
                    onPress={() => {
                      if(client)return show("Skjold Cloud");
                      route(1);
                      openDetail("services");
                    }}
                    style={{
                      backgroundColor: chip,
                      borderRadius: 24,
                      paddingVertical: 10,
                      paddingHorizontal: 16,
                    }}
                  >
                    <Text style={sub}>{client?"Skjold Cloud":"Demo · Prøv et eksempel"}</Text>
                  </Pressable>
                </View>
              )}
            </ScrollView>
          ) : tab === 1 ? (
            projects()
          ) : tab === 2 ? (
            codePage()
          ) : (
            library()
          )}
        </Animated.View>
        {(tab === 0 || tab === 3) && composer()}
        {!keyboard && !editing && (
          <View
            style={[
              row,
              {
                height: 62,
                justifyContent: "space-evenly",
                paddingHorizontal: 20,
              },
            ]}
          >
            {[MessagesSquare, Archive, SquareCode, Copy].map((I, i) =>
              icon(
                tabs[i],
                I,
                () => route(i),
                {
                  backgroundColor:
                    tab === i ? (dark ? "#292929" : "#e6e6e6") : "transparent",
                  width: "22%",
                },
                tab === i ? ink : muted,
              ),
            )}
          </View>
        )}
      </View>
      </Animated.View>
      {!!panel && (
        <View
          accessibilityViewIsModal
          style={[
            S.absoluteFill,
            { justifyContent: "center" },
            // Bare sidepanelet går ut til skjermkantene.
            // Når tastaturet vises, følger nedre kant allerede tastaturet.
            drawerOpen && {
              top: -insets.top, left: -insets.left, right: -insets.right,
              bottom: keyboard ? 0 : -insets.bottom,
            },
          ]}
        >
          <Pressable
            accessibilityLabel="Lukk bakgrunn"
            onPress={() => open()}
            style={[
              S.absoluteFill,
              { backgroundColor: panel === "menu" ? "transparent" : drawerOpen ? "#0006" : "#0009" },
            ]}
          />
          {panel === "drawer"
            ? drawer()
            : panel === "prefs"
              ? prefsPage()
              : panel === "menu"
                ? context()
                : dialog()}
        </View>
      )}
    </View>
  );
}
