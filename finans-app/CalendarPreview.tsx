import { scrollTick, select as tick } from "./haptics";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  useReducedMotion,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { usePalette } from "./ui";
import { LinearGradient } from "expo-linear-gradient";
import React, { useState } from "react";
import { View, Modal, Pressable, StyleSheet, ScrollView } from "react-native";
import { ChevronLeft, ChevronRight, ChevronDown, X } from "lucide-react-native";
import { T, s, gray, Button, Round, pale } from "./ui";
import { money, day, months, local, Entry, total } from "./ledger";
import { next } from "./schedule";
import type { Plan } from "./Subscriptions";

export function CalendarPreview({
  history,
  open,
  Brand,
  plans,
  edit,
}: {
  history: Entry[];
  open: (e: Entry) => void;
  Brand: React.ComponentType<{ name: string; size?: number }>;
  plans: Plan[];
  edit: (p: Plan, event: import("react-native").GestureResponderEvent) => void;
}) {
  const { s, ink, pale, gray, green, light, bg, card } = usePalette();
  const [requested, move] = useState(0);
  const today = day();
  const [y, m] = today.split("-").map(Number);
  const earliest = history.reduce(
    (min, e) => (e.date < min ? e.date : min),
    today,
  );
  const [firstYear, firstMonth] = earliest.split("-").map(Number);
  const minimum = (firstYear - y) * 12 + firstMonth - m;
  const offset = Math.max(minimum, requested);
  const month = new Date(Date.UTC(y, m - 1 + offset, 1));
  const start = month.toISOString().slice(0, 10);
  const end = new Date(Date.UTC(y, m + offset, 1)).toISOString().slice(0, 10);
  const [picker, setPicker] = useState(false);
  const past = offset < 0;
  const rows = past
    ? history
        .filter((e) => e.date >= start && e.date < end)
        .reverse()
        .map((e) => ({
          date: e.date,
          p: { name: e.merchant, id: e.id, price: total(e) },
          show: () => open(e),
        }))
    : plans
        .flatMap((p) => {
          const events: { date: string; p: Plan }[] = [];
          let date = next(p, start < today ? today : start);
          while (date < end) {
            events.push({ date, p });
            date = next(
              p,
              new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10),
            );
          }
          return events.map((r) => ({
            ...r,
            show: (event: import("react-native").GestureResponderEvent) =>
              edit(p, event),
          }));
        })
        .sort((a, b) => a.date.localeCompare(b.date));
  const [chosen, select] = useState("");
  const days = Array.from(new Set(rows.map((r) => r.date)));
  const sum = (date: string) =>
    rows.reduce((n, r) => n + (r.date === date ? r.p.price : 0), 0);
  const peak = Math.max(1, ...days.map(sum));
  const selected = chosen || days[0];
  const shown = chosen ? rows.filter((r) => r.date === chosen) : rows;
  const count = new Date(Date.UTC(y, m + offset, 0)).getUTCDate();
  function shift(n: number) {
    select("");
    move(Math.max(minimum, offset + n));
  }
  const drag = useSharedValue(0);
  // Ett klikk per sveip, også når fingeren går fram og tilbake over terskelen.
  const passed = useSharedValue(false);
  const reduced = useReducedMotion();
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: drag.get() }],
    opacity: 1 - Math.abs(drag.get()) / 320,
  }));
  const swipe = Gesture.Pan()
    .maxPointers(1)
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onStart(() => {
      passed.set(false);
    })
    .onUpdate((e) => {
      const dx = e.translationX;
      if (!passed.get() && Math.abs(dx) >= 56 && (dx < 0 || offset > minimum)) {
        passed.set(true);
        scheduleOnRN(tick);
      }
      if (!reduced)
        drag.set(
          Math.max(
            -92,
            Math.min(92, dx * (dx > 0 && offset === minimum ? 0.12 : 0.55)),
          ),
        );
    })
    .onEnd((e, success) => {
      const dx = e.translationX;
      const by = dx < 0 ? 1 : -1;
      if (
        success &&
        offset + by >= minimum &&
        (Math.abs(dx) >= 56 ||
          (Math.abs(dx) > 23 &&
            dx * e.velocityX > 0 &&
            Math.abs(e.velocityX) > 520))
      ) {
        if (!passed.get()) scheduleOnRN(tick);
        scheduleOnRN(shift, by);
        if (!reduced) drag.set(by * 58);
      }
    })
    .onFinalize(() => {
      drag.set(withTiming(0, { duration: 210 }));
    });
  return (
    <View style={{ gap: 14 }}>
      <View style={s.between}>
        {offset > minimum ? (
          <Round
            label="Forrige måned"
            icon={ChevronLeft}
            on={() => {
              tick();
              shift(-1);
            }}
          />
        ) : (
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel="Forrige måned"
            accessibilityState={{ disabled: true }}
            style={[s.center, { width: 44, height: 44, opacity: 0.35 }]}
          >
            <ChevronLeft color={ink} />
          </View>
        )}
        <View
          style={[
            s.row,
            s.grow,
            { justifyContent: "center", gap: 6, paddingHorizontal: 4 },
          ]}
        >
          <Button
            label="Velg måned og år"
            on={() => setPicker(true)}
            style={{ flexShrink: 1 }}
          >
            <View
              style={[s.row, { paddingHorizontal: 10, height: 44, gap: 4 }]}
            >
              <T bold one size={16} style={{ flexShrink: 1 }}>
                {months[month.getUTCMonth()]} {month.getUTCFullYear()}
              </T>
              <ChevronDown size={15} color={gray} />
            </View>
          </Button>
          {offset !== 0 && (
            <Button
              on={() => {
                tick();
                shift(-offset);
              }}
              label="Tilbake til denne måneden"
              style={[s.center, { height: 44 }]}
            >
              <View
                style={[
                  s.center,
                  {
                    borderRadius: 16,
                    backgroundColor: light ? "#e5edff" : "#233455",
                    paddingHorizontal: 11,
                    height: 30,
                  },
                ]}
              >
                <T bold size={13} color={light ? "#204fa9" : "#bfd4ff"}>
                  I dag
                </T>
              </View>
            </Button>
          )}
        </View>
        {picker && (
          <MonthPicker
            date={month}
            first={firstYear}
            firstMonth={firstMonth}
            close={() => setPicker(false)}
            pick={(year, index) => {
              select("");
              move(Math.max(minimum, (year - y) * 12 + index - m + 1));
              setPicker(false);
            }}
          />
        )}
        <Round
          label="Neste måned"
          icon={ChevronRight}
          on={() => {
            tick();
            shift(1);
          }}
        />
      </View>
      <View style={{ overflow: "hidden", borderRadius: 24 }}>
        <GestureDetector gesture={swipe} touchAction="pan-y">
          <Animated.View style={slide}>
            <LinearGradient
              colors={["#101933", "#163588", "#2259ce"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0.78, y: 1 }}
              style={{ padding: 18, borderRadius: 24, gap: 5 }}
            >
              <View style={s.between}>
                <T color="#dbe6ff" size={14}>
                  {chosen
                    ? "Valgt dato"
                    : past
                      ? "Første registrerte trekk"
                      : offset
                        ? "Første trekk"
                        : "Neste trekk"}
                </T>
                <T bold size={14} color="#dbff90">
                  {selected ? local(selected) : "Ingen trekk"}
                </T>
              </View>
              <T color="#fff" bold size={32}>
                {money(selected ? sum(selected) : 0)}
              </T>
              <View
                style={{
                  flexDirection: "row",
                  height: 96,
                  alignItems: "flex-end",
                  marginTop: 8,
                }}
              >
                {Array.from({ length: count }, (_, i) => {
                  const date =
                      start.slice(0, 8) + String(i + 1).padStart(2, "0"),
                    amount = sum(date);
                  const bar = (
                    <View
                      style={{
                        height: amount ? 20 + (74 * amount) / peak : 5,
                        backgroundColor:
                          date === selected
                            ? "#d5fa80"
                            : amount
                              ? "#f0f4ff"
                              : "#ffffff44",
                        borderRadius: 6,
                        marginHorizontal: 1.5,
                      }}
                    />
                  );
                  return amount ? (
                    <Button
                      key={date}
                      style={s.grow}
                      label={local(date) + ", " + money(amount)}
                      on={() => select(date === chosen ? "" : date)}
                    >
                      <View style={{ height: 96, justifyContent: "flex-end" }}>
                        {bar}
                      </View>
                    </Button>
                  ) : (
                    <View key={date} style={s.grow}>
                      {bar}
                    </View>
                  );
                })}
              </View>
              <View style={s.between}>
                {[1, 8, 15, 22, count].map((n) => (
                  <T key={n} color="#dce5ff" size={12}>
                    {n}.
                  </T>
                ))}
              </View>
              <View
                style={[
                  s.between,
                  {
                    marginTop: 10,
                    paddingTop: 12,
                    borderTopWidth: 1,
                    borderColor: "#ffffff38",
                  },
                ]}
              >
                <T color="#fff" size={14}>
                  {rows.length} {past ? "registrerte" : "kommende"} trekk
                </T>
                <T color="#fff" bold>
                  {money(rows.reduce((n, r) => n + r.p.price, 0))}
                </T>
              </View>
            </LinearGradient>
          </Animated.View>
        </GestureDetector>
      </View>
      <View style={s.between}>
        <T bold size={19}>
          {chosen
            ? local(chosen)
            : "Trekk i " + months[month.getUTCMonth()].toLowerCase()}
        </T>
        {!!chosen && (
          <Button on={() => select("")}>
            <T color={light ? green : "#d5fa80"}>Vis alle</T>
          </Button>
        )}
      </View>
      <View
        style={{
          backgroundColor: card,
          paddingHorizontal: 14,
          borderRadius: 22,
        }}
      >
        {!shown.length && (
          <T style={{ paddingVertical: 20 }} color={gray}>
            {past
              ? "Ingen registrerte trekk denne måneden."
              : "Ingen flere trekk denne måneden."}
          </T>
        )}
        {shown.map(({ date, p, show }, i) => (
          <Button key={p.id + date} on={show}>
            <View
              style={[
                s.row,
                i < shown.length - 1 && s.line,
                { paddingVertical: 14 },
              ]}
            >
              <Brand name={p.name} />
              <View style={s.grow}>
                <T bold one>
                  {p.name}
                </T>
                <T size={13} color={gray}>
                  {local(date)}
                </T>
              </View>
              <T bold size={15}>
                {money(p.price)}
              </T>
              <ChevronRight size={16} color={gray} />
            </View>
          </Button>
        ))}
      </View>
      <T size={13} color={gray}>
        Skjold Kalender · Lokal forhåndsvisning av «Abonnementer»
      </T>
    </View>
  );
}
export function MonthPicker({
  allPeriods,
  first,
  firstMonth,
  date,
  close,
  pick,
}: {
  allPeriods?: () => void;
  first: number;
  firstMonth: number;
  date: Date;
  close: () => void;
  pick: (year: number, month: number) => void;
}) {
  const { s, ink, gray, green, light, bg, card } = usePalette();
  const [year, setYear] = useState(date.getUTCFullYear());
  const last = date.getUTCFullYear() + 100;
  const wheel = React.useRef<ScrollView>(null);
  const touched = React.useRef(false);
  const shownYear = React.useRef(year);
  const now = new Date();
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View
        style={[s.center, { flex: 1, backgroundColor: "#000a", padding: 14 }]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityLabel="Avbryt"
          onPress={close}
        />
        <View
          style={{
            backgroundColor: card,
            width: "100%",
            maxWidth: 410,
            padding: 16,
            borderRadius: 28,
            gap: 14,
          }}
        >
          <View style={s.between}>
            <T bold size={20}>
              Velg måned
            </T>
            <Round icon={X} label="Lukk månedsvalg" on={close} />
          </View>
          {allPeriods && <Pressable accessibilityRole="button" onPress={allPeriods}
            style={[s.center,{backgroundColor:bg,borderRadius:22,minHeight:44}]}>
            <T bold>Alle perioder</T>
          </Pressable>}
          <View style={[s.row, { height: 220 }]}>
            <View
              style={{
                width: 83,
                height: 220,
                overflow: "hidden",
                borderRadius: 16,
                backgroundColor: bg,
              }}
            >
              <View
                style={{
                  position: "absolute",
                  top: 88,
                  height: 44,
                  left: 4,
                  right: 4,
                  borderRadius: 12,
                  backgroundColor: "#304c8c",
                }}
              />
              <ScrollView
                ref={wheel}
                showsVerticalScrollIndicator={false}
                snapToInterval={44}
                decelerationRate="fast"
                onLayout={() =>
                  wheel.current?.scrollTo({
                    y: (date.getUTCFullYear() - first) * 44,
                    animated: false,
                  })
                }
                scrollEventThrottle={16}
                onScrollBeginDrag={() => {
                  touched.current = true;
                }}
                onScroll={(e) => {
                  const next =
                    first +
                    Math.max(
                      0,
                      Math.min(
                        last - first,
                        Math.round(e.nativeEvent.contentOffset.y / 44),
                      ),
                    );
                  if (next === shownYear.current) return;
                  shownYear.current = next;
                  // Stille når hjulet stilles inn av seg selv ved åpning.
                  if (touched.current) scrollTick();
                  setYear(next);
                }}
                contentContainerStyle={{ paddingVertical: 88 }}
              >
                {Array.from({ length: last - first + 1 }, (_, i) => (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    accessibilityLabel={String(first + i)}
                    style={[s.center, { height: 44 }]}
                    onPress={() => {
                      touched.current = true;
                      wheel.current?.scrollTo({ y: i * 44, animated: true });
                    }}
                  >
                    <T
                      bold
                      size={17}
                      color={year === first + i ? "#fff" : gray}
                    >
                      {first + i}
                    </T>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
            <View
              style={[
                s.grow,
                {
                  flexDirection: "row",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  rowGap: 9,
                },
              ]}
            >
              {months.map((name, i) => {
                const disabled = year === first && i + 1 < firstMonth;
                const active =
                  year === date.getUTCFullYear() && i === date.getUTCMonth();
                return (
                  <Button
                    key={name}
                    label={name + " " + year}
                    selected={active}
                    disabled={disabled}
                    style={{ width: "31%", opacity: disabled ? 0.3 : 1 }}
                    on={() => pick(year, i)}
                  >
                    <View
                      style={[
                        s.center,
                        {
                          height: 46,
                          borderRadius: 15,
                          backgroundColor: active
                            ? "#d5fa80"
                            : light
                              ? "#e5ebf5"
                              : "#303139",
                        },
                      ]}
                    >
                      <T bold size={15} color={active ? "#101119" : ink}>
                        {name.slice(0, 3)}
                      </T>
                    </View>
                  </Button>
                );
              })}
            </View>
          </View>
          <Button on={() => pick(now.getFullYear(), now.getMonth())}>
            <View
              style={[
                s.center,
                {
                  height: 46,
                  backgroundColor: light ? "#e5ebf5" : "#303139",
                  borderRadius: 24,
                },
              ]}
            >
              <T bold>Denne måneden</T>
            </View>
          </Button>
        </View>
      </View>
    </Modal>
  );
}
