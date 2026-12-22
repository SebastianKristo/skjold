import { MonthPicker } from "./CalendarPreview";
import { TransactionCalendar, weekFor } from "./TransactionCalendar";
import { TransactionFilters, type FilterSelection } from "./TransactionFilters";
import Animated, {
  useAnimatedRef,
  useScrollOffset,
  useAnimatedStyle,
  useReducedMotion,
  type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import React, { useState, useLayoutEffect, useRef } from "react";
import { ScrollView, View, TextInput, Platform } from "react-native";
import {
  LayoutGrid,List,ArrowUpRight,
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
  pane, children,folders,setFolders,library,
  wrapSummary,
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
  folders:boolean; setFolders:(v:boolean)=>void; library:(period:string,pick:()=>void)=>React.ReactNode;
  pane?: {left:number; gap:number};
  children?: React.ReactNode;
  wrapSummary: (summary: React.ReactNode) => React.ReactNode;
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
  const { s, ink, light, pale, gray,bg,card } = usePalette();
  const [allTime,allPeriods]=useState(false);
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
  }, [week, width, pager, offset]);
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
  const picker=pickMonth && (
          <MonthPicker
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
  const switcher=<View style={{flexDirection:"row",padding:4,borderRadius:28,backgroundColor:folders?card:control}}>
    {["Transaksjoner","Mapper"].map((name,i)=>{
       const selected=folders===!!i, Icon=i?LayoutGrid:List;
       return <Button key={name} label={name} selected={selected} style={{flex:1}} on={()=>{toggle(false);showCalendar(false);showMonths(false);setFolders(!!i)}}>
        <View style={{minHeight:40,borderRadius:24,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,backgroundColor:selected?ink:"transparent"}}>
         <Icon size={16} color={selected?bg:ink}/><T one bold size={14} color={selected?bg:ink}>{name}</T>
        </View>
       </Button>
    })}
  </View>;
  if(folders) return <View style={{gap:14}}>
    <View style={{marginHorizontal:-21}}>
     {wrapSummary(<View style={[s.pad,{backgroundColor:bg,gap:15}]}>
       <View style={s.between}>
        <T bold size={29} style={s.grow}>Poster</T>
        <Button label="Velg måned" on={()=>showMonths(true)}><View style={[s.center,{width:44,height:44,borderRadius:22,backgroundColor:card}]}><CalendarDays size={20} color={ink}/></View></Button>
        <Button label="Filtrer periode" selected={expanded} on={()=>toggle(!expanded)}><View style={[s.center,{width:44,height:44,borderRadius:22,marginLeft:8,backgroundColor:expanded?ink:card}]}><SlidersHorizontal size={20} color={expanded?bg:ink}/></View></Button>
       </View>
       {switcher}
       {expanded&&<View style={s.row}>
        <Button on={()=>{allPeriods(true);toggle(false)}}><T bold style={{padding:12}}>Alle perioder</T></Button>
        <Button on={()=>{allPeriods(false);toggle(false);showMonths(true)}}><T bold style={{padding:12}}>Velg måned</T></Button>
       </View>}
       {picker}
     </View>)}
    </View>
    {library(allTime?"":key,()=>showMonths(true))}
  </View>;
  return (
    <View style={pane ? {flexDirection:"row", gap:pane.gap,alignItems:"flex-start"} : undefined}>
      <View style={pane ? {width:pane.left, borderRadius:26,overflow:"hidden"} : {marginHorizontal:-21}}>
      {wrapSummary(<LinearGradient
        colors={[weekTop(light), light ? "#e0d5ff" : "#261f3b"]}
        style={[s.pad, { gap: 15, paddingBottom: 48 }]}
      >
        <View style={s.between}>
          <T bold one size={pane ? 21 : 28} style={s.grow}>
            Poster
          </T>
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
                marginRight: 8,
              },
            ]}
          >
            <CalendarDays size={20} color={ink} />
          </Button>
          <Button
            label="Filtrer transaksjoner"
            selected={expanded}
            on={() => toggle(!expanded)}
          >
            <View
              style={[
                s.center,
                {
                  height: 44,
                  width: 44,
                  borderRadius: 22,
                  backgroundColor: expanded || filtered ? contrast : control,
                },
              ]}
            >
              <SlidersHorizontal
                size={20}
                color={expanded || filtered ? selectedText : ink}
              />
            </View>
          </Button>
        </View>
        {switcher}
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
        <View style={{ gap: 5 }}>
          <View style={s.between}>
            <Button label="Velg måned og år" on={() => showMonths(true)}>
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
                        settleTimer.current = setTimeout(() => settle(x), 60);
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
                  {(index === 1 ? dates : weekDates(week + index - 1)).map(
                    (date) => {
                      const selected = activeDay === date;
                      const marked = selected || (!activeDay && date === day());
                      const color = marked ? selectedText : ink;
                      return (
                        <Button
                          key={date}
                          style={{ flex: 1 }}
                          label={"Vis kjøp " + local(date)}
                          selected={selected}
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
                              {weekday[new Date(date + "T12:00:00").getDay()]}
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
                    },
                  )}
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
                      <View style={[s.center, { width: 38, height: 44 }]}>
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
                  if (category === label && query === monthQuery) clear();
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
      </LinearGradient>)}
      </View>
      <View style={pane ? {flex:1,minWidth:0,backgroundColor:weekSheet(light),paddingHorizontal:14,paddingBottom:96,borderRadius:26,gap:14} : {gap:14}}>
      <View
        style={[
          s.pad,
          {
            gap: 15,
            paddingTop: 20,
            marginTop: pane ? 0 : -28,
            marginHorizontal: pane ? 0 : -21,
            paddingHorizontal:pane ? 0 : 21,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            backgroundColor: weekSheet(light),
          },
        ]}
      >
        <View
          style={[
            s.row,
            {
              backgroundColor: light ? "white" : "#292334",
              borderRadius: 27,
              borderWidth: 1,
              borderColor: focused ? "#9981ed" : "transparent",
              minHeight: 52,
              paddingLeft: 15,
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
              fontSize: 15,
              ...(Platform.OS === "web" ? { outlineWidth: 0 } : {}),
              minHeight: 46,
            }}
            placeholder="Søk i kjøp og varer"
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
                  paddingHorizontal: 11,
                  borderRadius: 22,
                  minHeight: 42,
                  backgroundColor: control,
                },
              ]}
            >
              <GlimtMerke size={21} />
              <T bold size={14}>
                Glimt
              </T>
            </View>
          </Button>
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
                {checks} {checks === 1 ? "kvittering" : "kvitteringer"} til
                gjennomgang
              </T>
              <ArrowUpRight size={17} color={ink} />
            </View>
          </Button>
        ) : null}
      </View>
      {children}
      </View>
    </View>
  );
}
