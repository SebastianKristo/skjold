import { NativeTabs } from "../NativeApple";
import { useSheet, Handle } from "../Sheet";
import { Entrance } from "../Motion";
import LockPreview from "../LockPreview";
import Mark from "../Mark";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  withSpring,
  useReducedMotion,
  Easing,
  cancelAnimation,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Avatar from "../Avatar";
import Glass from "../Glass";
import React, { useState, useRef } from "react";
import {
  View,
  ScrollView,
  Image,
  useWindowDimensions,
  Platform,
} from "react-native";
import { BlurTargetView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  PanelLeft,
  ArrowUpRight,
  ArrowDownUp,
  Search,
  Bell,
  Plus,
  Package,
  Truck,
  House,
  Check,
  Archive,
  Boxes,
  MapPin,
} from "lucide-react-native";
import { router } from "expo-router";
import { feedback } from "../feedback";
import { useParcelRefresh } from "../ParcelRefresh";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
  ChevronLeft,
  ChevronRight,
  Store,
  Plane,
  Warehouse,
  ClipboardCheck,
} from "lucide-react-native";
import StatusArt from "../StatusArt";
import {
  statusColors,
  initial,
  Parcel,
  eta,
  status,
  kind,
  titles,
  history,
} from "../data";
import { useStore } from "../store";
import { Logo, Row, open, blue, lime, T, Tap } from "../ui";
import { useTheme } from "../theme";

