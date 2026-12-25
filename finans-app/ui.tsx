import { holdFeedback, trykk, type Haptikk } from "./haptics";
import {
  AppleTransaction,
  AppleButton,
  AppleTabs,
  AppleInterval,
} from "./AppleControls";
import {
  GlassView,
  isLiquidGlassAvailable,
  isGlassEffectAPIAvailable,
} from "expo-glass-effect";
import { android } from "./device";
import { identify } from "./merchant";
import { assets } from "./brandAssets";
import { Image } from "react-native";
import React, { ReactNode } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  TextInput,
  TextInputProps,
  ViewStyle,
  StyleProp,
  Platform,
} from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { BlurView } from "expo-blur";
import {
  LucideIcon,
  Store,
  Leaf,
  Fuel,
  ShoppingBasket,
  Armchair,
  Car,
  Coffee,
  Zap,
  Hammer,
  ArrowDownLeft,
} from "lucide-react-native";
import { local, day, Entry, money, total, categories } from "./ledger";
export const red = "#e34238",
  coral = "#ff8b7d";
export const ink = "#f8f8fc",
  blue = "#a9bbff",
  gray = "#b1b1bd",
  pale = "#242428",
  white = "#fff",
  green = "#72dfb2";
export const liquid =
  Platform.OS === "ios" &&
  isGlassEffectAPIAvailable() &&
  isLiquidGlassAvailable();
