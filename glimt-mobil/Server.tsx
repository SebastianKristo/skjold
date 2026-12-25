import React, { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import Svg, {
  Defs,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { ArrowLeft, ChevronRight } from "lucide-react-native";
import App from "./App";
import { Core, connect, type Client } from "./Core";
import { LaunchMark } from "./LaunchMark";
import { Avbrutt, InnloggingFeil, type Paring } from "./Innlogging";
import { innlogging } from "./InnloggingApp";
import { feiltekst } from "./InnloggingTekst";

// Appens egen oppstart, velkomst og innlogging etter Studio-fasiten
// (Oppstart.html, Velkomst.html og Innlogging.html i Skjold-OS/Studio).
// Passord skrives aldri her. Godkjenningen skjer i systemnettleseren hos
// Skjold OS, og appen får bare en appavgrenset enhetstilgang tilbake.
type Step = "welcome" | "start" | "resume" | "server" | "pair" | "code";
const accent = "#ff8050";
const arm = "M37 81V41A25 25 0 0 1 87 41V54H76V41A14 14 0 0 0 48 41V81Z";
const star =
  "M70 56Q72 50 74 56Q77 67 88 70Q94 72 88 74Q77 77 74 88Q72 94 70 88Q67 77 56 74Q50 72 56 70Q67 67 70 56Z";

function GlimtMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 144 144">
      <Defs>
        <RadialGradient id="entryCore" cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor="#fff8db" />
          <Stop offset="48%" stopColor="#ffcf5c" />
          <Stop offset="100%" stopColor="#ff803e" />
        </RadialGradient>
      </Defs>
      {[0, 90, 180, 270].map((turn) => (
        <Path
          key={turn}
          d={arm}
          fill="#ff784a"
          transform={"rotate(" + turn + " 72 72)"}
        />
      ))}
      <Path d={star} fill="url(#entryCore)" />
    </Svg>
  );
}
function SkjoldBars({ ink }: { ink: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
      {[9, 14, 18, 14, 9].map((height, i) => (
        <View
          key={i}
          style={{
            width: 3.5,
            height,
            borderRadius: 3,
            backgroundColor: i === 2 ? "#ffca58" : ink,
          }}
        />
      ))}
    </View>
  );
}