function Featured({
  p,
  onOpen,
  cardWidth,
  active,
}: {
  p: Parcel;
  cardWidth: number;
  onOpen: () => void;
  active: boolean;
}) {
  const { s } = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const type = kind(p);
  const Transit =
    type === "plane"
      ? Plane
      : type === "hub"
        ? Warehouse
        : type === "customs"
          ? ClipboardCheck
          : MapPin;
  const narrow = usesSplitView(width) && (android || cardWidth < 400),
    small = narrow ? cardWidth < 320 : width < 365,
    large = fontScale > 1.25;
  return (
    <Tap on={onOpen}>
      <LinearGradient
        colors={statusColors[type]}
        start={{ x: 1, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={{
          borderRadius: 32,
          padding: small && narrow ? 15 : height < 710 ? 15 : 20,
          overflow: "hidden",
        }}
      >
        <View style={s.row}>
          <Logo brand={p.brand} carrier={p.carrier} />
          <View style={s.grow}>
            <T color="white" font="extra" size={18} lines={1}>
              {p.name}
            </T>
            <T color="white" size={13}>
              {p.carrier}
            </T>
          </View>
          <View
            style={{
              ...s.circle,
              backgroundColor: "#ffffff30",
              width: 42,
              height: 42,
            }}
          >
            <ArrowUpRight color="white" size={23} />
          </View>
        </View>
        <View
          style={{
            minHeight: height < 710 ? 114 : narrow ? 136 : 150,
            justifyContent: "center",
            paddingVertical: height < 710 ? 8 : 16,
          }}
        >
          {!large && (
            <View style={{ position: "absolute", right: -10 }}>
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  inset: -5,
                  borderWidth: 1,
                  borderColor: "#ffffff36",
                  borderRadius: 150,
                }}
              />
              <StatusArt
                key={String(active)}
                p={p}
                size={Math.min(
                  narrow ? cardWidth * 0.46 : width * 0.424,
                  height < 710 ? 119 : 161,
                )}
              />
            </View>
          )}
          <View style={{ width: large ? "100%" : "49%", gap: 8 }}>
            <T
              color="white"
              font="extra"
              lines={3}
              size={
                p.posten || type === "label" || type === "hub"
                  ? small
                    ? 19
                    : 25
                  : small
                    ? 23
                    : 29
              }
            >
              {p.posten ? status(p) : titles[type]}
            </T>
            <T color="white" size={small ? 13 : 15}>
              {eta(p)}
            </T>
          </View>
        </View>
        <View
          style={{ flexDirection: "row", alignItems: "center", height: 40 }}
        >
          {[
            Package,
            Transit,
            Truck,
            type === "shop" || p.pickup ? Store : House,
          ].map((Icon, i) => (
            <React.Fragment key={i}>
              {i > 0 && (
                <View
                  style={{
                    flex: 1,
                    height: 3,
                    backgroundColor: i <= p.stage ? lime : "#ffffff50",
                  }}
                />
              )}
              <View
                style={{
                  ...s.circle,
                  width: i === p.stage ? 40 : 26,
                  height: i === p.stage ? 40 : 26,
                  backgroundColor: i <= p.stage ? lime : "#ffffff30",
                }}
              >
                {i < p.stage ? (
                  <Check color="#101116" size={15} strokeWidth={3} />
                ) : (
                  <Icon
                    color={i <= p.stage ? "#101116" : "white"}
                    size={i === p.stage ? 21 : 16}
                  />
                )}
              </View>
            </React.Fragment>
          ))}
        </View>
        <View
          style={{ ...s.row, justifyContent: "space-between", marginTop: 8 }}
        >
          <T color="white" size={13} font="bold">
            {p.posten ? "Siste hendelse" : status(p)}
          </T>
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            <T color="white" size={13} lines={1}>
              {history(p)[0]?.[1].split(",")[0] || "Uten sted"}
            </T>
          </View>
        </View>
      </LinearGradient>
    </Tap>
  );
}
import AndroidNav, { AndroidSearch, tabs } from "../AndroidNav";
import PadSidebar from "../PadSidebar";
import { android, usesSplitView } from "../androidLayout";
import Shipment from "../Shipment";
import { useLocalSearchParams } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
export default function Home() {
  const { s, ink, muted, soft, bg, dark, accent, selectedFill, selectedInk } =
    useTheme();
  const { items, set } = useStore(),
    [tab, go] = useState(0),
    [filter, choose] = useState(0),
    [sort, change] = useState(0),
    [menu, show] = useState(false);
  const safe = useSafeAreaInsets(),
    target = useRef<View>(null),
    { width, height } = useWindowDimensions();
  const compact = height < 710;
  const active = items.filter((p) => !p.archived),
    unread = active.some((p) => !p.seen);
  const list = active.filter(
    (p) => !filter || (filter === 1 ? p.stage !== 3 : p.stage === 3),
  );
  const [featuredId, pick] = useState("");
  const featured =
    list.find((p) => p.id === featuredId) ??
    list.find((p) => p.posten) ??
    list.find((p) => p.step != null && !p.archived) ??
    list.find((p) => p.stage === 2) ??
    list[0];
  const { layout } = useLocalSearchParams<{ layout?: string }>();
  const pad = !android && usesSplitView(width);
  const split = usesSplitView(width) && (android || layout === "sidebar");
  const [minimized, minimize] = useState(false);
  const available = width - safe.left - safe.right;
  const canToggle = available >= 975;
  const smallSidebar = minimized || !canToggle;
  const sidebarWidth = smallSidebar ? 88 : 211;
  const leftPane = android
    ? width / 2
    : Math.min(500, (available - sidebarWidth) * 0.46) + sidebarWidth;
  const focused = useIsFocused();
  const { selected } = useLocalSearchParams<{ selected?: string }>();
  const foldList = useRef<ScrollView>(null);
  const inspected = useRef("");
  React.useEffect(() => {
    if (!focused) return;
    if (split && selected) {
      const match = items.find((p) => p.id === selected);
      if (match) {
        if (match.archived) go(2);
        else if (tab === 2 || !list.includes(match)) {
          go(0);
          choose(0);
        }
        inspected.current = selected;
        pick(selected);
      }
      router.setParams({ selected: undefined });
    } else if (!split && inspected.current) {
      const match = items.find((p) => p.id === inspected.current);
      inspected.current = "";
      if (match) open(match);
    }
  }, [split, selected, focused]);
  const wide = (split || width >= 720) && tab === 0;
  const drawer = useSheet(!wide && !tab && list.length > 0);
  const pull = useParcelRefresh(
    list,
    !tab && list.length > 0,
    !wide,
    drawer.pullDistance,
  );
  const [headingHeight, setHeadingHeight] = useState(78);
  const [viewport, resizeList] = useState(0);
  const collapsed = !wide && drawer.hidden;
  const [alerts, filterAlerts] = useState(0);
  const rows =
    tab === 2
      ? items.filter((p) => p.archived)
      : tab === 1
        ? active
            .filter((a) => !alerts || (alerts === 1 ? !a.seen : a.stage === 3))
            .sort((a, b) => Number(!!a.seen) - Number(!!b.seen))
        : list.filter((p) => split || collapsed || p !== featured);
  if (!tab && sort === 1) rows.sort((a, b) => a.name.localeCompare(b.name));
  if (!tab && sort === 2) rows.sort((a, b) => a.day - b.day);
  const demo = active.find((p) => p.id === initial[0].id);
  const [notice, notify] = useState(false);
  function simulate() {
    if (!demo) return;
    const delivered = demo.stage === 3;
    set((old) =>
      old.map((x) =>
        x.id !== demo.id
          ? x
          : {
              ...x,
              seen: delivered,
              stage: delivered ? 2 : 3,
              event: delivered ? "truck" : "home",
              deliveryPhoto: delivered ? undefined : "door",
            },
      ),
    );
    notify(!delivered);
  }
  const [lock, preview] = useState(() =>
    Platform.OS === "web" &&
    typeof location !== "undefined" &&
    new URLSearchParams(location.search).has("lock")
      ? "photo"
      : "",
  );
  const proof =
    active.find((p) => p.stage === 3 && p.deliveryPhoto) ??
    items.find((p) => p.stage === 3 && p.deliveryPhoto);
  if (lock && proof)
    return (
      <LockPreview
        p={proof}
        large={lock === "photo"}
        close={() => preview("")}
        show={() => {
          preview("");
          notify(false);
          open(proof);
        }}
      />
    );
  const bottom = Math.max(safe.bottom, 18);
  const inset = width < 365 ? 15 : 20;
  const sheet = tab === 0 && list.length > 0 && (!wide || rows.length > 0);
  const surface = sheet ? (dark ? "#1b1f29" : "#f2f4f8") : bg;
  const pinned = sheet && !wide;
  const pager =
    !tab && featured ? (
      <Animated.View
        style={
          wide
            ? { flex: 1, flexBasis: 40 }
            : {
                backgroundColor: bg,
                marginHorizontal: -inset,
                paddingHorizontal: inset,
              }
        }
        pointerEvents={collapsed ? "none" : "auto"}
        accessibilityElementsHidden={collapsed}
        importantForAccessibility={collapsed ? "no-hide-descendants" : "auto"}
        aria-hidden={collapsed}
      >
        {pull.indicator}
        <Animated.View
          style={[{ flexShrink: 0 }, !wide && drawer.card]}
          onLayout={(e) => drawer.measure(e.nativeEvent.layout.height)}
        >
          <Pager
            key={list.map((p) => p.id).join(",")}
            list={list}
            index={list.indexOf(featured)}
            pick={pick}
          />
        </Animated.View>
      </Animated.View>
    ) : null;
  const heading = (
    <>
      {sheet && !wide && <Handle sheet={drawer} />}
      {!tab ? (
        <>
          {!!rows.length && (
            <View
              style={{
                ...s.row,
                marginTop: 0,
              }}
            >
              <View style={s.grow}>
                <T font="extra" size={22}>
                  {collapsed
                    ? ["Alle pakker", "Aktive pakker", "Leverte pakker"][filter]
                    : featured
                      ? "Andre pakker"
                      : filter === 2
                        ? "Levert"
                        : "Forsendelser"}
                </T>
              </View>
              <Tap
                label="Sorter pakker"
                style={{ ...s.row, gap: 5, minHeight: 44 }}
                on={() => show(!menu)}
              >
                <ArrowDownUp size={16} color={muted} />
                <T size={14} color={muted}>
                  {["Sorter", "Navn", "Ankomst"][sort]}
                </T>
              </Tap>
            </View>
          )}
          {menu && !!rows.length && (
            <View style={s.row}>
              {["Standard", "Navn", "Ankomst"].map((x, i) => (
                <Tap
                  key={x}
                  on={() => {
                    change(i);
                    show(false);
                  }}
                  style={{
                    padding: 12,
                    backgroundColor: soft,
                    borderRadius: 15,
                  }}
                >
                  <T color={sort === i ? accent : ink}>{x}</T>
                </Tap>
              ))}
            </View>
          )}
        </>
      ) : null}
    </>
  );
  const tools = (
    <>
      {tab === 1 && (
        <View style={{ ...s.row, gap: 6, marginBottom: 6 }}>
          {["Alle", "Uleste", "Levert"].map((v, i) => (
            <Tap
              flex
              key={v}
              selected={alerts === i}
              on={() => filterAlerts(i)}
              style={{
                height: 42,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 24,
                backgroundColor: alerts === i ? selectedFill : soft,
              }}
            >
              <T color={alerts === i ? selectedInk : ink} size={14} font="bold">
                {v}
                {i === 1 && unread
                  ? " " + active.filter((a) => !a.seen).length
                  : ""}
              </T>
            </Tap>
          ))}
        </View>
      )}
      {tab === 1 && unread ? (
        <Tap
          on={() =>
            set((old) =>
              old.map((p) => (p.archived ? p : { ...p, seen: true })),
            )
          }
          style={{ minHeight: 44 }}
        >
          <T color={accent}>Merk alle som lest</T>
        </Tap>
      ) : null}
    </>
  );
  const demoTools = (
    <>
      {tab === 1 && !alerts && proof && (
        <Tap
          style={{
            ...s.row,
            backgroundColor: soft,
            borderRadius: 19,
            marginBottom: 14,
            padding: 14,
          }}
          on={() => preview("compact")}
          label="Vis på låseskjermen"
        >
          <Bell size={21} color={ink} />
          <View style={s.grow}>
            <T font="bold">Vis på låseskjermen</T>
            <T size={13} color={muted}>
              {proof.name} · Levert ved døren
            </T>
          </View>
          <Image
            source={require("../assets/door.png")}
            style={{ height: 44, width: 44, borderRadius: 10 }}
          />
        </Tap>
      )}
      {tab === 1 && !alerts && demo && (
        <View style={{ gap: 14, marginBottom: 10 }}>
          {notice && demo.stage === 3 && (
            <Tap
              on={() => {
                notify(false);
                open(demo);
              }}
              style={{
                ...s.row,
                backgroundColor: blue,
                borderRadius: 22,
                padding: 16,
              }}
            >
              <Bell color="white" size={22} />
              <View style={s.grow}>
                <T font="extra" color="white">
                  {demo.name} · Ny oppdatering
                </T>
                <T color="white" size={14}>
                  Levert ved døren. Se leveringsbildet.
                </T>
              </View>
              <Image
                source={require("../assets/door.png")}
                style={{ height: 52, width: 52, borderRadius: 13 }}
              />
            </Tap>
          )}
          <Tap style={{ ...s.cta, backgroundColor: soft }} on={simulate}>
            <T color={accent}>
              {demo.stage === 3
                ? "Tilbakestill demo"
                : "Simuler ny sporingshendelse"}
            </T>
          </Tap>
        </View>
      )}
    </>
  );
  const entries = (
    <>
      {tools}
      {rows.map((p) => (
        <Row key={p.id} p={p} update={tab === 1} />
      ))}
      {demoTools}
    </>
  );
  const filters = !tab ? (
    <>
      <View style={{ ...s.row, gap: 7, marginBottom: compact ? 12 : 19 }}>
        {["Alle", "Aktive", "Leverte"].map((x, i) => (
          <Tap
            key={x}
            selected={filter === i}
            flex
            on={() => {
              if (collapsed) drawer.align();
              choose(i);
              inspected.current = "";
              pick("");
              show(false);
              feedback();
            }}
            style={{
              backgroundColor: filter === i ? selectedFill : soft,
              minHeight: 44,
              borderRadius: 24,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <T size={14} color={filter === i ? selectedInk : ink} font="bold">
              {x}
            </T>
          </Tap>
        ))}
      </View>
    </>
  ) : null;
  function navigate(i: number) {
    if (tab !== i) {
      feedback();
      inspected.current = "";
      filterAlerts(0);
    }
    go(i);
    show(false);
  }
  if (split) {
    const current =
      rows.find((p) => p.id === featuredId) ?? (tab ? rows[0] : featured);
    function select(p: Parcel) {
      feedback();
      inspected.current = p.id;
      pick(p.id);
      if (!p.seen)
        set((old) =>
          old.map((x) => (x.id === p.id ? { ...x, seen: true } : x)),
        );
    }
    return (
      <View
        style={{
          flex: 1,
          flexDirection: "row",
          backgroundColor: bg,
          paddingLeft: android ? 0 : safe.left,
          paddingRight: android ? 0 : safe.right,
        }}
      >
        <View
          style={{
            width: leftPane,
            flexDirection: "row",
            backgroundColor: dark ? "#151821" : "#f4f6fa",
            borderRightWidth: 1,
            borderColor: dark ? "#292d38" : "#e5e8ef",
          }}
        >
          {android ? (
            <AndroidNav rail tab={tab} go={navigate} unread={unread} />
          ) : (
            <PadSidebar
              close={() => {
                inspected.current = "";
                router.setParams({ layout: "overview" });
              }}
              compact={smallSidebar}
              canToggle={canToggle}
              toggle={() => minimize(!minimized)}
              tab={tab}
              go={navigate}
              count={active.filter((p) => !p.seen).length}
            />
          )}
          <Entrance key={tab} kind="tab">
            <View style={{ paddingHorizontal: 13, paddingTop: safe.top + 14 }}>
              <View style={{ ...s.row, gap: 5, marginBottom: 16 }}>
                <View style={s.grow}>
                  <T size={25} font="extra">
                    {tabs[tab]}
                  </T>
                </View>
                {!tab && (
                  <Tap
                    label="Sorter pakker"
                    style={s.circle}
                    on={() => show(!menu)}
                  >
                    <ArrowDownUp color={sort ? accent : ink} size={20} />
                  </Tap>
                )}
                {android ? (
                  <AndroidSearch />
                ) : (
                  <Tap
                    label="Søk i pakker"
                    style={s.circle}
                    on={() => router.push("/search")}
                  >
                    <Search color={ink} size={22} />
                  </Tap>
                )}
              </View>
              {filters}
              {!tab && menu && (
                <View style={{ ...s.row, marginBottom: 12 }}>
                  {["Standard", "Navn", "Ankomst"].map((name, i) => (
                    <Tap
                      key={name}
                      flex
                      on={() => {
                        change(i);
                        show(false);
                      }}
                      style={{ alignItems: "center", paddingVertical: 12 }}
                    >
                      <T size={13} color={sort === i ? accent : ink}>
                        {name}
                      </T>
                    </Tap>
                  ))}
                </View>
              )}
            </View>
            <ScrollView
              refreshControl={pull.control}
              ref={foldList}
              showsVerticalScrollIndicator={false}
              key={filter}
              contentContainerStyle={{
                paddingHorizontal: 10,
                paddingBottom: bottom,
                gap: 5,
              }}
            >
              {tools}
              {!tab && current && (
                <View style={{ paddingHorizontal: 3 }}>
                  <Pager
                    key={rows.map((p) => p.id).join(",")}
                    list={rows}
                    index={rows.indexOf(current)}
                    pick={(id) => select(rows.find((p) => p.id === id)!)}
                    expandMap
                  />
                  {rows.length > 1 && (
                    <T size={19} font="extra">
                      Andre pakker
                    </T>
                  )}
                </View>
              )}
              {rows.map((p) => {
                if (!tab && p === current) return null;
                const chosen = p === current;
                return (
                  <Tap
                    key={p.id}
                    selected={chosen}
                    label={"Velg " + p.name + ", " + status(p)}
                    on={() => {
                      select(p);
                      if (!tab)
                        foldList.current?.scrollTo({ y: 0, animated: true });
                    }}
                    style={{
                      ...s.row,
                      gap: 10,
                      paddingHorizontal: 11,
                      paddingVertical: 16,
                      borderRadius: 21,
                      backgroundColor: chosen ? blue : "transparent",
                    }}
                  >
                    <Logo brand={p.brand} carrier={p.carrier} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ ...s.row, gap: 4 }}>
                        <View style={s.grow}>
                          <T
                            lines={1}
                            font="extra"
                            size={17}
                            color={chosen ? "white" : ink}
                          >
                            {p.name}
                          </T>
                        </View>
                        {tab === 1 && !p.seen && (
                          <View
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 5,
                              backgroundColor: chosen ? lime : accent,
                            }}
                          />
                        )}
                        <T size={12} font="bold" color={chosen ? "white" : ink}>
                          {eta(p)}
                        </T>
                      </View>
                      <T size={13} color={chosen ? "#ecf3ff" : muted}>
                        {p.carrier} · {status(p)}
                      </T>
                    </View>
                  </Tap>
                );
              })}
              {demoTools}
            </ScrollView>
          </Entrance>
        </View>
        {current ? (
          <Entrance key={current.id} kind="tab">
            <Shipment embedded hasCard={!tab} id={current.id} />
          </Entrance>
        ) : (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: 14,
            }}
          >
            <Package color={muted} size={36} />
            <T color={muted}>
              {tab === 2 ? "Arkivet er tomt" : "Ingen pakker å vise"}
            </T>
          </View>
        )}
      </View>
    );
  }
  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        maxWidth: wide ? 1100 : 620,
        alignSelf: "center",
      }}
    >
      <BlurTargetView ref={target} style={s.grow}>
        <Entrance key={tab} kind="tab">
          <View
            style={{
              paddingHorizontal: inset,
              paddingTop:
                Math.max(safe.top, compact ? 10 : 24) + (compact ? 6 : 14),
            }}
          >
            <View style={{ ...s.row, gap: 9, marginBottom: compact ? 10 : 23 }}>
              {tab === 0 && <Mark size={width < 365 ? 26 : 33} dark={dark} />}
              <View style={s.grow}>
                <T font="extra" size={width < 365 ? 21 : width < 390 ? 25 : 29}>
                  {tabs[tab]}
                </T>
              </View>
              {pad && (
                <Tap
                  label="Vis sidefelt og kart"
                  style={s.circle}
                  on={() => router.setParams({ layout: "sidebar" })}
                >
                  <PanelLeft size={21} color={ink} />
                </Tap>
              )}
              {android ? (
                <AndroidSearch />
              ) : (
                <Tap
                  label="Søk i pakker"
                  style={s.circle}
                  on={() => router.push("/search")}
                >
                  <Search color={ink} size={22} />
                </Tap>
              )}
              <Tap label="Profil" on={() => router.push("/profile")}>
                <Avatar />
              </Tap>
            </View>
            {filters}
          </View>
          <ScrollView
            {...drawer.scrollProps}
            refreshControl={pull.control}
            style={{ flex: 1, backgroundColor: pinned ? surface : bg }}
            stickyHeaderIndices={pinned ? [1] : undefined}
            key={String(wide)}
            onLayout={(e) => resizeList(e.nativeEvent.layout.height)}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: inset,
              paddingBottom: sheet ? 0 : bottom + 100,
            }}
          >
            {wide ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 32,
                }}
              >
                {pager}
                {sheet && (
                  <View
                    style={{
                      flex: 1,
                      backgroundColor: surface,
                      borderRadius: 31,
                      paddingHorizontal: inset,
                      paddingTop: 14,
                      paddingBottom: 16,
                      marginBottom: bottom + 100,
                    }}
                  >
                    {heading}
                    {entries}
                  </View>
                )}
              </View>
            ) : (
              pager
            )}
            {pinned && (
              <View style={{ backgroundColor: bg, marginHorizontal: -inset }}>
                <View
                  style={{
                    backgroundColor: surface,
                    borderTopLeftRadius: 31,
                    borderTopRightRadius: 31,
                    paddingHorizontal: inset,
                  }}
                  onLayout={(e) =>
                    setHeadingHeight(e.nativeEvent.layout.height)
                  }
                >
                  {heading}
                </View>
              </View>
            )}
            {(!wide || !!tab) && (
              <View
                style={
                  pinned
                    ? {
                        backgroundColor: surface,
                        marginHorizontal: -inset,
                        paddingHorizontal: inset,
                        paddingBottom: bottom + 100,
                        minHeight: Math.max(0, viewport - headingHeight),
                        paddingTop: 5,
                      }
                    : undefined
                }
              >
                {entries}
              </View>
            )}
            {!rows.length && (!!tab || !featured) && (
              <View style={{ alignItems: "center", gap: 15, paddingTop: 70 }}>
                <Boxes size={42} color={muted} />
                <T size={18}>
                  {tab === 2
                    ? "Ingen arkiverte pakker"
                    : tab === 1
                      ? alerts === 1
                        ? "Ingen uleste varsler"
                        : alerts === 2
                          ? "Ingen leveringsvarsler"
                          : "Ingen varsler ennå"
                      : filter === 2
                        ? "Ingen leveranser ennå"
                        : "Ingen aktive pakker"}
                </T>
                <Tap style={s.cta} on={() => router.push("/edit")}>
                  <T color={bg}>Spor en pakke</T>
                </Tap>
              </View>
            )}
          </ScrollView>
        </Entrance>
      </BlurTargetView>
      <>
        {!NativeTabs && (
          <LinearGradient
            pointerEvents="none"
            colors={[`${surface}00`, `${surface}48`, surface]}
            locations={[0, 0.48, 1]}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: bottom + 94,
            }}
          />
        )}
        {NativeTabs ? (
          <NativeTabs
            style={{
              position: "absolute",
              bottom: 0,
              height: Math.max(safe.bottom, 14) + 82,
              width: "100%",
              maxWidth: 560,
              alignSelf: "center",
            }}
            dark={dark}
            selected={tab}
            unread={active.filter((p) => !p.seen).length}
            onSelect={(e) => {
              const index = e.nativeEvent.index;
              if (index === 3) router.push("/edit");
              else navigate(index);
            }}
          />
        ) : android ? (
          <AndroidNav tab={tab} go={navigate} unread={unread} />
        ) : (
          <View
            style={{
              ...s.row,
              position: "absolute",
              bottom,
              width: "91%",
              maxWidth: 510,
              alignSelf: "center",
            }}
          >
            <View
              style={{
                flex: 1,
                borderRadius: 40,
                boxShadow: "0 6px 18px #14204326",
              }}
            >
              <View style={{ borderRadius: 40 }}>
                <Glass radius={40} target={target} />
                <View style={{ ...s.row, padding: 5, gap: 0 }}>
                  <TabMarker tab={tab} />
                  {[Package, Bell, Archive].map((Icon, i) => (
                    <Tap
                      key={i}
                      label={i === 1 && unread ? "Uleste varsler" : tabs[i]}
                      flex
                      selected={tab === i}
                      on={() => {
                        navigate(i);
                      }}
                      style={{
                        minHeight: 56,
                        justifyContent: "center",
                        alignItems: "center",
                        gap: 3,
                        borderRadius: 32,
                      }}
                    >
                      <View>
                        <Icon
                          color={tab === i ? (dark ? lime : blue) : ink}
                          size={21}
                        />
                        {i === 1 && unread && (
                          <View
                            style={{
                              position: "absolute",
                              top: -1,
                              right: 0,
                              width: 8,
                              height: 8,
                              borderRadius: 5,
                              backgroundColor: lime,
                              borderColor: "#30343e",
                              borderWidth: 1,
                            }}
                          />
                        )}
                      </View>
                      <T
                        size={12}
                        color={tab === i ? (dark ? lime : blue) : ink}
                      >
                        {tabs[i]}
                      </T>
                    </Tap>
                  ))}
                </View>
              </View>
            </View>
            <Tap
              label="Legg til pakke"
              on={() => router.push("/edit")}
              style={{
                ...s.circle,
                width: 66,
                height: 66,
                borderRadius: 35,
                backgroundColor: "transparent",
                boxShadow: "0 5px 14px #26370722",
              }}
            >
              <Glass radius={33} interactive tint={lime} />
              <View>
                <Plus color="#101116" size={32} />
              </View>
            </Tap>
          </View>
        )}
      </>
    </View>
  );
}

