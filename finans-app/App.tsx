import { SwipeStack } from "./SwipeStack";
import type { FilterSelection } from "./TransactionFilters";
import { HousePreview, previewMode } from "./HousePreview";
import Svg, { Circle, Rect } from "react-native-svg";
import { GlimtMerke } from "./GlimtMerke";
import { LaunchLogo } from "./LaunchLogo";
import { HeaderBackdrop } from "./HeaderBackdrop";
import Motion, {
  useSharedValue,
  withTiming,
  useReducedMotion,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useAnimatedScrollHandler,
  FadeInUp,
  FadeInRight,
  FadeInLeft,
  ReduceMotion,
} from "react-native-reanimated";
import { AppleButton, AppleTabs, AppleInterval, PhotoEdge } from "./AppleControls";
import { WebNav, WebBar, Dashboard, WebLedger } from "./Desktop";
import { MerchantLogos, FinanceIcon, Theme, palette, usePalette } from "./ui";
import { useFold, FoldRail, Upcoming } from "./Fold";
import { webVersion } from "./device";
import { TransactionHeader, weekSheet, weekTop } from "./TransactionHeader";
import { people, settings, initialHome, members, removeLocalHome } from "./homes";
import { android, glows, initialGlow } from "./device";
import { preview, PreviewKeyboard } from "./PreviewKeyboard";
import { lookup, askServer, connected } from "./search";
import { identify } from "./merchant";
import { Smartphone, Settings, ChevronUp } from "lucide-react-native";
import { Welcome } from "./Welcome";
import { HouseImage } from "./PropertyMenu";
import { plans, Subscriptions } from "./Subscriptions";
import { ActivityIndicator, RefreshControl, Alert } from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { PropertyMenu, Houses } from "./PropertyMenu";
import { getImage, deleteImage } from "./reader";
import { Landscape, OverviewAmount, OverviewFeed } from "./Overview";
import { Ask, Discover } from "./Glimt";
import { red, coral } from "./ui";
import { Details } from "./Details";
import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Image,
  ScrollView,
  StatusBar,
  useColorScheme,
  Modal,
  Pressable,
  Keyboard,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  BackHandler,
  AppState,
  Linking,
  useWindowDimensions,
  TextInput,
} from "react-native";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import * as Haptics from "expo-haptics";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import {
  House,
  ChevronDown,
  X,
  Bell,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  ScanLine,
  ChartNoAxesColumn,
  FolderClosed,
  Check,
  ChevronRight,
  ArrowUp,
  FolderPlus,
} from "lucide-react-native";
import {
  T,
  Action,
  Options,
  s,
  white,
  ink,
  blue,
  gray,
  pale,
  Button,
  Frost,
  liquid,
  Round,
  List,
  Field,
  Logo,
  TransactionRow,
} from "./ui";
import {
  all,
  folders,
  seed,
  Entry,
  sample,
  stats,
  money,
  day,
  categories,
  sum,
} from "./ledger";
import { Editor, Scan } from "./Forms";

import { Finn, trades } from "./Finn";
import { accounts, pending, month, signed, total, local } from "./ledger";
import {
  ReceiptText,
  ShoppingBag,
  Search,
  Wallet,
  CalendarDays,
  Repeat,
  FileCheck2,
} from "lucide-react-native";

function Portrait({
  size,
  name,
  photo,
}: {
  size: number;
  name: string;
  photo?: string;
}) {
  const inner = Math.round(size * 0.82);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photo]);
  return (
    <View style={[s.center, { width: size, height: size }]}>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 44 44"
        style={StyleSheet.absoluteFill}
      >
        {["#f0c46a", "#e0705a", "#b04a9a", "#7a8cff", "#5fb3a1"].map(
          (color, i) => (
            <Circle
              key={color}
              cx={22}
              cy={22}
              r={20.7}
              fill="none"
              stroke={color}
              strokeWidth={2.3}
              strokeDasharray={[23.48, 106.58]}
              transform={`rotate(${-122.5 + i * 72} 22 22)`}
            />
          ),
        )}
      </Svg>
      <View
        style={[
          s.center,
          {
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            backgroundColor: "#253854",
            overflow: "hidden",
          },
        ]}
      >
        {photo && !failed ? (
          <Image
            source={{ uri: photo }}
            onError={() => setFailed(true)}
            style={{ width: inner, height: inner }}
          />
        ) : (
          <T bold color={white} size={size * 0.33}>
            {name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((n) => n[0])
              .join("")
              .toUpperCase() || "?"}
          </T>
        )}
      </View>
    </View>
  );
}

import { requireOptionalNativeModule } from "expo-modules-core";
import { ReceiptTopics } from "./ReceiptTopics";
import { readFinance, purchases, SessionExpired, removeFinanceHome, type FinanceHome, type FinanceRequest } from "./finance";
import { LabSearch, labEvents, reference } from "./LabSearch";
import { FinanceLogin } from "./FinanceLogin";
import {widgetData,widgetRoute} from "./widget";
import {next as nextRenewal} from "./schedule";
const nativeFinance =
  Platform.OS !== "web"
    ? requireOptionalNativeModule<{ finance: FinanceRequest; widgetSnapshot?:(text:string)=>void }>("FinansControls")
    : null;
import { purchase } from "./finance";
import * as Picker from "expo-image-picker";
import {TransactionEdit, type Option} from "./TransactionEdit";
const requestFinance: FinanceRequest = (action, fields) =>
  nativeFinance!.finance(action, fields);
