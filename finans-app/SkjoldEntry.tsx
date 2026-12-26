import { dragStart, gestureEnd, medFeil, select as tick, success } from "./haptics";
import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  AppState,
  Animated,
  Easing,
  Platform,
  PanResponder,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
import Svg, {
  Circle,
  Defs,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Clock,
} from "lucide-react-native";
import { Button, FinanceIcon, palette, T, Theme } from "./ui";
import { SkjoldKontoMerke, SkjoldLoginKnapp } from "./SkjoldLoginKnapp";
import { lagretDomene, par, velgDomene } from "./SkjoldAuthEnhet";
import {
  finnEgenServer,
  InnloggingFeil,
  skjoldDomene,
  tilkobletServer,
  type Modul,
} from "./SkjoldAuth";
import { feiltekst } from "./innloggingTekster";

// Innfødt utgave av Studio-sidene Velkomst og Innlogging for Finans.
// Utseendet følger Skjold-OS/Studio. Alle kall ligger i innloggingslaget SkjoldAuth.ts.
const accent = "#fe674c";
const scene = "#923c28";
const key = "skjold.intro.v5.finans";
type Step = "start" | "setup" | "prefs" | "server" | "own" | "demo";
const setup = [
  ["NOK", "Norske kroner", "kr"],
  ["EUR", "Euro", "€"],
  ["USD", "Amerikanske dollar", "$"],
] as const;
const prefs = [
  ["Månedlig", "Se hele måneden samlet", CalendarDays],
  ["Ukentlig", "Planlegg én uke av gangen", Clock],
] as const;

