import Lab from "./Lab";
import { SkjoldLaunch } from "./SkjoldLaunch";
import ParcelLaunchMark from "./ParcelLaunchMark";
import { android } from "./androidLayout";
import Start from "./Start";
import Welcome from "./Welcome";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import React, { createContext, useContext, useEffect, useState } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  useFonts,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";
import { useReducedMotion } from "react-native-reanimated";
import { initial, Parcel, demoShipment } from "./data";
import { Text } from "react-native";
const Store = createContext<{
  items: Parcel[];
  set: React.Dispatch<React.SetStateAction<Parcel[]>>;
}>(null!);
export const useStore = () => useContext(Store);
import { AppearanceProvider, useTheme } from "./theme";
export default function Root() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppearanceProvider>
        <Lab>
          <AppStack />
        </Lab>
      </AppearanceProvider>
    </GestureHandlerRootView>
  );
}
function AppStack() {
  const { bg, dark, ink } = useTheme();
  const [fonts, error] = useFonts({
    medium: Manrope_500Medium,
    semi: Manrope_600SemiBold,
    bold: Manrope_700Bold,
    extra: Manrope_800ExtraBold,
  });
  const [items, set] = useState(initial),
    [loaded, setLoaded] = useState(false),
    [failed, fail] = useState(false);
  const [previewStart, showStart] = useState(
    () =>
      typeof location !== "undefined" &&
      new URLSearchParams(location.search).has("start"),
  );
  const [first, showWelcome] = useState(true);
  const reduced = useReducedMotion();
  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem("parcel.v1"),
      AsyncStorage.getItem("parcel.welcome"),
    ])
      .then(([s, completed]) => {
        showWelcome(
          !completed &&
            !(
              typeof window !== "undefined" &&
              typeof document !== "undefined" &&
              typeof location !== "undefined" &&
              (new URLSearchParams(location.search).has("lock") || android)
            ),
        );
        if (s)
          set(
            (JSON.parse(s) as Parcel[]).map((p) => {
              const sample = initial.find((x) => x.id === p.id);
              if (sample?.deliveryPhoto && p.event === "home")
                return { ...p, deliveryPhoto: sample.deliveryPhoto };
              return !p.event && sample
                ? { ...p, stage: sample.stage, event: sample.event }
                : p;
            }),
          );
      })
      .catch(() => fail(true))
      .finally(() => setLoaded(true));
  }, []);
  useEffect(() => {
    if (loaded && !failed)
      AsyncStorage.setItem("parcel.v1", JSON.stringify(items)).catch(() =>
        fail(true),
      );
  }, [items, loaded, failed]);
  useEffect(() => {
    if (!items.some((x) => x.nextScan && !x.archived)) return;
    const timer = setInterval(() => {
      const now = Date.now();
      set((old) =>
        old.some((x) => x.nextScan && x.nextScan <= now && !x.archived)
          ? old.map((x) =>
              x.nextScan && x.nextScan <= now && !x.archived
                ? demoShipment(x, (x.step ?? 0) + 1, true)
                : x,
            )
          : old,
      );
    }, 500);
    return () => clearInterval(timer);
  }, [items]);
  const ready = loaded && !!(fonts || error);
  return (
    <SkjoldLaunch
      name="Pakker"
      dark={dark}
      accent={dark ? "#ff5847" : "#ed3e33"}
      Mark={ParcelLaunchMark}
      ready={ready}
    >
      {ready ? content() : null}
    </SkjoldLaunch>
  );
  function content() {
    if (previewStart)
      return (
        <>
          <StatusBar style="light" />
          <Start
            finish={() => {
              showStart(false);
              showWelcome(false);
            }}
          />
        </>
      );
    if (first)
      return (
        <>
          <StatusBar style="light" />
          <Welcome
            finish={() => {
              showWelcome(false);
              void AsyncStorage.setItem("parcel.welcome", "done").catch(() =>
                fail(true),
              );
            }}
          />
        </>
      );
    return (
      <Store.Provider value={{ items, set }}>
        <StatusBar style={dark ? "light" : "dark"} />
        {failed && (
          <Text style={{ color: ink, paddingTop: 55 }}>
            Lagring er utilgjengelig. Endringer gjelder bare denne økten.
          </Text>
        )}
        <Stack
          screenOptions={{
            headerShown: false,
            animation: reduced ? "fade" : "default",
            contentStyle: { backgroundColor: bg },
          }}
        >
          <Stack.Screen
            name="detail"
            options={{ animation: reduced ? "fade" : "slide_from_right" }}
          />
          <Stack.Screen
            name="search"
            options={{ animation: reduced ? "fade" : "fade_from_bottom" }}
          />
          <Stack.Screen
            name="edit"
            options={{
              presentation: "modal",
              animation: reduced ? "fade" : "slide_from_bottom",
            }}
          />
          <Stack.Screen
            name="profile"
            options={
              android
                ? {
                    presentation: "transparentModal",
                    animation: "fade",
                    contentStyle: { backgroundColor: "transparent" },
                  }
                : {}
            }
          />
          <Stack.Screen name="share" options={{ presentation: "modal" }} />
        </Stack>
      </Store.Provider>
    );
  }
}