const demoIds = new Set([...seed, ...pending].map((e) => e.id));
const tabs = ["Oversikt", "Poster", "Glimt", "Abonnementer"];
const key = "glimt-norsk-demo-1";
export default function App() {
  const [ready, error] = useFonts({
    Sora_600SemiBold: require("./Sora_600SemiBold.ttf"),
    Medium: require("@expo-google-fonts/manrope/500Medium/Manrope_500Medium.ttf"),
    Bold: require("@expo-google-fonts/manrope/700Bold/Manrope_700Bold.ttf"),
  });
  const [welcome, showWelcome] = useState(Platform.OS !== "web");
  const finish = React.useCallback(() => showWelcome(false), []);
  return (
    <SafeAreaProvider>
      {(ready || error) && <Main />}
      {welcome && <LaunchLogo finish={finish} />}
    </SafeAreaProvider>
  );
}
function FinanceTheme({
  logos,
  theme,
  children,
}: {
  logos: ReadonlyMap<string, string>;
  theme: ReturnType<typeof palette>;
  children: React.ReactNode;
}) {
  return (
    <MerchantLogos.Provider value={logos}>
      <Theme.Provider value={theme}>{children}</Theme.Provider>
    </MerchantLogos.Provider>
  );
}
function Main() {
  const [profileOpen, setProfile] = useState(false),
    [expanded, expandProfile] = useState(false);
  function closeProfile() {
    setProfile(false);
    expandProfile(false);
  }

  const { top, bottom } = useSafeAreaInsets(),
    { width, height } = useWindowDimensions();
  const [db, update] = useState({
      ...settings,
      themes: {} as Record<string, boolean | "system">,
      planNote: "",
      welcomed: false,
      privateWidgets: false,
      entries: seed,
      queue: pending as Entry[],
      trades,
      plans,
      names: folders,
      read: false,
    }),
    [loaded, load] = useState(false),
    [warning, warn] = useState("");
  const [path, route] = useState(["Oversikt"]),
    screen = path[path.length - 1],
    root = path.length === 1,
    home = screen === "Oversikt";
  const [folder, select] = useState(all),
    [hidden, hide] = useState(false),
    [draft, edit] = useState<Entry>(),
    [photo, image] = useState<string>(),
    [share, setShare] = useState<string[]>([]),
    [asDefault, setAsDefault] = useState(false),
    [name, rename] = useState(""),
    [query, search] = useState(""),
    [category, filter] = useState("Alle"),
    [groupsFilter, setGroupsFilter] = useState<string[]>([]),
    [account, setAccount] = useState("Alle kontoer"),
    [period, range] = useState("Denne måneden"),
    [question, ask] = useState(""),
    [sent, send] = useState(""),
    [match, link] = useState("Ny transaksjon");
  const scroll = useRef<React.ElementRef<typeof Motion.ScrollView>>(null);
  const priorDepth = useRef(path.length);
  const returning = path.length < priorDepth.current;
  useEffect(() => {
    priorDepth.current = path.length;
  }, [path]);
  const entrance = (
    returning
      ? FadeInLeft.withInitialValues({ transform: [{ translateX: -16 }] })
      : root
        ? FadeInUp.withInitialValues({ transform: [{ translateY: 8 }] })
        : FadeInRight.withInitialValues({ transform: [{ translateX: 24 }] })
  )
    .duration(root ? 135 : 195)
    .reduceMotion(ReduceMotion.System);
  const [widgetStamp,setWidgetStamp]=useState("");
  const [refreshing, setRefreshing] = useState(false);
  const purchaseContext = useRef<ReturnType<typeof reference>>(undefined);
  React.useLayoutEffect(() => {
    purchaseContext.current = undefined;
  }, [db.user, folder, account, screen]);
  const [refreshError, showRefreshError] = useState("");
  const pull = useSharedValue(0);
  const posterScroll = useSharedValue(0);
  const followPull = useAnimatedScrollHandler((e) => {
    if (screen === "Poster") posterScroll.value = Math.max(0, e.contentOffset.y);
    if (e.contentOffset.y < 0 || pull.value !== 0)
      pull.value = Math.max(0, -e.contentOffset.y);
  });
  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, (pull.value - 14) / 36)),
  }));
  const releaseStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: pull.value >= 80 ? "180deg" : "0deg" }],
  }));
  useEffect(() => {
    pull.value = 0;
  }, [folder, screen, pull]);
  React.useLayoutEffect(() => { posterScroll.value = 0; }, [screen, posterScroll]);
  function readLedger(value: string) {
    const stored = { ...settings, ...JSON.parse(value) };
    return {
      plans,
      ...stored,
      entries: stored.entries.filter((e: Entry) => e.category !== "Inntekt"),
    };
  }
  const pendingWrite = useRef<Promise<void>>(Promise.resolve());
  const [identity, setIdentity] = useState<{ name: string; photo?: string }>();
  const profileGeneration = useRef(0);
  const [serverRows, setServerRows] = useState<Entry[] | null>(null);
  const [logos, setLogos] = useState(new Map<string, string>());
  const logoSession = React.useRef(0);
  const serverMode = serverRows !== null && db.user === people[0];
  const [labInfo, info] = useState<{
    cloudMail?: { state: string };
    folders: FinanceHome[];
    categories?:Option[]; accounts?:Option[];
    summary: string;
  }>({ folders: [], summary: "" });
  useEffect(() => {
    const sub = labEvents?.addListener(
      "labEvent",
      ({ event }: { event: string }) => {
        if (event === "expired") {
          clearSession();
          showRefreshError("Økten er utløpt. Logg inn igjen.");
        }
      },
    );
    return () => sub?.remove();
  }, []);

  const syncing = useRef(false);
  const canConnect = !!nativeFinance?.finance && db.user === people[0];
  const [rowLimit, limitRows] = useState(40);
  useEffect(
    () => limitRows(40),
    [screen, folder, account, category, groupsFilter, query],
  );
  function clearSession() {
    purchaseContext.current = undefined;
    nativeFinance?.widgetSnapshot?.("");
    setWidgetStamp("");
    logoSession.current++;
    setLogos(new Map());
    profileGeneration.current++;
    setIdentity(undefined);
    setServerRows(null);
    info({ folders: [], summary: "" });
    reply("");
    image(undefined);
    originals.current.clear();
    edit(undefined);
    send("");
    ask("");
    search("");
    select(all);
    setAccount("Alle kontoer");
    route(["Oversikt"]);
  }
  async function sync(
    action: "pull" | "start" | "login" | "logout",
    credentials: Record<string, string> = {},
  ) {
    if (syncing.current) return;
    syncing.current = true;
    setRefreshing(true);
    showRefreshError("");
    try {
      if (action === "logout") {
        const status = await requestFinance("logout", {});
        clearSession();
        if (status === "revocation")
          showRefreshError(
            "Logget ut lokalt. Trekk tilbake enheten i Lab når du har nett.",
          );
        else if (status !== "none")
          showRefreshError("Kunne ikke slette økten. Prøv igjen.");
        return;
      }
      if (
        action === "login" &&
        !credentials.origin &&
        (!credentials.username || !credentials.password)
      ) {
        showRefreshError("Fyll inn brukernavn og passord.");
        return;
      }
      const state = !canConnect
        ? "none"
        : await requestFinance(
            action === "login"
              ? credentials.origin
                ? "skjold"
                : "login"
              : "session",
            credentials,
          );
      if (state !== "connected") {
        if (state === "cancelled" || (action === "start" && state === "none"))
          return;
        if (state === "expired") clearSession();
        if (
          ["offline", "forbidden"].includes(state) &&
          (await requestFinance("sessionStatus", {})) === "stored"
        )
          setServerRows((old) => old ?? []);
        const messages: Record<string, string> = {
          forbidden: "Du mangler tilgang til Skjold Finans.",
          expired: "Logg inn igjen.",
          offline: "Fikk ikke kontakt med Skjold Finans. Prøv igjen.",
          invalid: "Ugyldig svar fra innloggingen.",
          unsupported: "Finans er ikke aktivert på serveren.",
        };
        if (messages[state]) {
          showRefreshError(messages[state]);
          return;
        }
        if (state === "none" && action === "pull") {
          if (serverMode) clearSession();
          await reloadLocal();
          return;
        }
        showRefreshError(
          state === "totp"
            ? "Oppgi engangskoden og passordet."
            : state === "wait"
              ? "For mange forsøk. Vent litt før du prøver igjen."
              : state === "none"
                ? "Logg inn for å hente kjøp."
                : "Kontroller innloggingen og prøv igjen.",
        );
        return;
      }
      if (!serverMode) {
        setServerRows([]);
        select(all);
        setAccount("Alle kontoer");
      }
      const generation = ++profileGeneration.current;
      void requestFinance("profile", {})
        .then((value) => {
          if (
            profileGeneration.current !== generation ||
            !value.startsWith("{")
          )
            return;
          setIdentity(JSON.parse(value));
        })
        .catch(() => {});
      const [boot, overview, folders] = await Promise.all([
        ...(["bootstrap", "overview", "folders"] as const).map(
          async (action) => {
            const value = await readFinance(requestFinance, action, {});
            if (value === "forbidden") throw Error("forbidden");
            if (value === "expired" || value === "none")
              throw new SessionExpired();
            return JSON.parse(value);
          },
        ),
      ]);
      const rows = await purchases(requestFinance, folders);
      if(generation !== profileGeneration.current) return;
      const list:FinanceHome[] = Array.isArray(folders) ? folders : [];
      for(const f of list){
        if(!f.background?.startsWith("upload:")) continue;
        f.photo=labInfo.folders.find(h=>h.id===f.id && h.background===f.background)?.photo;
        if(!f.photo) void requestFinance("homePhoto",{folderId:String(f.id)}).then(photo=>{
          if(generation===profileGeneration.current && photo.startsWith("data:image/"))
            info(old=>({...old,folders:old.folders.map(h=>h.id===f.id && h.background===f.background?{...h,photo}:h)}));
        }).catch(()=>{});
      }
      info({
        categories:boot.categories?.filter((c:{kind:string})=>c.kind==="expense"),
        accounts:boot.accounts,
        cloudMail: boot.cloudMail,
        folders:list,
        summary: [
          overview.spentLabel,
          boot.reviewCount != null ? boot.reviewCount + " til gjennomgang" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      });
      setWidgetStamp("Oppdatert "+new Date().toLocaleString("nb-NO",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}));
      setServerRows(rows);
      if (action === "login") {
        update((current) => ({ ...current, welcomed: true }));
        closeProfile();
        route(["Oversikt"]);
      }
    } catch (error) {
      if (error instanceof Error && error.message === "forbidden")
        showRefreshError("Du mangler tilgang til Skjold Finans.");
      else if (error instanceof SessionExpired) {
        clearSession();
        showRefreshError("Økten er utløpt. Logg inn fra profilen.");
      } else
        showRefreshError(
          "Kunne ikke fullføre kontakten med Skjold Finans. Prøv igjen.",
        );
    } finally {
      syncing.current = false;
      setRefreshing(false);
    }
  }
  useEffect(() => {
    if (loaded && canConnect) void sync("start");
  }, [loaded, canConnect]);
  async function reloadLocal() {
    await pendingWrite.current;
    const value = await AsyncStorage.getItem(key);
    if (!value) throw Error();
    const stored = readLedger(value);
    update((current) =>
      current === db && stored.user === current.user ? stored : current,
    );
  }
  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((value) => {
        if (value) {
          const stored = readLedger(value);
          select(initialHome(stored, stored.user));
          update(stored);
        }
        load(true);
      })
      .catch(() => {
        warn("Lagring er utilgjengelig. Endringer er midlertidige.");
        load(true);
      });
  }, []);
  useEffect(() => {
    if (loaded && !warning) {
      pendingWrite.current = AsyncStorage.setItem(key, JSON.stringify(db));
      pendingWrite.current.catch(() =>
        warn("Endringer kunne ikke lagres lokalt."),
      );
    }
  }, [db, loaded, warning]);
  const [editingPlan, setEditingPlan] = useState(false);
  const plusRef = useRef<View>(null);
  const plusOrigin = useRef<[number, number, number]>([
    width - 46,
    height - 60,
    0,
  ]);
  function openAddPlan() {
    if (Platform.OS === "ios" && plusRef.current) {
      plusRef.current.measureInWindow((x, y, w, h) => {
        if (w && h) plusOrigin.current = [x + w / 2, y + h / 2, 0];
        addPlan(true);
      });
    } else {
      addPlan(true);
      if (Platform.OS !== "ios")
        scroll.current?.scrollTo({ y: 0, animated: false });
    }
  }
  const [planPage, resetPage] = useState(0);
  const [houses, setHouses] = useState(!!previewMode),
    [adding, addPlan] = useState(false);
  function back() {
    if (houses) {
      closeChooser();
      return;
    }
    if (adding) {
      addPlan(false);
      return;
    }
    route((p) => p.slice(0, -1));
  }
  useEffect(() => {
    if (!root || houses || adding || editingPlan) {
      const handler = BackHandler.addEventListener("hardwareBackPress", () => {
        if (editingPlan) {
          resetPage((v) => v + 1);
          setEditingPlan(false);
          addPlan(false);
        } else back();
        return true;
      });
      return () => handler.remove();
    }
  }, [root, adding, houses, editingPlan]);
  const [scanning, showScan] = useState(false);
  const [processingBatch, setProcessingBatch] = useState(false);

  function go(next: string) {
    closeProfile();
    setEditingPlan(false);
    setHouses(false);
    addPlan(false);
    if (next === "Skann") {
      Keyboard.dismiss();
      showScan(true);
      return;
    }
    if (screen === "Glimt" && next !== "Glimt" && tabs.includes(next) && (serverMode || connected))
      mode(false);
    showScan(false);
    if (next === "Poster") {
      filter("Alle");
      setGroupsFilter([]);
      search("");
    }
    route((p) => (tabs.includes(next) ? [next] : [...p, next]));
  }
  function choose(n: string) {
    select(n);
    send("");
    ask("");
    if (n !== all) setAccount("Alle kontoer");
    go("Oversikt");
  }
  const { user } = db;
  const desktop = webVersion && width >= 575;
  const systemTheme = useColorScheme();
  const appearance = db.themes?.[user] ?? webVersion;
  const light =
    appearance === "system"
      ? systemTheme
        ? systemTheme === "light"
        : webVersion
      : appearance;
  const theme = palette(light);
  const { s, ink, gray, pale, blue, green, coral, bg, card } = theme;
  const panel = { backgroundColor: card, borderRadius: 28, padding: 15 };
  const heroText = home || folder !== all ? white : ink;
  const [hour, setHour] = useState(new Date().getHours());
  useEffect(() => {
    const t = setInterval(() => setHour(new Date().getHours()), 60000);
    return () => clearInterval(t);
  }, []);
  const greeting =
    hour < 5
      ? "God natt"
      : hour < 10
        ? "God morgen"
        : hour < 12
          ? "God formiddag"
          : hour < 17
            ? "God ettermiddag"
            : "God kveld";
  const fold = useFold(width, height);
  const { rail, split, hinge } = fold;
  const paired = split && (home || screen === "Poster");
  const lightTop =
    light && (paired ||
    !(
      (home && !desktop) ||
      houses ||
      (screen === "Abonnementer" && !adding && !editingPlan) ||
      screen === "Velkommen" ||
      !db.welcomed
    ));
  useEffect(() => {
    if (Platform.OS === "web" && window.parent !== window)
      window.parent.postMessage({ light, lightTop }, location.origin);
  }, [light, lightTop]);
  const accessibleNames = Array.from(
    new Set([
      ...db.names.filter((n) => members(db, n).includes(user)),
      ...(serverMode ? labInfo.folders.map((f) => f.name) : []),
      ...(serverMode ? serverRows : []).map((e) => e.folder),
    ]),
  );
  const hiddenNames = (db.hiddenHomes?.[user] ?? []).filter(n => accessibleNames.includes(n));
  const names = accessibleNames.filter(n => !hiddenNames.includes(n));
  function photoFor(name:string){
    const homes=serverMode?labInfo.folders.filter(f=>f.name===name):[];
    return homes.length ? (homes.length===1 ? homes[0].photo : undefined) : db.homePhotos?.[name];
  }
  async function writeFinance(action:string,fields:Record<string,string>){
    if(syncing.current) throw Error("Vent til oppdateringen er ferdig.");
    syncing.current=true;
    const generation=profileGeneration.current;
    try{
      const result=await requestFinance(action,fields);
      if(["forbidden","expired","none"].includes(result)||generation!==profileGeneration.current)
        throw Error("Kontroller tilgangen din. Logg ut og inn igjen for å få nye rettigheter.");
      if(!result.startsWith("{")) throw Error("Kunne ikke bekrefte endringen. Oppdater og prøv igjen.");
      const value=JSON.parse(result);
      if(value.ok!==true && !(action==="editTransaction" && String(value.id)===fields.id)) throw Error("Endringen ble avvist.");
      return value;
    } finally {syncing.current=false;}
  }
  async function choosePhoto(name:string,home:FinanceHome|null){
    const generation=profileGeneration.current;
    try{
      const pick=await Picker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,aspect:[4,3],quality:0.65,base64:true,exif:false});
      if(pick.canceled || generation!==profileGeneration.current) return;
      const image=pick.assets[0].base64;
      if(!image || image.length>16*1024*1024) throw Error("Velg et bilde på opptil 12 MB.");
      const photo="data:image/jpeg;base64,"+image;
      if(!home) {
        update(old=>({...old,homePhotos:{...old.homePhotos,[name]:photo}}));
        return;
      }
      const result=await writeFinance("setHomePhoto",{folderId:String(home.id),image});
      info(old=>({...old,folders:old.folders.map(h=>h.id===home.id?{...h,background:result.background,photo}:h)}));
    } catch(error){ Alert.alert("Kunne ikke lagre bildet",String(error)); }
  }
  function removalControls(name: string) {
    if (name === all || name === "Uten eiendom") return null;
    const remote = serverMode ? labInfo.folders.filter((f) => f.name === name) : [];
    const homes: (FinanceHome | null)[] = remote.length
      ? remote
      : db.names.includes(name) && members(db, name).includes(user)
        ? [null]
        : [];
    return homes.map((home) => {
      const owner = home ? home.role === "owner" : members(db, name)[0] === user;
      const label = owner ? "Slett bolig" : "Forlat bolig";
      const source = home
        ? remote.length > 1
          ? `Skjold Finans · #${home.id}`
          : "Skjold Finans"
        : "På denne enheten";
      const title = `${owner ? "Slette" : "Forlate"} «${name}»?`;
      const message =
        source +
        "\n" +
        (owner
          ? home
            ? "Boligen, utgiftspostene og prosjektene slettes permanent for alle medlemmer. Dette kan ikke angres."
            : "Eiendommen fjernes for alle lokale brukere. Postene beholdes hos deg uten eiendom. Dette kan ikke angres."
          : "Andre beholder tilgangen. Du må inviteres på nytt for å få tilgang igjen.");
      function confirmRemoval() {
        if (syncing.current) return;
        if (Platform.OS === "web") {
          if (window.confirm(title + "\n" + message)) void performRemoval(name, home);
        } else {
          Alert.alert(title, message, [
            { text: "Avbryt", style: "cancel" },
            {
              text: label,
              style: "destructive",
              onPress: () => void performRemoval(name, home),
            },
          ]);
        }
      }
      return (
        <View key={home?.id ?? "local"}>
          {owner && <Button label={"Velg boligbilde for "+name} on={()=>Alert.alert("Velg bilde for "+name, "Bildet vises for alle som deler boligen.",[{text:"Avbryt",style:"cancel"},{text:"Velg bilde",onPress:()=>void choosePhoto(name,home)}])}>
            <T bold size={15}>{(home?.photo || photoFor(name))?"Bytt boligbilde":"Velg boligbilde"}{home && remote.length>1?" · #"+home.id:""}</T>
          </Button>}
        <Button
          label={label + " " + name}
          on={confirmRemoval}
        >
          <View style={{ paddingVertical: 10 }}>
            <T bold color={coral} size={14}>
              {label}
              {remote.length > 1 || (serverMode && !home) ? " · " + source : ""}
            </T>
          </View>
        </Button>
        </View>
      );
    });
  }
  async function performRemoval(name: string, home: FinanceHome | null) {
    if (syncing.current) return;
    if (home) {
      syncing.current = true;
      setRefreshing(true);
      try {
        await removeFinanceHome(requestFinance, home);
        info((current) => ({
          ...current,
          folders: current.folders.filter((f) => f.id !== home.id),
        }));
        setServerRows(
          (rows) =>
            rows?.map((e) =>
              e.folderId === home.id
                ? { ...e, folder: "Uten eiendom", folderId: undefined }
                : e,
            ) ?? null,
        );
        setHomeVisibility(name, true);
      } catch (error) {
        Alert.alert(
          "Kunne ikke fjerne boligen",
          error instanceof SessionExpired ||
            (error instanceof Error && error.message === "forbidden")
            ? "Logg inn på nytt og kontroller at du fortsatt har tilgang til boligen."
            : "Oppdater oversikten og kontroller at du fortsatt har tilgang.",
        );
        return;
      } finally {
        syncing.current = false;
        setRefreshing(false);
      }
    } else {
      update((current) => removeLocalHome(current, name));
    }
    if (folder === name) {
      select(all);
      setAccount("Alle kontoer");
      send("");
      ask("");
    }
    if (home) await sync("pull");
  }
  function setHomeVisibility(n: string, visible: boolean) {
    if (!visible && folder === n) {
      select(all);
      setAccount("Alle kontoer");
      send("");
      ask("");
    }
    update((current) => {
      const previous = current.hiddenHomes?.[user] ?? [];
      return {
        ...current,
        hiddenHomes: {
          ...current.hiddenHomes,
          [user]: visible
            ? previous.filter((h) => h !== n)
            : [...new Set([...previous, n])],
        },
        defaults:
          !visible && current.defaults[user] === n
            ? { ...current.defaults, [user]: all }
            : current.defaults,
      };
    });
  }
  const localRow = (e: Entry) =>
    (e.unassignedUser ? e.unassignedUser === user : accessibleNames.includes(e.folder)) &&
    (!serverMode || !demoIds.has(e.id));
  const entries = [
    ...(serverMode ? serverRows : []),
    ...db.entries.filter(localRow),
  ];
  const queue = db.queue.filter(localRow);
  const available = people.filter((person) =>
    person === people[0] || db.names.some((n) => members(db, n).includes(person)),
  );
  function switchUser(person: string) {
    if (syncing.current) return;
    clearSession();
    const { plans, trades, planNote, read } = db;
    update({
      ...db,
      personal: { ...db.personal, [user]: { plans, trades, planNote, read } },
      user: person,
      ...(db.personal[person] ?? {
        plans: [],
        trades: [],
        planNote: "",
        read: false,
      }),
    });
    expandProfile(false);
    edit(undefined);
    image(undefined);
    originals.current.clear();
    setAccount("Alle kontoer");
    choose(initialHome(db, person));
  }
  const displayName = serverMode ? identity?.name || "Skjold" : user;
  const avatar = (size = 44) =>
    user === people[0] ? (
      <Portrait
        size={size}
        name={displayName}
        photo={serverMode ? identity?.photo : undefined}
      />
    ) : (
      <View
        style={[
          s.center,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: "#315aa6",
          },
        ]}
      >
        <T bold color={white} size={size / 2}>
          {user[0]}
        </T>
      </View>
    );
  const photoIndex =
    folder === all
      ? -1
      : folders.includes(folder)
        ? folders.indexOf(folder)
        : 3;
  function createHouse() {
    rename("");
    setShare([]);
    setAsDefault(false);
    go("Ny eiendom");
  }

  const scope = (e: Entry) =>
    (folder === all || e.folder === folder) &&
    (account === "Alle kontoer" || account === e.account);
  const list = entries
      .filter(scope)
      .sort((a, b) => (a.date === b.date ? 0 : a.date > b.date ? -1 : 1)),
    checks = queue.filter(scope);
  const target = folder === all ? (names[0] ?? "Uten eiendom") : folder;
  // Uten synlige boliger skal nye bilag fortsatt være private.
  function scopeEntry(e: Entry): Entry {
    return { ...e, unassignedUser: e.folder === "Uten eiendom" ? user : undefined };
  }
  const current = day().slice(0, 7);
  const monthEntries = list.filter((e) => e.date.startsWith(current)),
    monthly = stats(monthEntries);
  const originals = useRef(new Map<string, Entry>());

  function scan() {
    go("Skann");
  }
  useEffect(() => {
    if (
      !["Detaljer", "Kontroller kvittering"].includes(screen) ||
      !draft?.imageId
    )
      return;
    let active = true;
    getImage(draft.imageId)
      .then((v) => {
        if (active) image(v);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [screen, draft?.imageId]);
  function open(e: Entry) {
    edit(e);
    image(undefined);
    link("Ny transaksjon");
    go(queue.some((x) => x.id === e.id) ? "Kontroller kvittering" : "Detaljer");
  }
  function review(source: string, uri?: string) {
    if (uri) {
      if (screen === "Detaljer" && draft) {
        image(uri);
        go("Rediger transaksjon");
      } else manual(uri);
      return;
    }
    if (screen === "Detaljer" && draft) {
      const attached = { ...draft, receipt: true, source };

      originals.current.set(draft.id, attached);
      edit(attached);
      update({
        ...db,
        entries: db.entries.map((e) => (e.id === draft.id ? attached : e)),
      });
      showScan(false);
      return;
    }
    const e = {
      ...sample(target),
      source,
      account: account === "Alle kontoer" ? accounts[0] : account,
    };
    update({ ...db, queue: [scopeEntry(e), ...db.queue] });
    edit(e);
    image(undefined);
    link("Ny transaksjon");
    go("Kontroller kvittering");
  }
  const candidates =
    screen !== "Kontroller kvittering"
      ? []
      : list.filter((e) => !e.receipt && !e.id.startsWith("server:"));
  const options = [
    "Ny transaksjon",
    ...candidates.map(
      (e) => e.merchant + " · " + local(e.date) + " · " + money(total(e)),
    ),
  ];
  async function saveTransaction(row:Entry,patch:Record<string,unknown>){
    if(!Object.keys(patch).length){back();return;}
    const saved=await writeFinance("editTransaction",{id:row.id.slice(7),patch:JSON.stringify(patch)});
    const next=purchase(saved);
    if(!next) throw Error("Oppdater transaksjonslisten.");
    next.folderId=saved.folderId??undefined;
    next.folder=labInfo.folders.find(h=>h.id===next.folderId)?.name??"Uten eiendom";
    setServerRows(old=>old?.map(e=>e.id===next.id?next:e)??null);
    if(path.at(-2)==="Detaljer") edit(next);
    back();
    void sync("pull");
  }
  function confirmDelete(row:Entry,receiptOnly:boolean){
    const remote=row.id.startsWith("server:");
    const title=receiptOnly?"Slette kvitteringen?":"Slette transaksjonen?";
    const text=row.merchant+" · "+row.date+"\n"+(receiptOnly?"Transaksjonen beholdes. Kvitteringen slettes permanent.":row.receipt?"Kvitteringen beholdes til ny gjennomgang. Transaksjonen slettes permanent.":"Transaksjonen slettes permanent.");
    async function remove(){
      try{
        const keep:Entry={...row,receipt:false,receiptId:undefined,imageId:undefined,pageIds:undefined,receiptTotal:undefined,receiptLines:undefined,hasItemLines:false,items:[{name:row.merchant,price:total(row)}]};
        const change=(entries:Entry[])=>receiptOnly?entries.map(e=>e.id===row.id?keep:e):entries.filter(e=>e.id!==row.id);
        if(remote){
          if(receiptOnly && !row.receiptId) return;
          if(receiptOnly) await writeFinance("deleteReceipt",{receiptId:row.receiptId!});
          else await writeFinance("deleteTransaction",{id:row.id.slice(7)});
          setServerRows(old=>old?change(old):null);
        }else{
          update(old=>({...old,entries:change(old.entries),queue:!receiptOnly&&row.receipt?[row,...old.queue.filter(e=>e.id!==row.id)]:old.queue}));
          if(receiptOnly) for(const id of [row.imageId,...(row.pageIds??[])]) if(id) void deleteImage(id).catch(()=>{});
        }
        originals.current.delete(row.id);
        image(undefined);
        if(receiptOnly) edit(keep);
        else {edit(undefined);back();}
        if(remote) void sync("pull");
      }catch(error){Alert.alert("Kunne ikke slette",String(error));}
    }
    if(Platform.OS==="web"){if(window.confirm(title+"\n"+text)) void remove();}
    else Alert.alert(title,text,[{text:"Avbryt",style:"cancel"},{text:"Slett",style:"destructive",onPress:()=>void remove()}]);
  }
  function commit(e?: Entry) {
    const existing =
      screen === "Kontroller kvittering"
        ? candidates[options.indexOf(match) - 1]
        : undefined;
    const row = e
      ? {
          ...e,
          id: existing?.id || e.id,
          receipt: screen === "Kontroller kvittering" || e.receipt,
        }
      : undefined;
    if (row && screen === "Kontroller kvittering" && draft) {
      originals.current.set(row.id, draft);
    }
    if (draft?.imageId && draft.imageId !== row?.imageId)
      for (const id of [draft.imageId, ...(draft.pageIds ?? [])])
        deleteImage(id).catch(() => {});
    const other = db.entries.filter(
      (x) => x.id !== draft?.id && x.id !== existing?.id,
    );
    update({
      ...db,
      entries: row ? [scopeEntry(row), ...other] : other,
      queue: db.queue.filter((x) => x.id !== draft?.id),
    });
    image(undefined);
    send("");
    if (row && folder !== all) select(names.includes(row.folder) ? row.folder : all);
    if (row && account !== "Alle kontoer") setAccount(row.account);
    if (row && path[path.length - 2] === "Detaljer") {
      edit(row);
      back();
    } else if (path[path.length - 2] === "Kvitteringer") back();
    else go("Oversikt");
    if (Platform.OS !== "web")
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
  }
  const tabletop = hinge && !hinge.vertical ? hinge.end + 6 : 0;
  const support = !paired && (split && (screen === "Detaljer" || screen === "Abonnementer") || hinge?.vertical && fold.seam >= 300);
  const railTop = tabletop || (Platform.OS === "web" ? 36 : top);
  const wide = desktop || (android ? rail : width >= 700),
    side = desktop
      ? width >= 980
        ? 222
        : 76
      : rail ? 0 : wide
        ? Math.min(320, Math.round(width * 0.34))
        : 0;
  const [glow, changeGlow] = useState<keyof typeof glows>(
    initialGlow ?? "blue",
  );
  const topPad = paired ? 16 : desktop
      ? 20
      : Platform.OS === "web"
        ? android || wide
          ? 40
          : 56
        : Math.max(top + 4, 20),
    hero = topPad + Math.min(410, Math.max(359, width * 0.96 - 30));
  const chooserHeight = Math.max(hero, Math.min(height * 0.59, topPad + 490));
  const reduced = useReducedMotion();
  const reveal = useSharedValue(previewMode ? 1 : 0);
  const closing = useRef(false);
  useEffect(() => {
    closing.current = false;
    reveal.value =
      houses && !reduced
        ? withTiming(1, {
            duration: 410,
            easing: Easing.bezier(0.22, 0.7, 0.23, 1),
          })
        : houses
          ? 1
          : 0;
  }, [houses, reduced, reveal]);
  function closeChooser(after?: () => void) {
    if (closing.current) return;
    closing.current = true;
    function finish() {
      setHouses(false);
      after?.();
    }
    if (reduced) return finish();
    reveal.value = withTiming(
      0,
      { duration: 320, easing: Easing.bezier(0.32, 0, 0.2, 1) },
      (done) => {
        if (done) runOnJS(finish)();
      },
    );
  }
  const [showFolders,setShowFolders]=useState(false);
  function receiptFolders(view?:import("./topicIndex").TopicView){
    return <ReceiptTopics view={view} key={JSON.stringify([user,serverMode,view&&folder,view&&account,view&&widgetStamp])}
                        request={serverMode ? requestFinance : undefined}
                        localRows={[...queue,...db.entries.filter(e=>localRow(e)&&e.receipt)]}
                        state={db.receiptTopics?.[user] ?? {names:[],choices:{}}}
                        save={next=>update(current=>({...current,receiptTopics:{...current.receiptTopics,[user]:next}}))}
                        open={(id) => {
                        const row = id.startsWith("device:")
                          ? [...queue,...entries].find(e=>e.id===id.slice(7))
                          : serverRows?.find(e => e.receiptId === id);
                        if (row) open(row);
                        else Alert.alert("Kvittering", "Dette bilaget har ingen synkronisert transaksjon ennå. Du kan endre mappen her og åpne originalen på nett.");
                      }}/>;
  }
  const posterTop=showFolders?bg:weekTop(light);
  const weekPage = !desktop && screen === "Poster";
  const choosingOnPoster = weekPage && houses;
  const small = width < 365;
  const homeHeight = topPad + 337;
  const [homeMeasured, measureHome] = useState(0);
  const [posterMeasured, measurePoster] = useState(0);
  const baseHeight = weekPage ? posterMeasured : homeMeasured;
  const expandedHeight = Math.max(chooserHeight, baseHeight);
  const extra = baseHeight ? expandedHeight - baseHeight : 0;
  const spacerStyle = useAnimatedStyle(() => ({ height: extra * reveal.value }));
  const revealStyle = useAnimatedStyle(() => ({ opacity: reveal.value }));
  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (reveal.value - 1) * 64 }],
  }));
  const summaryStyle = useAnimatedStyle(() => ({
    opacity: 1 - reveal.value,
    transform: [{ translateY: -24 * reveal.value }],
  }));

  const picker = (
    <PropertyMenu photoFor={photoFor}
      current={folder}
      names={names}
      glass={home}
      show={() => {
        scroll.current?.scrollTo({ y: 0, animated: false });
        setHouses(true);
      }}
    />
  );
  const profile = (
    <Button label="Profil" on={() => setProfile(true)}>
      {avatar()}
    </Button>
  );
  const Chooser = previewMode ? HousePreview : Houses;
  const chooser = (
    <Motion.View style={[{ position: "absolute", inset: 0 }, slideStyle]}>
      <Chooser photoFor={photoFor}
        photo={(index: number) => <HouseImage index={index} />}
        names={names}
        current={folder}
        top={topPad}
        heroHeight={home || weekPage ? expandedHeight : chooserHeight}
        close={() => closeChooser()}
        manage={() => closeChooser(() => go("Mapper"))}
        create={() => closeChooser(createHouse)}
        select={(n) =>
          closeChooser(() => {
            select(n);
            setAccount("Alle kontoer");
            ask("");
            send("");
          })
        }
      />
    </Motion.View>
  );
  // Keep the summary mounted at its intrinsic height. The spacer is the only
  // layout delta, so closing never swaps heights or resets a feed transform.
  function propertyHeader(summary: React.ReactNode) {
    return (
      <View style={{ backgroundColor: weekPage ? posterTop : "#112038" }}>
        <Motion.View
          pointerEvents={houses ? "none" : "auto"}
          accessibilityElementsHidden={houses}
          importantForAccessibility={houses ? "no-hide-descendants" : "auto"}
          onLayout={e => (weekPage ? measurePoster : measureHome)(e.nativeEvent.layout.height)}
          style={summaryStyle}
        >
          {weekPage && (
            <Motion.View
              style={[
                s.between,
                s.pad,
                {
                  paddingTop: topPad,
                  transitionProperty: "backgroundColor",
                  transitionDuration: reduced ? 0 : 360,
                  paddingBottom: 16,
                  backgroundColor: posterTop,
                },
              ]}
            >
              <HeaderBackdrop pull={pull}>
                <Motion.View style={{ flex: 1, backgroundColor: posterTop, transitionProperty:"backgroundColor", transitionDuration:reduced ? 0 : 360 }} />
              </HeaderBackdrop>
              <PropertyMenu photoFor={photoFor}
                current={folder}
                names={names}
                glass={!light}
                show={() => {
                  Keyboard.dismiss();
                  scroll.current?.scrollTo({ y: 0, animated: false });
                  setHouses(true);
                }}
              />
              {profile}
            </Motion.View>
          )}
          {summary}
        </Motion.View>
        <Motion.View pointerEvents="none" style={spacerStyle} />
        {houses && (
          <Motion.View style={[{ position: "absolute", top: 0, left: 0, right: 0, height: expandedHeight }, revealStyle]}>
            <PhotoEdge pointerEvents="none" style={StyleSheet.absoluteFill} />
            <Landscape uri={photoFor(folder)} index={photoIndex} glow={glows[glow]} />
            {chooser}
          </Motion.View>
        )}
      </View>
    );
  }
  function matchingTransactions({
    status: category,
    groups,
    text: query,
  }: FilterSelection) {
    return (category === "Til gjennomgang" ? checks : list).filter(
      (e) =>
        (!groups.length || groups.includes(e.category)) &&
        (["Alle", "Til gjennomgang"].includes(category) ||
          category === e.category ||
          (category === "Med bilag" && e.receipt) ||
          (category === "Uten bilag" && !e.receipt)) &&
        (!query.trim() ||
          [
            e.merchant,
            identify(e.merchant)?.navn,
            e.folder,
            e.location,
            e.category,
            e.project,
            local(e.date),
            ...e.items.map((i) => i.name),
          ]
            .join(" ")
            .toLowerCase()
            .includes(query.toLowerCase().trim())),
    );
  }
  const results =
    screen !== "Poster" && !desktop
      ? []
      : matchingTransactions({
          status: category,
          groups: groupsFilter,
          text: query,
        });
  const groups = new Map<string, Entry[]>();
  for (const entry of results) {
    const m = entry.date;
    if (!groups.has(m)) groups.set(m, []);
    groups.get(m)!.push(entry);
  }
  const periodList = list.filter(
    (e) =>
      period === "Hele perioden" ||
      (period === "7 dager" ? e.date >= day(6) : e.date.startsWith(current)),
  );
  const report = stats(periodList);
  const [toolsOpen, tools] = useState(false),
    [questions, suggest] = useState(false),
    [attempt, retryAsk] = useState(0);
  const [deep, mode] = useState(false),
    [remote, reply] = useState("");
  const localResponse =
    screen === "Glimt" && sent
      ? lookup(sent, list, checks, deep)
      : { visit: undefined, hits: [], value: 0, explanation: "", title: "" };
  const response = serverMode && localResponse.visit?.hasItemLines === false &&
    folder === all && account === "Alle kontoer"
      ? { ...localResponse, visit: undefined } : localResponse;
  useEffect(() => {
    if (serverMode && response.visit) purchaseContext.current = reference(response.visit);
  }, [serverMode, response.visit, sent]);
  useEffect(() => {
    reply("");
    if (serverMode || !deep || !sent || !connected || screen !== "Glimt")
      return;
    const request = new AbortController();
    const timeout = setTimeout(() => {
      request.abort();
      reply("Søket tok for lang tid. Prøv på nytt.");
    }, 30000);
    askServer(sent, folder, account, request.signal)
      .then((v) => {
        if (!request.signal.aborted) reply(v);
      })
      .catch(() => {
        if (!request.signal.aborted)
          reply("Kunne ikke hente svar. Sjekk tilkoblingen og valgt eiendom.");
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      request.abort();
    };
  }, [deep, sent, screen, folder, account, serverMode, attempt]);
  // Opening a result keeps Glimt as the root of its navigation stack.
  const backgroundAt = useRef<number | null>(null);
  const focusNextSearch = useRef(false);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") backgroundAt.current = Date.now();
      if (state === "active" && backgroundAt.current !== null) {
        if (Date.now() - backgroundAt.current >= 30 * 60 * 1000)
          focusNextSearch.current = true;
        backgroundAt.current = null;
      }
    });
    return () => subscription.remove();
  }, []);
  const searchInput = useRef<TextInput>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const weekBg = showFolders?bg:weekSheet(light);
  const searchPage = screen === "Glimt" && !houses;
  useEffect(() => {
    if (!searchPage) {
      setKeyboardVisible(false);
      return;
    }
    if (Platform.OS === "web") return;
    const up = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setKeyboardVisible(true),
    );
    const down = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardVisible(false),
    );
    return () => {
      up.remove();
      down.remove();
      setKeyboardVisible(false);
    };
  }, [searchPage]);
  useEffect(() => {
    if (searchPage && focusNextSearch.current) {
      focusNextSearch.current = false;
      searchInput.current?.focus();
    }
  }, [searchPage]);
  function changeSearch(v: string) {
    mode(false);
    ask(v);
    send(v.trim());
    reply("");
    suggest(false);
  }
  function submitGlimt(v: string) {
    Keyboard.dismiss();
    searchInput.current?.blur();
    setKeyboardVisible(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (!v.trim()) {
      suggest(!questions);
      return;
    }
    ask(v);
    send(v.trim());
    mode(true);
    retryAsk((n) => n + 1);
  }
  function resetSearch(toAI = false) {
    tools(false);
    suggest(toAI);
    if (preview) setKeyboardVisible(false);
    mode(false);
    ask("");
    send("");
    reply("");
    if (searchPage) requestAnimationFrame(() => searchInput.current?.focus());
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  const invalid =
    !name.trim() ||
    [all, "Uten eiendom", ...accessibleNames, ...db.names].some(
      (n) => n.toLowerCase() === name.trim().toLowerCase(),
    );
  const nav = (
    title: string,
    page: string,
    Icon: typeof House,
    sub?: string,
  ) => (
    <Button key={title} on={() => go(page)}>
      <View style={[s.row, s.line, { paddingVertical: 16 }]}>
        <Icon size={23} color={profileOpen ? ink : coral} />
        <View style={s.grow}>
          <T bold>{title}</T>
          {sub && (
            <T size={13} color={gray}>
              {sub}
            </T>
          )}
        </View>
        <ChevronRight color={gray} size={18} />
      </View>
    </Button>
  );
  const chips = (values: string[], v: string, fn: (x: string) => void) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <Options values={values} current={v} set={fn} />
    </ScrollView>
  );
  function webGo(n: string) {
    if (n === "Profil") return setProfile(true);
    if (n === "Glimt" || n === "Søk") {
      if (path[0] !== "Glimt") focusNextSearch.current = true;
      if (path[0] !== "Glimt" || deep !== (n === "Glimt"))
        resetSearch(n === "Glimt");
      go("Glimt");
      return;
    }
    if (n === "Abonnementer") resetPage((v) => v + 1);
    go(n);
  }
  const [widgetLink, setWidgetLink] = useState("");
  const [planTarget, setPlanTarget] = useState("");
  const [todayKey,setTodayKey]=useState(day());
  useEffect(()=>{
    const sub=Linking.addEventListener("url",({url})=>{if(widgetRoute(url)) setWidgetLink(url)});
    void Linking.getInitialURL().then(url=>{if(url && widgetRoute(url)) setWidgetLink(url)}).catch(()=>{});
    const wake=AppState.addEventListener("change",state=>{if(state==="active")setTodayKey(day())});
    return ()=>{sub.remove();wake.remove()};
  },[]);
  useEffect(()=>{
    if (!loaded || refreshing || !nativeFinance?.widgetSnapshot) return;
    if (!serverMode || warning || !widgetStamp && !refreshError) {
      nativeFinance.widgetSnapshot("");
      return;
    }
    const activePlans=db.plans.filter(p=>!p.paused && !plans.some(seed=>seed.id===p.id))
      .map(p=>({...p,brand:identify(p.name)?.id,date:nextRenewal(p)}));
    nativeFinance.widgetSnapshot(widgetData(Array.from({length:7},(_,i)=>day(6-i)),
      list.map((e,i)=>({id:e.id,brand:i<3?identify(e.merchant)?.id:undefined,name:e.merchant,date:e.date,price:total(e)})),activePlans,checks.length,
      !!(hidden||db.privateWidgets),!!refreshError,widgetStamp));
  },[loaded,refreshing,refreshError,warning,serverRows,db,folder,account,hidden,todayKey,widgetStamp]);
  useEffect(()=>{
    if (!loaded || !widgetLink || refreshing || syncing.current) return;
    const action=widgetRoute(widgetLink);
    setWidgetLink("");
    if(!action)return;
    if(!serverMode || action.target==="login"){setProfile(true);return;}
    switch(action.target){
      case "scan":scan();break;
      case "glimt":webGo("Glimt");break;
      case "review":go("Kvitteringer");break;
      case "week":range("7 dager");go("Innsikt");break;
      case "buy":{
        const item=list.find(e=>e.id===action.id);
        if(item)open(item);else go("Poster");
        break;
      }
      case "plans":case "plan":
        setPlanTarget(action.id);webGo("Abonnementer");break;
      default:go("Oversikt");
    }
  },[widgetLink,loaded,refreshing,serverMode]);
  const subscription = screen === "Abonnementer";
  const tabPage =
    root &&
    tabs.includes(screen) &&
    !desktop &&
    !houses &&
    !(subscription && (editingPlan || adding));
  const canRefresh = tabPage && loaded && !warning;
  function selectTab(t: string) {
    if (t === "Abonnementer") {
      resetPage((v) => v + 1);
      scroll.current?.scrollTo({ y: 0, animated: false });
    }
    if (t === "Glimt") {
      if (path[0] !== "Glimt") {
        resetSearch();
        focusNextSearch.current = true;
      }
      if (searchPage && focusNextSearch.current) {
        focusNextSearch.current = false;
        searchInput.current?.focus();
      }
    }
    go(t);
  }
  const showAction = !desktop && !(rail && home) &&
              !(searchPage && (wide || keyboardVisible)) &&
              !(
                subscription &&
                (adding || editingPlan) &&
                Platform.OS !== "ios"
              ) &&
              (root ||
                [
                  "Detaljer",
                  "Kvitteringer",
                  "Innsikt",
                  "Finn",
                  "Mapper",
                  "Abonnementer",
                ].includes(screen));
  if (!loaded) return null;
  if ((!desktop && !previewMode && !db.welcomed) || screen === "Velkommen")
    return (
      <Theme.Provider value={theme}>
        <Welcome
          login={
            canConnect ? (
              <FinanceLogin
                request={requestFinance}
                busy={refreshing}
                connected={serverMode}
                error={refreshError}
                run={(credentials) =>
                  sync(credentials ? "login" : "logout", credentials)
                }
              />
            ) : null
          }
          top={topPad}
          bottom={bottom}
          finish={() => {
            update({ ...db, welcomed: true });
            go("Oversikt");
          }}
        />
      </Theme.Provider>
    );
  return (
    <FinanceTheme logos={logos} theme={theme}>
      <View style={[s.grow, { backgroundColor: bg }]}>
        <StatusBar barStyle={lightTop ? "dark-content" : "light-content"} />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[
            s.grow,
            {
              width: "100%",
              maxWidth: wide ? 1400 : 700,
              alignSelf: "center",
              backgroundColor: bg,
            },
          ]}
        >
          {desktop ? (
            <WebNav
              side={side}
              screen={screen}
              go={webGo}
              count={checks.length}
            />
          ) : rail ? (
            <FoldRail
              active={screen}
              top={railTop}
              bottom={bottom + (showAction ? 88 : 0)}
              pick={(name) =>
                tabs.includes(name)
                  ? selectTab(name)
                  : name !== screen && go(name)
              }
            />
          ) : (
            wide && (
              <View
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  bottom: 0,
                  width: side,
                  backgroundColor: card,
                  paddingTop: topPad + 8,
                  paddingHorizontal: 18,
                }}
              >
                <View style={s.row}>
                  <FinanceIcon size={34} />
                  <T bold size={21}>
                    Skjold Finans
                  </T>
                </View>
                <ScrollView
                  contentContainerStyle={{
                    paddingTop: 28,
                    gap: 6,
                    paddingBottom: 25,
                  }}
                >
                  {tabs.map((t, i) => {
                    const Icon = [House, ReceiptText, Search, Repeat][i],
                      active = path[0] === t,
                      label = ["Oversikt", "Poster", "Søk", "Avtaler"][i];
                    return (
                      <Button
                        key={t}
                        label={label}
                        selected={active}
                        on={() => selectTab(t)}
                      >
                        <View
                          style={[
                            s.row,
                            {
                              height: 52,
                              paddingHorizontal: 16,
                              borderRadius: android ? 26 : 16,
                              backgroundColor: active
                                ? android
                                  ? white
                                  : "#ffffff22"
                                : "transparent",
                            },
                          ]}
                        >
                          <Icon
                            size={22}
                            color={active && android ? "#111114" : ink}
                          />
                          <T bold color={active && android ? "#111114" : ink}>
                            {label}
                          </T>
                        </View>
                      </Button>
                    );
                  })}
                  <View style={{ marginTop: 18 }}>
                    {nav(
                      "Kvitteringer",
                      "Kvitteringer",
                      FileCheck2,
                      checks.length + " til gjennomgang",
                    )}
                    {nav("Innsikt", "Innsikt", ChartNoAxesColumn)}
                    {nav("Finn", "Finn", ShoppingBag)}
                  </View>
                </ScrollView>
                <Button
                  label="Profil og innstillinger"
                  on={() => setProfile(true)}
                >
                  <View style={[s.row, { marginBottom: Math.max(bottom, 24) }]}>
                    {avatar(38)}
                    <T bold>{displayName}</T>
                    <View style={s.grow} />
                    <Settings size={19} color={gray} />
                  </View>
                </Button>
              </View>
            )
          )}
          {!!tabletop && hinge && (
            <ScrollView
              style={{
                position: "absolute",
                left: 12,
                right: 12,
                top: top + 6,
                bottom: height - hinge.start + 6,
              }}
            >
              <Upcoming
                plans={db.plans}
                open={() => selectTab("Abonnementer")}
              />
            </ScrollView>
          )}
          {support && (
            <ScrollView
              pointerEvents={
                adding || editingPlan || screen === "Ny transaksjon"
                  ? "none"
                  : "auto"
              }
              style={{
                position: "absolute",
                left: fold.seam + fold.gap - 8,
                right: rail ? 80 : 8,
                top: railTop + 8,
                bottom: bottom + 8,
              }}
              contentContainerStyle={{ gap: 16 }}
            >
              <View
                style={{ padding: 16, borderRadius: 26, backgroundColor: card }}
              >
                <T size={20} bold style={{ marginBottom: 12 }}>
                  {screen === "Detaljer" ? "Andre kjøp" : "Siste kjøp"}
                </T>
                <List
                  data={list
                    .filter((e) => screen !== "Detaljer" || e.id !== draft?.id)
                    .slice(0, 12)}
                  open={(e) => {
                    if (
                      screen !== "Detaljer" ||
                      queue.some((x) => x.id === e.id)
                    )
                      return open(e);
                    image(undefined);
                    edit(e);
                    scroll.current?.scrollTo({ y: 0, animated: false });
                  }}
                />
              </View>
            </ScrollView>
          )}
          <View
            style={{
              flex: 1,
              marginLeft: side,
              marginRight: rail ? 72 : 0,
              ...(support ? { width: fold.seam - 8 } : {}),
              marginTop: tabletop,
            }}
          >
            {desktop && (
              <WebBar
                screen={screen}
                go={webGo}
                profile={profile}
                add={() => {
                  if (subscription) {
                    resetPage((v) => v + 1);
                    addPlan(true);
                    scroll.current?.scrollTo({ y: 0, animated: false });
                  } else if (screen === "Kvitteringer") go("Skann");
                  else manual();
                }}
              />
            )}
            <SwipeStack
              key={JSON.stringify([user, path[0] === "Poster" ? null : folder, serverMode])}
              path={path}
              enabled={!android && !desktop && !wide}
              back={() =>
                route((p) => (p === path && p.length > 1 ? p.slice(0, -1) : p))
              }
            >
            <Motion.View
              key={weekPage || home ? screen : screen + folder}
              entering={Platform.OS === "web" ? undefined : entrance}
              style={{ flex: 1 }}
            >
              <Motion.ScrollView
                scrollEnabled={!choosingOnPoster}
                onScroll={tabPage ? followPull : undefined}
                onScrollEndDrag={
                  Platform.OS === "ios" && canRefresh
                    ? (e) => {
                        if (e.nativeEvent.contentOffset.y <= -80) {
                          Haptics.selectionAsync().catch(() => {});
                          void sync("pull");
                        }
                      }
                    : undefined
                }
                scrollEventThrottle={16}
                alwaysBounceVertical={tabPage || undefined}
                refreshControl={
                  canRefresh && Platform.OS === "android" ? (
                    <RefreshControl
                      refreshing={refreshing}
                      onRefresh={() => void sync("pull")}
                      tintColor={heroText}
                    />
                  ) : undefined
                }
                ref={root || android || desktop || wide ? scroll : undefined}
                style={{
                    backgroundColor: paired
                      ? bg
                      : weekPage
                    ? weekBg
                    : home && light
                      ? "#fff"
                      : bg,
                }}
                key={weekPage || home ? screen : screen + folder}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets={false}
                keyboardDismissMode="on-drag"
                contentContainerStyle={{
                    ...(paired
                      ? {
                          paddingHorizontal: 8,
                          paddingTop: Math.max(railTop, 12),
                          ...(home
                            ? {
                                flexDirection: "row" as const,
                                gap: fold.gap,
                                alignItems: "flex-start" as const,
                              }
                            : {}),
                        }
                      : {}),
                    paddingBottom: paired
                      ? bottom + 24
                      : desktop
                    ? 25
                    : searchPage
                      ? wide || keyboardVisible
                        ? 20
                        : Math.max(24, bottom) + 100
                      : home
                        ? 0
                        : bottom + 120,
                  ...(desktop && !home && screen !== "Poster"
                    ? {
                        width: "100%",
                        maxWidth: subscription ? 650 : 810,
                        alignSelf: "center" as const,
                      }
                    : {}),
                }}
              >
                {desktop && home ? (
                  <Dashboard
                    list={list}
                    open={open}
                    greeting={greeting + ", " + displayName}
                    go={webGo}
                    checks={checks.length}
                    plans={db.plans}
                    folder={folder}
                    choose={choose}
                    names={[all, ...names]}
                    account={account}
                  />
                ) : desktop && screen === "Poster" ? (
                  <WebLedger
                    list={results}
                    open={open}
                    query={query}
                    search={search}
                    category={category}
                    filter={filter}
                    account={account}
                    setAccount={setAccount}
                  />
                ) : home ? (
                    <View
                      style={split ? { width: fold.left, gap: 16 } : undefined}
                    >
                      <View
                        style={
                          split
                            ? { borderRadius: 26, overflow: "hidden" }
                            : undefined
                        }
                      >
                        {propertyHeader(
                    <View style={{ minHeight: homeHeight }}>
                      <PhotoEdge pointerEvents="none" style={StyleSheet.absoluteFill} />
                      <HeaderBackdrop pull={pull} clip>
                        <Landscape uri={photoFor(folder)} index={photoIndex} glow={glows[glow]} />
                      </HeaderBackdrop>
                      <View style={[s.between, s.pad, { marginTop: topPad }]}>
                        {picker}
                        {profile}
                      </View>
                      <OverviewAmount
                        amount={monthly.spent}
                        account={account}
                        hidden={hidden}
                        toggle={() => hide(!hidden)}
                        go={go}
                        filter={filter}
                        list={list}
                      />
                    </View>
                        )}
                      </View>
                      {split && (
                        <Upcoming
                          plans={db.plans}
                          open={() => selectTab("Abonnementer")}
                        />
                      )}
                    </View>
                ) : weekPage || screen === "Abonnementer" ? null : houses ? (
                  <Motion.View style={[{ height: chooserHeight }, revealStyle]}>
                    <Landscape uri={photoFor(folder)} index={photoIndex} glow={glows[glow]} />
                    {chooser}
                  </Motion.View>
                ) : (
                  <View style={[s.pad, { paddingTop: topPad }]}>
                    <View style={[s.row, { minHeight: 50 }]}>
                        {!root &&
                          (liquid ? (
                            <AppleButton
                              label="Tilbake"
                              symbol="chevron.left"
                              tone="property"
                              dark={!light}
                              on={back}
                            />
                          ) : (
                            <Round
                              label="Tilbake"
                              icon={ChevronLeft}
                              on={back}
                            />
                          ))}

                      <T bold size={root ? 32 : 24} style={s.grow}>
                        {screen === "Poster"
                          ? "Transaksjoner"
                          : screen === "Skann"
                            ? "Legg til kvittering"
                            : screen === "Glimt"
                              ? toolsOpen && serverMode
                                ? "Glimt"
                                : "Søk"
                              : screen}
                      </T>
                      {screen === "Glimt" && serverMode && (
                        <Button
                          on={() => {
                            Keyboard.dismiss();
                            tools(!toolsOpen);
                            mode(false);
                          }}
                        >
                          <View
                            style={[
                              s.row,
                              {
                                backgroundColor: pale,
                                borderRadius: 22,
                                paddingHorizontal: 13,
                                height: 44,
                              },
                            ]}
                          >
                            <GlimtMerke size={21} />
                            <T bold size={13}>
                              {toolsOpen ? "Til søk" : "Flere verktøy"}
                            </T>
                          </View>
                        </Button>
                      )}
                    </View>
                    {["Innsikt", "Kvitteringer"].includes(screen) && (
                      <View style={{ alignItems: "flex-start", marginTop: 10 }}>
                        {picker}
                      </View>
                    )}
                  </View>
                )}
                <Motion.View
                  style={[
                    s.pad,
                    {
                      backgroundColor: weekPage
                        ? "transparent"
                        : home && light
                          ? "#fff"
                          : bg,
                      marginTop: !desktop && (home || (houses && !weekPage)) ? -28 : 0,
                      borderTopLeftRadius: 28,
                      borderTopRightRadius: 28,
                      paddingTop: home ? 18 : 0,
                        ...(paired
                          ? {
                              marginTop: 0,
                              paddingHorizontal: 0,
                              backgroundColor: bg,
                              ...(home
                                ? {
                                    flex: 1,
                                    minWidth: 0,
                                    paddingHorizontal: 14,
                                    borderRadius: 26,
                                    backgroundColor: card,
                                  }
                                : {}),
                            }
                          : {}),
                    },
                  ]}
                >
                  {!weekPage && !!warning && <T>{warning}</T>}
                  {tabPage && !weekPage && !subscription && !!refreshError && (
                    <T>{refreshError}</T>
                  )}
                  {!desktop && home && (
                    <OverviewFeed
                      list={list}
                      checks={checks.length}
                      open={open}
                      scan={scan}
                      manual={() => manual()}
                      ask={() => selectTab("Glimt")}
                      go={go}
                      bottom={bottom}
                        compact={split}
                    />
                  )}
                  {!desktop && screen === "Poster" && (
                    <View style={{ gap: 14 }}>
                      <TransactionHeader
                        folders={showFolders}
                        scrollY={posterScroll}
                        headerHeight={posterMeasured}
                        setFolders={next => {
                          scroll.current?.scrollTo({y:0, animated:false});
                          posterScroll.value = 0;
                          setShowFolders(next);
                        }}
                        library={(period,pick)=>receiptFolders({
                          entries:[...list,...checks], period,pick,
                          restricted:folder!==all || account!=="Alle kontoer",
                          glimt:(v)=>{focusNextSearch.current=!v;tools(false);mode(!!v);ask(v);send(v);go("Glimt");}
                        })}
                          pane={split ? fold : undefined}
                        wrapSummary={propertyHeader}
                        groups={groupsFilter}
                        setGroups={setGroupsFilter}
                        count={(draft) => matchingTransactions(draft).length}
                        entries={list}
                        checks={checks.length}
                        query={query}
                        search={search}
                        category={category}
                        filter={filter}
                        glimt={() => {
                          focusNextSearch.current = !query.trim();
                          tools(false);
                          mode(!!query.trim());
                          ask(query);
                          send(query);
                          go("Glimt");
                        }}
                        >
                      {!!warning && <T>{warning}</T>}
                      {!!refreshError && (
                        <View accessibilityLiveRegion="polite" style={{backgroundColor: card, borderRadius: 20, padding: 16, gap: 12}}>
                          <T>{refreshError}</T>
                          <Action secondary title={refreshing ? "Henter kjøp …" : "Prøv igjen"} on={() => void sync("pull")} />
                        </View>
                      )}
                      {!results.length && !refreshError && !warning && <T>Ingen treff.</T>}
                      {Array.from(
                        new Set(results.slice(0, rowLimit).map((e) => e.date)),
                      ).map((m) => {
                        const group = groups.get(m)!;
                        return (
                          <View key={m}>
                            <View style={[s.between, { marginVertical: 8 }]}>
                              <T size={18} bold>
                                    {Number(m.slice(8))}.{" "}
                                    {month(m)?.toLowerCase()}{" "}
                                {m.slice(0, 4) !== current.slice(0, 4)
                                  ? m.slice(0, 4)
                                  : ""}
                              </T>
                              <T size={16} bold>
                                {money(sum(group))}
                              </T>
                            </View>
                            <List
                              data={group.slice(
                                0,
                                rowLimit - results.indexOf(group[0]),
                              )}
                              open={open}
                              detail
                            />
                          </View>
                        );
                      })}
                      {results.length > rowLimit && (
                        <Action
                          secondary
                          title="Vis flere poster"
                          on={() => limitRows((v) => v + 40)}
                        />
                      )}
                        </TransactionHeader>
                    </View>
                  )}
                  {screen === "Finn" && (
                    <Finn
                      data={db.trades}
                      save={(trades) => update({ ...db, trades })}
                    />
                  )}

                  {screen === "Kvitteringer" && (
                    <View style={s.block}>
                      <Action
                        title="Legg til kvittering"
                        icon={ScanLine}
                        on={() => go("Skann")}
                      />
                      {receiptFolders()}
                      <T bold size={20}>
                        Til gjennomgang · {checks.length}
                      </T>
                      {checks.map((e) => (
                          <TransactionRow
                            entry={e}
                            key={e.id}
                            on={() => open(e)}
                          >
                            <View style={s.row}>
                            <Logo entry={e} />
                            <View style={s.grow}>
                              <T one bold>
                                {e.merchant || "Ukjent butikk"}
                              </T>
                              <T size={12} color={gray}>
                                {local(e.date).slice(0, 5)} · {e.category} ·{" "}
                                {e.source === "Serie"
                                  ? e.items[0]?.name === "Kjøp"
                                    ? "Sjekk varer"
                                    : e.items.length + " varelinjer"
                                  : e.confidence + " % sikker"}
                              </T>
                            </View>
                            <T bold size={14}>
                              {money(total(e))}
                            </T>
                          </View>
                        </TransactionRow>
                      ))}
                      <T bold size={20}>
                        Godkjente kvitteringer
                      </T>
                      <List data={list.filter((e) => e.receipt)} open={open} />
                    </View>
                  )}
                  {screen === "Detaljer" && draft && (
                    <><Details
                      key={draft.id}
                      findLogo={
                        serverMode && !logos.has(draft.merchant)
                          ? async (name, country) => {
                              const session = logoSession.current;
                              const result = JSON.parse(
                                await requestFinance("logo", {
                                  name,
                                  country,
                                }),
                              );
                              if (
                                session === logoSession.current &&
                                typeof result.icon === "string" &&
                                result.icon.length <= 700000 &&
                                /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(
                                  result.icon,
                                )
                              ) {
                                setLogos((prev) =>
                                  new Map(prev).set(
                                    draft.merchant,
                                    result.icon,
                                  ),
                                );
                                return "";
                              }
                              return result.reason || "unknown";
                            }
                          : undefined
                      }
                      e={draft}
                      original={originals.current.get(draft.id)}
                      photo={photo}
                      reread={() => go("Rediger transaksjon")}
                      edit={() => {
                        image(undefined);
                        go("Rediger transaksjon");
                      }}
                      attach={() => go("Skann")}
                      change={(category) => {
                        const changed = { ...draft, category };
                        edit(changed);
                        update({
                          ...db,
                          entries: db.entries.map((e) =>
                            e.id === draft.id ? changed : e,
                          ),
                        });
                      }}
                    />
                    <View style={s.block}>
                      {!!draft.note && <T>{draft.note}</T>}
                      {draft.receipt && (!draft.id.startsWith("server:") || !!draft.receiptId) &&
                        <Button label="Slett kvittering" on={()=>confirmDelete(draft,true)}><T bold color={coral} style={{paddingVertical:12}}>Slett kvittering</T></Button>}
                      <Button label="Slett transaksjon" on={()=>confirmDelete(draft,false)}><T bold color={coral} style={{paddingVertical:12}}>Slett transaksjon</T></Button>
                    </View></>
                  )}
                  {draft?.id.startsWith("server:") && screen==="Rediger transaksjon" &&
                    <TransactionEdit key={draft.id} entry={draft} info={labInfo} save={patch=>saveTransaction(draft,patch)}/>}
                  {draft && !draft.id.startsWith("server:") &&
                    [
                      "Kontroller kvittering",
                      "Rediger transaksjon",
                      "Ny transaksjon",
                    ].includes(screen) && (
                      <>
                        {screen === "Kontroller kvittering" && (
                          <View style={s.block}>
                            <T color={coral}>
                              {draft.source === "Serie"
                                ? "Kategoriforslag · " + draft.category
                                : draft.source +
                                  " · " +
                                  draft.confidence +
                                  " % sikker · Demo"}
                            </T>
                            <T bold>Koble til transaksjon</T>
                            {chips(options, match, link)}
                            <T size={13} color={gray}>
                              {match === options[0]
                                ? "Oppretter en ny post når du godkjenner."
                                : "Valgt post erstattes med opplysningene under."}
                            </T>
                          </View>
                        )}
                        <Editor
                          entry={draft}
                            names={Array.from(
                              new Set([...names, draft.folder]),
                            )}
                          photo={photo}
                          canScan={screen !== "Kontroller kvittering"}
                          save={commit}
                          remove={
                            screen === "Ny transaksjon" || (screen === "Rediger transaksjon" && draft.receipt)
                              ? undefined
                              : () => commit()
                          }
                        />
                      </>
                    )}
                  {screen === "Varsler" && (
                    <View style={s.block}>
                      {nav(
                        checks.length + " kvitteringer venter",
                        "Kvitteringer",
                        ReceiptText,
                      )}
                      {nav(
                        "Månedsoversikt",
                        "Innsikt",
                        CalendarDays,
                        money(monthly.spent) + " brukt denne måneden",
                      )}
                      {!db.read && (
                        <Action
                          title="Merk som lest"
                          on={() => update({ ...db, read: true })}
                        />
                      )}
                    </View>
                  )}
                  {screen === "Kontoer" && (
                    <View style={s.block}>
                      {[
                        "Alle kontoer",
                        ...new Set([
                          ...accounts,
                          ...entries.map((e) => e.account),
                        ]),
                      ].map((n) => (
                        <Button
                          key={n}
                          on={() => {
                            setAccount(n);
                            select(all);
                            send("");
                            go("Oversikt");
                          }}
                        >
                          <View
                            style={[s.row, s.line, { paddingVertical: 18 }]}
                          >
                            <Wallet color={coral} />
                            <T style={s.grow}>{n}</T>
                            <T bold>
                              {signed(
                                stats(
                                  entries.filter(
                                    (e) =>
                                      n === "Alle kontoer" || e.account === n,
                                  ),
                                ).spent,
                              )}
                            </T>
                            {account === n && <Check color={coral} />}
                          </View>
                        </Button>
                      ))}
                    </View>
                  )}
                  {screen === "Mapper" && (
                    <View style={s.block}>
                      <T bold size={20}>
                        Min startvisning
                      </T>
                      <T color={gray} size={14}>
                        Velg hva som åpnes for {displayName}. Du kan fortsatt
                        bytte eiendom fra Oversikt.
                      </T>
                      <Options
                        values={[all, ...names]}
                        current={initialHome(db, user)}
                        set={(n) =>
                          update({
                            ...db,
                            defaults: { ...db.defaults, [user]: n },
                          })
                        }
                      />
                      <View style={s.between}>
                        <T bold size={20}>
                          Mine eiendommer
                        </T>
                        <Button on={createHouse}>
                          <View
                            style={[
                              s.row,
                              {
                                padding: 12,
                                backgroundColor: pale,
                                borderRadius: 24,
                                gap: 5,
                              },
                            ]}
                          >
                            <Plus size={17} color={white} />
                            <T bold size={14}>
                              Ny eiendom
                            </T>
                          </View>
                        </Button>
                      </View>
                      <T color={gray} size={14}>
                        Skjul eiendommer fra velgeren på denne enheten.
                        Historikk og deling beholdes.
                      </T>
                      {[all, ...names].map((n, i) => {
                        const group = entries.filter(
                          (e) => n === all || e.folder === n,
                        );
                        return (
                          <View key={n} style={s.line}>
                            <View style={s.row}>
                              <Button style={s.grow} on={() => choose(n)}>
                                <View style={s.row}>
                                  <View
                                    style={{
                                      width: 62,
                                      height: 62,
                                      borderRadius: 15,
                                      overflow: "hidden",
                                    }}
                                  >
                                    {i === 0 ? (
                                      <View
                                        style={[
                                          s.center,
                                          {
                                            flex: 1,
                                            backgroundColor: "#16336b",
                                          },
                                        ]}
                                      >
                                        <House color={white} />
                                      </View>
                                    ) : (
                                      <HouseImage uri={photoFor(n)}
                                        index={
                                          folders.includes(n)
                                            ? folders.indexOf(n)
                                            : 3
                                        }
                                      />
                                    )}
                                  </View>
                                  <View style={s.grow}>
                                    <T bold>{n}</T>
                                    {i > 0 && (
                                      <T size={12} color={blue}>
                                        {serverMode &&
                                        labInfo.folders.some(
                                          (f) => f.name === n,
                                        )
                                          ? labInfo.folders
                                              .filter((f) => f.name === n)
                                              .map((f) =>
                                                f.role === "owner"
                                                  ? "Eier"
                                                  : "Invitert",
                                              )
                                              .join(" · ")
                                          : members(db, n).length === 1
                                            ? "Privat"
                                            : members(db, n).join(" · ")}
                                      </T>
                                    )}
                                    <T color={gray} size={13}>
                                      {money(stats(group).spent)} brukt
                                    </T>
                                    <T size={12} color={gray}>
                                      {Array.from(
                                        new Set(
                                          group
                                            .map((e) => e.project)
                                            .filter(Boolean),
                                        ),
                                      ).join(", ") || group.length + " poster"}
                                    </T>
                                  </View>
                                  {folder === n && <Check color={coral} />}
                                </View>
                              </Button>
                              {i > 0 && n !== "Uten eiendom" && (
                                <Button
                                  label={"Skjul " + n}
                                  on={() => setHomeVisibility(n, false)}
                                >
                                  <View
                                    style={{
                                      backgroundColor: pale,
                                      padding: 12,
                                      borderRadius: 22,
                                    }}
                                  >
                                    <T bold size={14}>
                                      Skjul
                                    </T>
                                  </View>
                                </Button>
                              )}
                            </View>
                            {removalControls(n)}
                          </View>
                        );
                      })}
                      {hiddenNames.length > 0 && (
                        <T bold size={19}>
                          Skjulte eiendommer ({hiddenNames.length})
                        </T>
                      )}
                      {hiddenNames.map((n) => (
                        <View key={n} style={s.line}>
                          <View style={s.row}>
                            <View style={s.grow}>
                              <T bold>{n}</T>
                            </View>
                            <Button
                              label={"Vis " + n + " igjen"}
                              on={() => setHomeVisibility(n, true)}
                            >
                              <View
                                style={{
                                  backgroundColor: pale,
                                  padding: 12,
                                  borderRadius: 22,
                                }}
                              >
                                <T bold size={14}>
                                  Vis igjen
                                </T>
                              </View>
                            </Button>
                          </View>
                          {removalControls(n)}
                        </View>
                      ))}
                    </View>
                  )}
                  {screen === "Ny eiendom" && (
                    <View style={s.block}>
                      <Field
                        name="Navn på eiendommen"
                        value={name}
                        onChangeText={rename}
                        maxLength={40}
                      />
                      <T bold size={19}>
                        Hvem deler du huset med?
                      </T>
                      <T color={gray} size={14}>
                        Velg én eller flere demobrukere. Dere ser de samme
                        kjøpene og kvitteringene på denne enheten. Ingen
                        invitasjon sendes.
                      </T>
                      {people
                        .filter((p) => p !== user)
                        .map((person) => (
                          <Button
                            key={person}
                            label={person}
                            selected={share.includes(person)}
                            on={() =>
                              setShare(
                                share.includes(person)
                                  ? share.filter((x) => x !== person)
                                  : [...share, person],
                              )
                            }
                          >
                            <View
                              style={[
                                s.row,
                                {
                                  padding: 14,
                                  borderRadius: 20,
                                  backgroundColor: pale,
                                },
                              ]}
                            >
                              <View
                                style={[
                                  s.center,
                                  {
                                    width: 36,
                                    height: 36,
                                    backgroundColor: "#315aa6",
                                    borderRadius: 20,
                                  },
                                ]}
                              >
                                <T color={white} bold>
                                  {person[0]}
                                </T>
                              </View>
                              <T bold style={s.grow}>
                                {person}
                              </T>
                              <View
                                style={[
                                  s.center,
                                  {
                                    width: 24,
                                    height: 24,
                                    borderRadius: 12,
                                    borderWidth: 1,
                                    borderColor: gray,
                                    backgroundColor: share.includes(person)
                                      ? "#2165ee"
                                      : "transparent",
                                  },
                                ]}
                              >
                                {share.includes(person) && (
                                  <Check size={17} color={white} />
                                )}
                              </View>
                            </View>
                          </Button>
                        ))}
                      <Button
                        selected={asDefault}
                        on={() => setAsDefault(!asDefault)}
                      >
                        <View style={[s.row, { minHeight: 48 }]}>
                          <View
                            style={[
                              s.center,
                              {
                                width: 24,
                                height: 24,
                                borderRadius: 7,
                                borderWidth: 1,
                                borderColor: gray,
                              },
                            ]}
                          >
                            {asDefault && <Check color={white} size={18} />}
                          </View>
                          <T>Bruk som min startvisning</T>
                        </View>
                      </Button>
                      {invalid ? (
                        <T color={gray}>
                          {name.trim()
                            ? "Velg et annet navn."
                            : "Gi eiendommen et navn."}
                        </T>
                      ) : (
                        <Action
                          title={
                            share.length
                              ? "Opprett delt eiendom"
                              : "Opprett privat eiendom"
                          }
                          on={() => {
                            const n = name.trim();
                            update({
                              ...db,
                              names: [...db.names, n],
                              shared: [
                                ...db.shared,
                                { name: n, members: [user, ...share] },
                              ],
                              defaults: asDefault
                                ? { ...db.defaults, [user]: n }
                                : db.defaults,
                            });
                            choose(n);
                          }}
                        />
                      )}
                    </View>
                  )}
                  {screen === "Abonnementer" && (
                    <Subscriptions
                      pull={pull}
                      refreshError={refreshError}
                      top={topPad}
                      profile={desktop ? <View /> : profile}
                      key={planPage}
                      initialPlan={planTarget}
                      handled={()=>setPlanTarget("")}
                      data={db.plans}
                      save={(plans) => update({ ...db, plans })}
                      entries={entries}
                      open={open}
                      editing={setEditingPlan}
                      note={db.planNote || ""}
                      write={(planNote) =>
                        update((prev) => ({ ...prev, planNote }))
                      }
                      startNew={adding}
                      plusOrigin={plusOrigin.current}
                      jump={() =>
                        scroll.current?.scrollTo({ y: 0, animated: false })
                      }
                      done={() => {
                        addPlan(false);
                        if (Platform.OS !== "ios")
                          scroll.current?.scrollTo({ y: 0, animated: false });
                      }}
                    />
                  )}
                  {screen === "Innsikt" && (
                    <View style={s.block}>
                      {chips(
                        ["Denne måneden", "7 dager", "Hele perioden"],
                        period,
                        range,
                      )}
                      <LinearGradient
                        colors={["#073795", "#1467e3"]}
                        style={{ borderRadius: 24, padding: 21, gap: 6 }}
                      >
                        <T color={white}>Utgifter</T>
                        <T bold color={white} size={32}>
                          {money(report.spent)}
                        </T>
                        <T color={white}>{periodList.length} kjøp</T>
                      </LinearGradient>
                      <T bold size={20}>
                        Forbruk per kategori
                      </T>
                      {!report.spent && <T>Ingen utgifter i perioden.</T>}
                      {categories

                        .map((c) => ({
                          c,
                          value: sum(
                            periodList.filter((e) => e.category === c),
                          ),
                        }))
                        .sort((a, b) => b.value - a.value)
                        .map(
                          ({ c, value }) =>
                            value > 0 && (
                              <View key={c} style={{ gap: 7 }}>
                                <View style={s.between}>
                                  <T>{c}</T>
                                  <T bold>{money(value)}</T>
                                </View>
                                <View
                                  style={{
                                    backgroundColor: pale,
                                    borderRadius: 5,
                                  }}
                                >
                                  <View
                                    style={{
                                      width: `${(100 * value) / report.spent}%`,
                                      height: 8,
                                      borderRadius: 6,
                                      backgroundColor: blue,
                                    }}
                                  />
                                </View>
                              </View>
                            ),
                        )}
                      <T bold size={20}>
                        Månedshistorikk
                      </T>
                      {Array.from(
                        new Set(list.map((e) => e.date.slice(0, 7))),
                      ).map((m) => (
                        <View key={m} style={s.between}>
                          <T>
                            {month(m)} {m.slice(0, 4)}
                          </T>
                          <T>
                            {money(
                              stats(list.filter((e) => e.date.startsWith(m)))
                                .spent,
                            )}
                          </T>
                        </View>
                      ))}
                    </View>
                  )}
                  {screen === "Glimt" && (
                    <View style={s.block}>
                      {toolsOpen && serverMode ? (
                        <LabSearch purchaseContext={purchaseContext}
                          initialQuery=""
                          key={JSON.stringify([folder, account])}
                          request={requestFinance}
                          entries={list} open={open}
                          folder={folder}
                          account={account}
                          info={labInfo}
                          input={searchInput}
                        />
                      ) : (
                        <>
                          <Ask
                            focus={setKeyboardVisible}
                            input={searchInput}
                            question={question}
                            change={changeSearch}
                            glimt={() => submitGlimt(question)}
                            answered={deep && !!sent}
                          />
                          {deep && !!sent && (
                            <View
                              style={{
                                gap: 10,
                                backgroundColor: light ? "#eeeaff" : "#29253c",
                                padding: 16,
                                borderRadius: 23,
                              }}
                            >
                              <View style={s.row}>
                                <GlimtMerke />
                                <T bold size={14}>
                                  {serverMode || connected
                                    ? "Glimt · Bilag"
                                    : "Glimt · Lokal demo"}
                                </T>
                              </View>
                              {response.visit && (serverMode || !connected) ? (
                                <PurchaseAnswer
                                  key={JSON.stringify([response.visit.id, sent, attempt])}
                                  visit={response.visit}
                                  answer={response.explanation}
                                  open={() => open(response.visit!)}
                                />
                              ) : serverMode ? (
                                <LabSearch purchaseContext={purchaseContext}
                                  inline
                                  initialQuery={sent}
                                  key={JSON.stringify([
                                    folder,
                                    account,
                                    attempt,
                                    sent,
                                  ])}
                                  request={requestFinance}
                                  entries={list} open={open}
                                  folder={folder}
                                  account={account}
                                  info={labInfo}
                                  input={searchInput}
                                />
                              ) : connected ? (
                                <T>{remote || "Glimt søker …"}</T>
                              ) : (
                                <T size={16}>
                                  {response.explanation ||
                                    (response.hits.length
                                      ? response.title +
                                        " er " +
                                        money(response.value) +
                                        "."
                                      : "Jeg fant ingen kjøp som passer.")}
                                </T>
                              )}
                            </View>
                          )}
                            {sent ? (
                              (response.visit && (serverMode || !connected)) ||
                              (deep &&
                                serverMode &&
                                !response.hits.length) ? null : (
                            <>
                              <View style={s.between}>
                                <T bold style={s.grow}>
                                  {response.title} · {response.hits.length}{" "}
                                  treff
                                </T>
                                <Button
                                  on={() => {
                                    changeSearch("");
                                  }}
                                >
                                  <T color={coral}>Nullstill</T>
                                </Button>
                              </View>
                              {response.hits.length ? (
                                <T bold size={34} color={ink}>
                                  {money(response.value)}
                                </T>
                              ) : (
                                <T color={gray}>
                                  Ingen treff. Prøv et annet søkeord eller velg
                                  en annen eiendom.
                                </T>
                              )}
                              {response.hits.map((e) => (
                                <TransactionRow
                                  entry={e}
                                  key={e.id}
                                  on={() =>
                                    open(
                                      [...entries, ...queue].find(
                                        (x) => x.id === e.id,
                                      )!,
                                    )
                                  }
                                >
                                  <View
                                    style={[
                                      s.row,
                                      s.line,
                                      { paddingBottom: 14 },
                                    ]}
                                  >
                                    <Logo entry={e} />
                                    <View style={s.grow}>
                                      <T bold>{e.merchant}</T>
                                      <T size={13} color={gray}>
                                        {local(e.date)} · {e.folder}
                                      </T>
                                      <T size={13}>
                                        {e.items.map((i) => i.name).join(", ")}
                                      </T>
                                    </View>
                                    <T bold size={14}>
                                      {money(total(e))}
                                    </T>
                                  </View>
                                </TransactionRow>
                              ))}
                            </>
                              )
                          ) : (
                            <Discover
                              list={list}
                              questions={questions}
                              openGlimt={submitGlimt}
                              run={(v) => {
                                Keyboard.dismiss();
                                searchInput.current?.blur();
                                setKeyboardVisible(false);
                                changeSearch(v);
                                scroll.current?.scrollTo({
                                  y: 0,
                                  animated: false,
                                });
                              }}
                            />
                          )}
                        </>
                      )}
                    </View>
                  )}
                  {choosingOnPoster && (
                    <Pressable
                      accessibilityLabel="Lukk uten å endre eiendom"
                      onPress={back}
                      style={[StyleSheet.absoluteFill, { top: expandedHeight - 28 }]}
                    />
                  )}
                </Motion.View>
              </Motion.ScrollView>
              {Platform.OS === "ios" && canRefresh && (
                <View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    top: topPad + 6,
                    left: 0,
                    right: 0,
                    alignItems: "center",
                  }}
                >
                  <Motion.View
                    accessible={false}
                    style={[
                      {
                        width: 36,
                        height: 36,
                        backgroundColor: "#121a28bf",
                        alignItems: "center",
                        justifyContent: "center",
                        borderRadius: 18,
                      },
                      refreshing ? { opacity: 1 } : indicatorStyle,
                    ]}
                  >
                    {refreshing ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Motion.View style={releaseStyle}>
                        <T color="#fff" size={21}>
                          ↓
                        </T>
                      </Motion.View>
                    )}
                  </Motion.View>
                </View>
              )}
            </Motion.View>
            </SwipeStack>
            {searchPage && preview && (
              <PreviewKeyboard
                input={searchInput}
                visible={keyboardVisible}
                value={question}
                change={changeSearch}
                submit={() => {
                  searchInput.current?.blur();
                  setKeyboardVisible(false);
                }}
              />
            )}
          </View>
          {showAction && (
                <>
                  {!wide && !liquid && (
                    <LinearGradient
                      pointerEvents="none"
                      colors={
                        home
                          ? [bg + "00", light ? bg + "bb" : glows[glow] + "dd"]
                          : [bg + "00", bg + "fa"]
                      }
                      style={{
                        position: "absolute",
                        bottom: 0,
                        left: 0,
                        right: 0,
                        height: searchPage ? 92 : 105,
                      }}
                    />
                  )}
                  <View
                    pointerEvents="box-none"
                    style={{
                      position: "absolute",
                      left: wide ? undefined : liquid ? 0 : 15,
                  right: rail ? 8 : wide ? 25 : 15,
                      bottom: liquid && !wide ? 0 : android ? Math.max(16, bottom + 8) : Math.max(24, bottom),
                      flexDirection: "row",
                      alignItems: "center",
                      gap: liquid ? 0 : 10,
                    }}
                  >
                    {!wide &&
                      (liquid ? (
                        <AppleTabs
                      // UIKit legger inn en egen marg på høyre side av fanene.
                      style={{ flex: 1, height: 70 + bottom, marginRight: -12 }}
                          dark={!light}
                          current={Math.max(0, tabs.indexOf(path[0]))}
                          onPick={(e) => selectTab(tabs[e.nativeEvent.index])}
                        />
                      ) : (
                        <View
                          style={{
                            flex: 1,
                            borderRadius: 40,
                            boxShadow: "0px 6px 24px rgba(16,40,88,0.18)",
                          }}
                        >
                          <View
                            style={[
                              s.row,
                              {
                                padding: 5,
                                borderRadius: 40,
                                overflow: "hidden",
                                gap: 0,
                              },
                            ]}
                          >
                            <Frost />
                            {tabs.map((t, i) => {
                              const Icon = [House, ReceiptText, Search, Repeat][
                                i
                              ];
                              const active = t === path[0];
                              const label =
                                t === "Glimt"
                                  ? "Søk"
                                  : t === "Abonnementer"
                                    ? "Avtaler"
                                    : t;
                              const color = liquid
                                ? active
                                  ? light
                                    ? blue
                                    : "#8ac3ff"
                                  : ink
                                : active
                                  ? light
                                    ? blue
                                    : "#111114"
                                  : ink;
                              return (
                                <Button
                                  key={t}
                                  label={label}
                                  selected={active}
                                  style={
                                    android && active ? { flex: 2.55, minWidth: 0 } : s.grow
                                  }
                                  on={() => selectTab(t)}
                                >
                                  <View
                                    style={[
                                      s.center,
                                      {
                                        flexDirection: android
                                          ? "row"
                                          : "column",
                                        gap: android ? 6 : 3,
                                        height: 54,
                                        borderRadius: 27,
                                        overflow: "hidden",
                                        backgroundColor: active && !android
                                          ? liquid
                                            ? light
                                              ? "#00000012"
                                              : "#ffffff20"
                                            : white
                                          : "transparent",
                                      },
                                    ]}
                                  >
                                    {android && active && (
                                      <Svg pointerEvents="none" width="100%" height={54} style={{position:"absolute",left:0,top:0}}>
                                        <Rect width="100%" height={54} rx={27} ry={27} fill={white}/>
                                      </Svg>
                                    )}
                                    <Icon
                                      color={color}
                                      size={t === "Glimt" ? 23 : 21}
                                    />
                                    {(!android || active) && (
                                      <T
                                        one
                                        size={android ? (small ? 10 : 12) : 11}
                                        bold
                                        color={color}
                                        style={android ? {flexShrink:1} : {maxWidth:"100%"}}
                                      >
                                        {label}
                                      </T>
                                    )}
                                  </View>
                                </Button>
                              );
                            })}
                          </View>
                        </View>
                      ))}
                    {liquid ? (
                      <View ref={plusRef} collapsable={false}>
                        {" "}
                        <AppleButton
                          dark={!light}
                          size={62}
                          symbol={
                            subscription || screen === "Poster"
                              ? "plus"
                              : "viewfinder"
                          }
                          tone={
                            subscription ? "lime" : weekPage ? "poster" : "red"
                          }
                          label={
                            subscription
                              ? adding
                                ? "Lukk abonnement"
                                : "Legg til abonnement"
                              : screen === "Poster"
                                ? "Ny transaksjon"
                                : "Skann"
                          }
                          on={
                            subscription
                              ? openAddPlan
                              : screen === "Poster"
                                ? () => manual()
                                : scan
                          }
                          long={
                            subscription || screen === "Poster"
                              ? undefined
                              : () => go("Skann")
                          }
                        />
                      </View>
                    ) : (
                      <Button
                        label={
                          subscription
                            ? adding
                              ? "Lukk abonnement"
                              : "Legg til abonnement"
                            : screen === "Poster"
                              ? "Ny transaksjon"
                              : "Skann"
                        }
                        on={
                          subscription
                            ? openAddPlan
                            : screen === "Poster"
                              ? () => manual()
                              : scan
                        }
                        long={
                          subscription || screen === "Poster"
                            ? undefined
                            : () => go("Skann")
                        }
                        style={{
                          borderRadius: android ? 20 : 32,
                          boxShadow: weekPage
                            ? "0px 4px 14px rgba(28,16,45,0.16)"
                            : subscription
                              ? "0px 5px 16px rgba(180,230,80,0.18)"
                              : "0px 5px 16px rgba(195,43,32,0.24)",
                        }}
                      >
                        <View
                          style={[
                            s.center,
                            {
                          width: rail ? 56 : 64,
                          height: rail ? 56 : 64,
                              borderRadius: android ? 20 : 32,
                              backgroundColor: liquid
                                ? "transparent"
                                : subscription
                                  ? "#d5fa80"
                                  : weekPage
                                    ? ink
                                    : red,
                              borderWidth: android || liquid ? 0 : 1,
                              borderColor: "#ffffff50",
                            },
                          ]}
                        >
                          {liquid && (
                            <Frost tint={subscription ? "#d5fa80" : red} />
                          )}
                          {subscription ? (
                            <Plus
                              color="#141518"
                              size={32}
                              style={{
                                transform: [
                                  { rotate: adding ? "45deg" : "0deg" },
                                ],
                              }}
                            />
                          ) : screen === "Poster" ? (
                            <Plus color={light ? white : bg} size={32} />
                          ) : (
                            <ScanLine color={white} size={28} />
                          )}
                        </View>
                      </Button>
                    )}
                  </View>
                </>
              )}
          <Modal
            visible={profileOpen}
            presentationStyle={
              Platform.OS === "ios" ? "pageSheet" : "overFullScreen"
            }
            transparent={Platform.OS !== "ios"}
            onDismiss={closeProfile}
            allowSwipeDismissal={Platform.OS === "ios"}
            animationType="slide"
            onRequestClose={closeProfile}
          >
            <View style={{ flex: 1, backgroundColor: "#000b" }}>
              <Pressable
                accessibilityLabel="Lukk profil"
                onPress={closeProfile}
                style={{ height: Platform.OS === "ios" ? 0 : topPad + 9 }}
              />
              <View
                style={{
                  flex: 1,
                  backgroundColor: light ? "#edf0f6" : "#28292c",
                  width: "100%",
                  maxWidth: 510,
                  alignSelf: "center",
                  borderTopLeftRadius: Platform.OS === "ios" ? 0 : 36,
                  borderTopRightRadius: Platform.OS === "ios" ? 0 : 36,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                  }}
                >
                  <T size={21} bold>
                    Innstillinger
                  </T>
                  {liquid ? (
                    <AppleButton
                      title="Ferdig"
                      width={86}
                      dark={!light}
                      on={closeProfile}
                    />
                  ) : (
                    <Button label="Ferdig" on={closeProfile}>
                      <View
                        style={[
                          s.center,
                          {
                            height: 44,
                            paddingHorizontal: 19,
                            borderRadius: 24,
                            overflow: "hidden",
                          },
                          !android &&
                            !liquid && {
                              borderWidth: 1,
                              borderColor: "#ffffff44",
                              borderTopColor: "#ffffff80",
                            },
                        ]}
                      >
                        {!android && (
                          <>
                            <Frost radius={22} />
                            {!liquid && (
                              <LinearGradient
                                pointerEvents="none"
                                colors={["#ffffff27", "#ffffff06", "#ffffff13"]}
                                style={StyleSheet.absoluteFill}
                              />
                            )}
                          </>
                        )}
                        <T
                          color={light ? blue : android ? "#adcbff" : white}
                          bold
                          size={16}
                        >
                          Ferdig
                        </T>
                      </View>
                    </Button>
                  )}
                </View>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  automaticallyAdjustKeyboardInsets
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{
                    gap: 12,
                    paddingHorizontal: 16,
                    paddingBottom: bottom + 32,
                  }}
                >
                  <View style={panel}>
                    <Button on={() => expandProfile(!expanded)}>
                      <View style={[s.row, { minHeight: 62 }]}>
                        {avatar(58)}
                        <View style={s.grow}>
                          <T bold size={20}>
                            {displayName}
                          </T>
                          <T size={14} one>
                            {serverMode
                              ? "Skjold Finans"
                              : user.toLowerCase() + "@example.com"}
                          </T>
                        </View>
                        <View
                          style={[
                            s.center,
                            {
                              height: 42,
                              width: 33,
                              borderRadius: 18,
                              backgroundColor: pale,
                            },
                          ]}
                        >
                          {expanded ? (
                            <ChevronUp size={18} color={ink} />
                          ) : (
                            <ChevronDown size={18} color={ink} />
                          )}
                        </View>
                      </View>
                    </Button>
                    {expanded && serverMode && (
                      <T size={14} color={gray}>
                        {serverRows.length} kjøp fra serveren. Koble fra for å
                        bytte demobruker.
                      </T>
                    )}
                    {expanded && !serverMode && !refreshing && (
                      <View style={{ gap: 8, paddingVertical: 12 }}>
                        <T color={gray} size={14}>
                          {available.length > 1
                            ? "Bytt demobruker"
                            : "Opprett en delt eiendom for å prøve flere brukere."}
                        </T>
                        {available
                          .filter((p) => p !== user)
                          .map((p) => (
                            <Button key={p} on={() => switchUser(p)}>
                              <View style={[s.row, { minHeight: 44 }]}>
                                <T bold>Bytt til {p}</T>
                                <ChevronRight size={18} color={gray} />
                              </View>
                            </Button>
                          ))}
                        <Button on={() => go("Velkommen")}>
                          <T color={blue}>Vis velkomstsiden</T>
                        </Button>
                      </View>
                    )}
                    <Button on={() => expandProfile(!expanded)}>
                      <View
                        style={[
                          s.center,
                          s.row,
                          {
                            marginTop: 12,
                            backgroundColor: pale,
                            borderRadius: 28,
                            height: 46,
                          },
                        ]}
                      >
                        <FinanceIcon size={23} />
                        <T bold size={15}>
                          {expanded
                            ? "Skjul kontodetaljer"
                            : "Administrer konto"}
                        </T>
                      </View>
                    </Button>
                  </View>
                  {canConnect && (
                    <View style={[panel, { gap: 10 }]}>
                      <FinanceLogin
                        request={requestFinance}
                        busy={refreshing}
                        connected={serverMode}
                        error={refreshError}
                        run={(credentials) =>
                          sync(credentials ? "login" : "logout", credentials)
                        }
                      />
                    </View>
                  )}
                  <View style={[panel, { gap: 12 }]}>
                    {serverMode && <><T bold>Widgeter på hjemskjermen</T>
                      <Options values={["Vis kjøp","Skjul detaljer"]} current={db.privateWidgets?"Skjul detaljer":"Vis kjøp"}
                        set={(value)=>update({...db,privateWidgets:value==="Skjul detaljer"})}/>
                      <T size={13}>Følger valgt eiendom og konto. Abonnementer gjelder hele profilen.</T></>}
                    <T bold>Utseende</T>
                    <Options
                      values={["Lys", "Mørk", "Følg systemet"]}
                      current={
                        appearance === "system"
                          ? "Følg systemet"
                          : light
                            ? "Lys"
                            : "Mørk"
                      }
                      set={(v) =>
                        update((prev) => ({
                          ...prev,
                          themes: {
                            ...prev.themes,
                            [user]:
                              v === "Følg systemet" ? "system" : v === "Lys",
                          },
                        }))
                      }
                    />
                    {nav(
                      "Min startvisning",
                      "Mapper",
                      House,
                      initialHome(db, user),
                    )}
                    <T bold>Glød på oversikten</T>
                    <View style={s.row}>
                      {(Object.keys(glows) as Array<keyof typeof glows>).map(
                        (k, i) => (
                          <Button
                            key={k}
                            style={s.grow}
                            selected={glow === k}
                            on={() => {
                              changeGlow(k);
                              closeProfile();
                            }}
                          >
                            <View
                              style={[
                                s.center,
                                {
                                  borderWidth: 2,
                                  borderColor:
                                    glow === k ? white : "transparent",
                                  backgroundColor: glows[k],
                                  borderRadius: 22,
                                  height: 44,
                                },
                              ]}
                            >
                              <T color={white} bold size={14}>
                                {["Rød", "Blå", "Grønn"][i]}
                              </T>
                            </View>
                          </Button>
                        ),
                      )}
                    </View>
                  </View>
                  <View style={[panel, s.row]}>
                    <Smartphone size={23} color={ink} />
                    <View style={s.grow}>
                      <T bold size={15}>
                        På denne enheten
                      </T>
                      <T color={gray} size={14}>
                        {entries.length} kjøp ·{" "}
                        {serverMode
                          ? "Skjold Finans og lokale kjøp"
                          : "Lagret lokalt"}
                      </T>
                    </View>
                  </View>
                  <View style={[panel, { paddingVertical: 2 }]}>
                    {nav(
                      "Varsler",
                      "Varsler",
                      Bell,
                      db.read
                        ? "Lest"
                        : checks.length + " kvitteringer til gjennomgang",
                    )}
                    {nav("Innsikt", "Innsikt", ChartNoAxesColumn)}
                    {nav("Finn", "Finn", ShoppingBag)}
                  </View>
                  <View style={[panel, { paddingVertical: 2 }]}>
                    {nav("Eiendommer og mapper", "Mapper", FolderClosed)}
                    {nav("Kontoer", "Kontoer", Wallet)}
                    {nav("Vis velkomstsiden", "Velkommen", Settings)}
                  </View>
                </ScrollView>
              </View>
            </View>
          </Modal>
          <Modal
            transparent
            visible={scanning}
            animationType="fade"
            onRequestClose={() => !processingBatch && showScan(false)}
          >
            <View
              style={{
                flex: 1,
                justifyContent: "flex-end",
                backgroundColor: "#04153066",
              }}
            >
              <Pressable
                style={StyleSheet.absoluteFill}
                accessibilityLabel="Lukk"
                onPress={() => !processingBatch && showScan(false)}
              />
              <View
                style={{
                  width: "100%",
                  maxWidth: 490,
                  alignSelf: "center",
                  backgroundColor: bg,
                  padding: 22,
                  paddingBottom: Math.max(38, bottom + 12),
                  borderTopLeftRadius: 32,
                  borderTopRightRadius: 32,
                  maxHeight: "90%",
                }}
              >
                <View style={[s.between, { gap: 8 }]}>
                  <T bold size={22} style={s.grow}>
                    Legg til kvittering
                  </T>
                  <Button
                    label="Lukk meny"
                    disabled={processingBatch}
                    on={() => showScan(false)}
                  >
                    <View
                      style={[
                        s.center,
                        {
                          width: 44,
                          height: 44,
                          borderRadius: 22,
                          backgroundColor: pale,
                        },
                      ]}
                    >
                      <X size={23} color={ink} />
                    </View>
                  </Button>
                </View>
                <ScrollView style={{ flexShrink: 1 }}>
                  {scanning && (
                    <Scan
                      cloudMail={
                        serverMode
                          ? (labInfo.cloudMail ?? { state: "unsupported" })
                          : undefined
                      }
                      review={review}
                      processing={setProcessingBatch}
                      scope={{
                        folder: target,
                        account:
                          account === "Alle kontoer" ? accounts[0] : account,
                      }}
                      batch={
                        screen === "Detaljer"
                          ? undefined
                          : (rows) => {
                              update((current) => ({
                                ...current,
                                queue: [
                                  ...rows.map(scopeEntry),
                                  ...current.queue,
                                ],
                              }));
                              setProcessingBatch(false);
                              showScan(false);
                              if (screen !== "Kvitteringer") go("Kvitteringer");
                            }
                      }
                    />
                  )}
                </ScrollView>
              </View>
            </View>
          </Modal>
        </KeyboardAvoidingView>
      </View>
    </FinanceTheme>
  );
  function manual(uri?: string) {
    image(uri);
    edit({
      ...sample(target),
      receipt: false,
      confidence: undefined,
      source: undefined,
      account: account === "Alle kontoer" ? accounts[0] : account,
      merchant: "",
      location: "",
      project: "",
      category: "Annet",
      items: [{ name: "Kjøp", price: 0 }],
    });
    go("Ny transaksjon");
  }
}