export const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  center: { alignItems: "center", justifyContent: "center" },
  grow: { flex: 1, minWidth: 0 },
  pad: { paddingHorizontal: 21 },
  line: { borderBottomWidth: 1, borderColor: "#252529" },
  field: {
    minWidth: 0,
    borderRadius: 15,
    backgroundColor: "#222226",
    paddingHorizontal: 14,
    minHeight: 50,
    fontSize: 16,
    color: ink,
    fontFamily: "Medium",
  },
  block: { gap: 14, marginTop: 16 },
  glass: {
    borderRadius: 32,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: android ? "transparent" : "#ffffff54",
    borderTopColor: android ? "transparent" : "#ffffff8a",
    backgroundColor: android ? "#23252c" : "#ffffff24",
  },
});
export function T({
  children,
  size = 16,
  color,
  bold = false,
  style,
  one = false,
}: {
  children: ReactNode;
  size?: number;
  color?: string;
  bold?: boolean;
  style?: import("react-native").TextStyle;
  one?: boolean;
}) {
  const { ink, green, light, bg, card } = usePalette();
  return (
    <Text
      adjustsFontSizeToFit={one}
      numberOfLines={one ? 1 : undefined}
      style={[
        {
          fontFamily: bold ? "Bold" : "Medium",
          fontSize: size,
          letterSpacing: -size * (size > 20 ? 0.037 : 0.018),
          color: color ?? ink,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Button({
  children,
  on,
  long,
  style,
  label,
  selected,
  disabled,
  haptikk,
}: {
  haptikk?: Haptikk;
  disabled?: boolean;
  children: ReactNode;
  on: (event: import("react-native").GestureResponderEvent) => void;
  long?: () => void;
  style?: StyleProp<ViewStyle>;
  label?: string;
  selected?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
      hitSlop={2}
      onPress={(event) => trykk(() => on(event), selected, haptikk)}
      onLongPress={
        long &&
        (() => {
          holdFeedback();
          long();
        })
      }
      delayLongPress={450}
      accessibilityHint={
        long ? "Hold inne for å velge bilde eller fil" : undefined
      }
      style={style}
    >
      {({ pressed }) => (
        <Animated.View
          style={{
            justifyContent: "center",
            opacity: pressed ? 0.76 : 1,
            transform: [{ scale: pressed && !reduced ? 0.955 : 1 }],
            transitionProperty: ["transform", "opacity"],
            transitionDuration: reduced ? 0 : pressed ? 75 : 180,
            transitionTimingFunction: "ease-out",
          }}
        >
          {children}
        </Animated.View>
      )}
    </Pressable>
  );
}
export function Action({
  title,
  icon: Icon,
  on,
  long,
  secondary = false,
  solid = false,
}: {
  title: string;
  icon?: LucideIcon;
  on: () => void;
  long?: () => void;
  secondary?: boolean;
  solid?: boolean;
}) {
  const { s, ink, pale, green, light, bg, card } = usePalette();
  if (liquid && !solid)
    return (
      <AppleButton
        grow
        size={52}
        title={title}
        symbol={
          title === "Skann bilag"
            ? "viewfinder"
            : title === "Legg til"
              ? "plus"
              : undefined
        }
        dark={!light}
        tone={secondary ? "" : "ink"}
        on={on}
        long={long}
      />
    );
  const color = secondary ? ink : light ? white : "#101013";
  return (
    <Button on={on} long={long} style={{ flexGrow: 1, flexShrink: 1 }}>
      <View
        style={[
          s.row,
          s.center,
          {
            minHeight: 54,
            backgroundColor: secondary ? pale : ink,
            borderRadius: 28,
            gap: 7,
            paddingHorizontal: 8,
          },
        ]}
      >
        {Icon && <Icon color={color} size={21} />}
        <T bold size={15} color={color}>
          {title}
        </T>
      </View>
    </Button>
  );
}
export function Round({
  icon: Icon,
  on,
  long,
  label,
  glass = false,
}: {
  icon: LucideIcon;
  on: () => void;
  long?: () => void;
  label: string;
  glass?: boolean;
}) {
  const { s, ink, pale, green, light, bg, card } = usePalette();
  return liquid ? (
    <AppleButton
      dark={glass || !light}
      tone={glass ? "property" : ""}
      label={label}
      on={on}
      long={long}
      symbol={
        (
          {
            Tilbake: "chevron.left",
            Rediger: "pencil",
            "Ny eiendom": "plus",
            "Forrige måned": "chevron.left",
            "Neste måned": "chevron.right",
          } as Record<string, string>
        )[label] || (label.includes("ned") ? "chevron.down" : "xmark")
      }
    />
  ) : (
    <Button label={label} on={on} long={long}>
      <View
        style={[
          s.center,
          glass
            ? s.glass
            : { backgroundColor: pale, borderRadius: android ? 15 : 24 },
          { height: 44, width: 44 },
        ]}
      >
        {liquid && <Frost dark={glass} radius={22} />}
        <Icon size={21} color={glass ? white : ink} />
      </View>
    </Button>
  );
}
export function Frost({
  dark = false,
  radius = 32,
  tint,
}: {
  dark?: boolean;
  radius?: number;
  tint?: string;
}) {
  const { ink, green, light, bg, card } = usePalette();
  if (liquid)
    return (
      <GlassView
        pointerEvents="none"
        colorScheme={dark || !light ? "dark" : "light"}
        glassEffectStyle="regular"
        tintColor={tint}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
    );
  if (android)
    return (
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: light ? "#e3eaf7" : dark ? "#192338" : "#242428" },
        ]}
      />
    );
  return (
    <BlurView
      tint={light ? "light" : dark ? "dark" : "default"}
      intensity={45}
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: dark ? 23 : 40,
          overflow: "hidden",
          backgroundColor: light
            ? "#ffffffcf"
            : dark
              ? Platform.OS === "android"
                ? "#153776dd"
                : "#16162677"
              : "#48484dcc",
        },
      ]}
    />
  );
}
export function Field({ name, ...props }: TextInputProps & { name: string }) {
  const { s, ink, gray, green, light, bg, card } = usePalette();
  return (
    <View style={{ gap: 6 }}>
      <T color={gray} size={14}>
        {name}
      </T>
      <TextInput
        accessibilityLabel={name}
        placeholderTextColor={gray}
        {...props}
        style={[s.field, props.style]}
      />
    </View>
  );
}
export function Options({
  values,
  current,
  set,
}: {
  values: string[];
  current: string;
  set: (v: string) => void;
}) {
  const { s, ink, pale, green, light, bg, card } = usePalette();
  return (
    <View style={[s.row, { flexWrap: "wrap", gap: 8 }]}>
      {values.map((v) => (
        <Button key={v} on={() => set(v)} selected={v === current}>
          <View
            style={[
              s.center,
              {
                paddingHorizontal: 15,
                minHeight: 44,
                borderRadius: 24,
                backgroundColor: v === current ? ink : pale,
              },
            ]}
          >
            <T
              size={14}
              color={v === current ? (light ? white : "#101013") : ink}
            >
              {v}
            </T>
          </View>
        </Button>
      ))}
    </View>
  );
}
export const MerchantLogos = React.createContext<ReadonlyMap<string, string>>(
  new Map(),
);
export function Logo({ entry: e }: { entry: Entry }) {
  const { s, ink, pale, blue, green, light, bg, card } = usePalette();
  const i = categories.indexOf(e.category),
    Icon =
      [ShoppingBasket, Leaf, Armchair, Car, Coffee, Zap, Hammer, ArrowDownLeft][
        i
      ] || Store;
  const brand = identify(e.merchant);
  const extra = React.useContext(MerchantLogos).get(e.merchant);
  return (
    <View
      style={[
        s.center,
        {
          width: 46,
          height: 46,
          borderRadius: 23,
          flexShrink: 0,
          backgroundColor: brand ? "transparent" : extra ? "white" : pale,
        },
      ]}
    >
      {brand ? (
        <MerchantIcon name={brand.navn} id={brand.id} size={46} />
      ) : extra ? (
        <Image
          source={{ uri: extra }}
          resizeMode="contain"
          style={{ width: 38, height: 38, borderRadius: 19 }}
        />
      ) : (
        <Icon color={blue} size={22} />
      )}
    </View>
  );
}
export function TransactionRow({
  entry,
  on,
  children,
}: {
  entry: Entry;
  on: () => void;
  children: ReactNode;
}) {
  const { light } = usePalette();
  if (Platform.OS !== "ios") return <Button on={on}>{children}</Button>;
  return (
    <AppleTransaction
      accessible
      accessibilityRole="button"
      accessibilityLabel={[
        entry.merchant,
        entry.category,
        money(total(entry)),
        local(entry.date),
      ].join(", ")}
      accessibilityHint="Hold inne for hurtigmeny"
      details={{
        merchant: entry.merchant,
        date: local(entry.date),
        amount: (total(entry) / 100).toFixed(2).replace(".", ","),
        light: light ? "yes" : "no",
      }}
      onOpen={on}
    >
      {children}
    </AppleTransaction>
  );
}
export function List({
  data,
  open,
  detail = false,
}: {
  data: Entry[];
  detail?: boolean;
  open: (e: Entry) => void;
}) {
  const { s, ink, gray, green, light, bg, card } = usePalette();
  const [limit, increase] = React.useState(40);
  return (
    <View>
      {!data.length && (
        <T color={gray} style={{ paddingVertical: 28 }}>
          Ingen treff.
        </T>
      )}
      {data.slice(0, limit).map((e) => (
        <TransactionRow key={e.id} entry={e} on={() => open(e)}>
          <View
            style={[
              s.row,
              { gap: 13 },
              detail && {
                backgroundColor: card,
                paddingHorizontal: 13,
                borderRadius: 20,
                marginVertical: 4,
              },
            ]}
          >
            <Logo entry={e} />
            <View
              style={[
                s.row,
                s.grow,
                !detail && s.line,
                { paddingVertical: detail ? 12 : 14 },
              ]}
            >
              <View style={s.grow}>
                <T bold one>
                  {e.merchant}
                </T>
                <T one color={gray} size={13}>
                  {detail && e.confidence !== undefined && !e.receipt
                    ? e.source + " · " + e.confidence + " % sikker"
                    : e.category +
                      (detail ? " · " + local(e.date).slice(0, 5) : "")}
                </T>
              </View>
              <View style={{ alignItems: "flex-end", maxWidth: "51%" }}>
                <T one bold size={15} color={ink}>
                  −{money(total(e))}
                </T>
                <T color={gray} size={13}>
                  {detail
                    ? e.receipt
                      ? "Med bilag"
                      : e.confidence !== undefined
                        ? "Til kontroll"
                        : "Uten bilag"
                    : e.date === day()
                      ? "I dag"
                      : e.date === day(1)
                        ? "I går"
                        : new Date(e.date + "T12:00").toLocaleDateString(
                            "nb-NO",
                            { day: "numeric", month: "short" },
                          )}
                </T>
              </View>
            </View>
          </View>
        </TransactionRow>
      ))}
      {data.length > limit && (
        <Button on={() => increase((n) => n + 40)}>
          <T bold style={{ paddingVertical: 14 }}>
            Vis flere
          </T>
        </Button>
      )}
    </View>
  );
}

