import React, { useState } from "react";
import { Modal, Pressable, View, StyleSheet, ScrollView } from "react-native";
import { ChevronLeft, ChevronRight, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import { day, months, local } from "./ledger";
import { Button, T, usePalette } from "./ui";

// Work in whole calendar days, independent of local daylight-saving changes.
export function weekFor(date: string) {
  return Math.floor(
    ((Date.parse(date) - Date.parse(day())) / 86400000 + 4) / 7,
  );
}

export function TransactionCalendar({
  anchor,
  marked,
  choose,
  close,
}: {
  anchor: string;
  marked: Set<string>;
  choose: (date: string) => void;
  close: () => void;
}) {
  const { light, s, ink, pale, gray, card } = usePalette();
  const { bottom } = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [year, month] = anchor.split("-").map(Number);
  const [cursor, set] = useState(year * 12 + month - 1);
  const y = Math.floor(cursor / 12),
    m = cursor % 12;
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const today = day();
  const accent = light ? "#342458" : "#e5d8ff";
  return (
    <Modal
      visible
      transparent
      animationType={reduced ? "none" : "fade"}
      onRequestClose={close}
    >
      <View
        style={{ flex: 1, justifyContent: "flex-end", alignItems: "center" }}
      >
        <Pressable
          accessibilityLabel="Avbryt datovalg"
          onPress={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: "#0c081b85" }]}
        />
        <View
          style={{
            width: "100%",
            maxWidth: 520,
            maxHeight: "92%",
            padding: 18,
            paddingBottom: Math.max(18, bottom),
            backgroundColor: card,
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
          }}
        >
          <View style={s.between}>
            <T bold size={24}>
              Velg dato
            </T>
            <Button
              on={close}
              label="Lukk kalender"
              style={[s.center, round, { backgroundColor: pale }]}
            >
              <X color={ink} size={20} />
            </Button>
          </View>
          <ScrollView
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ paddingVertical: 12 }}
          >
            <View style={[s.between, { marginBottom: 10 }]}>
              <Button
                label="Forrige måned"
                on={() => set(cursor - 1)}
                style={[s.center, round]}
              >
                <ChevronLeft size={21} color={ink} />
              </Button>
              <T bold size={18}>
                {months[m]} {y}
              </T>
              <Button
                label="Neste måned"
                on={() => set(cursor + 1)}
                style={[s.center, round]}
              >
                <ChevronRight size={21} color={ink} />
              </Button>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {["Ma", "Ti", "On", "To", "Fr", "Lø", "Sø"].map((d) => (
                <View key={d} style={[cell, s.center, { height: 30 }]}>
                  <T size={13} color={gray}>
                    {d}
                  </T>
                </View>
              ))}
              {Array.from({ length: offset + days }, (_, i) => {
                if (i < offset) return <View style={cell} key={i} />;
                const n = i - offset + 1;
                const iso = [
                  y,
                  String(m + 1).padStart(2, "0"),
                  String(n).padStart(2, "0"),
                ].join("-");
                const selected = anchor === iso,
                  has = marked.has(iso);
                return (
                  <Button
                    label={"Velg " + local(iso) + (has ? ", med kjøp" : "")}
                    selected={selected}
                    key={iso}
                    on={() => choose(iso)}
                    style={[cell, s.center]}
                  >
                    <View
                      style={[
                        s.center,
                        {
                          width: 38,
                          height: 38,
                          borderRadius: 19,
                          backgroundColor: selected ? accent : "transparent",
                          borderWidth: !selected && iso === today ? 1 : 0,
                          borderColor: accent,
                        },
                      ]}
                    >
                      <T
                        bold={selected || iso === today}
                        color={selected ? (light ? "white" : "#181421") : ink}
                      >
                        {n}
                      </T>
                      {has && (
                        <View
                          style={[dot, { position: "absolute", bottom: 3 }]}
                        />
                      )}
                    </View>
                  </Button>
                );
              })}
            </View>
          </ScrollView>
          <View style={s.between}>
            <View style={s.row}>
              <View style={dot} />
              <T size={13} color={gray}>
                Dager med kjøp
              </T>
            </View>
            <Button
              label="Velg i dag"
              on={() => choose(today)}
              style={[
                s.center,
                {
                  backgroundColor: pale,
                  minHeight: 44,
                  paddingHorizontal: 22,
                  borderRadius: 23,
                },
              ]}
            >
              <T bold>I dag</T>
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}
const cell = { width: "14.2857%", height: 46 } as const;
const round = { height: 44, width: 44, borderRadius: 22 };
const dot = {
  width: 5,
  height: 5,
  borderRadius: 3,
  backgroundColor: "#ff7658",
};
