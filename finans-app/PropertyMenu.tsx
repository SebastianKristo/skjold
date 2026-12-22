import { AppleButton } from "./AppleControls";
import { Frost, liquid } from "./ui";
import { usePalette } from "./ui";
import React from "react";
import {
  View,
  ScrollView,
  Image,
  StyleSheet,
  useWindowDimensions,
} from "react-native";
import { Check, ChevronDown, House, Plus, Settings, X } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { all, folders } from "./ledger";
const photos = [
  require("./xIZWgklH73E.jpg"),
  require("./zFvY4nanaDI.jpg"),
  require("./gfYW6683vs8.jpg"),
];
export function HouseImage({ index,uri }: { index: number; uri?:string }) {
  if(uri) return <Image source={{uri}} resizeMode="cover" style={StyleSheet.absoluteFill}/>;
  if (index < 0)
    return (
      <LinearGradient
        colors={["#080e1c", "#12356c"]}
        style={StyleSheet.absoluteFill}
      />
    );
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <Image
        source={photos[index] ?? require("./fjord.png")}
        resizeMode={photos[index] ? "cover" : "stretch"}
        style={{
          width: "100%",
          height: "100%",
          top: index === 1 ? "9%" : 0,
          transform: [{ scale: index === 1 ? 1.2 : 1 }],
        }}
      />
    </View>
  );
}
import { T, s, pale, white, Button, Round } from "./ui";

export function PropertyMenu({
  photoFor,
  names,
  current,
  glass,
  show,
}: {
  names: string[];
  current: string;
  glass: boolean;
  photoFor?: (name:string)=>string|undefined;
  show: () => void;
}) {
  const { s, ink, pale, green, light, bg, card } = usePalette();
  const { width } = useWindowDimensions();
  const i = folders.indexOf(current);
  const content = (
    <View
      pointerEvents={liquid ? "none" : "auto"}
      style={[
        s.row,
        liquid
          ? null
          : glass
            ? s.glass
            : { backgroundColor: pale, borderRadius: 26 },
        {
          paddingLeft: 8,
          paddingRight: 13,
          minHeight: 44,
          gap: 6,
          maxWidth: Math.min(width - 105, glass ? 270 : 202),
        },
      ]}
    >
      <View
        style={[
          s.center,
          {
            width: 30,
            height: 30,
            overflow: "hidden",
            borderRadius: 10,
            backgroundColor: "#ffffff13",
          },
        ]}
      >
        {current === all ? (
          <House color={glass ? white : ink} size={18} />
        ) : (
          <HouseImage uri={photoFor?.(current)} index={i < 0 ? 3 : i} />
        )}
      </View>
      <T
        color={glass ? white : ink}
        one
        size={14}
        bold
        style={{ flexShrink: 1 }}
      >
        {current}
      </T>
      <ChevronDown color={glass ? white : ink} size={16} />
    </View>
  );
  if (!liquid) return <Button on={show}>{content}</Button>;
  // The UIKit control owns the surface and touch handling. Keep the thumbnail
  // and the full property name in the same layout as the other platforms.
  return (
    <View style={{ height: 44, justifyContent: "center" }}>
      <View style={StyleSheet.absoluteFill}>
        <AppleButton
          tone="property"
          grow
          dark={glass || !light}
          label={current + ", velg eiendom"}
          on={show}
        />
      </View>
      <View pointerEvents="none" accessibilityElementsHidden>
        {content}
      </View>
    </View>
  );
}