const night = {
  ink,
  gray,
  pale,
  blue,
  coral,
  green,
  s,
  light: false,
  bg: "#0c0c0e",
  card: "#19191c",
};
const dayTheme = {
  ...night,
  light: true,
  ink: "#101931",
  gray: "#506079",
  pale: "#e5ebf5",
  blue: "#2154be",
  coral: "#b6372e",
  green: "#05704d",
  bg: "#f4f7fc",
  card: white,
  s: {
    ...s,
    line: { ...s.line, borderColor: "#16224120" },
    field: { ...s.field, color: "#101931", backgroundColor: "#e5ebf5" },
  },
};
export const palette = (light: boolean) => (light ? dayTheme : night);
export const Theme = React.createContext(night);
export const usePalette = () => React.useContext(Theme);
export function FinanceIcon({ size = 36 }) {
  const { light } = usePalette();
  return (
    <Image
      source={
        light ? require("./icons/light.png") : require("./icons/dark.png")
      }
      style={{ width: size, height: size, borderRadius: size * 0.23 }}
    />
  );
}
// Norwegian App Store icons take precedence over the shared registry snapshot.
const serviceIcons = new Map<string, number>([
  ["telenor", require("./service-icons/telenor.png")], // 347021850
  ["ice", require("./service-icons/ice.png")], // 1318207677
  ["telia", require("./service-icons/telia.png")], // 382824774
  ["tv2-play", require("./service-icons/tv2-play.png")], // 675096718
]);
export function MerchantIcon({
  id,
  name,
  size,
}: {
  id: string;
  name: string;
  size: number;
}) {
  const full =
    serviceIcons.has(id) ||
    id === "tibber" ||
    id === "plantasjen" ||
    id === "jem-og-fix";
  const bg: Record<string, string> = {
    oob: "#124497",
    kiwi: "#ffffff",
    meny: "#ffffff",
    ica: "#ffe4e4",
    "rema-1000": "#cce8ff",
    biltema: "#d8edff",
    spotify: "#082f21",
    netflix: "#100f12",
    dropbox: "#d7e8ff",
    proton: "#eae3ff",
    "apple-tv-plus": "#e4e6ed",
    akademika: "#ffe1df",
    ikea: "#fff0ac",
    youtube: "#ffe5e4",
  };
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        backgroundColor: bg[id] || "#ffffff",
      }}
    >
      <Image
        accessibilityLabel={"Logo for " + name}
        source={serviceIcons.get(id) ?? assets[id]}
        resizeMode="contain"
        style={{
          width: size * (full ? 1.01 : 0.79),
          height: size * (full ? 1.01 : 0.79),
        }}
      />
    </View>
  );
}
