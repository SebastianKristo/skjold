import React from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FileCheck2,
  FileX2,
  ReceiptText,
  Plus,
  ScanLine,
  CheckCheck,
} from "lucide-react-native";
import { GlimtMerke } from "./GlimtMerke";
import { Button, T, List, usePalette } from "./ui";
import { day, money, month, type Entry } from "./ledger";
import { HouseImage } from "./PropertyMenu";

export function Landscape({ index, glow, uri }: { index: number; glow: string; uri?:string }) {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: "#112038" }]}>
      {index < 0 ? (
        <Image
          source={require("./fjord.png")}
          style={{ width: "100%", height: "100%" }}
          resizeMode="cover"
        />
      ) : (
        <HouseImage uri={uri} index={index} />
      )}
      <LinearGradient
        colors={["#02091894", "#050c2170", "#0a132333", "#040e20ae"]}
        locations={[0, 0.37, 0.66, 1]}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[glow + "4d", glow + "00"]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

export function OverviewAmount({
  amount,
  account,
  hidden,
  toggle,
  go,
  filter,
  list,
}: {
  amount: number;
  account: string;
  hidden: boolean;
  toggle: () => void;
  go: (screen: string) => void;
  filter: (label: string) => void;
  list: Entry[];
}) {
  const { s } = usePalette();
  const { width } = useWindowDimensions();
  const [whole, cents] = money(amount).split(",");
  const attached = list.filter((e) => e.receipt).length;
  const EyeIcon = hidden ? EyeOff : Eye;
  return (
    <View
      style={[s.pad, { flexGrow: 1, alignItems: "center", paddingBottom: 45 }]}
    >
      <Button label={hidden ? "Vis beløp" : "Skjul beløp"} on={toggle}>
        <View style={[s.row, { minHeight: 40, gap: 7, marginTop: 12 }]}>
          <T size={15} color="#fff">
            Kjøp i {month(day()).toLowerCase()}
          </T>
          <EyeIcon size={17} color="#fff" />
        </View>
      </Button>
      <Button
        label="Velg konto"
        style={{ width: "100%" }}
        on={() => go("Kontoer")}
      >
        <View style={s.center}>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={{
              fontFamily: "Bold",
              fontSize: width < 365 ? 41 : 48,
              color: "white",
              letterSpacing: -2,
              textShadowColor: "#07183155",
              textShadowRadius: 12,
            }}
          >
            {hidden ? "••••" : whole}
            <Text
              style={{ fontSize: 26, letterSpacing: -1, fontFamily: "Medium" }}
            >
              {hidden ? " kr" : "," + cents}
            </Text>
          </Text>
        </View>
      </Button>
      <View style={[s.row, { gap: 10, maxWidth: "100%" }]}>
        <Button
          label="Bytt konto"
          on={() => go("Kontoer")}
          style={{ flexShrink: 1 }}
        >
          <View style={[s.row, { gap: 4, minHeight: 44 }]}>
            <T one size={13} color="white" style={{ flexShrink: 1 }}>
              {account}
            </T>
            <ChevronDown size={14} color="white" />
          </View>
        </Button>
        <View style={{ width: 1, height: 15, backgroundColor: "#ffffff77" }} />
        <Button label="Kjøp totalt" on={() => go("Innsikt")}>
          <View style={[s.row, { gap: 4, minHeight: 44 }]}>
            <T size={13} color="white">
              {list.length} kjøp totalt
            </T>
            <ArrowUpRight size={14} color="white" />
          </View>
        </Button>
      </View>
      <View style={{ flexGrow: 1, minHeight: 10 }} />
      <View style={[s.row, { width: "100%" }]}>
        {[
          { label: "Med bilag", count: attached, Icon: ReceiptText },
          { label: "Uten bilag", count: list.length - attached, Icon: FileX2 },
        ].map(({ label, count, Icon }, i) => {
          const text = i ? "#f7f9ff" : "#111c35";
          const fill = i ? "#d5fa80" : "#2462ed";
          const track = i ? "#ffffff38" : "#16367525";
          const blocks = Math.round((12 * count) / Math.max(list.length, 1));
          return (
            <Button
              key={label}
              label={label}
              style={s.grow}
              on={() => {
                go("Poster");
                filter(label);
              }}
            >
              <LinearGradient
                colors={i ? ["#395587", "#23375b"] : ["#f4f6ff", "#dae4fc"]}
                style={{
                  minHeight: 86,
                  borderRadius: 20,
                  paddingHorizontal: width < 365 ? 10 : 15,
                  justifyContent: "center",
                  gap: 5,
                  borderWidth: 1,
                  borderColor: "#ffffff20",
                }}
              >
                <View style={[s.row, { gap: 5 }]}>
                  <Icon size={16} color={text} />
                  <T bold size={13} color={text}>
                    {label}
                  </T>
                </View>
                <View style={[s.row, { gap: 9 }]}>
                  <T
                    one
                    bold
                    size={24}
                    color={text}
                    style={{ maxWidth: "48%" }}
                  >
                    {count}
                  </T>
                  <View style={[s.row, s.grow, { gap: 2 }]}>
                    {Array.from({ length: 12 }, (_, k) => (
                      <View
                        key={k}
                        style={{
                          flex: 1,
                          height: 12,
                          borderRadius: 2,
                          backgroundColor: k < blocks ? fill : track,
                        }}
                      />
                    ))}
                  </View>
                </View>
              </LinearGradient>
            </Button>
          );
        })}
      </View>
    </View>
  );
}
export function OverviewFeed({
  list,
  checks,
  open,
  scan,
  manual,
  ask,
  go,
  bottom,
  compact = false,
}: {
  list: Entry[];
  checks: number;
  open: (e: Entry) => void;
  scan: () => void;
  manual: () => void;
  ask: () => void;
  go: (screen: string) => void;
  bottom: number;
  compact?: boolean;
}) {
  const { s, light, ink, gray, pale, green } = usePalette();
  const accent = light ? "#365b51" : "#a7e6ce";
  const Review = checks ? FileCheck2 : CheckCheck;
  return (
    <View style={{ paddingBottom: compact ? 12 : bottom + 120 }}>
      <View style={[s.row, { gap: 9 }]}>
        {[
          { label: "Skann bilag", icon: ScanLine, on: scan },
          { label: "Legg til", icon: Plus, on: manual },
          { label: "Spør Glimt", icon: null, on: ask },
        ].map(({ label, icon: Icon, on }, i) => (
          <Button
            key={label}
            label={label}
            style={s.grow}
            on={on}
            long={i === 0 ? scan : undefined}
          >
            <View
              style={[
                s.center,
                {
                  height: 78,
                  borderRadius: 23,
                  gap: 6,
                  backgroundColor: i === 0 ? "#abebd2" : pale,
                },
              ]}
            >
              {Icon ? (
                <Icon size={24} color={!i ? "#10372f" : ink} />
              ) : (
                <GlimtMerke size={24} />
              )}
              <T one bold size={compact ? 12 : 13} color={!i ? "#10372f" : ink}>
                {label}
              </T>
            </View>
          </Button>
        ))}
      </View>
      <Button
        label="Kvitteringer til gjennomgang"
        on={() => go("Kvitteringer")}
      >
        <View
          style={[
            s.row,
            {
              marginVertical: 13,
              backgroundColor: checks
                ? light
                  ? "#fff1e5"
                  : "#33261f"
                : light
                  ? "#f0f7f4"
                  : "#162420",
              paddingHorizontal: 14,
              minHeight: 50,
              borderRadius: 18,
            },
          ]}
        >
          <Review
            size={19}
            color={checks ? (light ? "#a74a13" : "#ffb98a") : green}
          />
          <T size={13} bold style={s.grow}>
            {checks
              ? checks +
                (checks === 1 ? " kvittering" : " kvitteringer") +
                " til gjennomgang"
              : "Ingen kvitteringer til gjennomgang"}
          </T>
          <ChevronRight size={17} color={gray} />
        </View>
      </Button>
      <View style={s.between}>
        <T bold size={21}>
          Siste kjøp
        </T>
        <Button label="Vis alle" on={() => go("Poster")}>
          <View style={[s.row, { gap: 4, minHeight: 44 }]}>
            <T bold color={accent} size={14}>
              Vis alle
            </T>
            <ArrowUpRight size={16} color={accent} />
          </View>
        </Button>
      </View>
      {list.length ? (
        <List data={list.slice(0, 8)} open={open} />
      ) : (
        <T color={gray} style={{ paddingVertical: 18 }}>
          Ingen kjøp for dette utvalget.
        </T>
      )}
    </View>
  );
}