function PurchaseAnswer({ visit, answer, open }: {
  visit: Entry;
  answer: string;
  open: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { s, ink } = usePalette();
  const lines = visit.receiptLines?.length ? visit.receiptLines :
    visit.hasItemLines === false ? [] : visit.items;
  const toggle = expanded ? "Skjul varelinjer" : `Vis alle varelinjer (${lines.length})`;
  return (
    <View style={{ gap: 8 }}>
      <T bold size={17}>{answer}</T>
      <T size={14}>{visit.merchant} · {local(visit.date)} · {money(total(visit))}</T>
      {lines.length > 0 && (
        <Button label={toggle} on={() => setExpanded(v => !v)}
          style={{ minHeight: 44, justifyContent: "center" }}>
          <T bold size={15}>{toggle}</T>
        </Button>
      )}
      {expanded && lines.map((line, i) => (
        <View key={i} style={[s.between, { gap: 10 }]}>
          <T size={15} style={{ flex: 1 }}>{line.name}</T>
          {line.price != null && <T size={15}>{line.price < 0 ? "−" : ""}{money(line.price)}</T>}
        </View>
      ))}
      <Button label="Åpne transaksjon" on={open} style={{ minHeight: 44, justifyContent: "center" }}>
        <View style={s.between}>
          <T bold>Åpne transaksjon</T>
          <ChevronRight color={ink} size={18} />
        </View>
      </Button>
    </View>
  );
}