export function SkjoldEntry({
  top,
  bottom,
  modul,
  run,
  syncing,
  connected,
  canPair,
  error,
  paired,
  demo,
}: {
  top: number;
  bottom: number;
  // Appens egen «Logg inn med Skjold» mot Finans-serveren. Mangler i nettforhåndsvisningen.
  modul?: Modul;
  run: (credentials?: Record<string, string>) => Promise<void>;
  syncing: boolean;
  connected: boolean;
  canPair: boolean;
  error: string;
  paired: () => void | Promise<void>;
  demo: () => void;
}) {
  // Følger systemets lyse eller mørke tema. Ingen egen bryter.
  const dark = useColorScheme() !== "light";
  const [step, go] = useState<Step>("start");
  const [choices, pick] = useState<{ setup?: string; prefs?: string }>({});
  const [address, type] = useState("");
  // Domenet skrives én gang per enhet. Er det kjent her eller i en annen Skjold-app, vises
  // ikke feltet. undefined = leses fortsatt, tom = må spørres.
  const [known, setKnown] = useState<string>();
  const [changing, change] = useState(false);
  const reading = useRef<Promise<string>>(Promise.resolve(""));
  // Domenet som alt er lagret, så det ikke lagres på nytt ved hver innlogging.
  const saved = useRef("");
  const visit = useRef(0);
  // Brukeren skriver selv. Da skal ikke lageret bytte ut det som står der.
  const typing = useRef(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    let active = true;
    const read = () => {
      reading.current = lagretDomene().then((d) => {
        if (active && !typing.current && !pending.current) {
          saved.current = d;
          setKnown(d);
          type(d);
        }
        return d;
      });
    };
    read();
    // En annen Skjold-app kan ha fått domenet mens denne lå i bakgrunnen.
    const watch = AppState.addEventListener("change", (state) => {
      if (state === "active" && !typing.current && !pending.current) read();
    });
    return () => {
      active = false;
      watch.remove();
    };
  }, []);
  const [busy, wait] = useState(false);
  const [problem, showProblem] = useState("");
  const tell = medFeil(showProblem);
  // Koden fra Skjold OS vises her til brukeren åpner godkjenningen eller avbryter.
  const [code, show] = useState<{ kode: string; domene: string; kjennemerke: string; svar: (apne: boolean) => void } | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const save = () =>
    AsyncStorage.setItem(key, JSON.stringify({ app: "Finans", ...choices })).catch(
      () => {},
    );
  function open(next: Step) {
    code?.svar(false);
    pending.current?.abort();
    visit.current++;
    // Forlater brukeren feltet uten å bruke det, gjelder domenet som er lagret.
    if (next !== "server" && saved.current) {
      typing.current = false;
      change(false);
      setKnown(saved.current);
      type(saved.current);
    }
    tell("");
    go(next);
  }
  // Er domenet kjent, starter innloggingen med en gang. Ellers spør neste side om det.
  async function enter() {
    if (connected) return open("own");
    open("server");
    const now = visit.current;
    const domain = await reading.current;
    if (domain && canPair && !typing.current && now === visit.current) void connect(domain);
  }
  async function connect(domain = address) {
    if (busy || pending.current) return;
    try {
      skjoldDomene(domain);
    } catch {
      return tell(feiltekst["ugyldig-adresse"]);
    }
    const controller = new AbortController();
    pending.current = controller;
    wait(true);
    tell("");
    const stop = () => {
      if (pending.current === controller) pending.current = null;
      wait(false);
    };
    try {
      if (domain !== saved.current) {
        // En lesing som er i gang, skal ikke legge tilbake det gamle domenet.
        await reading.current;
        saved.current = await velgDomene(domain);
        // Feltet blir stående, så en skrivefeil kan rettes.
        change(true);
        setKnown(saved.current);
      }
    } catch {
      stop();
      return tell(feiltekst["lagring-feilet"]);
    }
    if (controller.signal.aborted) return stop();
    if (!canPair) {
      stop();
      return tell(feiltekst["ikke-pa-enheten"]);
    }
    try {
      const visKode = (kode: string, domene: string, kjennemerke: string) =>
        new Promise<boolean>((svar) => show({ kode, domene, kjennemerke, svar }));
      if ((await par(domain, { visKode }, controller.signal)) === "innlogget") {
        success();
        await save();
        await paired();
      }
    } catch (feil) {
      if (!controller.signal.aborted)
        tell(feiltekst[feil instanceof InnloggingFeil ? feil.kode : "ingen-kontakt"]);
    } finally {
      show(null);
      stop();
    }
  }
  const theme = palette(!dark);
  const page = dark ? "#18171b" : "#fffaf4";
  const ink = dark ? "#ffffff" : "#16161a";
  const soft = dark ? "#bcbcc6" : "#55556a";
  const safe = { top, bottom, dark, ink, soft };
  return (
    <Theme.Provider value={theme}>
      <View style={{ flex: 1, backgroundColor: page }}>
        <StatusBar barStyle={dark || step !== "start" ? "light-content" : "dark-content"} />
        {step === "start" ? (
          <Start
            {...safe}
            connected={connected}
            enter={() => void enter()}
            other={() => open("setup")}
            demo={() => (connected ? demo() : open("demo"))}
          />
        ) : (
          <ScrollView
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(22, bottom + 8) }}
          >
            <Cover top={top} />
            <View style={styles.entry}>
              <Button
                label="Tilbake"
                style={{ alignSelf: "flex-start" }}
                on={() => open(step === "prefs" ? "setup" : step === "own" ? "server" : "start")}
              >
                <View
                  style={[
                    styles.back,
                    {
                      backgroundColor: dark ? "#ffffff10" : "#fe674c14",
                      borderColor: dark ? "#ffffff18" : "#16161a14",
                    },
                  ]}
                >
                  <ArrowLeft size={18} color={ink} />
                  <T bold size={14} color={ink}>
                    Tilbake
                  </T>
                </View>
              </Button>
              {(step === "setup" || step === "prefs") && (
                <View style={{ gap: 8 }}>
                  <T size={12.5} color={soft}>
                    Skjold Finans · {step === "setup" ? 1 : 2} av 2
                  </T>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    {[0, 1].map((i) => (
                      <View
                        key={i}
                        style={{
                          flex: 1,
                          height: 4,
                          borderRadius: 2,
                          backgroundColor:
                            i === 0 || step === "prefs" ? accent : dark ? "#ffffff24" : "#16161a1c",
                        }}
                      />
                    ))}
                  </View>
                </View>
              )}
              {step === "setup" && (
                <>
                  <Heading ink={ink} soft={soft} title="Velg valuta" text="Hvilken valuta bruker du til daglig?" />
                  {setup.map(([name, help, mark]) => (
                    <Choice
                      key={name}
                      dark={dark}
                      ink={ink}
                      soft={soft}
                      title={name}
                      help={help}
                      selected={choices.setup === name}
                      icon={
                        <T bold size={17} color={accent}>
                          {mark}
                        </T>
                      }
                      on={() => {
                        pick({ ...choices, setup: name });
                        open("prefs");
                      }}
                    />
                  ))}
                </>
              )}
              {step === "prefs" && (
                <>
                  <Heading ink={ink} soft={soft} title="Budsjett" text="Hvor ofte vil du starte et nytt budsjett?" />
                  {prefs.map(([name, help, Icon]) => (
                    <Choice
                      key={name}
                      dark={dark}
                      ink={ink}
                      soft={soft}
                      title={name}
                      help={help}
                      selected={choices.prefs === name}
                      icon={<Icon size={21} color={accent} />}
                      on={() => {
                        pick({ ...choices, prefs: name });
                        open(connected ? "own" : "server");
                      }}
                    />
                  ))}
                </>
              )}
              {step === "server" && (
                <>
                  <Heading
                    ink={ink}
                    soft={soft}
                    title="Koble til Skjold OS"
                    text={
                      known !== "" && !changing
                        ? "Innloggingen åpnes i nettleseren."
                        : "Skriv inn adressen til din Skjold Cloud. Innloggingen åpnes i nettleseren."
                    }
                  />
                  {known !== "" && !changing ? (
                    <View style={{ gap: 2 }}>
                      <T bold size={13} color={soft}>
                        Skjold-domene
                      </T>
                      <T bold size={17} color={ink}>
                        {known ? known.replace(/^https:\/\//, "") : " "}
                      </T>
                    </View>
                  ) : (
                  <View style={{ gap: 8 }}>
                    <T bold size={13} color={ink}>
                      Skjold-domene
                    </T>
                    <TextInput
                      value={address}
                      onChangeText={(v) => {
                        typing.current = true;
                        tell("");
                        type(v);
                      }}
                      editable={!busy}
                      accessibilityLabel="Skjold-domene"
                      placeholder="https://skjold.local:8443"
                      placeholderTextColor={dark ? "#8f8f9b" : "#8a8a96"}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="off"
                      keyboardType="url"
                      returnKeyType="go"
                      onSubmitEditing={() => void connect()}
                      style={[
                        styles.field,
                        {
                          color: ink,
                          backgroundColor: dark ? "#26262c" : "#ffffff",
                          borderColor: dark ? "#ffffff14" : "#16161a14",
                        },
                      ]}
                    />
                  </View>
                  )}
                  {code ? (
                    <View style={{ gap: 12 }} accessibilityLiveRegion="polite">
                      <T size={15} color={soft} style={{ lineHeight: 22 }}>
                        Skriv inn koden på {code.domene} og gå tilbake til appen. Den er gyldig i tre minutter.
                        {!!code.kjennemerke && " Avbryt hvis kjennemerket der er et annet."}
                      </T>
                      <T bold size={34} color={ink} style={{ letterSpacing: 6, textAlign: "center" }}>
                        {code.kode}
                      </T>
                      {!!code.kjennemerke && (
                        <T size={13} color={soft} style={{ textAlign: "center", lineHeight: 19 }}>
                          Serverens kjennemerke: {code.kjennemerke}
                        </T>
                      )}
                      <Primary
                        dark={dark}
                        on={() => {
                          code.svar(true);
                          show(null);
                        }}
                      >
                        Åpne Skjold OS
                      </Primary>
                      <Plain ink={ink} on={() => open("server")}>
                        Avbryt
                      </Plain>
                    </View>
                  ) : (
                    <Primary dark={dark} disabled={busy || known === undefined} on={() => void connect()}>
                      {busy ? "Venter på godkjenning …" : "Fortsett med Skjold OS →"}
                    </Primary>
                  )}
                  {!!known && !changing && !busy && !code && (
                    <Plain
                      ink={ink}
                      on={() => {
                        typing.current = true;
                        tell("");
                        change(true);
                      }}
                    >
                      Bytt domene
                    </Plain>
                  )}
                  {!!modul && (
                    <Plain ink={ink} on={() => {
                      void save();
                      open("own");
                    }}>
                      Bruk lokal server
                    </Plain>
                  )}
                </>
              )}
              {step === "own" && !!modul && (
                <Own
                  modul={modul}
                  run={run}
                  busy={syncing}
                  connected={connected}
                  dark={dark}
                  ink={ink}
                  soft={soft}
                  done={demo}
                  back={() => open("server")}
                />
              )}
              {step === "demo" && (
                <>
                  <Heading
                    ink={ink}
                    soft={soft}
                    title="Prøv Skjold Finans"
                    text="Demomodus · Ingen valg sendes til serveren."
                  />
                  <Primary dark={dark} on={demo}>
                    Åpne demo
                  </Primary>
                  <Plain ink={ink} on={() => open("start")}>
                    Avslutt demo
                  </Plain>
                </>
              )}
              {!!(problem || ((step === "server" || step === "own") && error)) && (
                <View accessibilityRole="alert">
                  <T size={14} color={dark ? "#ffb4a6" : "#a52c1c"} style={{ textAlign: "center" }}>
                    {problem || error}
                  </T>
                </View>
              )}
            </View>
            <View style={{ flex: 1, minHeight: 24 }} />
            <T size={12.5} color={soft} style={{ textAlign: "center" }}>
              Skjold · Valgene lagres på denne enheten
            </T>
          </ScrollView>
        )}
      </View>
    </Theme.Provider>
  );
}

