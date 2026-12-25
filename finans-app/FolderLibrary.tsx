import { trykk } from "./haptics";
import React, { useState } from "react";
import {
  View,
  Pressable,
  TextInput,
  ScrollView,
  Keyboard,
  useWindowDimensions,
} from "react-native";
import {
  ShoppingBasket,
  Hammer,
  Laptop,
  Sprout,
  GraduationCap,
  Sofa,
  Folder,
  ShowerHead,
  Waves,
  Trees,
  Repeat2,
  FolderPlus,
  ArrowUp,
  Search,
  ChevronDown,
  ChevronLeft,
  X,
} from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { T, usePalette, Logo, Action } from "./ui";
import { local, money, month } from "./ledger";
import { GlimtMerke } from "./GlimtMerke";
import { topicIndex, type Topics, type TopicView } from "./topicIndex";

const styleFor = (name: string) => {
  const icons = [
    [/^mat|daglig/i, ShoppingBasket, "#8ee3b6"],
    [/bygg|verktøy/i, Hammer, "#ffad79"],
    [/teknologi/i, Laptop, "#8ebafa"],
    [/plant/i, Sprout, "#d2ed88"],
    [/skole/i, GraduationCap, "#bfa7ff"],
    [/møbl/i, Sofa, "#f7a5c8"],
    [/bad/i, ShowerHead, "#68d6ee"],
    [/basseng/i, Waves, "#76b6ff"],
    [/hage/i, Trees, "#79d897"],
    [/abonnement/i, Repeat2, "#febd92"],
  ] as const;
  const [, Icon, color] = icons.find(([re]) => re.test(name)) ?? [
    null,
    Folder,
    name === "Usortert" ? "#b6b7c1" : "#9ab9ff",
  ];
  return { Icon, color };
};
function FolderIcon({ name }: { name: string }) {
  const { Icon, color } = styleFor(name);
  return (
    <View style={{ width: 58, height: 47 }}>
      <View
        style={{
          backgroundColor: color,
          opacity: 0.66,
          width: 29,
          height: 20,
          borderRadius: 8,
        }}
      />
      <View
        style={{
          backgroundColor: color,
          opacity: 0.68,
          position: "absolute",
          top: 6,
          left: 0,
          right: 0,
          bottom: 0,
          borderRadius: 9,
        }}
      />
      <View
        style={{
          backgroundColor: "#ffffffdb",
          position: "absolute",
          top: 9,
          left: 4,
          right: 4,
          height: 22,
          borderRadius: 5,
          transform: [{ rotate: "-5deg" }],
        }}
      />
      <LinearGradient
        colors={["#ffffff55", "#ffffff00"]}
        style={{
          backgroundColor: color,
          position: "absolute",
          top: 13,
          bottom: 0,
          left: 0,
          right: 0,
          borderRadius: 9,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon size={21} color="#151929c9" />
      </LinearGradient>
    </View>
  );
}
const amountLabel = (n?: number | null, currency?: string) =>
  n == null
    ? ""
    : money(n)
        .replace(",00 kr", " kr")
        .replace(
          / kr$/,
          currency && currency !== "NOK" ? " " + currency : " kr",
        );
export function FolderLibrary({
  data,
  view,
  limited,
  open,
  change,
  busy,
  loadError,
  retry,
}: {
  data: Topics;
  view: TopicView;
  limited: boolean;
  open: (id: string) => void;
  change: (fields: Record<string, string>) => Promise<boolean>;
  busy: boolean;
  loadError: string;
  retry: () => void;
}) {
  const { s, ink, bg, card, pale, light, gray, green } = usePalette();
  const [q, query] = useState(""),
    [active, select] = useState(""),
    [creation, create] = useState(false),
    [name, setName] = useState(""),
    [moving, move] = useState(""),
    [limit, more] = useState(12);
  const [width, measure] = useState(0);
  const { fontScale } = useWindowDimensions();
  const { rows, hits, folders } = topicIndex(data, view, q, active);
  const recent = rows
    .filter((r) => r.entry)
    .filter((r, i, a) => a.findIndex((x) => x.merchant === r.merchant) === i)
    .slice(0, 6);
  const cols = width >= 655 ? 3 : width && width / fontScale < 280 ? 1 : 2;
  function reset(n = "") {
    select(n);
    query("");
    move("");
    more(12);
    create(false);
    Keyboard.dismiss();
  }
  const pill = (text: string, onPress: () => void, selected = false) => (
    <Pressable
      key={text}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => trykk(onPress, selected)}
      style={{
        backgroundColor: selected ? ink : pale,
        borderRadius: 24,
        minHeight: 44,
        paddingHorizontal: 13,
        justifyContent: "center",
      }}
    >
      <T bold color={selected ? bg : ink} size={14}>
        {text}
      </T>
    </Pressable>
  );
  return (
    <View
      onLayout={(e) => measure(e.nativeEvent.layout.width)}
      style={{ gap: 14 }}
    >
      {!!active && (
        <Pressable
          accessibilityRole="button"
          onPress={() => reset()}
          style={[s.row, { minHeight: 44, gap: 6 }]}
        >
          <ChevronLeft size={19} color={ink} />
          <T bold size={18} style={s.grow}>
            {active}
          </T>
          <T size={13} color={gray}>
            Alle mapper
          </T>
        </Pressable>
      )}
      <View
        style={[
          s.row,
          {
            backgroundColor: card,
            borderRadius: 26,
            gap: 9,
            paddingLeft: 15,
            paddingRight: 6,
            minHeight: 52,
          },
        ]}
      >
        <Search size={19} color={gray} />
        <TextInput
          accessibilityLabel="Søk i mapper, varer og butikker"
          value={q}
          onChangeText={(v) => {
            query(v);
            move("");
            more(12);
          }}
          placeholder={
            active ? "Søk i mappen" : "Søk i mapper, varer og butikker"
          }
          placeholderTextColor={gray}
          returnKeyType="search"
          style={{
            flex: 1,
            color: ink,
            fontSize: 14,
            fontFamily: "Medium",
            minHeight: 46,
          }}
        />
        {!!q && (
          <Pressable
            accessibilityLabel="Tøm søk"
            hitSlop={8}
            onPress={() => query("")}
          >
            <X size={18} color={gray} />
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Spør Glimt"
          onPress={() => view.glimt(q.trim())}
          style={[
            s.row,
            {
              gap: 4,
              backgroundColor: pale,
              borderRadius: 25,
              paddingHorizontal: 10,
              height: 42,
            },
          ]}
        >
          <GlimtMerke size={21} />
          {q.trim() ? (
            <ArrowUp size={16} color={ink} />
          ) : (
            <T bold size={13}>
              Glimt
            </T>
          )}
        </Pressable>
      </View>
      <View style={[s.between, { flexWrap: "wrap" }]}>
        <Pressable
          accessibilityRole="button"
          onPress={view.pick}
          style={[s.row, { gap: 6, minHeight: 42 }]}
        >
          <T bold>
            {view.period
              ? month(view.period) + " " + view.period.slice(0, 4)
              : "Alle perioder"}
          </T>
          <ChevronDown size={16} color={ink} />
        </Pressable>
        <T size={14} color={gray}>
          {hits.length} bilag
        </T>
      </View>
      {limited && (
        <Action
          secondary
          title="Viser lokale forslag. Hent mapper på nytt"
          on={retry}
        />
      )}
      {!rows.length && !!view.period && (
        <T color={gray}>
          Ingen bilag denne måneden. Velg en annen måned eller «Alle perioder» i
          månedsvelgeren.
        </T>
      )}
      {!!loadError && <Action secondary title={loadError} on={retry} />}
      {!active && (
        <View style={{ gap: 12 }}>
          {/* Explicit rows avoid wrapping from fractional Android display pixels. */}
          {Array.from(
            { length: Math.ceil(folders.length / cols) },
            (_, row) => (
              <View key={row} style={{ flexDirection: "row", gap: 12 }}>
                {Array.from({ length: cols }, (_, column) => {
                  const f = folders[row * cols + column];
                  if (!f) return <View key={`empty-${column}`} style={{ flex: 1 }} />;
                  const { color } = styleFor(f.name);
                  return (
                    <Pressable
                      key={f.name}
                      accessibilityRole="button"
                      onPress={() => reset(f.name)}
                      style={({ pressed }) => ({
                        opacity: pressed ? 0.75 : 1,
                        flex: 1,
                        minWidth: 0,
                        borderRadius: 24,
                        overflow: "hidden",
                        backgroundColor: card,
                      })}
                    >
                      <LinearGradient
                        start={{ x: 0, y: 0 }}
                        end={{ x: 0.85, y: 0.85 }}
                        colors={[color + (light ? "54" : "32"), color + "00"]}
                        style={{ flexGrow: 1, padding: 15, gap: 3 }}
                      >
                        <View
                          style={[
                            s.between,
                            { alignItems: "flex-start", marginBottom: 5 },
                          ]}
                        >
                          <FolderIcon name={f.name} />
                          <T size={12} color={light ? ink : color}>
                            {f.count} bilag
                          </T>
                        </View>
                        <T bold size={16}>
                          {f.name}
                        </T>
                        <T size={14} color={gray}>
                          {amountLabel(f.amount, f.currency) ||
                            (f.count ? "Se beløp per bilag" : "Ingen bilag")}
                        </T>
                      </LinearGradient>
                    </Pressable>
                  );
                })}
              </View>
            ),
          )}
        </View>
      )}
      {!active &&
        !limited &&
        (creation ? (
          <View style={{ gap: 10 }}>
            <TextInput
              autoFocus
              maxLength={48}
              style={s.field}
              placeholderTextColor={gray}
              placeholder="Mappenavn"
              accessibilityLabel="Mappenavn"
              value={name}
              onChangeText={setName}
            />
            <View style={[s.row, { gap: 10 }]}>
              {pill("Avbryt", () => create(false))}
              {!!name.trim() &&
                pill(
                  "Opprett",
                  async () => {
                    if (await change({ action: "create", name: name.trim() })) {
                      setName("");
                      reset(name.trim());
                    }
                  },
                  true,
                )}
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => create(true)}
            style={[
              s.row,
              {
                justifyContent: "center",
                gap: 8,
                minHeight: 46,
                borderRadius: 24,
                borderColor: gray + "75",
                borderWidth: 1,
                borderStyle: "dashed",
              },
            ]}
          >
            <FolderPlus size={19} color={ink} />
            <T bold size={15}>
              Ny mappe
            </T>
          </Pressable>
        ))}
      {!active && !q && !!recent.length && (
        <>
          <T bold size={19}>
            Siste butikker
          </T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {recent.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => query(r.merchant)}
                style={{
                  alignItems: "center",
                  gap: 6,
                  width: 84,
                  paddingHorizontal: 4,
                }}
              >
                <Logo entry={r.entry!} />
                <T one size={12}>
                  {r.merchant}
                </T>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
      {active || q.trim() ? (
        <View style={{ gap: 12 }}>
          {!hits.length ? (
            <T color={gray}>
              {q
                ? "Ingen bilag passer søket."
                : "Ingen bilag i denne perioden."}
            </T>
          ) : (
            <T bold size={18}>
              {q ? "Søketreff" : "Kvitteringer"}
            </T>
          )}
          {hits.slice(0, limit).map((r) => (
            <View
              key={r.id}
              style={{
                gap: 8,
                backgroundColor: card,
                padding: 14,
                borderRadius: 22,
              }}
            >
              <Pressable
                accessibilityRole="button"
                onPress={() => open(r.id)}
                style={[s.row, { gap: 10, minHeight: 48 }]}
              >
                {r.entry && <Logo entry={r.entry} />}
                <View style={s.grow}>
                  <T bold>{r.merchant}</T>
                  <T size={12} color={gray}>
                    {r.date ? local(r.date) : "Uten dato"} · {r.source}
                  </T>
                </View>
                <T bold size={14}>
                  {amountLabel(r.amount, r.currency)}
                </T>
              </Pressable>
              {!limited && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={"Flytt " + r.merchant + " fra " + r.name}
                  onPress={() => move(moving === r.id ? "" : r.id)}
                  style={[s.row, { minHeight: 44, gap: 8 }]}
                >
                  <Folder size={18} color={green} />
                  <T size={14} bold color={green}>
                    {r.name}
                  </T>
                  <ChevronDown color={green} size={16} />
                </Pressable>
              )}
              {moving === r.id && (
                <View style={{ gap: 8 }}>
                  <T size={13} color={gray}>
                    Glimt lærer av valget ditt.
                  </T>
                  <View
                    style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}
                  >
                    {[...data.names, "Usortert", "Bruk automatikk"].map((n) =>
                      pill(
                        n,
                        async () => {
                          if (
                            !busy &&
                            (await change({
                              action: "move",
                              id: r.id,
                              name: ["Usortert", "Bruk automatikk"].includes(n)
                                ? ""
                                : n,
                              auto: n === "Bruk automatikk" ? "yes" : "no",
                            }))
                          )
                            move("");
                        },
                        n === r.name,
                      ),
                    )}
                  </View>
                </View>
              )}
            </View>
          ))}
          {hits.length > limit && (
            <Action secondary title="Vis flere" on={() => more(limit + 12)} />
          )}
        </View>
      ) : null}
    </View>
  );
}
