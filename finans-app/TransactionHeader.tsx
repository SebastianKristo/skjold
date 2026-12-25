import { select as tick } from "./haptics";
import { MonthPicker } from "./CalendarPreview";
import { TransactionCalendar, weekFor } from "./TransactionCalendar";
import { TransactionFilters, type FilterSelection } from "./TransactionFilters";
import Animated, {
  useAnimatedRef,
  Easing,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  useSharedValue,
  withTiming,
  useScrollOffset,
  useAnimatedStyle,
  useReducedMotion,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import React, { useState, useLayoutEffect, useRef } from "react";
import {
  ScrollView,
  View,
  TextInput,
  Platform,
  useWindowDimensions,
} from "react-native";
import {
  LayoutGrid,
  List,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react-native";
import { Entry, money, sum, month, day, local } from "./ledger";
import { Button, T, usePalette } from "./ui";
import { GlimtMerke } from "./GlimtMerke";

const weekday = ["Sø", "Ma", "Ti", "On", "To", "Fr", "Lø"];
export const weekTop = (light: boolean) => (light ? "#cbb8ff" : "#41315f");
export const weekSheet = (light: boolean) => (light ? "#f5f3fc" : "#100e16");

function weekDates(week: number) {
  return Array.from({ length: 7 }, (_, i) => day(4 - i - week * 7));
}

function WeekPage({
  index,
  width,
  offset,
  children,
}: {
  index: number;
  width: number;
  offset: SharedValue<number>;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const motion = useAnimatedStyle(() => {
    const distance = Math.min(1, Math.abs(offset.value / width - index));
    return {
      opacity: 1 - distance * 0.32,
      transform: [{ scale: 1 - distance * 0.06 }],
    };
  });
  return (
    <Animated.View
      aria-hidden={index !== 1}
      pointerEvents={index === 1 ? "auto" : "none"}
      style={[
        { width, height: 76, flexDirection: "row", gap: 5 },
        !reduced && motion,
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function TransactionHeader({
  pane,
  children,
  folders,
  setFolders,
  library,
  wrapSummary,
  scrollY,
  headerHeight,
  groups,
  setGroups,
  count,
  entries,
  query,
  search,
  category,
  filter,
  glimt,
  checks,
}: {
  scrollY: SharedValue<number>;
  headerHeight: number;
  folders: boolean;
  setFolders: (v: boolean) => void;
  library: (period: string, pick: () => void) => React.ReactNode;
  pane?: { left: number; gap: number };
  children?: React.ReactNode;
  wrapSummary: (
    summary: React.ReactNode,
    backdrop: React.ReactNode,
  ) => React.ReactNode;
  groups: string[];
  setGroups: (values: string[]) => void;
  count: (draft: FilterSelection) => number;
  entries: Entry[];
  query: string;
  search: (q: string) => void;
  category: string;
  filter: (c: string) => void;
  glimt: () => void;
  checks: number;
}) {
  const { s, ink, light, pale, gray, bg, card } = usePalette();
  const [allTime, allPeriods] = useState(false);
  const [focused, focus] = useState(false);
  const [expanded, toggle] = useState(false);

  const [pickMonth, showMonths] = useState(false);
  const [calendar, showCalendar] = useState(false);
  function jump(date: string) {
    clearTimeout(settleTimer.current);
    setWeek(weekFor(date));
    search(local(date));
    showCalendar(false);
  }
  const [week, setWeek] = useState(0);
  const dates = weekDates(week);
  const [width, measure] = useState(0);
  const pager = useAnimatedRef<ScrollView>();
  const offset = useScrollOffset(pager);
  const reduced = useReducedMotion();
  const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  // Keep three pages mounted. After a snap, reuse the centre page for the new week.
  useLayoutEffect(() => {
    if (width) {
      offset.value = width;
      pager.current?.scrollTo({ x: width, animated: false });
    }
    return () => clearTimeout(settleTimer.current);
  }, [week, width, pager, offset, folders]);
  function settle(x: number) {
    const direction = Math.round(x / width) - 1;
    if (Math.abs(direction) === 1) move(direction);
  }
  function slide(by: number) {
    if (reduced || !width) return move(by);
    pager.current?.scrollTo({ x: (1 + by) * width, animated: true });
  }
  const activeDay = dates.find((date) => local(date) === query);
  const anchor =
    activeDay ??
    dates.find((date) => local(date).slice(3) === query) ??
    dates[4];
  const key = anchor.slice(0, 7);
  const monthly = entries.filter((e) => e.date.startsWith(key));
  const attached = monthly.filter((e) => e.receipt).length;
  const purchaseDays = new Set(entries.map((e) => e.date));
  const control = light ? "#18142110" : "#ffffff18";
  const contrast = light ? "#181421" : "#e5d8ff";
  const selectedText = light ? "white" : "#161124";
  function move(by: number) {
    tick();
    if (activeDay || query === monthQuery) search("");
    setWeek((w) => w + by);
  }
  const monthQuery = key.split("-").reverse().join(".");
  const filtered = category !== "Alle" || groups.length > 0;
  const clear = () => {
    setWeek(0);
    filter("Alle");
    setGroups([]);
    search("");
    toggle(false);
  };
  const {
    width: screenWidth,
    height: screenHeight,
    fontScale,
  } = useWindowDimensions();
  const narrow =
    (pane ? screenWidth - pane.left - pane.gap - 70 : screenWidth - 42) <
    344 * fontScale;
  const compact = (pane?.left ?? screenWidth) < 370 * fontScale;
  const position = useSharedValue(folders ? 1 : 0);
  useLayoutEffect(() => {
    const target = folders ? 1 : 0;
    position.value = reduced
      ? target
      : withTiming(target, {
          duration: 245,
          easing: Easing.bezier(0.32, 0.72, 0, 1),
        });
  }, [folders, reduced, position]);
  // The list label needs more room than the grid label.
  const [track, measureTrack] = useState(0);
  const highlight = useAnimatedStyle(() => ({
    left: `${59 * position.value}%`,
    width: `${59 - 18 * position.value}%`,
  }));
  // Move the clipped copy in the opposite direction so text stays fixed
  // while the highlight passes across each glyph.
  const counterSlide = useAnimatedStyle(() => ({
    transform: [{ translateX: -track * 0.59 * position.value }],
  }));
  const backdrop = useAnimatedStyle(() => ({
    opacity: 1 - position.value ** 2,
  }));
  const wave = useAnimatedStyle(() => ({
    opacity: Math.min(1, position.value * 3),
    transform: [{ scale: 0.001 + 3.6 * position.value }],
  }));
  // One continuous gradient for the status area, property picker and title.
  // Keep it full size even when the calendar unmounts mid-transition.
  const depth = Math.max(560, screenHeight * 0.65);
  const background = (
    <Animated.View
      pointerEvents="none"
      style={[{ height: depth, overflow: "hidden" }, backdrop]}
    >
      <LinearGradient
        colors={[
          weekTop(light),
          weekTop(light),
          light ? "#e0d5ff" : "#261f3b",
          bg,
        ]}
        locations={[0, 0.21, 0.87, 1]}
        style={{ flex: 1 }}
      />
      <Animated.View
        style={[
          {
            position: "absolute",
            width: "100%",
            height: depth,
            left: "24%",
            top: -depth * 0.23,
          },
          wave,
        ]}
      >
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="wash" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={bg} />
              <Stop offset=".45" stopColor={bg} stopOpacity=".95" />
              <Stop offset="1" stopColor={bg} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#wash)" />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
  const enter = reduced
    ? undefined
    : (folders ? FadeInRight : FadeInLeft)
        .duration(220)
        .easing(Easing.bezier(0.23, 1, 0.32, 1))
        .withInitialValues({
          opacity: 0,
          transform: [{ translateX: folders ? 20 : -20 }],
        });
  const leave = reduced ? undefined : FadeOut.duration(95);
  const picker = pickMonth && (
    <MonthPicker
      allPeriods={
        folders
          ? () => {
              allPeriods(true);
              showMonths(false);
            }
          : undefined
      }
      date={new Date(anchor)}
      first={Math.min(1900, Number(anchor.slice(0, 4)))}
      firstMonth={1}
      close={() => showMonths(false)}
      pick={(year, index) => {
        allPeriods(false);
        clearTimeout(settleTimer.current);
        const mm = String(index + 1).padStart(2, "0");
        const date = year + "-" + mm;
        setWeek(weekFor(day().startsWith(date) ? day() : date + "-01"));
        search(mm + "." + year);
        showMonths(false);
      }}
    />
  );
  // Keep one native scroll view for pull-to-refresh, keyboard and momentum.
  // The sheet covers the dates first. Past the switch only its contents move.
  const [summaryHeight, measureSummary] = useState(0);
  const pin = !pane && !folders;
  const overlap = 28;
  const travel = summaryHeight + 48 - overlap;
  const pinnedHeader = useAnimatedStyle(() => ({
    transform: [{ translateY: pin ? scrollY.value : 0 }],
  }));
  const sheetEdge = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.max(0, scrollY.value - travel) }],
  }));
  const sheetBody = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.min(0, travel - scrollY.value) }],
  }));
  const labels = ["Transaksjoner", "Mapper"];
  const trackRow = { flexDirection: "row", alignItems: "center" } as const;
  function caption(index: number, color: string) {
    const Icon = index ? LayoutGrid : List;
    return (
      <View
        style={[trackRow, { height: 38, justifyContent: "center", gap: 5 }]}
      >
        {!compact && <Icon size={16} color={color} />}
        <T one bold size={13} style={{ flexShrink: 1 }} color={color}>
          {labels[index]}
        </T>
      </View>
    );
  }
  const split = pane && !folders ? pane : undefined;
  return (
    <View
      style={
        split
          ? { flexDirection: "row", gap: split.gap, alignItems: "flex-start" }
          : undefined
      }
    >
      <Animated.View
        style={[
          pinnedHeader,
          split
            ? { width: split.left, borderRadius: 26, overflow: "hidden" }
            : { marginHorizontal: -21 },
        ]}
      >
        {wrapSummary(
          <View
            style={[
              s.pad,
              {
                gap: 15,
                paddingBottom: folders ? 14 : 48,
              },
            ]}
          >
            <View style={s.between}>
              <T bold one size={compact ? 23 : 29} style={s.grow}>
                Poster
              </T>
              <View
                style={{
                  width: compact ? "70%" : "65%",
                  maxWidth: 285,
                  padding: 3,
                  borderRadius: 26,
                  backgroundColor: folders ? card : control,
                }}
              >
                <View
                  onLayout={(e) => measureTrack(e.nativeEvent.layout.width)}
                  style={trackRow}
                >
                  {labels.map((name, i) => (
                    <Button
                      key={name}
                      label={name}
                      selected={folders === !!i}
                      style={{ width: i ? "41%" : "59%" }}
                      on={() => {
                        if (folders === !!i) return;
                        toggle(false);
                        showCalendar(false);
                        showMonths(false);
                        setFolders(!!i);
                      }}
                    >
                      {caption(i, ink)}
                    </Button>
                  ))}
                  {track > 0 && (
                    <Animated.View
                      pointerEvents="none"
                      aria-hidden
                      style={[
                        {
                          position: "absolute",
                          height: 38,
                          borderRadius: 22,
                          backgroundColor: ink,
                          overflow: "hidden",
                        },
                        highlight,
                      ]}
                    >
                      <Animated.View
                        style={[trackRow, { width: track }, counterSlide]}
                      >
                        {labels.map((name, i) => (
                          <View key={name} style={{ width: i ? "41%" : "59%" }}>
                            {caption(i, bg)}
                          </View>
                        ))}
                      </Animated.View>
                    </Animated.View>
                  )}
                </View>
              </View>
            </View>
            {picker}
            {calendar && (
              <TransactionCalendar
                anchor={anchor}
                marked={purchaseDays}
                close={() => showCalendar(false)}
                choose={jump}
              />
            )}
            {expanded && (
              <TransactionFilters
                initial={{ status: category, groups, text: query }}
                count={count}
                close={() => toggle(false)}
                apply={(draft) => {
                  filter(draft.status);
                  setGroups(draft.groups);
                  search(draft.text);
                  toggle(false);
                }}
              />
            )}
            {!folders && (
              <Animated.View
                entering={enter}
                onLayout={(e) => measureSummary(e.nativeEvent.layout.height)}
                style={{ gap: 15 }}
              >
                <View style={{ gap: 5 }}>
                  <View style={s.between}>
                    <Button
                      label="Velg måned og år"
                      on={() => showMonths(true)}
                    >
                      <View style={[s.row, { minHeight: 44, gap: 5 }]}>
                        <T bold size={15}>
                          {month(key)} {key.slice(0, 4)}
                        </T>
                        <ChevronDown size={16} color={ink} />
                      </View>
                    </Button>
                    <T bold size={14}>
                      {monthly.length} kjøp
                    </T>
                  </View>
                  <View style={s.between}>
                    <T
                      bold
                      one
                      size={42}
                      style={{ letterSpacing: -2.2, flexShrink: 1 }}
                    >
                      {money(sum(monthly))}
                    </T>
                    {(week !== 0 || (activeDay && activeDay !== day())) && (
                      <Button
                        label="I dag"
                        on={() => jump(day())}
                        style={[
                          s.center,
                          {
                            minHeight: 44,
                            paddingHorizontal: 16,
                            borderRadius: 24,
                            backgroundColor: control,
                          },
                        ]}
                      >
                        <T size={14} bold>
                          I dag
                        </T>
                      </Button>
                    )}
                  </View>
                </View>
                <View
                  onLayout={(e) => measure(e.nativeEvent.layout.width)}
                  style={{ height: 76 }}
                >
                  {!!width && (
                    <ScrollView
                      ref={pager}
                      horizontal
                      pagingEnabled
                      directionalLockEnabled
                      bounces={false}
                      showsHorizontalScrollIndicator={false}
                      keyboardShouldPersistTaps="handled"
                      contentOffset={
                        Platform.OS === "web" ? undefined : { x: width, y: 0 }
                      }
                      onMomentumScrollEnd={
                        Platform.OS === "web"
                          ? undefined
                          : (e) => settle(e.nativeEvent.contentOffset.x)
                      }
                      scrollEventThrottle={16}
                      onScroll={
                        Platform.OS !== "web"
                          ? undefined
                          : (e) => {
                              // Browsers snap with CSS but do not send native momentum-end events.
                              const x = e.nativeEvent.contentOffset.x;
                              clearTimeout(settleTimer.current);
                              if (x <= 1 || x >= width * 2 - 1)
                                settleTimer.current = setTimeout(
                                  () => settle(x),
                                  60,
                                );
                            }
                      }
                    >
                      {[0, 1, 2].map((index) => (
                        <WeekPage
                          key={index}
                          index={index}
                          width={width}
                          offset={offset}
                        >
                          {(index === 1
                            ? dates
                            : weekDates(week + index - 1)
                          ).map((date) => {
                            const selected = activeDay === date;
                            const marked =
                              selected || (!activeDay && date === day());
                            const color = marked ? selectedText : ink;
                            return (
                              <Button
                                key={date}
                                style={{ flex: 1 }}
                                label={"Vis kjøp " + local(date)}
                                selected={selected}
                                haptikk="bryter"
                                on={() => search(selected ? "" : local(date))}
                              >
                                <View
                                  style={[
                                    s.center,
                                    {
                                      height: 76,
                                      borderWidth: selected ? 2 : 0,
                                      borderColor: "#9981ed",
                                      borderRadius: 28,
                                      gap: 5,
                                      backgroundColor: marked
                                        ? contrast
                                        : light
                                          ? "#ffffffa6"
                                          : "#ffffff16",
                                    },
                                  ]}
                                >
                                  <T color={color} size={12}>
                                    {
                                      weekday[
                                        new Date(date + "T12:00:00").getDay()
                                      ]
                                    }
                                  </T>
                                  <T color={color} bold size={15}>
                                    {Number(date.slice(8))}
                                  </T>
                                  <View
                                    style={{
                                      width: 5,
                                      height: 5,
                                      borderRadius: 3,
                                      backgroundColor: purchaseDays.has(date)
                                        ? "#ff7658"
                                        : "transparent",
                                    }}
                                  />
                                </View>
                              </Button>
                            );
                          })}
                        </WeekPage>
                      ))}
                    </ScrollView>
                  )}
                </View>
                <View style={[s.between, { marginVertical: -9 }]}>
                  {["Med bilag", "Uten bilag"].map((label, i) => (
                    <React.Fragment key={label}>
                      {i === 1 && (
                        <View style={s.row}>
                          {[-1, 1].map((by) => (
                            <Button
                              key={by}
                              label={by < 0 ? "Forrige uke" : "Neste uke"}
                              on={() => slide(by)}
                            >
                              <View
                                style={[s.center, { width: 38, height: 44 }]}
                              >
                                {by < 0 ? (
                                  <ChevronLeft color={gray} size={17} />
                                ) : (
                                  <ChevronRight color={gray} size={17} />
                                )}
                              </View>
                            </Button>
                          ))}
                        </View>
                      )}
                      <Button
                        label={label + " i " + month(key)}
                        on={() => {
                          if (category === label && query === monthQuery)
                            clear();
                          else {
                            filter(label);
                            search(monthQuery);
                            toggle(false);
                          }
                        }}
                      >
                        <View style={[s.center, { minHeight: 44 }]}>
                          <T bold size={14}>
                            {i ? monthly.length - attached : attached}{" "}
                            {label.toLowerCase()}
                          </T>
                        </View>
                      </Button>
                    </React.Fragment>
                  ))}
                </View>
              </Animated.View>
            )}
          </View>,
          background,
        )}
      </Animated.View>
      {folders ? (
        <Animated.View key="folders" entering={enter} exiting={leave}>
          {library(allTime ? "" : key, () => showMonths(true))}
        </Animated.View>
      ) : (
        <Animated.View
          key="transactions"
          entering={enter}
          exiting={leave}
          style={[
            !pane && sheetEdge,
            pane
              ? {
                  flex: 1,
                  minWidth: 0,
                  backgroundColor: weekSheet(light),
                  paddingHorizontal: 14,
                  paddingBottom: 96,
                  borderRadius: 26,
                  gap: 14,
                }
              : {
                  marginHorizontal: -21,
                  marginTop: -overlap,
                  backgroundColor: weekSheet(light),
                  borderTopLeftRadius: 28,
                  borderTopRightRadius: 28,
                  overflow: "hidden",
                  minHeight: Math.max(
                    0,
                    screenHeight - headerHeight + overlap + travel,
                  ),
                },
          ]}
        >
          <Animated.View
            style={[
              { gap: 14 },
              !pane && { paddingHorizontal: 21 },
              !pane && sheetBody,
            ]}
          >
            <View
              style={[
                s.pad,
                {
                  gap: 15,
                  paddingTop: 20,
                  marginTop: 0,
                  marginHorizontal: pane ? 0 : -21,
                  paddingHorizontal: pane ? 0 : 21,
                  borderTopLeftRadius: 28,
                  borderTopRightRadius: 28,
                  backgroundColor: weekSheet(light),
                },
              ]}
            >
              <View style={[s.row, { gap: 8 }]}>
                <Button
                  label="Åpne kalender"
                  on={() => showCalendar(true)}
                  style={[
                    s.center,
                    {
                      height: 44,
                      width: 44,
                      borderRadius: 22,
                      backgroundColor: control,
                    },
                  ]}
                >
                  <CalendarDays size={20} color={ink} />
                </Button>
                <Button
                  label="Filtrer transaksjoner"
                  selected={expanded}
                  haptikk="ingen"
                  on={() => toggle(!expanded)}
                >
                  <View
                    style={[
                      s.center,
                      {
                        height: 44,
                        width: 44,
                        borderRadius: 22,
                        backgroundColor:
                          expanded || filtered ? contrast : control,
                      },
                    ]}
                  >
                    <SlidersHorizontal
                      size={20}
                      color={expanded || filtered ? selectedText : ink}
                    />
                  </View>
                </Button>
                <View
                  style={[
                    s.row,
                    {
                      flex: 1,
                      minWidth: 0,
                      backgroundColor: light ? "white" : "#292334",
                      borderRadius: 27,
                      borderWidth: 1,
                      borderColor: focused ? "#9981ed" : "transparent",
                      minHeight: 52,
                      paddingLeft: 11,
                      paddingRight: 5,
                      gap: 7,
                    },
                  ]}
                >
                  <Search color={gray} size={19} />
                  <TextInput
                    style={{
                      flex: 1,
                      color: ink,
                      fontFamily: "Medium",
                      fontSize: 14,
                      ...(Platform.OS === "web" ? { outlineWidth: 0 } : {}),
                      minHeight: 46,
                    }}
                    placeholder={narrow ? "Søk i kjøp" : "Søk i kjøp og varer"}
                    accessibilityLabel="Søk i transaksjoner"
                    placeholderTextColor={gray}
                    onFocus={() => focus(true)}
                    onBlur={() => focus(false)}
                    value={query}
                    onChangeText={search}
                    returnKeyType="search"
                    autoCorrect={false}
                    clearButtonMode="while-editing"
                  />
                  <Button label="Spør Glimt" on={glimt}>
                    <View
                      style={[
                        s.row,
                        s.center,
                        {
                          gap: 6,
                          paddingHorizontal: 8,
                          borderRadius: 22,
                          minHeight: 42,
                          backgroundColor: control,
                        },
                      ]}
                    >
                      <GlimtMerke size={21} />
                      {!narrow && (
                        <T bold size={13}>
                          Glimt
                        </T>
                      )}
                    </View>
                  </Button>
                </View>
              </View>
              {filtered || query ? (
                <Button label="Nullstill filtre" on={clear}>
                  <View
                    style={[
                      s.row,
                      {
                        alignSelf: "flex-start",
                        paddingHorizontal: 13,
                        minHeight: 40,
                        backgroundColor: pale,
                        borderRadius: 20,
                      },
                    ]}
                  >
                    <T size={14} one style={{ flexShrink: 1 }}>
                      {[category === "Alle" ? "" : category, ...groups, query]
                        .filter(Boolean)
                        .join(" · ")}
                    </T>
                    <X color={ink} size={16} />
                  </View>
                </Button>
              ) : checks > 0 ? (
                <Button on={() => filter("Til gjennomgang")}>
                  <View style={s.between}>
                    <T bold size={14} color={ink}>
                      {checks} {checks === 1 ? "kvittering" : "kvitteringer"}{" "}
                      til gjennomgang
                    </T>
                    <ArrowUpRight size={17} color={ink} />
                  </View>
                </Button>
              ) : null}
            </View>
            {children}
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}