// Finner Finans-serveren og om den tilbyr Skjold-innlogging. Brukes også i profilen.
function useServer(modul: Modul, connected: boolean) {
  const [origin, select] = useState("");
  const [status, set] = useState("");
  useEffect(() => {
    let active = true;
    if (connected) {
      tilkobletServer(modul).then((v) => {
        if (active) select(v);
      });
      return () => {
        active = false;
      };
    }
    set("");
    if (!origin) return;
    const timer = setTimeout(
      () =>
        finnEgenServer(modul, origin).then((v) => {
          if (active) set(v);
        }),
      400,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [origin, connected]);
  const hint = !origin
    ? "Skriv inn HTTPS-adressen til Finans-serveren din."
    : status === "klar"
      ? "Koble kontoen under Innstillinger → Skjold Cloud i Lab."
      : status in feiltekst
        ? feiltekst[status as keyof typeof feiltekst]
        : "Sjekker serveren …";
  return { origin, status, hint, type: (v: string) => (set(""), select(v.trim())) };
}

function Own({
  modul,
  run,
  busy,
  connected,
  dark,
  ink,
  soft,
  done,
  back,
}: {
  modul: Modul;
  run: (credentials?: Record<string, string>) => Promise<void>;
  busy: boolean;
  connected: boolean;
  dark: boolean;
  ink: string;
  soft: string;
  done: () => void;
  back: () => void;
}) {
  const server = useServer(modul, connected);
  if (connected)
    return (
      <>
        <Heading
          ink={ink}
          soft={soft}
          title="Tilkoblet Skjold Finans"
          text={(server.origin ? server.origin + " · " : "") + "Henter kjøp og bilagsstatus. Lokale endringer blir på telefonen."}
        />
        <Primary dark={dark} on={done}>
          Fortsett til Finans
        </Primary>
        <Plain ink={ink} on={() => void (busy || run())}>
          {busy ? "Vent litt …" : "Koble fra og vis lokale data"}
        </Plain>
      </>
    );
  return (
    <>
      <Heading
        ink={ink}
        soft={soft}
        title="Bruk lokal server"
        text="Koble rett til Finans-serveren din. Innloggingen åpnes i systemets innloggingsvindu."
      />
      <View style={{ gap: 8 }}>
        <T bold size={13} color={ink}>
          Serveradresse
        </T>
        <TextInput
          value={server.origin}
          onChangeText={server.type}
          editable={!busy}
          accessibilityLabel="Serveradresse"
          placeholder="https://finans.eksempel.no"
          placeholderTextColor={dark ? "#8f8f9b" : "#8a8a96"}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          keyboardType="url"
          style={[
            styles.field,
            {
              color: ink,
              backgroundColor: dark ? "#26262c" : "#ffffff",
              borderColor: dark ? "#ffffff14" : "#16161a14",
            },
          ]}
        />
      </View>
      <Primary dark={dark} disabled={busy || server.status !== "klar"} on={() => void run({ origin: server.origin })}>
        {busy ? "Kobler til …" : "Koble til"}
      </Primary>
      <T size={13} color={soft}>
        {server.hint}
      </T>
      <Plain ink={ink} on={back}>
        Tilbake til Skjold Cloud
      </Plain>
    </>
  );
}

// Kontopanelet i profilen. Innlogging skjer alltid på Skjold-siden.
export function FinanceAccount({
  modul,
  connected,
  busy,
  error,
  login,
  logout,
}: {
  modul: Modul;
  connected: boolean;
  busy: boolean;
  error: string;
  login: () => void;
  logout: () => void;
}) {
  const server = useServer(modul, connected);
  const theme = React.useContext(Theme);
  return (
    <View style={{ gap: 10 }}>
      <T bold>{connected ? "Tilkoblet Skjold Finans" : "Skjold Finans"}</T>
      <T color={theme.gray} size={13}>
        {connected
          ? (server.origin ? server.origin + " · " : "") + "Henter kjøp og bilagsstatus. Lokale endringer blir på telefonen."
          : "Du bruker lokale data på telefonen."}
      </T>
      {connected ? (
        <Button on={() => void (busy || logout())}>
          <T bold color={theme.blue} style={{ paddingVertical: 12 }}>
            {busy ? "Vent litt …" : "Koble fra og vis lokale data"}
          </T>
        </Button>
      ) : (
        <SkjoldLoginKnapp laster={busy} onPress={login} hint="Åpner innloggingen for Skjold Finans." />
      )}
      {!!error && <T size={14}>{error}</T>}
    </View>
  );
}

function Heading({ title, text, ink, soft }: { title: string; text: string; ink: string; soft: string }) {
  return (
    <View style={{ gap: 7 }}>
      <View accessibilityRole="header">
        <T bold size={30} color={ink}>
          {title}
        </T>
      </View>
      <T size={15} color={soft} style={{ lineHeight: 22 }}>
        {text}
      </T>
    </View>
  );
}

function Primary({ children, on, dark, disabled }: { children: string; on: () => void; dark: boolean; disabled?: boolean }) {
  return (
    <Button on={on} disabled={disabled}>
      <View style={[styles.primary, { backgroundColor: dark ? "#fafafa" : "#1f1f25", opacity: disabled ? 0.7 : 1 }]}>
        <T bold size={16} color={dark ? "#16161a" : "#ffffff"}>
          {children}
        </T>
      </View>
    </Button>
  );
}

function Plain({ children, on, ink }: { children: string; on: () => void; ink: string }) {
  return (
    <Button on={on}>
      <View style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
        <T bold size={14.5} color={ink}>
          {children}
        </T>
      </View>
    </Button>
  );
}

function Choice({
  title,
  help,
  icon,
  on,
  selected,
  dark,
  ink,
  soft,
}: {
  title: string;
  help: string;
  icon: React.ReactNode;
  on: () => void;
  selected: boolean;
  dark: boolean;
  ink: string;
  soft: string;
}) {
  return (
    <Button on={on} selected={selected} label={title + ". " + help}>
      <View
        style={[
          styles.choice,
          {
            backgroundColor: dark ? "#29292f" : "#ffffff",
            borderColor: selected ? accent : dark ? "#ffffff14" : "#16161a14",
          },
        ]}
      >
        <View style={[styles.mark, { backgroundColor: dark ? "#3a2422" : "#fe674c1f" }]}>{icon}</View>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold size={16} color={ink}>
            {title}
          </T>
          <T size={12.5} color={soft}>
            {help}
          </T>
        </View>
        <ChevronRight size={18} color={soft} />
      </View>
    </Button>
  );
}

// Toppfeltet på trinnene: scenefargen går helt ut bak statusfeltet.
function Cover({ top }: { top: number }) {
  const { width } = useWindowDimensions();
  const height = top + 197;
  return (
    <View style={{ height, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: "hidden" }}>
      <LinearGradient
        colors={[scene, "#381e20"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="glow" cx="40%" cy="105%" rx="76%" ry="76%">
            <Stop offset="0" stopColor={accent} stopOpacity={1} />
            <Stop offset="1" stopColor={accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} fill="url(#glow)" />
        <Circle cx={width * 0.3} cy={height + 150} r={width * 0.78} stroke="#ffffff22" strokeWidth={1} fill="none" />
        <Circle cx={width * 0.95} cy={height + 60} r={width * 0.62} stroke="#ffffff1c" strokeWidth={1} fill="none" />
      </Svg>
      <View style={{ position: "absolute", left: 0, right: 0, top: top + 62, alignItems: "center" }}>
        <Svg width={200} height={112} viewBox="0 0 200 112" accessibilityElementsHidden importantForAccessibility="no">
          <Rect x={8} y={12} width={118} height={86} rx={12} fill="#ffdb79" transform="rotate(-8 67 55)" />
          <Rect x={22} y={40} width={24} height={17} rx={5} fill="#24243a" transform="rotate(-8 67 55)" />
          <Rect x={62} y={8} width={130} height={84} rx={12} fill="#24243a" transform="rotate(4 127 50)" />
          <Path
            d="M80 62l22-17 16 8 26-20"
            stroke="#68cfab"
            strokeWidth={4.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            transform="rotate(4 127 50)"
          />
          <Circle cx={164} cy={27} r={9} fill={accent} transform="rotate(4 127 50)" />
          <Circle cx={175} cy={27} r={9} fill="#ffdb79" transform="rotate(4 127 50)" />
        </Svg>
      </View>
      <View style={{ position: "absolute", top: top + 15, left: 20, right: 20, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Brand />
      </View>
    </View>
  );
}

function Brand() {
  return (
    <View style={styles.brand}>
      <FinanceIcon size={26} />
      <T bold size={17} color="#ffffff">
        Finans
      </T>
    </View>
  );
}

function Cards({ width }: { width: number }) {
  const w = width * 0.66;
  const h = w * 0.72;
  const card = { position: "absolute" as const, width: w, height: h, borderRadius: w * 0.083, padding: w * 0.07, overflow: "hidden" as const };
  // Kortene svever som i Studio: 5 sekunder hver vei. Står stille ved redusert bevegelse.
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduced) => {
        if (!active || reduced) return;
        const move = (toValue: number) =>
          Animated.timing(drift, { toValue, duration: 5000, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== "web" });
        loop = Animated.loop(Animated.sequence([move(1), move(0)]));
        loop.start();
      });
    return () => {
      active = false;
      loop?.stop();
    };
  }, []);
  const u = width / 100;
  return (
    <Animated.View
      style={{
        width: w * 1.08,
        height: h * 1.2,
        transform: [
          { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: [2 * u, -2 * u] }) },
          { rotate: drift.interpolate({ inputRange: [0, 1], outputRange: ["-4deg", "3deg"] }) },
        ],
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <LinearGradient
        colors={[accent, "#282249"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[card, { left: w * 0.06, top: 0, transform: [{ rotate: "-10deg" }] }]}
      />
      <LinearGradient
        colors={["#32303f", "#13111e"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[card, { left: 0, top: h * 0.2, justifyContent: "space-between", borderWidth: 1, borderColor: "#ffffff30", transform: [{ rotate: "9deg" }] }]}
      >
        <T bold size={w * 0.07} color="#ffffff">
          Finans
        </T>
        <T bold size={w * 0.052} color="#ffffff" style={{ letterSpacing: w * 0.012, marginBottom: h * 0.18 }}>
          ••••  ••••  4821
        </T>
      </LinearGradient>
    </Animated.View>
  );
}

function Start({
  top,
  bottom,
  dark,
  ink,
  soft,
  connected,
  enter,
  other,
  demo,
}: {
  top: number;
  bottom: number;
  dark: boolean;
  ink: string;
  soft: string;
  connected: boolean;
  enter: () => void;
  other: () => void;
  demo: () => void;
}) {
  const size = useWindowDimensions();
  const width = Math.min(size.width, 520);
  const u = width / 393;
  // Tilkoblet: en knapp for å lukke. Demo har egen diskret lenke nederst.
  const pill = connected ? (
    <Button on={demo}>
      <View style={[styles.demo, { backgroundColor: dark ? "#88888833" : "#16161a1f" }]}>
        <T bold size={14} color={dark ? "#ffffff" : "#16161a"}>
          Lukk
        </T>
      </View>
    </Button>
  ) : null;
  // Demo finnes for iPhone og iPad. Android har ingen inngang.
  const try_ = !connected && Platform.OS !== "android" && (
    <Button on={demo}>
      <View style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
        <T size={13} color={dark ? "#ffffffb0" : soft}>
          Prøv demo
        </T>
      </View>
    </Button>
  );
  const more = (
    <Button on={other}>
      <View style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
        <T bold size={14.5} color={ink}>
          Andre måter å komme i gang på
        </T>
      </View>
    </Button>
  );
  const foot = { paddingHorizontal: 24, paddingBottom: Math.max(14, bottom + 6), gap: 4 };
  if (!dark)
    return (
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <LinearGradient
          colors={["#ff6f52", "#de5a41"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ paddingTop: top + 20, paddingBottom: 44, borderBottomLeftRadius: 36, borderBottomRightRadius: 36, alignItems: "center" }}
        >
          <View style={[styles.top, { marginBottom: 46 }]}>
            <View style={[styles.brand, { backgroundColor: "#1b1b22" }]}>
              <FinanceIcon size={26} />
              <T bold size={17} color="#ffffff">
                Finans
              </T>
            </View>
            {pill}
          </View>
          <Cards width={width} />
        </LinearGradient>
        <View style={{ paddingHorizontal: 24, paddingTop: 30, gap: 8 }}>
          <View accessibilityRole="header">
            <T bold size={31} color={ink}>
              Full oversikt hver dag
            </T>
          </View>
          <T size={15} color={soft}>
            Følg utgifter, sparing og budsjett på ett sted.
          </T>
        </View>
        <View style={{ flex: 1, minHeight: 28 }} />
        <View style={foot}>
          <Slide dark={false} on={enter} />
          {more}
          {try_}
        </View>
      </ScrollView>
    );
  const big = { fontSize: 55 * u, lineHeight: 60 * u, letterSpacing: -3.4 * u };
  const row = { flexDirection: "row" as const, alignItems: "center" as const, gap: 12 * u };
  return (
    <View style={{ flex: 1 }}>
      <LinearGradient
        colors={["#090b14", scene, "#090b14"]}
        locations={[0, 0.65, 1]}
        start={{ x: 0.55, y: 0 }}
        end={{ x: 0.45, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + 20 }}>
        <View style={styles.top}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
            <FinanceIcon size={30} />
            <T bold size={22} color="#ffffff">
              Finans
            </T>
          </View>
          {pill}
        </View>
        <View
          style={{ paddingHorizontal: 24, paddingTop: 12 }}
          accessible
          accessibilityRole="header"
          accessibilityLabel="Full oversikt hver dag"
        >
          <View style={row}>
            <T bold color="#ffffff" style={big}>
              Full
            </T>
            <View style={[styles.word, { height: 51 * u, minWidth: 122 * u, backgroundColor: "#f8f6ff" }]}>
              <T bold size={35 * u} color="#11131a">
                kr
              </T>
            </View>
          </View>
          <View style={row}>
            <View style={[styles.word, { height: 51 * u, width: 51 * u, backgroundColor: accent }]}>
              <ArrowUpRight size={30 * u} color="#11131a" strokeWidth={2.6} />
            </View>
            <T bold color="#ffffff" style={big}>
              oversikt
            </T>
          </View>
          <T bold color="#ffffff" style={big}>
            hver dag
          </T>
        </View>
        <View style={{ flex: 1, minHeight: 300 * u, alignItems: "center", justifyContent: "center" }}>
          <Cards width={width} />
        </View>
        <View style={foot}>
          {more}
          <Slide dark on={enter} />
          {try_}
        </View>
      </ScrollView>
    </View>
  );
}

// Dra håndtaket mot høyre, eller trykk. Skjermlesere får en vanlig knapp.
function Slide({ on, dark }: { on: () => void; dark: boolean }) {
  const x = useRef(new Animated.Value(0)).current;
  const [track, measure] = useState(0);
  const [handle, fit] = useState(0);
  const travel = Math.max(0, track - handle - 10);
  const state = useRef({ travel, on });
  state.current = { travel, on };
  const passed = useRef(false);
  const responder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: () => {
        passed.current = false;
        dragStart();
      },
      onPanResponderMove: (_, g) => {
        const { travel } = state.current;
        x.setValue(Math.max(0, Math.min(travel, g.dx)));
        // Ett klikk når håndtaket er dratt langt nok.
        if (!passed.current && travel > 0 && g.dx > travel * 0.8) {
          passed.current = true;
          tick();
        }
      },
      onPanResponderRelease: (_, g) => {
        const done = state.current.travel > 0 && g.dx > state.current.travel * 0.8;
        Animated.timing(x, { toValue: 0, duration: 160, useNativeDriver: true }).start();
        if (!done) return;
        gestureEnd();
        state.current.on();
      },
      onPanResponderTerminate: () => x.setValue(0),
    }),
  ).current;
  return (
    <View
      onLayout={(e) => measure(e.nativeEvent.layout.width)}
      style={[styles.slide, { backgroundColor: dark ? "#ffffff32" : "#1f1f25" }]}
      {...responder.panHandlers}
    >
      <View style={styles.arrows} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {[1, 0.55, 0.3].map((o) => (
          <ChevronRight key={o} size={20} color="#ffffff" style={{ opacity: o, marginLeft: -4 }} />
        ))}
      </View>
      <Animated.View style={{ alignSelf: "flex-start", transform: [{ translateX: x }] }} onLayout={(e) => fit(e.nativeEvent.layout.width)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Logg inn med Skjold"
          accessibilityHint="Åpner valg av Skjold OS-server."
          onPress={on}
          style={styles.handle}
        >
          <SkjoldKontoMerke hoyde={16} farge="#101014" midt="#D9A441" />
          <T bold size={16.5} color="#101014">
            Logg inn med Skjold
          </T>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { paddingHorizontal: 24, paddingTop: 22, gap: 16, maxWidth: 520, width: "100%", alignSelf: "center" },
  back: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingLeft: 12, paddingRight: 16, borderRadius: 24, borderWidth: 1 },
  field: { minHeight: 54, borderRadius: 16, borderWidth: 1, paddingHorizontal: 18, fontSize: 16, fontFamily: "Medium" },
  primary: { minHeight: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  choice: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 66, borderRadius: 20, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 12 },
  mark: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  brand: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 40, paddingLeft: 9, paddingRight: 14, borderRadius: 40, backgroundColor: "#090916a8" },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", alignSelf: "stretch", paddingHorizontal: 24 },
  demo: { minHeight: 39, paddingHorizontal: 14, borderRadius: 30, justifyContent: "center" },
  word: { borderRadius: 80, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  slide: { minHeight: 67, borderRadius: 40, padding: 5, justifyContent: "center" },
  arrows: { position: "absolute", right: 22, flexDirection: "row", alignItems: "center" },
  handle: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 57, paddingHorizontal: 30, borderRadius: 30, backgroundColor: "#ffffff" },
});
