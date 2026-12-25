import {Core,Notes} from "./Core";
import {Alert,Linking} from "react-native";
import { useLayout } from "./layout";
import { Glass } from "./Glass";
import { completeTurn, type Chat } from "./conversations";
import { modelList } from "./models";
import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  Image,
  ScrollView,
  Pressable,
  Switch,
  StyleSheet as S,
  Keyboard,
} from "react-native";
import Animated, {
  FadeInLeft,
  FadeInRight,
  FadeIn,
  FadeOut,
  SlideInDown,
  Easing,
  useReducedMotion,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import {
  Cloud,
  Info,
  UserRound,
  Palette,
  MessagesSquare,
  Boxes,
  Link,
  Shield,
  ChartColumn,
  Search,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  Mic,
  ScanText,
  Cpu,
} from "lucide-react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { SvgXml } from "react-native-svg";
import { marks } from "./marks";

const defaults = {
  useMemory:false, useWeb:false,
  chats: [] as Chat[],
  stars: [] as string[],
  still: false,
  details: false,
  haptics: true,
  name: "Sebastian",
  nickname: "",
  greet: true,
  suggest: true,
  enter: true,
  large: false,
  theme: "Mørkt",
  model: "Auto",
  services: ["OpenAI", "Anthropic", "Google", "Ollama", "Strata", "Splash"],
  cloud: [] as string[],
};
const key = "glimt.design.v2";
export function usePrefs() {
  const client=React.useContext(Core);
  const [values, set] = useState(()=>client?{...defaults,model:client.options[0]?.name||"Velg modell",cloud:client.tools.services?client.grants:[]}:defaults),
    [ready, loaded] = useState(false),
    [error, failed] = useState(false);
  useEffect(() => {
    if(client){loaded(true);return}
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (raw) set({ ...defaults, ...JSON.parse(raw) });
      })
      .catch(() => failed(true))
      .finally(() => loaded(true));
  }, []);
  useEffect(() => {
    if (!client && ready && !error)
      AsyncStorage.setItem(key, JSON.stringify(values)).catch(() =>
        failed(true),
      );
  }, [values, ready, error]);
  return {
    values,
    ready,
    error,
    updateTurn:(id:string,patch:Partial<import("./conversations").Turn>)=>set(old=>({...old,chats:old.chats.map(c=>({...c,turns:c.turns.map(t=>t.id===id?{...t,...patch}:t)}))})),
    complete: (id: string, elapsedMs: number) =>
      set((old) => ({
        ...old,
        chats: old.chats.map((c) => completeTurn(c, id, elapsedMs)),
      })),
    change: (next: Partial<typeof defaults>) =>
      set((old) => ({ ...old, ...next })),
  };
}
const cloud = ["Drive", "Bilder", "Kalender", "Finans"];
const services = [
  "Anthropic",
  "OpenAI",
  "Google",
  "Groq",
  "Ollama",
  "Splash",
  "Strata",
  "oMLX",
  "Neutrino",
  "Mac-OCR",
  "NB-Whisper",
  "Phonon",
];
const categories = [
  "Konto",
  "Utseende",
  "Samtaler",
  "Modeller",
  "Tilkoblinger",
  "Skjold Cloud",
  "Personvern",
  "Forbruk",
  "Om Glimt",
];
const pics: Record<string, number> = {
  "Om Glimt": require("./glimt.png"),
  "Skjold Cloud": require("./cloud.png"),
  Drive: require("./drive.png"),
  Bilder: require("./bilder.png"),
  Kalender: require("./kalender.png"),
};
export function Mark({ name }: { name: string }) {
  const I =
    [
      UserRound,
      Palette,
      MessagesSquare,
      Boxes,
      Link,
      Shield,
      Shield,
      ChartColumn,
    ][categories.indexOf(name)] ||
    (name === "Mac-OCR" ? ScanText : services.indexOf(name) >= 10 ? Mic : Cpu);
  if (pics[name])
    return (
      <Image
        source={pics[name]}
        style={{ width: 34, height: 34, borderRadius: 10 }}
      />
    );
  return (
    <View
      style={{
        width: 34,
        height: 34,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 11,
        backgroundColor: marks[name] ? "white" : "#eeeeff15",
      }}
    >
      {marks[name] ? (
        <SvgXml
          xml={marks[name]}
          width={name === "Finans" ? 34 : 22}
          height={name === "Finans" ? 34 : 22}
          color="#191919"
        />
      ) : (
        <I color="#a68bea" size={21} />
      )}
    </View>
  );
}
export function Preferences({
  initialPage = "",
  dark,
  prefs,
  close,
  saved,
  count,
}: {
  initialPage?: string;
  dark: boolean;
  prefs: ReturnType<typeof usePrefs>;
  close: () => void;
  saved: number;
  count: number;
}) {
  const { rail } = useLayout();
  const { values: v, change } = prefs;
  const client=React.useContext(Core);
  const [saving,save]=useState(false);
  const [page, setPage] = useState(initialPage),
    [query, find] = useState(""),
    [group, filter] = useState(0);
  const reduced = useReducedMotion(),
    ink = dark ? "#f7f6f4" : "#18171a",
    muted = dark ? "#bbb8bd" : "#68636c";
  const card = {
    backgroundColor: dark ? "#1c1b26" : "#ffffff",
    borderColor: dark ? "#ffffff18" : "#19121912",
    borderWidth: 1,
    borderRadius: 21,
    padding: 15,
    gap: 10,
  };
  const row = { flexDirection: "row", alignItems: "center", gap: 10 } as const;
  const title = { color: ink, fontFamily: "Manrope", fontSize: 16 };
  const text = (t: string) => (
    <Text style={{ color: muted, lineHeight: 20, fontSize: 14 }}>{t}</Text>
  );
  const groupNames = ["Alle", "Sky", "Lokalt", "Verktøy"];
  const descriptions = [
    "Navn og hilsen",
    v.theme,
    v.details ? "Vis trinn" : "Kompakt",
    v.model,
    v.services.length + " valgt",
    v.cloud.length + " av 4 valgt",
    "Lokal lagring",
    count + " spørsmål",
    "1.0",
  ];
  function go(next: string) {
    Keyboard.dismiss();
    setPage(next);
  }
  const back = () => go(services.includes(page) ? "Tilkoblinger" : "");
  function choice(n: string, on: boolean, apply: () => void) {
    return (
      <Pressable
        key={n}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={n}
        onPress={apply}
        style={[card, row, on && { borderColor: "#9980e2" }]}
      >
        {marks[n] && <Mark name={n} />}
        <Text style={[title, { flex: 1 }]}>{n}</Text>
        {on && <Check color={ink} size={18} />}
      </Pressable>
    );
  }
  const toggle = (
    label: string,
    value: boolean,
    apply: (value: boolean) => void,
  ) => (
    <View key={label} style={[row, card]}>
      {cloud.includes(label) && <Mark name={label} />}
      <Text style={[title, { flex: 1 }]}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={apply} />
    </View>
  );
  const color = dark ? "#c6a4ff" : "#7743bf";
  const surface = dark ? "#1c1b26" : "#ffffff";
  const hues = [
    "#8977ff",
    "#b476ff",
    "#498fec",
    "#f48563",
    "#598cea",
    "#37b6a2",
    "#7d83ab",
    "#d78b3e",
    "#b476ff",
  ];
  const icons = [
    UserRound,
    Palette,
    MessagesSquare,
    Boxes,
    Link,
    Cloud,
    Shield,
    ChartColumn,
    Info,
  ];
  function grid(items: string[]) {
    if (!items.length) return null;
    return (
      <View
        style={{
          borderRadius: 22,
          overflow: "hidden",
          backgroundColor: surface,
        }}
      >
        {items.map((n, i) => {
          const j = categories.indexOf(n),
            Icon = icons[j];
          return (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={n}
              onPress={() => go(n)}
              style={({ pressed }) => [
                row,
                {
                  paddingLeft: 14,
                  gap: 12,
                  backgroundColor: pressed ? "#967ccd22" : "transparent",
                },
              ]}
            >
              {Icon ? (
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: hues[j] + "22",
                  }}
                >
                  <Icon
                    color={
                      dark
                        ? hues[j]
                        : [
                            "#6046c8",
                            "#8248b3",
                            "#2263ab",
                            "#bc4a22",
                            "#2461ab",
                            "#137b71",
                            "#595f87",
                            "#995718",
                            "#7540ac",
                          ][j]
                    }
                    size={18}
                  />
                </View>
              ) : (
                <Mark name={n} />
              )}
              <View
                style={[
                  row,
                  {
                    flex: 1,
                    minHeight: 54,
                    paddingRight: 14,
                    paddingVertical: 10,
                    borderBottomWidth:
                      i === items.length - 1 ? 0 : S.hairlineWidth,
                    borderColor: dark ? "#ffffff17" : "#16122016",
                  },
                ]}
              >
                <Text style={{ fontSize: 16, color: ink, flexShrink: 1 }}>
                  {n}
                </Text>
                <View style={{ flex: 1 }} />
                <Text
                  numberOfLines={1}
                  style={{ color: muted, fontSize: 13, maxWidth: "43%" }}
                >
                  {j < 0
                    ? v.services.includes(n)
                      ? "Valgt"
                      : "Sett opp"
                    : descriptions[j]}
                </Text>
                <ChevronRight size={15} color={muted} />
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  }
  function settingsGroup(label: string, items: string[]) {
    return (
      <View style={{ gap: 8, marginTop: 6 }}>
        <Text
          style={{
            fontSize: 13,
            color: muted,
            fontWeight: "600",
            marginLeft: 12,
          }}
        >
          {label}
        </Text>
        {grid(items)}
      </View>
    );
  }
  const profile = v.nickname.trim() || v.name.trim() || "Glimt";
  const matches = categories.filter((n, i) =>
    [
      n,
      descriptions[i],
      [
        "profil hilsen navn " + profile,
        "tema lysring vibrasjon skrift tekst animasjon",
        "agent aktivitet trinn tenker send enter forslag",
        "modell agent",
        "server",
        "datakilder",
        "lagring",
        "tokens",
        "versjon",
      ][i],
      n === "Tilkoblinger"
        ? services.join(" ") + " API server"
        : n === "Skjold Cloud"
          ? cloud.join(" ")
          : "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  function content() {
    switch (page) {
      case "":
        return (
          <>
            <View
              style={[
                row,
                {
                  backgroundColor: dark ? "#ffffff0c" : "#18103109",
                  paddingHorizontal: 14,
                  borderRadius: 16,
                },
              ]}
            >
              <Search size={18} color={muted} />
              <TextInput
                accessibilityLabel="Søk i innstillinger"
                placeholder="Søk i innstillinger"
                placeholderTextColor={muted}
                style={{
                  flex: 1,
                  color: ink,
                  height: 44,
                  fontSize: 16,
                  outlineWidth: 0,
                }}
                value={query}
                onChangeText={find}
              />
              {!!query && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tøm søk"
                  onPress={() => find("")}
                  style={styles.control}
                >
                  <X size={17} color={muted} />
                </Pressable>
              )}
            </View>
            {query.trim() ? (
              matches.length ? (
                grid(matches)
              ) : (
                text("Ingen treff. Prøv et annet søkeord.")
              )
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Konto"
                  onPress={() => go("Konto")}
                  style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
                >
                  <View
                    style={[
                      row,
                      {
                        backgroundColor: surface,
                        borderRadius: 22,
                        padding: 17,
                        gap: 14,
                      },
                    ]}
                  >
                    <View
                      style={{
                        backgroundColor: dark ? "#34333e" : "#ebeaf1",
                        width: 54,
                        height: 54,
                        borderRadius: 28,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: "Manrope",
                          color: ink,
                          fontSize: 21,
                        }}
                      >
                        {profile
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((n) => n[0])
                          .join("")
                          .toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text numberOfLines={1} style={[title, { fontSize: 20 }]}>
                        {profile}
                      </Text>
                      <Text style={{ color: muted, fontSize: 13 }}>
                        Profil og hilsen
                      </Text>
                    </View>
                    <ChevronRight color={ink} size={18} />
                  </View>
                </Pressable>
                {settingsGroup("Personlig", ["Utseende", "Samtaler"])}
                {settingsGroup("Agent og kilder", [
                  "Modeller",
                  "Tilkoblinger",
                  "Skjold Cloud",
                ])}
                {settingsGroup("På enheten", [
                  "Personvern",
                  "Forbruk",
                  "Om Glimt",
                ])}
              </>
            )}
          </>
        );
      case "Konto":
        return (
          <>
            {(["name", "nickname"] as const).map((k) => (
              <View key={k} style={card}>
                {text(k === "name" ? "Fullt navn" : "Kallenavn")}
                <TextInput
                  accessibilityLabel={k === "name" ? "Navn" : "Kallenavn"}
                  value={v[k]}
                  maxLength={46}
                  placeholder="Valgfritt"
                  placeholderTextColor={muted}
                  onChangeText={(t) => change({ [k]: t })}
                  style={[title, { minHeight: 44 }]}
                />
              </View>
            ))}
            {toggle("Personlig hilsen", v.greet, (greet) => change({ greet }))}
          </>
        );
      case "Utseende":
        return (
          <>
            {text("Tema")}
            <View style={row}>
              {["System", "Lyst", "Mørkt"].map((t, i) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t}
                  key={t}
                  onPress={() => change({ theme: t })}
                  style={[
                    card,
                    { flex: 1, padding: 9 },
                    v.theme === t && { borderColor: "#9980e2" },
                  ]}
                >
                  <LinearGradient
                    colors={
                      i === 0
                        ? ["#fff", "#252527"]
                        : i === 1
                          ? ["#fff", "#ddd"]
                          : ["#444", "#181818"]
                    }
                    style={{
                      height: 66,
                      borderRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 22,
                        color: i === 1 ? "#222" : "white",
                      }}
                    >
                      Aa
                    </Text>
                  </LinearGradient>
                  <Text style={{ color: ink, textAlign: "center" }}>{t}</Text>
                </Pressable>
              ))}
            </View>
            {toggle("Rolig lysring", v.still, (still) => change({ still }))}
            {toggle("Vibrasjon ved svar", v.haptics, (haptics) =>
              change({ haptics }),
            )}
            {toggle("Stor tekst i chatten", v.large, (large) =>
              change({ large }),
            )}
          </>
        );
      case "Samtaler":
        return (
          <>
            <View style={[card, { gap: 12 }]}>
              <View style={row}>
                <Mark name="Om Glimt" />
                <Text style={title}>Mens Glimt jobber</Text>
              </View>
              <View
                style={[
                  row,
                  {
                    backgroundColor: dark ? "#111019" : "#f2eef8",
                    padding: 4,
                    borderRadius: 15,
                    gap: 3,
                  },
                ]}
              >
                {["Vis trinn", "Kompakt"].map((label, i) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: v.details === (i === 0) }}
                    accessibilityLabel={label}
                    key={label}
                    onPress={() => change({ details: i === 0 })}
                    style={{
                      flex: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      minHeight: 42,
                      borderRadius: 12,
                      backgroundColor:
                        v.details === (i === 0) ? surface : "transparent",
                    }}
                  >
                    <Text
                      style={{
                        color: v.details === (i === 0) ? color : muted,
                        fontWeight: "600",
                      }}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {text(
                v.details
                  ? "Se aktiviteten trinn for trinn. Trykk på statusen for å skjule detaljene."
                  : "Vis bare gjeldende aktivitet. Trykk på statusen for å se alle trinnene.",
              )}
            </View>
            {toggle("Vis forslag på startsiden", v.suggest, (suggest) =>
              change({ suggest }),
            )}
            {toggle("Send med Enter", v.enter, (enter) => change({ enter }))}
            {text("Slå av for å bruke Enter til linjeskift.")}
          </>
        );
      case "Modeller":
        return (
          <>
            {text(
              client?"Velg en modell fra Glimt-serveren.":"Velg en modell for chatten. Mobilappen bruker eksempelsvar.",
            )}
            {(client?.options??modelList(v.services)).map(({ name: n }) =>
              choice(n, n === v.model, () => change({ model: n })),
            )}
            {grid(["Tilkoblinger"])}
          </>
        );
      case "Tilkoblinger":
        if(client)return <>{text(client.base)}{grid(["Skjold Cloud","Modeller"])}{choice("Logg ut av Glimt",false,client.logout)}</>

        return (
          <>
            {text("Velg en tjeneste for å se oppsettet i demoen.")}
            <Glass
              dark={dark}
              style={{ flexDirection: "row", padding: 4, borderRadius: 27 }}
            >
              {groupNames.map((n, i) => (
                <Pressable
                  key={n}
                  accessibilityRole="button"
                  accessibilityLabel={n}
                  onPress={() => filter(i)}
                  style={{
                    flex: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: i === group ? ink : "transparent",
                    height: 40,
                    borderRadius: 21,
                  }}
                >
                  <Text
                    style={{
                      color: i === group ? (dark ? "black" : "white") : ink,
                      fontSize: 13,
                    }}
                  >
                    {n}
                  </Text>
                </Pressable>
              ))}
            </Glass>
            {grid(
              services.filter(
                (_, i) => !group || group === (i < 4 ? 1 : i < 9 ? 2 : 3),
              ),
            )}
          </>
        );
      case "Skjold Cloud":
        if(client)return <>
          {text(client.base)}
          {!!client.os&&choice("Åpne Skjold OS for tilgang",false,()=>{void Linking.openURL(client.os+"/#glimt-consent")})}
          {text("Velg hvilke tjenester Glimt kan søke i. Du blir spurt før hvert søk.")}
          {client.tools.services?cloud.map(n=>toggle(n,v.cloud.includes(n),async on=>{
            if(saving)return;
            const next=on?[...v.cloud,n]:v.cloud.filter(x=>x!==n)
            save(true)
            try{await client.call("ai/sources",{enabled:next.map(x=>x.toLowerCase())});change({cloud:next})}
            catch{Alert.alert("Kunne ikke endre tilgang.")}finally{save(false)}
          })):text("Tjenestelesing er ikke konfigurert i Skjold OS.")}
          {client.tools.web&&toggle("Nettsøk",v.useWeb,useWeb=>change({useWeb}))}
          {client.tools.memory&&toggle("Bruk notater",v.useMemory,useMemory=>change({useMemory}))}
          {client.tools.memory&&<Notes client={client} ink={ink}/>}
          {choice("Logg ut av Glimt",false,client.logout)}
        </>

        return (
          <>
            <View style={[row, card]}>
              <Mark name={page} />
              <Text style={title}>Skjold Cloud</Text>
            </View>
            {text(
              "Velg hva Glimt skal kunne lese. Dette er en lokal demo uten tilkobling til kontoen din.",
            )}
            {cloud.map((n) =>
              toggle(n, v.cloud.includes(n), (on) =>
                change({
                  cloud: on ? [...v.cloud, n] : v.cloud.filter((x) => x !== n),
                }),
              ),
            )}
          </>
        );
      case "Personvern":
        return (
          <>
            <View style={card}>
              {text(
                client?"Samtalene holdes i appens minne til du logger ut eller avslutter. Lagrede notater finnes på serveren.":"Profil og valg lagres lokalt på enheten. Vanlige samtaler og bokmerker lagres også her. Ingen nøkler eller Cloud-data hentes.",
              )}
            </View>
            {grid(["Skjold Cloud", "Tilkoblinger"])}
          </>
        );
      case "Forbruk":
        return (
          <>
            {text("På denne enheten")}
            {["Spørsmål", "Bokmerker", "Modellkall", "Tokens", "Kostnad"].map(
              (n, i) => (
                <View key={n} style={[row, card]}>
                  <Text style={[title, { flex: 1 }]}>{n}</Text>
                  <Text style={title}>{[count, saved, 0, 0, "0 kr"][i]}</Text>
                </View>
              ),
            )}
            {text("Eksempelsvar bruker ingen tokens.")}
          </>
        );
      case "Om Glimt":
        return (
          <View style={[card, { alignItems: "center", paddingVertical: 40 }]}>
            <Image
              source={pics[page]}
              style={{ width: 84, height: 84, borderRadius: 20 }}
            />
            <Text style={[title, { fontSize: 26 }]}>Glimt</Text>
            {text(client?client.base:"Skjold Cloud · Glimt 1.0 · Demo")}
          </View>
        );
      default: {
        const i = services.indexOf(page);
        return (
          <>
            <View style={card}>
              <Mark name={page} />
              <Text style={title}>{page}</Text>
              {text(
                i < 4
                  ? "Åpne Tilkoblinger i Mac-appen. Velg " +
                      page +
                      ", legg inn API-nøkkelen og velg modell-ID."
                  : i === 9
                    ? "Velg et bilde i Mac-appen for å lese tekst med Apple Vision."
                    : i > 9
                      ? "Start taletjenesten på serveren. Legg inn baseadressen i Mac-appen og velg en WAV-fil."
                      : "Start " +
                        page +
                        " og legg inn serverens baseadresse og modell-ID under Tilkoblinger i Mac-appen.",
              )}
            </View>
            {toggle(
              i < 9 ? "Vis i modellvalg" : "Marker i demoen",
              v.services.includes(page),
              (on) =>
                change({
                  services: on
                    ? [...v.services, page]
                    : v.services.filter((x) => x !== page),
                  model:
                    !on && v.model.startsWith(page + " · ") ? "Auto" : v.model,
                }),
            )}
            {text("Ingen server kobles til i mobilappen.")}
          </>
        );
      }
    }
  }
  const curve = Easing.bezier(0.32, 0.72, 0, 1);
  return (
    <Animated.View
      accessibilityViewIsModal
      entering={reduced ? undefined : FadeIn.duration(140)}
      exiting={reduced ? undefined : FadeOut.duration(140)}
      style={[
        S.absoluteFill,
        {
          justifyContent: rail ? "center" : "flex-end",
          backgroundColor: "#0007",
        },
      ]}
    >
      <Pressable
        onPress={close}
        style={S.absoluteFill}
        accessibilityLabel="Lukk bakgrunn"
      />
      <Animated.View
        entering={reduced ? undefined : SlideInDown.duration(320).easing(curve)}
        style={{
          height: rail ? "92%" : "100%",
          ...(rail && {
            width: "90%",
            maxWidth: 584,
            maxHeight: 860,
            alignSelf: "center",
            borderRadius: 30,
          }),
          overflow: "hidden",
          backgroundColor: dark ? "#090910" : "#fcfaf9",
        }}
      >
        <View
          style={[
            row,
            { paddingHorizontal: 18, paddingTop: 9, paddingBottom: 14 },
          ]}
        >
          {!!page && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tilbake"
              onPress={back}
              style={[
                styles.control,
                { borderRadius: 22, backgroundColor: surface },
              ]}
            >
              <ChevronLeft color={ink} size={21} />
            </Pressable>
          )}
          <Text
            numberOfLines={1}
            style={[
              title,
              {
                flex: 1,
                fontSize: page ? 22 : 30,
                letterSpacing: -1,
                textAlign: page ? "center" : "left",
              },
            ]}
          >
            {page || "Innstillinger"}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Lukk"
            onPress={close}
            style={[
              styles.control,
              { borderRadius: 22, backgroundColor: surface },
            ]}
          >
            <X color={ink} size={20} />
          </Pressable>
        </View>
        {prefs.error && text("Kunne ikke lagre på enheten.")}
        <Animated.View
          key={page}
          style={{ flex: 1 }}
          entering={
            reduced
              ? undefined
              : (page ? FadeInRight : FadeInLeft).duration(220).easing(curve)
          }
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: 40,
              gap: 12,
            }}
          >
            {content()}
          </ScrollView>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}
const styles = S.create({
  control: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