function Entry() {
  const dark = useColorScheme() !== "light";
  const insets = useSafeAreaInsets();
  const [fonts, fontError] = useFonts({ Manrope: require("./Manrope.ttf") });
  const [step, go] = useState<Step>("welcome");
  const [own, setOwn] = useState(false);
  const [saved, setSaved] = useState("");
  const [local, setLocal] = useState("");
  const [host, setHost] = useState("");
  const [base, setBase] = useState("");
  const [code, setCode] = useState("");
  const [msg, status] = useState("");
  const [demo, setDemo] = useState(false);
  const [client, session] = useState<Client | null>(null);
  const [busy, wait] = useState(false);
  const [pairing, setPairing] = useState<Paring | null>(null);
  const pending = useRef<AbortController | null>(null);
  const exit = useRef(() => {});
  useEffect(() => {
    innlogging
      .lagret()
      .then((l) => {
        setSaved(l.skjold);
        setLocal(l.lokal);
        setHost(l.skjold);
        return innlogging.gjenoppta();
      })
      .then(async (t) => {
        if (!t) return;
        session(
          await connect(
            t.base,
            t.token,
            () => exit.current(),
            t.os,
            () => innlogging.loggUt(t),
          ),
        );
      })
      .catch(() => {});
    return () => pending.current?.abort();
  }, []);

  const ink = dark ? "#fafafb" : "#17181a";
  const muted = dark ? "#b2b6c0" : "#566271";
  const panel = dark ? "#242629" : "#ffffff";
  const border = dark ? "#ffffff17" : "#1723371c";
  const ground = dark ? "#151618" : "#fffaf3";
  const font = { fontFamily: "Manrope" } as const;

  if (demo)
    return (
      <View
        style={{ flex: 1, backgroundColor: "#111", paddingTop: insets.top }}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => setDemo(false)}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text style={[font, { color: "white", paddingHorizontal: 14 }]}>
            ‹ Tilbake til innlogging
          </Text>
        </Pressable>
        <App />
      </View>
    );
  if (client)
    return (
      <Core.Provider value={client}>
        <App />
      </Core.Provider>
    );
  if (!fonts && !fontError)
    return <View style={{ flex: 1, backgroundColor: ground }} />;

  function reset(text = "") {
    pending.current?.abort();
    pending.current = null;
    session(null);
    setPairing(null);
    setBase("");
    setCode("");
    status(text);
    go(text ? "server" : "welcome");
  }
  const expired = () => reset("Logg inn igjen for å fortsette.");
  exit.current = expired;

  const fail = (e: unknown) =>
    e instanceof InnloggingFeil ? feiltekst[e.kode] : "Tilkobling mislyktes.";
  async function proceed() {
    const ac = new AbortController();
    pending.current?.abort();
    pending.current = ac;
    // Tidsfristene stopper kallet. Brukerens egen avbrytelse gir ingen melding.
    let late: "ingen-kontakt" | "utlopt" | "" = "";
    const stop = (why: typeof late) => () => {
      late = why;
      ac.abort();
    };
    const first = setTimeout(stop("ingen-kontakt"), 12000);
    let whole: ReturnType<typeof setTimeout> | undefined;
    wait(true);
    status(own ? "Sjekker Glimt …" : "Kontakter Skjold OS …");
    try {
      if (!own) {
        const p = await innlogging.startSkjold(host, ac.signal);
        clearTimeout(first);
        whole = setTimeout(stop("utlopt"), 185000);
        setPairing(p);
        status("");
        wait(false);
        go("pair");
        const t = await innlogging.ventSkjold(p, ac.signal);
        status("Kobler til Glimt …");
        const c = await connect(t.base, t.token, expired, t.os, () =>
          innlogging.loggUt(t),
        );
        setSaved(p.domene);
        setPairing(null);
        status("");
        session(c);
        return;
      }
      const l = await innlogging.startLokal(host, ac.signal);
      await Linking.openURL(l.lenke);
      setBase(l.base);
      status("");
      go("code");
    } catch (e) {
      if (pending.current !== ac) return;
      setPairing(null);
      go("server");
      status(
        e instanceof Avbrutt
          ? late
            ? feiltekst[late]
            : ""
          : e instanceof InnloggingFeil
            ? feiltekst[e.kode]
            : e instanceof Error && e.message
              ? e.message
              : feiltekst["ingen-kontakt"],
      );
    } finally {
      clearTimeout(first);
      clearTimeout(whole);
      if (pending.current === ac) {
        pending.current = null;
        wait(false);
      }
    }
  }
  async function exchange() {
    wait(true);
    status("Kobler til …");
    try {
      const t = await innlogging.byttLokal(base, code);
      const c = await connect(t.base, t.token, expired, "", () =>
        innlogging.loggUt(t),
      );
      setCode("");
      status("");
      session(c);
    } catch (e) {
      status(
        e instanceof Error && !(e instanceof InnloggingFeil) && e.message
          ? e.message
          : fail(e),
      );
    } finally {
      wait(false);
    }
  }

  const primary = (title: string, onPress: () => void, off = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy || off }}
      disabled={busy || off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primary,
        {
          backgroundColor: dark ? "#fafafa" : "#18191c",
          opacity: busy || off ? 0.55 : pressed ? 0.86 : 1,
        },
      ]}
    >
      <Text
        style={[
          font,
          styles.primaryText,
          { color: dark ? "#131519" : "#ffffff" },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
  const option = (title: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: panel,
          borderColor: border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text style={[font, { color: ink, fontSize: 15, fontWeight: "600" }]}>
        {title}
      </Text>
      <ChevronRight color={ink} size={18} />
    </Pressable>
  );
  const link = (title: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
      style={styles.link}
    >
      <Text style={[font, { color: ink, fontSize: 14, fontWeight: "600" }]}>
        {title}
      </Text>
    </Pressable>
  );
  const back = (onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Tilbake"
      onPress={onPress}
      style={[styles.back, { backgroundColor: panel, borderColor: border }]}
    >
      <ArrowLeft color={ink} size={18} />
      <Text style={[font, { color: ink, fontSize: 14, fontWeight: "600" }]}>
        Tilbake
      </Text>
    </Pressable>
  );
  const message = !!msg && (
    <Text
      accessibilityLiveRegion="polite"
      style={[font, { color: muted, fontSize: 14, lineHeight: 20 }]}
    >
      {msg}
    </Text>
  );
  const brand = (chip: boolean) => (
    <View
      style={[
        styles.brand,
        chip && { backgroundColor: "#211d22", paddingHorizontal: 12 },
      ]}
    >
      <GlimtMark size={26} />
      <Text style={[font, { color: "white", fontSize: 17, fontWeight: "700" }]}>
        Glimt
      </Text>
    </View>
  );
  const skjold = () => {
    setOwn(false);
    status("");
    if (saved) setHost(saved);
    go(saved ? "resume" : "server");
  };
  const enter = (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Logg inn med Skjold"
        onPress={skjold}
        style={({ pressed }) => [
          styles.slide,
          {
            backgroundColor: dark ? "#ffffff24" : "#1f2024",
            opacity: pressed ? 0.88 : 1,
          },
        ]}
      >
        <View style={styles.slideKnob}>
          <SkjoldBars ink="#17181a" />
          <Text
            maxFontSizeMultiplier={1.3}
            style={[
              font,
              { color: "#17181a", fontSize: 15, fontWeight: "700" },
            ]}
          >
            Logg inn med Skjold
          </Text>
        </View>
        <View style={styles.chevrons}>
          {[0.45, 0.65, 0.85].map((opacity) => (
            <ChevronRight
              key={opacity}
              color="white"
              size={18}
              style={{ opacity }}
            />
          ))}
        </View>
      </Pressable>
    </View>
  );
  const moreLink = (color: string) => (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          status("");
          go("start");
        }}
        style={styles.link}
      >
        <Text style={[font, { color, fontSize: 14, fontWeight: "600" }]}>
          Andre måter å komme i gang på
        </Text>
      </Pressable>
    </>
  );
  // Demo er bare for iPhone og iPad, som en diskret lenke nederst på første skjerm.
  const demoLink = (color: string) =>
    Platform.OS !== "android" && (
      <Pressable
        accessibilityRole="button"
        onPress={() => setDemo(true)}
        style={styles.link}
      >
        <Text style={[font, { color, fontSize: 13, opacity: 0.7 }]}>
          Prøv demo
        </Text>
      </Pressable>
    );
  const column = {
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
  } as const;
  const edge = {
    paddingLeft: 24 + insets.left,
    paddingRight: 24 + insets.right,
  };

  if (step === "welcome")
    return dark ? (
      <View style={{ flex: 1, backgroundColor: "#0e0e12" }}>
        <StatusBar style="light" />
        <LinearGradient
          colors={["#2a1518", "#3a1a1c", "#86382a", "#3b1d1f", "#0e0e12"]}
          locations={[0, 0.28, 0.66, 0.86, 1]}
          style={StyleSheet.absoluteFill}
        />
        <ScrollView
          contentContainerStyle={[
            column,
            edge,
            {
              flexGrow: 1,
              paddingTop: insets.top + 22,
              paddingBottom: insets.bottom + 26,
            },
          ]}
        >
          {brand(false)}
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.25}
            style={[font, styles.hero, { color: "white" }]}
          >
            {"Spør\nutforsk\nskap"}
          </Text>
          <View style={styles.center}>
            <GlimtMark size={236} />
          </View>
          {moreLink("white")}
          {enter}
          {demoLink("white")}
        </ScrollView>
      </View>
    ) : (
      <View style={{ flex: 1, backgroundColor: ground }}>
        <StatusBar style="light" />
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            paddingBottom: insets.bottom + 16,
          }}
        >
          <LinearGradient
            colors={["#ff8a5a", "#e98a6c", "#d7673f"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[
              styles.panel,
              edge,
              { paddingTop: insets.top + 14, minHeight: insets.top + 420 },
            ]}
          >
            <View style={column}>{brand(true)}</View>
            <View style={styles.center}>
              <Svg width={300} height={300} style={styles.shade}>
                <Defs>
                  <RadialGradient id="entryShade" cx="50%" cy="56%" r="50%">
                    <Stop offset="0%" stopColor="#5a1d0c" stopOpacity={0.3} />
                    <Stop offset="100%" stopColor="#5a1d0c" stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Rect width={300} height={300} fill="url(#entryShade)" />
              </Svg>
              <View style={{ zIndex: 1 }}>
                <GlimtMark size={236} />
              </View>
            </View>
          </LinearGradient>
          <View style={[column, edge, { flex: 1, paddingTop: 24 }]}>
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={1.4}
              style={[font, styles.title, { color: ink, fontSize: 32 }]}
            >
              Spør utforsk skap
            </Text>
            <Text style={[font, { color: muted, fontSize: 15, marginTop: 8 }]}>
              Start en samtale eller fortsett der du slapp.
            </Text>
            <View style={{ flex: 1, minHeight: 28 }} />
            {enter}
            {moreLink(ink)}
            {demoLink(ink)}
          </View>
        </ScrollView>
      </View>
    );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: ground }}
    >
      <StatusBar style={dark ? "light" : "dark"} />
      {dark && (
        <LinearGradient
          colors={["#151618", "#17171a", "#2a1f1e"]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          column,
          edge,
          {
            flexGrow: 1,
            gap: 12,
            paddingTop: insets.top + 12,
            paddingBottom: insets.bottom + 24,
          },
        ]}
      >
        <Animated.View
          key={step}
          entering={FadeIn.duration(220)}
          style={{ gap: 12 }}
        >
          {back(() => reset())}
          {step === "start" && (
            <>
              <Text
                accessibilityRole="header"
                style={[font, styles.title, { color: ink }]}
              >
                Velg innlogging
              </Text>
              <Text style={[font, styles.lead, { color: muted }]}>
                Velg hvordan du vil koble til Skjold Glimt.
              </Text>
              {option("Logg inn med Skjold", skjold)}
              {option("Finn eller bytt server", () => {
                setOwn(false);
                setHost(saved);
                status("");
                go("server");
              })}
            </>
          )}
          {step === "resume" && (
            <>
              <Text
                accessibilityRole="header"
                style={[font, styles.title, { color: ink }]}
              >
                Velkommen tilbake
              </Text>
              <Text style={[font, styles.lead, { color: muted }]}>
                {"Skjold Glimt kan bruke kontoen fra " + saved + "."}
              </Text>
              {primary("Fortsett →", proceed)}
              {message}
              {link("Bytt domene", () => {
                status("");
                go("server");
              })}
            </>
          )}
          {step === "server" && (
            <>
              <Text
                accessibilityRole="header"
                style={[font, styles.title, { color: ink }]}
              >
                {own ? "Bruk lokal server" : "Finn din Skjold Cloud"}
              </Text>
              <Text style={[font, styles.lead, { color: muted }]}>
                {own
                  ? "Koble rett til Glimt-serveren din, uten Skjold-konto."
                  : "Skriv inn adressen du fikk av servereieren. Godkjenningen skjer i nettleseren hos Skjold OS."}
              </Text>
              <Text style={[font, styles.label, { color: ink }]}>
                {own ? "Serveradresse" : "Skjold-domene"}
              </Text>
              <View
                style={[
                  styles.field,
                  { backgroundColor: panel, borderColor: accent },
                ]}
              >
                <Text style={[font, { color: muted, fontSize: 16 }]}>
                  https://
                </Text>
                <TextInput
                  accessibilityLabel={own ? "Serveradresse" : "Skjold-domene"}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  keyboardType="url"
                  returnKeyType="go"
                  editable={!busy}
                  onSubmitEditing={proceed}
                  placeholder={own ? "glimt.eksempel.no" : "sky.eksempel.no"}
                  placeholderTextColor={dark ? "#7d828c" : "#8a94a2"}
                  value={host}
                  onChangeText={setHost}
                  style={[font, styles.input, { color: ink }]}
                />
              </View>
              {primary(own ? "Koble til" : "Fortsett →", proceed)}
              {message}
              {link(own ? "Tilbake til Skjold Cloud" : "Bruk lokal server", () => {
                // Skjold-domenet og egen server er to ulike adresser.
                if (own) setLocal(host);
                setHost(own ? saved : local);
                setOwn(!own);
                status("");
              })}
            </>
          )}
          {step === "pair" && pairing && (
            <>
              <Text
                accessibilityRole="header"
                style={[font, styles.title, { color: ink }]}
              >
                Godkjenn i Skjold OS
              </Text>
              <Text style={[font, styles.lead, { color: muted }]}>
                {"Åpne " +
                  pairing.os.replace(/^https:\/\//, "") +
                  ", logg inn og skriv inn koden. Gå tilbake til Glimt innen tre minutter."}
              </Text>
              <View
                accessible
                accessibilityLabel={
                  "Koden din er " + pairing.code.split("").join(" ")
                }
                style={[
                  styles.code,
                  { backgroundColor: panel, borderColor: border },
                ]}
              >
                <Text
                  selectable
                  maxFontSizeMultiplier={1.3}
                  style={[font, styles.digits, { color: ink }]}
                >
                  {pairing.code}
                </Text>
              </View>
              {primary("Åpne Skjold OS", () => {
                Linking.openURL(innlogging.godkjenningslenke(pairing)).catch(() =>
                  status("Kunne ikke åpne nettleseren."),
                );
              })}
              <Text
                accessibilityLiveRegion="polite"
                style={[font, { color: muted, fontSize: 14 }]}
              >
                {msg || "Venter på godkjenning …"}
              </Text>
              {link("Avbryt", () => reset())}
            </>
          )}
          {step === "code" && (
            <>
              <Text
                accessibilityRole="header"
                style={[font, styles.title, { color: ink }]}
              >
                Lim inn engangskoden
              </Text>
              <Text style={[font, styles.lead, { color: muted }]}>
                {"Logg inn i nettleseren og kopier koden fra " +
                  base.replace(/^https:\/\//, "") +
                  "."}
              </Text>
              <Text style={[font, styles.label, { color: ink }]}>
                Engangskode
              </Text>
              <View
                style={[
                  styles.field,
                  { backgroundColor: panel, borderColor: accent },
                ]}
              >
                <TextInput
                  accessibilityLabel="Engangskode"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  returnKeyType="go"
                  editable={!busy}
                  onSubmitEditing={exchange}
                  value={code}
                  onChangeText={setCode}
                  style={[font, styles.input, { color: ink }]}
                />
              </View>
              {primary("Koble til", exchange, !code.trim())}
              {message}
            </>
          )}
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default function Server() {
  return (
    <SafeAreaProvider>
      <Entry />
      <LaunchMark />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    minHeight: 250,
    alignItems: "center",
    justifyContent: "center",
  },
  shade: { position: "absolute" },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
    minHeight: 40,
    borderRadius: 20,
  },
  hero: {
    fontSize: 46,
    lineHeight: 50,
    fontWeight: "700",
    letterSpacing: -2,
    marginTop: 18,
  },
  panel: {
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
    paddingBottom: 20,
  },
  title: { fontSize: 26, fontWeight: "700", letterSpacing: -1 },
  lead: { fontSize: 15, lineHeight: 22 },
  label: { fontSize: 13, fontWeight: "700", marginTop: 6 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: 16,
  },
  input: { flex: 1, minHeight: 52, fontSize: 16, paddingVertical: 0 },
  primary: {
    minHeight: 56,
    borderRadius: 28,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { fontSize: 16, fontWeight: "700" },
  option: {
    minHeight: 54,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  link: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  back: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
  },
  slide: {
    minHeight: 68,
    borderRadius: 34,
    padding: 6,
    flexDirection: "row",
    alignItems: "center",
  },
  slideKnob: {
    flexShrink: 1,
    minHeight: 56,
    borderRadius: 28,
    backgroundColor: "white",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 16,
  },
  chevrons: {
    flex: 1,
    minWidth: 70,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 2,
    paddingRight: 14,
  },
  code: {
    minHeight: 92,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  digits: { fontSize: 40, fontWeight: "700", letterSpacing: 8 },
});
