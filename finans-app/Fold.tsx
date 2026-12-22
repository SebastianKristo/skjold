import React, { useEffect, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import {
  House,
  ReceiptText,
  Search,
  Repeat,
  ChartNoAxesColumn,
  FileCheck2,
  ShoppingBag,
  ArrowUpRight,
} from "lucide-react-native";
import { Button, T, usePalette, FinanceIcon, MerchantIcon } from "./ui";
import { android } from "./device";
import { identify } from "./merchant";
import { money, months } from "./ledger";
import { next } from "./schedule";
import type { Plan } from "./Subscriptions";

type Fold = { vertical: boolean; start: number; end: number };
const tracker =
  Platform.OS === "android" &&
  requireOptionalNativeModule<{
    addListener: (
      name: string,
      listener: (event: Fold) => void,
    ) => { remove: () => void };
  }>("FinansControls");

export function useFold(width: number, height: number) {
  const [fold, set] = useState<Fold>();
  useEffect(() => {
    if (!tracker) return;
    const sub = tracker.addListener("foldChange", set);
    return () => sub.remove();
  }, []);
  const hinge =
    fold && fold.start > 0 && fold.end < (fold.vertical ? width : height)
      ? fold
      : undefined;
  const rail = android && width >= 600 && (height >= 400 || !!hinge);
  const edge = Math.min(width, 1400);
  const seam = hinge?.vertical
    ? hinge.start - (width - edge) / 2
    : Math.min(Math.round(edge / 2), Math.max(315, edge - 72 - 340));
  const gap = hinge?.vertical ? hinge.end - hinge.start : 0;
  const split =
    rail &&
    seam >= 315 &&
    edge - seam - gap - 72 >= 315 &&
    (!hinge || hinge.vertical);
  return { rail, split, left: seam - 16, gap: gap + 16, hinge, seam };
}

const links = [
  ["Oversikt", "Oversikt", House],
  ["Poster", "Poster", ReceiptText],
  ["Glimt", "Søk", Search],
  ["Abonnementer", "Avtaler", Repeat],
  ["Kvitteringer", "Bilag", FileCheck2],
  ["Innsikt", "Innsikt", ChartNoAxesColumn],
  ["Finn", "Finn", ShoppingBag],
] as const;

export function FoldRail({
  active,
  pick,
  top,
  bottom,
}: {
  active: string;
  pick: (name: string) => void;
  top: number;
  bottom: number;
}) {
  const { s, card, gray, light, pale } = usePalette();
  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      style={{
        position: "absolute",
        right: 0,
        top,
        bottom,
        width: 72,
        backgroundColor: card,
      }}
      contentContainerStyle={{
        paddingTop: 12,
        paddingBottom: 16,
        alignItems: "center",
        gap: 10,
      }}
    >
      <View style={{ marginBottom: 14 }}>
        <FinanceIcon size={36} />
      </View>
      {links.map(([name, label, Icon], i) => {
        const selected = name === active;
        const color = selected ? (light ? "#175447" : "#abebd2") : gray;
        return (
          <React.Fragment key={name}>
            {i === 4 && (
              <View
                style={{
                  backgroundColor: pale,
                  width: 36,
                  height: 1,
                  marginVertical: 6,
                }}
              />
            )}
            <Button label={label} selected={selected} on={() => pick(name)}>
              <View style={[s.center, { gap: 4, minHeight: 52 }]}>
                <View
                  style={[
                    s.center,
                    {
                      width: 54,
                      height: 32,
                      borderRadius: 18,
                      backgroundColor: selected ? "#abebd2" : "transparent",
                    },
                  ]}
                >
                  <Icon size={21} color={selected ? "#113e33" : gray} />
                </View>
                <T size={11} bold color={color}>
                  {label}
                </T>
              </View>
            </Button>
          </React.Fragment>
        );
      })}
    </ScrollView>
  );
}

export function Upcoming({ plans, open }: { plans: Plan[]; open: () => void }) {
  const { s, card, gray } = usePalette();
  const rows = plans
    .filter((p) => !p.paused)
    .map((p) => ({ p, date: next(p) }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 3);
  return (
    <View
      style={{ backgroundColor: card, borderRadius: 26, padding: 18, gap: 12 }}
    >
      <Button label="Kommende trekk" on={open}>
        <View style={[s.between, { minHeight: 44 }]}>
          <T bold size={20}>
            Kommende trekk
          </T>
          <ArrowUpRight size={20} color={gray} />
        </View>
      </Button>
      {!rows.length && <T color={gray}>Ingen planlagte trekk</T>}
      {rows.map(({ p, date }) => (
        <View key={p.id} style={s.row}>
          <MerchantIcon
            id={identify(p.name)?.id || ""}
            name={p.name}
            size={36}
          />
          <View style={s.grow}>
            <T one bold>
              {p.name}
            </T>
            <T color={gray} size={13}>
              {Number(date.slice(8))}.{" "}
              {months[Number(date.slice(5, 7)) - 1]?.toLowerCase()}
            </T>
          </View>
          <T bold size={14}>
            {money(p.price)}
          </T>
        </View>
      ))}
    </View>
  );
}
