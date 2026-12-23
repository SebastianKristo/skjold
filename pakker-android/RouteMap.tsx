import { Apple } from "./NativeApple";
import Glass from "./Glass";
import {
  Truck,
  Plane,
  Package,
  Store,
  House,
  Warehouse,
  ClipboardCheck,
} from "lucide-react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tap } from "./ui";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import React from "react";
import { View, Pressable } from "react-native";
import Svg, { Path, Circle, G, Text as Label } from "react-native-svg";
import {
  MapPin,
  Maximize2,
  Plus,
  Minus,
  LocateFixed,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react-native";
import { T } from "./ui";
import { useTheme } from "./theme";
import europe from "./assets/europe.json";
import atlas from "./assets/atlas.json";
import { history, Parcel } from "./data";

const cities: Record<string, number[]> = {
  Amsterdam: [4.9, 52.37],
  Billund: [9.15, 55.74],
  Gardermoen: [11.1, 60.19],
  Bergen: [5.32, 60.39],
  Oslo: [10.75, 59.91],
  Stavanger: [5.73, 58.97],
  Trondheim: [10.39, 63.43],
  Stockholm: [18.07, 59.33],
  København: [12.57, 55.68],
  Hamburg: [9.99, 53.55],
  "San Francisco, CA": [-122.38, 37.62],
  "Portland, OR": [-122.68, 45.52],
  "Seattle, WA": [-122.33, 47.61],
  "Chicago, IL": [-87.63, 41.88],
  "Los Angeles, CA": [-118.24, 34.05],
  "Cupertino, CA": [-122.03, 37.32],
  "Miami, FL": [-80.19, 25.76],
  "Newark, NJ": [-74.17, 40.74],
  "Elizabeth, NJ": [-74.21, 40.66],
  "Brooklyn, NY": [-73.99, 40.69],
  "Charlotte, NC": [-80.84, 35.23],
};
export default function RouteMap({
  p,
  full = false,
  banner = false,
  initialEvent = 0,
}: {
  p: Parcel;
  full?: boolean;
  banner?: boolean;
  initialEvent?: number;
}) {
  const { soft, muted } = useTheme();
  const all = history(p);
  const events = all.filter((_, i) => !p.posten || p.posten.scans[i].point);
  if (!events.length)
    return (
      <View
        style={{ padding: 18, borderRadius: 22, backgroundColor: soft, gap: 6 }}
      >
        <T font="bold">Ingen kartposisjon ennå</T>
        <T color={muted} size={14}>
          Kartet vises når {p.carrier} registrerer en hendelse med et sted vi
          kan plassere i Norge.
        </T>
        {full && (
          <Tap on={() => router.back()}>
            <T>Lukk kart</T>
          </Tap>
        )}
      </View>
    );
  return (
    <Mapped
      key={p.id + ":" + p.posten?.checked}
      p={p}
      full={full}
      banner={banner}
      events={events}
      initialEvent={events.indexOf(all[initialEvent])}
    />
  );
}
function Mapped({
  p,
  full,
  banner,
  events,
  initialEvent,
}: {
  p: Parcel;
  full: boolean;
  banner: boolean;
  events: string[][];
  initialEvent: number;
}) {
  const { s, ink, muted, soft, dark, accent } = useTheme();
  const nordic = p.step != null || !!p.posten;
  const names = [...new Set(events.map((e) => e[1]))].reverse();
  const points = names.map((name) => {
    const [lon, lat] = p.posten
      ? p.posten.scans.find((scan) => scan.place === name && scan.point)!.point!
      : cities[name];
    return { x: (lon + 130) * 76, y: (55 - lat) * 100, name };
  });
  const xs = points.map((pt) => pt.x),
    ys = points.map((pt) => pt.y);
  const xmin = Math.min(...xs),
    xmax = Math.max(...xs),
    ymin = Math.min(...ys),
    ymax = Math.max(...ys);
  const safe = useSafeAreaInsets();
  const [size, resize] = React.useState({ width: 402, height: 874 });
  const [zoom, setZoom] = React.useState(full ? 5 : 1);
  const [selected, select] = React.useState(
    Number.isInteger(initialEvent) && events[initialEvent] ? initialEvent : 0,
  );
  const offsetX = useSharedValue(0),
    offsetY = useSharedValue(0);
  const startX = useSharedValue(0),
    startY = useSharedValue(0);
  const pan = React.useMemo(
    () =>
      Gesture.Pan()
        .onStart(() => {
          startX.set(offsetX.get());
          startY.set(offsetY.get());
        })
        .onUpdate((e) => {
          offsetX.set(
            Math.max(
              -size.width,
              Math.min(size.width, startX.get() + e.translationX),
            ),
          );
          offsetY.set(
            Math.max(
              -size.height,
              Math.min(size.height, startY.get() + e.translationY),
            ),
          );
        }),
    [size, zoom, startX, startY, offsetX, offsetY],
  );
  const translation = useAnimatedStyle(() => ({
    transform: [{ translateX: offsetX.get() }, { translateY: offsetY.get() }],
  }));
  function focus(index: number, level: number) {
    offsetX.set(0);
    offsetY.set(0);
    select(index);
    setZoom(level);
  }
  const height = full || banner ? (360 * size.height) / size.width : 192;
  const scale =
    Math.min(
      (full && zoom === 1 ? 208 : 254) /
        Math.max(points.length > 1 ? 34 : 220, xmax - xmin),
      (full ? Math.max(116, height - 340) : 95) /
        Math.max(points.length > 1 ? 16 : 120, ymax - ymin),
    ) * zoom;
  const current = points.find((pt) => pt.name === events[selected][1])!;
  const dx =
    (full && zoom === 1 ? 161 : 180) -
    (zoom > 1 ? current.x : (xmin + xmax) / 2) * scale;
  const dy =
    (full ? height * 0.51 : banner ? height * 0.5 + 25 : 113) -
    (zoom > 1 ? current.y : (ymin + ymax) / 2) * scale;
  const stops = points.map(({ x, y, name }) => ({
    x: x * scale + dx,
    y: y * scale + dy,
    name,
  }));
  const route = (
    p.posten
      ? [...events].reverse().map((e) => stops.find((pt) => pt.name === e[1])!)
      : stops
  )
    .map(({ x, y }, i) => (i ? "L" : "M") + x + " " + y)
    .join(" ");
  const nativeMap = () => {
    if (!Apple) return null;
    const coordinates = points.map((pt) => ({
      longitude: pt.x / 76 - 130,
      latitude: 55 - pt.y / 100,
    }));
    const region = Math.max(
      (xmax - xmin) / 76,
      ((ymax - ymin) / 100) * (full ? 1 : 2),
      0.045,
    );
    const overview = zoom === 1;
    const cameraPosition = {
      coordinates: overview
        ? {
            latitude: 55 - (ymin + ymax) / 200,
            longitude: (xmin + xmax) / 152 - 130,
          }
        : coordinates[points.indexOf(current)],
      zoom: overview
        ? Math.max(1, Math.log2(360 / (region * 1.52)))
        : Math.min(17, 11 + Math.log2(zoom / 5)),
    };
    const route = [...events]
      .reverse()
      .map((e) => coordinates[names.indexOf(e[1])]);
    const markers = names.map((title, i) => ({
      id: String(i),
      title,
      coordinates: coordinates[i],
      tintColor: title === current.name ? "#f47736" : "#2559e8",
      systemImage: title === current.name ? "shippingbox.fill" : "circle.fill",
    }));
    return (
      <View pointerEvents={full ? "auto" : "none"} style={{ flex: 1 }}>
        <Apple.View
          style={{ flex: 1 }}
          colorScheme={
            dark ? Apple.MapColorScheme.DARK : Apple.MapColorScheme.LIGHT
          }
          cameraPosition={cameraPosition}
          markers={markers}
          polylines={
            names.length > 1
              ? [{ coordinates: route, color: "#f47736", width: 4 }]
              : []
          }
          uiSettings={{
            myLocationButtonEnabled: false,
            compassEnabled: false,
            togglePitchEnabled: false,
            scaleBarEnabled: false,
          }}
          onMarkerClick={(marker) => {
            const i = events.findIndex((e) => e[1] === marker.title);
            if (i >= 0) focus(i, 5);
          }}
        />
      </View>
    );
  };
  const map = (
    <Svg
      width="100%"
      height="100%"
      viewBox={
        full ? `-360 ${-height} 1080 ${height * 3}` : `0 0 360 ${height}`
      }
    >
      <G transform={`translate(${dx} ${dy}) scale(${scale})`}>
        {nordic ? (
          <Path
            d={europe.land}
            fill={dark ? "#15454c" : "#e3efd4"}
            fillRule="evenodd"
            stroke={dark ? "#456372" : "#b8c8b1"}
            strokeWidth={0.65 / scale}
          />
        ) : (
          <>
            <Path
              d={atlas.neighbors}
              fill={dark ? "#183b49" : "#d7e4ca"}
              fillRule="evenodd"
            />
            <Path
              d={atlas.nation}
              fill={dark ? "#15454c" : "#e3efd4"}
              fillRule="evenodd"
            />
            <Path
              d={atlas.borders}
              stroke={dark ? "#596370" : "#c7d3d5"}
              strokeWidth={0.8 / scale}
              fill="none"
            />
          </>
        )}
      </G>
      {full &&
        zoom >= 2 &&
        Object.entries({
          ...cities,
          Boston: [-71.06, 42.36],
          Washington: [-77.04, 38.91],
          Detroit: [-83.05, 42.33],
          Toronto: [-79.38, 43.65],
          Montréal: [-73.57, 45.5],
          Pittsburgh: [-80, 40.44],
          Atlanta: [-84.39, 33.75],
          Denver: [-104.99, 39.74],
          Minneapolis: [-93.26, 44.98],
          "Kansas City": [-94.58, 39.1],
          "Las Vegas": [-115.14, 36.17],
          "Salt Lake City": [-111.9, 40.76],
          Houston: [-95.37, 29.76],
          Vancouver: [-123.12, 49.28],
        }).map(([city, [lon, lat]]) => {
          const x = (lon + 130) * 76 * scale + dx,
            y = (55 - lat) * 100 * scale + dy;
          if (
            stops.some(
              (pt) => Math.abs(pt.x - x) < 85 && Math.abs(pt.y - y) < 80,
            ) ||
            city === "Elizabeth, NJ"
          )
            return null;
          return (
            <G key={city} opacity={0.65}>
              <Circle cx={x} cy={y} r={2} fill={ink} />
              <Label
                fontFamily="Arial"
                x={x + 4}
                y={y + 3}
                fontSize={10}
                fill={ink}
              >
                {city.split(",")[0]}
              </Label>
            </G>
          );
        })}
      {stops.length > 1 && (
        <Path
          d={route}
          stroke={dark ? "#ffad78" : "#be6746"}
          strokeDasharray="5 5"
          strokeWidth={1.8}
          fill="none"
        />
      )}
    </Svg>
  );
  const factor = full ? size.width / 360 : 1;
  const pins = stops.map(({ x, y, name }, i) => {
    const chosen = full && current.name === name && zoom > 1;
    const r = chosen ? 31 : 15;
    const type = chosen
      ? events[selected][0]
      : events.find((e) => e[1] === name)![0];
    const Icon = type.includes("fly")
      ? Plane
      : type.includes("toll")
        ? ClipboardCheck
        : type.includes("sentral") || type.includes("terminal")
          ? Warehouse
          : type.includes("døren")
            ? House
            : type.includes("butikk")
              ? Store
              : type.includes("etikett")
                ? Package
                : Truck;
    return (
      <View
        key={name}
        pointerEvents="none"
        style={{
          position: "absolute",
          alignItems: "center",
          width: chosen ? 182 : 96,
          left: full
            ? size.width + x * factor
            : ((x / 3.6 + "%") as `${number}%`),
          top: full
            ? size.height + y * factor
            : (((y * 100) / height + "%") as `${number}%`),
          transform: [
            { translateX: chosen ? -91 : -48 },
            { translateY: -2 * r - 9 },
          ],
        }}
      >
        <View
          style={{
            width: 2 * r,
            height: 2 * r,
            backgroundColor: "#f18c53",
            borderRadius: r,
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 3px 6px #07173744",
            borderColor: dark ? "#152737" : "#ffb680",
            borderWidth: chosen ? 3 : 1,
          }}
        >
          <Icon size={r * 1.08} color="white" strokeWidth={2.2} />
        </View>
        <View
          style={{
            borderTopWidth: 8,
            borderLeftWidth: 6,
            borderRightWidth: 6,
            borderLeftColor: "transparent",
            borderRightColor: "transparent",
            borderTopColor: "#e8874e",
            marginTop: -2,
          }}
        />
        <View
          style={{
            width: 5,
            height: 5,
            borderRadius: 4,
            backgroundColor: "#e58449",
          }}
        />
        <View
          style={{
            backgroundColor: chosen
              ? dark
                ? "#081931de"
                : "#ffffffeb"
              : "transparent",
            paddingHorizontal: chosen ? 12 : 0,
            paddingVertical: chosen ? 8 : 1,
            borderRadius: 14,
            marginTop: 2,
            alignItems: "center",
          }}
        >
          {chosen && (
            <T size={13} font="extra" lines={5}>
              {type}
            </T>
          )}
          {(!nordic || chosen || i === 0 || i === stops.length - 1) && (
            <T size={chosen ? 13 : 11} font="bold">
              {chosen ? name : name.split(",")[0]}
            </T>
          )}
        </View>
      </View>
    );
  });
  if (full) {
    const button = {
      ...s.circle,
      backgroundColor: "transparent",
      boxShadow: "0 3px 10px #14224b20",
    };
    return (
      <View
        testID="fullmap"
        onLayout={(e) => resize(e.nativeEvent.layout)}
        style={{
          flex: 1,
          overflow: "hidden",
          backgroundColor: dark ? "#10214b" : "#b8e4f6",
        }}
      >
        {Apple ? (
          nativeMap()
        ) : (
          <GestureDetector gesture={pan}>
            <Animated.View
              style={[
                {
                  position: "absolute",
                  width: "300%",
                  height: "300%",
                  left: "-100%",
                  top: "-100%",
                },
                translation,
              ]}
            >
              {map}
              {pins}
            </Animated.View>
          </GestureDetector>
        )}
        <View
          style={{ position: "absolute", right: 16, top: safe.top + 4, gap: 9 }}
        >
          <Tap
            label="Lukk kart"
            style={button}
            on={() =>
              router.canGoBack() ? router.back() : router.replace("/")
            }
          >
            <Glass radius={23} interactive />
            <View>
              <X color={ink} />
            </View>
          </Tap>
          <Tap
            label="Zoom inn"
            style={button}
            on={() => focus(selected, Math.min(12, zoom * 2))}
          >
            <Glass radius={23} interactive />
            <View>
              <Plus color={ink} size={19} />
            </View>
          </Tap>
          <Tap
            label="Zoom ut"
            style={button}
            on={() => focus(selected, Math.max(1, Math.floor(zoom / 2)))}
          >
            <Glass radius={23} interactive />
            <View>
              <Minus color={ink} size={19} />
            </View>
          </Tap>
          <Tap label="Vis hele ruten" style={button} on={() => focus(0, 1)}>
            <Glass radius={23} interactive />
            <View>
              <LocateFixed color={accent} size={19} />
            </View>
          </Tap>
        </View>
        <View
          style={{
            alignSelf: "center",
            position: "absolute",
            bottom: safe.bottom + 23,
            borderRadius: 40,
            boxShadow: "0 4px 18px #101c3325",
            width: "81%",
            maxWidth: 380,
          }}
        >
          <Glass radius={40} />
          <View style={{ ...s.row, gap: 2, padding: 6 }}>
            {events.length > 1 && (
              <>
                <Tap
                  label="Forrige hendelse"
                  style={{ ...s.circle, backgroundColor: "transparent" }}
                  on={() =>
                    focus((selected + 1) % events.length, Math.max(zoom, 5))
                  }
                >
                  <ChevronLeft color={ink} size={28} />
                </Tap>
                <Tap
                  label="Neste hendelse"
                  style={{ ...s.circle, backgroundColor: "transparent" }}
                  on={() =>
                    focus(
                      (selected + events.length - 1) % events.length,
                      Math.max(zoom, 5),
                    )
                  }
                >
                  <ChevronRight color={ink} size={28} />
                </Tap>
              </>
            )}
            <View style={{ flex: 1, alignItems: "center" }}>
              {Apple && (
                <T size={13} lines={1}>
                  {events[selected][1]}
                </T>
              )}
              <T size={p.posten ? 12 : 16} font="extra">
                {events[selected][2]}
              </T>
            </View>
          </View>
        </View>
      </View>
    );
  }
  if (banner)
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Åpne kart i fullskjerm"
        onPress={() => router.push({ pathname: "/map", params: { id: p.id } })}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width && height) resize({ width, height });
        }}
        style={{
          flex: 1,
          overflow: "hidden",
          backgroundColor: dark ? "#10214b" : "#b8e4f6",
        }}
      >
        {Apple ? (
          nativeMap()
        ) : (
          <>
            {map}
            {size.height > safe.top + 160 && pins}
          </>
        )}
      </Pressable>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Åpne kart i fullskjerm"
      onPress={() => router.push({ pathname: "/map", params: { id: p.id } })}
      style={{
        borderRadius: 24,
        overflow: "hidden",
        backgroundColor: soft,
      }}
    >
      <View
        accessible
        accessibilityLabel={names.join(" til ")}
        style={{
          width: "100%",
          aspectRatio: 360 / 192,
          backgroundColor: dark ? "#10214b" : "#b8e4f6",
          overflow: "hidden",
        }}
      >
        {Apple ? (
          nativeMap()
        ) : (
          <>
            {map}
            {pins}
          </>
        )}
        <View
          style={{
            ...s.circle,
            position: "absolute",
            right: 10,
            top: 10,
            width: 36,
            height: 36,
            backgroundColor: "transparent",
          }}
        >
          <Glass radius={18} interactive />
          <View>
            <Maximize2 size={17} color={ink} />
          </View>
        </View>
      </View>
      <View style={{ ...s.row, paddingHorizontal: 16, paddingVertical: 13 }}>
        <MapPin color={accent} size={21} />
        <View style={s.grow}>
          <T font="extra" size={16}>
            {events[0][1]}
          </T>
          <T color={muted} size={13}>
            {p.posten
              ? "Siste kjente sted"
              : p.stage
                ? "Sist registrert"
                : "Fraktetikett opprettet"}{" "}
            · {events[0][2]}
          </T>
        </View>
      </View>
    </Pressable>
  );
}
