import React, { useState } from "react";
import { Modal, Pressable, ScrollView, View, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeInDown,
  useReducedMotion,
} from "react-native-reanimated";
import {
  X,
  Check,
  ShoppingBasket,
  Leaf,
  Armchair,
  Car,
  Coffee,
  Zap,
  Hammer,
  Shirt,
  House,
  GraduationCap,
  Repeat,
  Shapes,
  Layers,
  ReceiptText,
  FileX2,
  ClipboardList,
} from "lucide-react-native";
import { categories } from "./ledger";
import { Button, T, usePalette } from "./ui";

const statuses = ["Alle", "Til gjennomgang", "Med bilag", "Uten bilag"];
const icons = [Layers, ClipboardList, ReceiptText, FileX2];
const categoryIcons = [
  ShoppingBasket,
  Leaf,
  Armchair,
  Car,
  Coffee,
  Zap,
  Hammer,
  Shirt,
  House,
  GraduationCap,
  Repeat,
  Shapes,
];

export type FilterSelection = {
  status: string;
  groups: string[];
  text: string;
};
export function TransactionFilters({
  initial,
  count,
  apply,
  close,
}: {
  initial: FilterSelection;
  count: (draft: FilterSelection) => number;
  apply: (draft: FilterSelection) => void;
  close: () => void;
}) {
  const { s, light, ink, gray, card } = usePalette();
  const { bottom } = useSafeAreaInsets();
  const [draft, set] = useState(initial);
  const reduced = useReducedMotion();
  const active = light ? "#302248" : "#ddceff";
  const foreground = light ? "white" : "#211631";
  const base = light ? "#f6f4fc" : "#17151e";
  const tile = light ? "#fff" : "#272430";
  const selected = light ? "#e3d8ff" : "#42365f";
  const n = count(draft);
  return (
    <Modal
      transparent
      visible
      animationType={reduced ? "none" : "fade"}
      onRequestClose={close}
    >
      <View
        style={{ flex: 1, justifyContent: "flex-end", alignItems: "center" }}
      >
        <Pressable
          accessibilityLabel="Avbryt filtrering"
          onPress={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: "#0c081b85" }]}
        />
        <Animated.View
          entering={reduced ? undefined : FadeInDown.duration(220)}
          style={{
            backgroundColor: base,
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            maxHeight: "92%",
            width: "100%",
            maxWidth: 540,
            paddingHorizontal: 18,
            paddingTop: 16,
            paddingBottom: Math.max(18, bottom),
          }}
        >
          <View style={[s.between, { marginBottom: 8 }]}>
            <T bold size={25}>
              Filtre
            </T>
            <View style={s.row}>
              <Button
                label="Nullstill"
                on={() => set({ status: "Alle", groups: [], text: "" })}
                style={[s.center, { minHeight: 44, paddingHorizontal: 8 }]}
              >
                <T size={14} bold color={gray}>
                  Nullstill
                </T>
              </Button>
              <Button
                label="Lukk filtre"
                on={close}
                style={[
                  s.center,
                  {
                    backgroundColor: tile,
                    borderRadius: 22,
                    height: 44,
                    width: 44,
                  },
                ]}
              >
                <X color={ink} size={20} />
              </Button>
            </View>
          </View>
          <ScrollView
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ gap: 10, paddingBottom: 10 }}
            showsVerticalScrollIndicator={false}
          >
            {!!draft.text && (
              <Button
                label="Fjern søkeord"
                on={() => set({ ...draft, text: "" })}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <View style={optionRow}>
                  <T one style={{ flexShrink: 1 }} size={14}>
                    Søk · {draft.text}
                  </T>
                  <X size={16} color={gray} />
                </View>
              </Button>
            )}
            <T size={16} bold>
              Bilagsstatus
            </T>
            <View style={grid}>
              {statuses.map((label, i) => {
                const Icon = icons[i],
                  chosen = draft.status === label,
                  color = chosen ? foreground : ink;
                return (
                  <Button
                    key={label}
                    label={label}
                    selected={chosen}
                    on={() => set({ ...draft, status: label })}
                    style={[
                      option,
                      { backgroundColor: chosen ? active : tile },
                    ]}
                  >
                    <View style={optionRow}>
                      <Icon size={17} color={color} />
                      <T
                        size={14}
                        one
                        bold={chosen}
                        color={color}
                        style={s.grow}
                      >
                        {label}
                      </T>
                    </View>
                  </Button>
                );
              })}
            </View>
            <View style={[s.between, { marginTop: 8 }]}>
              <T size={16} bold>
                Kategorier
              </T>
              <T color={gray} size={13}>
                {draft.groups.length
                  ? draft.groups.length + " valgt"
                  : "Velg én eller flere"}
              </T>
            </View>
            <View style={grid}>
              {categories.map((label, i) => {
                const Icon = categoryIcons[i] || Shapes,
                  chosen = draft.groups.includes(label);
                const Mark = chosen ? Check : Icon;
                return (
                  <Button
                    key={label}
                    label={label}
                    selected={chosen}
                    haptikk="bryter"
                    on={() =>
                      set({
                        ...draft,
                        groups: chosen
                          ? draft.groups.filter((g) => g !== label)
                          : [...draft.groups, label],
                      })
                    }
                    style={[
                      option,
                      { backgroundColor: chosen ? selected : tile },
                    ]}
                  >
                    <View style={optionRow}>
                      <Mark
                        size={17}
                        color={chosen ? ink : gray}
                        strokeWidth={chosen ? 3 : 1.8}
                      />
                      <T size={14} one bold={chosen} style={s.grow}>
                        {label}
                      </T>
                    </View>
                  </Button>
                );
              })}
            </View>
          </ScrollView>
          <Button
            label={"Vis " + n + " treff"}
            on={() => apply(draft)}
            style={[
              s.center,
              {
                marginTop: 8,
                backgroundColor: active,
                minHeight: 54,
                borderRadius: 28,
              },
            ]}
          >
            <T bold size={17} color={foreground}>
              Vis {n} treff
            </T>
          </Button>
        </Animated.View>
      </View>
    </Modal>
  );
}
const grid = {
  flexDirection: "row",
  flexWrap: "wrap",
  justifyContent: "space-between",
  rowGap: 7,
} as const;
const optionRow = {
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
} as const;
const option = {
  justifyContent: "center",
  width: "49%",
  minHeight: 46,
  paddingHorizontal: 12,
  borderRadius: 16,
} as const;
