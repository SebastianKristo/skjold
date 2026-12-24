import { api as studio } from "./studioAccount";
import { auth } from "./skjoldAuth";
import { Alert, Button, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SkjoldLaunch } from "./SkjoldLaunch";
import ParcelLaunchMark from "./ParcelLaunchMark";
import { android } from "./androidLayout";
import SkjoldEntry from "./SkjoldEntry";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import React, { createContext, useContext, useEffect, useState } from "react";
import { Stack, router } from "expo-router";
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
import { CarrierReader, useCarrierReader } from "./CarrierReader";
import { feedback } from "./feedback";
import { readInbox, hydrate, announce, onAlert, register } from "./background";
import { mergeScan, trackable } from "./updates";
import { Text, AppState } from "react-native";
// On a phone or tablet a new local profile starts empty. The sample packages
// belong to the demo. The web preview keeps them.
const start: Parcel[] = Platform.OS === "web" ? initial : [];
// Apple's reviewers reach the demo from the first screen. Android has none.
// A web preview can show the link with ?demo for testing.
const demoEntry =
  Platform.OS === "ios" ||
  (Platform.OS === "web" &&
    typeof location !== "undefined" &&
    new URLSearchParams(location.search).has("demo"));
const Store = createContext<{
  items: Parcel[];
  demo: boolean;
  request: ReturnType<typeof useCarrierReader>["request"];
  refresh: (
    id: string,
    activate?: boolean,
    manual?: boolean,
  ) => Promise<boolean | undefined>;
  sync: Record<string, string>;
  set: React.Dispatch<React.SetStateAction<Parcel[]>>;
}>(null!);
export const useStore = () => useContext(Store);
import { AppearanceProvider, useTheme } from "./theme";
export default function Root() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppearanceProvider>
        <AppStack />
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
  const [items, set] = useState(start),
    [loaded, setLoaded] = useState(false),
    [failed, fail] = useState(false);
  const [first, showWelcome] = useState(true);
  const [demo, setDemo] = useState(false);
  const reduced = useReducedMotion();
  const safe = useSafeAreaInsets();
  const [cloud, setCloud] = useState(false);
  const [sending, setSending] = useState(false);
  const local = React.useRef<Parcel[] | null>(null);
  useEffect(() => studio.subscribe(rows => {
    if(rows){
      if(!local.current)local.current=latest.current;
      setCloud(true);
      set(rows);
      showWelcome(false);
      setSync({});
    }else{
      set(local.current ?? start);
      local.current=null;
      setCloud(false);
      setSync({});
      router.replace("/");
      // Signed out or access withdrawn: return to the Skjold sign-in.
      auth.ended();
      showWelcome(true);
    }
  }), []);
  // After the listener above is in place, a stored sign-in can open the library.
  useEffect(() => void auth.load(), []);
  // The demo has its own sample packages, kept in memory only. Local packages
  // are set aside untouched and come back when the demo is left.
  const startDemo = () => {
    if (!local.current) local.current = latest.current;
    set(initial);
    setDemo(true);
    showWelcome(false);
  };
  const leaveDemo = () => {
    set(local.current ?? start);
    local.current = null;
    setDemo(false);
    router.replace("/");
    showWelcome(true);
  };
  async function runCloud(task:()=>Promise<void>, success:string){
    if(sending)return;
    setSending(true);
    try {await task(); Alert.alert(success);}
    catch(error){Alert.alert("Skjold Pakker",error instanceof Error?error.message:"Prøv igjen.");}
    finally {setSending(false);}
  }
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
    if (loaded && !failed && !cloud && !demo)
      AsyncStorage.setItem("parcel.v1", JSON.stringify(items)).catch(() =>
        fail(true),
      );
  }, [items, loaded, failed, cloud, demo]);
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
  const { job, request } = useCarrierReader();
  const [sync, setSync] = useState<Record<string, string>>({});
  const pending = React.useRef(new Set<string>());
  const refresh = React.useCallback(
    async (id: string, activate = false, manual = false) => {
      if (pending.current.has(id)) return;
      pending.current.add(id);
      setSync((s) => ({ ...s, [id]: "busy" }));
      try {
        const item = latest.current.find((x) => x.id === id);
        if (!item?.posten || (item.local && !activate)) return;
        const data = await request(id, item.carrier, item.privateLink);
        const current = latest.current.find((x) => x.id === id);
        if (
          !current ||
          current.carrier !== item.carrier ||
          current.privateLink !== item.privateLink
        )
          return;
        set((old) =>
          old.map((x) =>
            x.id === id &&
            x.carrier === item.carrier &&
            x.privateLink === item.privateLink
              ? mergeScan(x, data)
              : x,
          ),
        );
        void announce(current, data).catch(() => {});
        if (manual) feedback("success");
        setSync((s) => ({ ...s, [id]: "" }));
        return true;
      } catch (e) {
        if (manual) feedback("error");
        setSync((s) => ({ ...s, [id]: (e as Error).message }));
        return false;
      } finally {
        pending.current.delete(id);
      }
    },
    [request],
  );
  const latest = React.useRef(items);
  latest.current = items;
  const tracking = items.some(trackable);
  useEffect(() => {
    if (loaded && !failed) void register(tracking).catch(() => {});
  }, [loaded, failed, tracking]);
  const ready = loaded && !!(fonts || error);
  useEffect(() => {
    if (!ready || first) return;
    return onAlert((id) => {
      if (latest.current.some((p) => p.id === id))
        router.push({ pathname: "/detail", params: { id } });
    });
  }, [ready, first]);
  useEffect(() => {
    if (!loaded || first || cloud) return;
    let active = true;
    async function check() {
      const inbox = await readInbox(latest.current).catch(() => new Map());
      if (!active) return;
      const current = hydrate(latest.current, inbox);
      if (inbox.size) set((old) => hydrate(old, inbox));
      for (const item of current) {
        if (!active || AppState.currentState !== "active") return;
        if (
          item.posten &&
          !item.local &&
          !item.archived &&
          (item.posten.version !== 2 ||
            (item.stage !== 3 &&
              Date.now() - item.posten.checked >= 15 * 60 * 1000))
        )
          await refresh(item.id);
      }
    }
    void check();
    const timer = setInterval(() => void check(), 15 * 60 * 1000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => {
      clearInterval(timer);
      active = false;
      sub.remove();
    };
  }, [loaded, first, refresh, cloud]);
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
    if (first)
      return (
        <>
          <StatusBar style="light" />
          <SkjoldEntry
            demo={demoEntry ? startDemo : undefined}
            local={() => {
              showWelcome(false);
                      void AsyncStorage.setItem("parcel.welcome", "done").catch(() =>
                fail(true),
              );
            }}
          />
        </>
      );
    return (
      <Store.Provider value={{ items, demo, set, refresh, sync, request }}>
        <StatusBar style={dark ? "light" : "dark"} />
        {cloud && <View style={{paddingTop:safe.top,backgroundColor:bg,flexDirection:"row",justifyContent:"space-evenly"}}>
          <Button title="Hent" disabled={sending} onPress={()=>Alert.alert("Hent fra Skjold OS?", "Ulagrede endringer går tapt.",[{text:"Avbryt"},{text:"Hent",onPress:()=>void runCloud(studio.reload,"Oppdatert")}])}/>
          <Button title="Lagre" disabled={sending} onPress={()=>Alert.alert("Lagre i Skjold OS?", "Sporingsnummer, transportør, navn, adresser og arkivstatus synkroniseres. Private lenker blir på enheten.",[{text:"Avbryt"},{text:"Lagre",onPress:()=>void runCloud(()=>studio.save(items),"Lagret i Skjold OS")}])}/>
          <Button title="Koble fra" disabled={sending} onPress={()=>Alert.alert("Vis lokale pakker?", "Ulagrede endringer går tapt.",[{text:"Avbryt"},{text:"Koble fra",onPress:()=>void runCloud(()=>auth.logout(),"Koblet fra")}])}/>
        </View>}
        {demo && (
          <View
            style={{
              paddingTop: safe.top,
              backgroundColor: bg,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Text style={{ color: ink, fontFamily: "semi", fontSize: 14 }}>
              Demo med eksempelpakker
            </Text>
            <Button title="Avslutt demo" onPress={leaveDemo} />
          </View>
        )}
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
        {job && <CarrierReader key={job.url} job={job} />}
      </Store.Provider>
    );
  }
}