export function Houses({
  photoFor,
  names,
  current,
  top,
  heroHeight,
  select,
  close,
  manage,
  create,
}: {
  names: string[];
  current: string;
  top: number;
  photoFor?: (name:string)=>string|undefined;
  heroHeight: number;
  select: (n: string) => void;
  close: () => void;
  manage: () => void;
  create: () => void;
}) {
  const { width } = useWindowDimensions();
  const [viewport, setViewport] = React.useState(width);
  const gap = 11;
  const peek = names.length > 2 ? Math.min(36, viewport * 0.085) : 17;
  const paneWidth =
    names.length === 1
      ? viewport - 34
      : (viewport - 17 - peek - (names.length > 2 ? 2 : 1) * gap) / 2;
  const stride = paneWidth + gap;
  const maxOffset = Math.max(0, 34 + names.length * stride - gap - viewport);
  const offsets = names
    .slice(0, -1)
    .map((_, i) =>
      i === 0 ? 0 : Math.min(maxOffset, i * stride - (peek + gap - 17) / 2),
    );
  const initialX = Math.min(
    maxOffset,
    Math.max(0, names.indexOf(current) - 1) * stride,
  );
  const paneHeight = heroHeight - top - 44 - 44 - 43 - 28;
  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        {
          paddingTop: top,
          paddingHorizontal: 17,
          paddingBottom: 43,
          backgroundColor: "#091735a6",
          gap: 14,
        },
      ]}
    >
      <View style={s.between}>
        <T color={white} bold size={23}>
          Velg eiendom
        </T>
        <Round glass icon={X} label="Lukk eiendomsvalg" on={close} />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        key={viewport}
        onLayout={(e) => setViewport(e.nativeEvent.layout.width)}
        style={{ flexGrow: 0, height: paneHeight, marginHorizontal: -17 }}
        contentContainerStyle={{ gap, paddingHorizontal: 17 }}
        contentOffset={{ x: initialX, y: 0 }}
        snapToOffsets={
          offsets.length > 1 ? [...offsets.slice(0, -1), maxOffset] : undefined
        }
        disableIntervalMomentum
        decelerationRate="fast"
      >
        {!names.length && (
          <Button on={manage} label="Administrer eiendommer">
            <View style={[s.glass, s.center, { width: viewport - 34, height: paneHeight, gap: 8 }]}>
              <House size={26} color={white} />
              <T bold color={white}>Administrer eiendommer</T>
            </View>
          </Button>
        )}
        {names.map((name) => {
          const selected = current === name;
          const radius = width < 365 ? 22 : 29;
          return (
            <Button
              label={name}
              key={name}
              selected={selected}
              on={() => select(name)}
              style={{ width: paneWidth }}
            >
              <View
                style={{
                  height: paneHeight,
                  borderRadius: radius,
                  overflow: "hidden",
                  backgroundColor: "#142742",
                }}
              >
                <HouseImage
                  uri={photoFor?.(name)} index={folders.includes(name) ? folders.indexOf(name) : 3}
                />
                {selected && (
                  <View
                    style={{
                      position: "absolute",
                      right: 12,
                      top: 12,
                      backgroundColor: white,
                      padding: 6,
                      borderRadius: 16,
                    }}
                  >
                    <Check size={17} strokeWidth={3} color="#111c34" />
                  </View>
                )}
                <View
                  style={{
                    position: "absolute",
                    left: 6,
                    right: 6,
                    bottom: 7,
                    borderRadius: radius - 5,
                    minHeight: 46,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 3,
                    backgroundColor: liquid ? "#10213e52" : "#17223899",
                    borderWidth: 1,
                    borderColor: "#ffffff47",
                    borderTopColor: "#ffffff78",
                  }}
                >
                  {liquid && (
                    <Frost
                      dark
                      radius={radius - 5}
                      tint={selected ? "#254f9055" : undefined}
                    />
                  )}
                  <T one bold color={white} size={width < 365 ? 14 : 16}>
                    {name}
                  </T>
                </View>
              </View>
            </Button>
          );
        })}
      </ScrollView>
      <View style={s.row}>
        {liquid ? (
          <AppleButton
            tone="property"
            grow
            dark
            title={all}
            symbol={current === all ? "checkmark" : "house"}
            on={() => select(all)}
          />
        ) : (
          <Button style={s.grow} on={() => select(all)}>
            <View style={[s.row, s.glass, s.center, { minHeight: 44 }]}>
              <House color={white} size={16} />
              <T color={white} bold size={14}>
                {all}
              </T>
              {current === all && <Check color={white} size={16} />}
            </View>
          </Button>
        )}
        <Round label="Administrer eiendommer" glass icon={Settings} on={manage} />
        <Round label="Ny eiendom" glass icon={Plus} on={create} />
      </View>
    </View>
  );
}