// Continuous page coordinates allow a swipe to reverse without re-rendering per frame.
function Pager({
  list,
  index,
  pick,
  expandMap = false,
}: {
  expandMap?: boolean;
  list: Parcel[];
  index: number;
  pick: (id: string) => void;
}) {
  const { s, accent, muted, dark } = useTheme();
  const [width, measure] = useState(350);
  const count = list.length,
    reduced = useReducedMotion();
  const page = useSharedValue(index),
    start = useSharedValue(index);
  const dragging = useRef(false);
  const [cursor, move] = useState(index);
  // Row taps can change the active package independently of the swipe gesture.
  React.useLayoutEffect(() => {
    if (((cursor % count) + count) % count === index) return;
    move(index);
    page.set(index);
  }, [index, count]);
  const commit = (next: number) => {
    const item = list[((next % count) + count) % count];
    if (next !== cursor) feedback();
    move(next);
    pick(item.id);
  };
  function step(by: number) {
    const next = cursor + by;
    page.set(
      reduced
        ? next
        : withTiming(next, {
            duration: 250,
            easing: Easing.bezier(0.77, 0, 0.175, 1),
          }),
    );
    commit(next);
  }
  const block = () => {
    dragging.current = true;
  };
  const reset = () => {
    dragging.current = false;
  };
  const swipe = Gesture.Pan()
    .enabled(count > 1)
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onBegin(() => {
      scheduleOnRN(reset);
    })
    .onStart(() => {
      scheduleOnRN(block);
      cancelAnimation(page);
      start.set(page.get());
    })
    .onUpdate((e) => {
      if (!reduced)
        page.set(
          Math.max(
            cursor - 1,
            Math.min(cursor + 1, start.get() - e.translationX / (width + 12)),
          ),
        );
    })
    .onEnd((e) => {
      const advance =
        Math.abs(e.velocityX) > 500
          ? -Math.sign(e.velocityX)
          : Math.abs(e.translationX) > width * 0.22
            ? -Math.sign(e.translationX)
            : 0;
      const next = cursor + advance;
      page.set(
        reduced
          ? next
          : withSpring(next, {
              duration: 400,
              dampingRatio: 0.8,
              velocity: -e.velocityX / (width + 12),
              overshootClamping: true,
            }),
      );
      if (advance) scheduleOnRN(commit, next);
    })
    .onFinalize((_, ok) => {
      if (!ok) page.set(withSpring(cursor, { duration: 400, dampingRatio: 1 }));
    });
  const indicator = useAnimatedStyle(() => {
    const u = page.get(),
      t = u - Math.floor(u),
      i = ((Math.floor(u) % count) + count) % count;
    const wrap = i === count - 1;
    const stretch = wrap ? 0 : Math.sin(Math.PI * t) * 9;
    const center = wrap ? (t < 0.5 ? i : 0) : i + t;
    return {
      width: 16 + stretch,
      opacity: wrap ? Math.abs(2 * t - 1) : 1,
      transform: [{ translateX: center * 17 - stretch / 2 }],
    };
  });
  return (
    <>
      <GestureDetector gesture={swipe} touchAction="pan-y">
        <View
          onLayout={(e) => measure(e.nativeEvent.layout.width)}
          style={{ overflow: "hidden" }}
        >
          {(count === 1 ? [cursor] : [cursor, cursor - 1, cursor + 1]).map(
            (n) => {
              const item = list[((n % count) + count) % count];
              return (
                <Slide
                  key={n}
                  p={item}
                  page={page}
                  n={n}
                  active={n === cursor}
                  width={width}
                  onOpen={() => {
                    if (!dragging.current) {
                      if (expandMap)
                        router.push({
                          pathname: "/map",
                          params: { id: item.id },
                        });
                      else open(item);
                    }
                    dragging.current = false;
                  }}
                />
              );
            },
          )}
        </View>
      </GestureDetector>
      {count > 1 && (
        <View style={{ ...s.row, alignSelf: "center", gap: 5 }}>
          <Tap
            label="Forrige pakke"
            on={() => step(-1)}
            style={{ ...s.circle, backgroundColor: "transparent" }}
          >
            <ChevronLeft size={18} color={muted} />
          </Tap>
          {count < 10 ? (
            <View
              accessibilityLabel={`Pakke ${index + 1} av ${count}`}
              style={{ width: 16 + 17 * (count - 1), height: 6 }}
            >
              {list.map((p, i) => (
                <View
                  key={p.id}
                  style={{
                    position: "absolute",
                    left: 5 + 17 * i,
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: dark ? "#505969" : "#cdd2dc",
                  }}
                />
              ))}
              <Animated.View
                style={[
                  {
                    position: "absolute",
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: accent,
                  },
                  indicator,
                ]}
              />
            </View>
          ) : (
            <T>
              {index + 1} av {count}
            </T>
          )}
          <Tap
            label="Neste pakke"
            on={() => step(1)}
            style={{ ...s.circle, backgroundColor: "transparent" }}
          >
            <ChevronRight size={18} color={muted} />
          </Tap>
        </View>
      )}
    </>
  );
}
function Slide({
  page,
  n,
  active,
  width,
  p,
  onOpen,
}: {
  page: SharedValue<number>;
  n: number;
  active: boolean;
  width: number;
  p: Parcel;
  onOpen: () => void;
}) {
  const style = useAnimatedStyle(() => {
    const delta = n - page.get();
    return {
      display: Math.abs(delta) >= 1 && !active ? "none" : "flex",
      transform: [{ translateX: delta * (width + 12) }],
    };
  });
  return (
    <Animated.View
      aria-hidden={!active}
      pointerEvents={active ? "auto" : "none"}
      style={[
        !active && { position: "absolute", top: 0, left: 0, right: 0 },
        style,
      ]}
    >
      <Featured cardWidth={width} active={active} p={p} onOpen={onOpen} />
    </Animated.View>
  );
}

function TabMarker({ tab }: { tab: number }) {
  const { dark } = useTheme();
  const reduce = useReducedMotion();
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left: 5, right: 5, top: 5, bottom: 5 }}
    >
      <Animated.View
        style={{
          position: "absolute",
          width: "33.3333%",
          left: tab === 0 ? "0%" : tab === 1 ? "33.3333%" : "66.6666%",
          height: "100%",
          borderRadius: 32,
          backgroundColor: dark ? "#ffffff24" : "#18273b14",
          transitionProperty: "left",
          transitionDuration: reduce ? 0 : 250,
          transitionTimingFunction: "ease-out",
        }}
      />
    </View>
  );
}
