import { select as tick } from "./haptics";
import { AndroidOriginal } from "./AndroidOriginal";
import { getImage } from "./reader";
import { GlimtMerke } from "./GlimtMerke";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
  useAnimatedStyle,
  runOnJS,
} from "react-native-reanimated";
import {
  AppleOriginal,
  AppleButton,
  AppleTabs,
  AppleInterval,
} from "./AppleControls";
import { identify } from "./merchant";
import { Field, Frost, liquid } from "./ui";
import { usePalette } from "./ui";
import { Modal, StyleSheet } from "react-native";
import { X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { android } from "./device";
import { LinearGradient } from "expo-linear-gradient";

import React, { useState } from "react";
import { View, Text, Image, Platform } from "react-native";

import { Pencil, ChevronRight, Paperclip } from "lucide-react-native";
import { Entry, total, local, money, categories, seed } from "./ledger";
import {
  T,
  s,
  Action,
  Round,
  Options,
  Logo,
  Button,
  gray,
  blue,
  pale,
  green,
} from "./ui";

function ReceiptViewer({
  close,
  children,
  photo,
  top,
  bottom,
}: {
  close: () => void;
  children: React.ReactNode;
  photo?: string;
  top: number;
  bottom: number;
}) {
  const pull = useSharedValue(0);
  const start = React.useRef<{ x: number; y: number } | null>(null);
  const atTop = React.useRef(true);
  const scroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      pull.value = e.zoomScale === 1 ? Math.max(0, -e.contentOffset.y) : 0;
    },
    onEndDrag: (e) => {
      if (e.zoomScale === 1 && e.contentOffset.y < -52) {
        runOnJS(tick)();
        runOnJS(close)();
      }
    },
  });
  const shade = useAnimatedStyle(() => ({
    opacity: Math.max(0.35, 1 - pull.value / 180),
  }));
  return (
    <>
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: "#060608" }, shade]}
      />
      <Animated.ScrollView
        style={{ flex: 1 }}
        alwaysBounceVertical
        maximumZoomScale={4}
        minimumZoomScale={1}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={
          Platform.OS === "ios"
            ? scroll
            : (e) => {
                atTop.current = e.nativeEvent.contentOffset.y <= 0;
              }
        }
        onTouchStart={
          Platform.OS === "ios"
            ? undefined
            : (e) => {
                const { pageX: x, pageY: y, touches } = e.nativeEvent;
                start.current =
                  atTop.current && touches.length === 1 ? { x, y } : null;
              }
        }
        onTouchEnd={
          Platform.OS === "ios"
            ? undefined
            : (e) => {
                const point = start.current;
                start.current = null;
                if (
                  point &&
                  e.nativeEvent.pageY - point.y >
                    Math.max(90, Math.abs(e.nativeEvent.pageX - point.x) * 1.5)
                )
                  close();
              }
        }
        contentContainerStyle={
          photo
            ? { flex: 1 }
            : {
                flexGrow: 1,
                justifyContent: "center",
                paddingTop: top + 56,
                paddingBottom: bottom + 48,
                paddingHorizontal: 10,
              }
        }
      >
        {photo ? (
          <Image
            accessibilityLabel="Originalkvittering"
            source={{ uri: photo }}
            style={{ flex: 1, width: "100%" }}
            resizeMode="contain"
          />
        ) : (
          children
        )}
      </Animated.ScrollView>
    </>
  );
}

function Paper({ e }: { e: Entry }) {
  const font = {
    fontFamily:
      Platform.OS === "ios"
        ? "Menlo"
        : Platform.OS === "web"
          ? "Menlo, monospace"
          : "monospace",
    color: "#222225",
    fontSize: 13,
  };
  const line = (
    <View
      style={{
        borderWidth: 0.6,
        borderStyle: "dashed",
        borderColor: "#8f8b81",
        marginVertical: 4,
      }}
    />
  );
  return (
    <View
      style={{
        padding: 16,
        backgroundColor: "#faf8f1",
        borderRadius: 8,
        gap: 5,
      }}
    >
      <Text
        style={[
          font,
          { textAlign: "center", fontSize: 17, fontWeight: "bold" },
        ]}
      >
        {e.merchant.toUpperCase()}
      </Text>
      <Text style={[font, { textAlign: "center", fontSize: 12 }]}>
        {local(e.date)} · {e.location || "Kvittering"}
      </Text>
      {line}
      {e.bankTotal != null && (
        <Text style={font}>Varelinjene avviker fra bankbeløpet.</Text>
      )}
      {e.items.map((item, i) => (
        <View key={i} style={s.row}>
          <Text style={[font, s.grow]}>{item.name.toUpperCase()}</Text>
          <Text style={font}>{money(item.price).slice(0, -3)}</Text>
        </View>
      ))}
      {line}
      <View style={s.between}>
        <Text style={[font, { fontWeight: "bold" }]}>TOTALT</Text>
        <Text style={[font, { fontWeight: "bold" }]}>{money(total(e))}</Text>
      </View>
    </View>
  );
}
type Finder = (name: string, country: "NO" | "SE") => Promise<string>;
function LogoLookup({ find }: { find: Finder }) {
  const [expanded, show] = useState(false);
  const [name, rename] = useState("");
  const [country, choose] = useState("Norge");
  const [busy, wait] = useState(false);
  const [message, notify] = useState("");
  const { blue } = usePalette();
  if (!expanded)
    return (
      <Button on={() => show(true)}>
        <T color={blue} bold>
          Finn butikklogo
        </T>
      </Button>
    );
  async function lookup() {
    if (busy || !name.trim()) return;
    wait(true);
    notify("");
    try {
      const error = await find(
        name.trim(),
        country === "Sverige" ? "SE" : "NO",
      );
      const messages: Record<string, string> = {
        disabled: "Slå på logooppslag med Gemini i Finans på serveren.",
        key: "Serveren mangler en Gemini-nøkkel for logoer.",
        blocked: "Personverninnstillingene blokkerer oppslaget.",
        unavailable: "Gemini er utilgjengelig akkurat nå.",
        unknown: "Fant ingen bekreftet logo. Sjekk butikkens navn og land.",
      };
      if (error) notify(messages[error] || messages.unknown);
    } catch {
      notify("Kunne ikke hente logo fra serveren. Prøv igjen senere.");
    } finally {
      wait(false);
    }
  }
  return (
    <View style={{ gap: 12 }}>
      <T size={14}>
        Hvis logoen mangler, får Gemini bare butikknavnet og landet du oppgir
        her.
      </T>
      <Field
        name="Butikknavn"
        maxLength={60}
        value={name}
        editable={!busy}
        onChangeText={rename}
      />
      <Options
        current={country}
        values={["Norge", "Sverige"]}
        set={(v) => {
          if (!busy) choose(v);
        }}
      />
      {!!message && <T size={14}>{message}</T>}
      {!!name.trim() && (
        <Action
          title={busy ? "Leter etter logo …" : "Finn logo med Gemini Flash"}
          on={lookup}
        />
      )}
      {!busy && (
        <Button on={() => show(false)}>
          <T color={blue}>Avbryt</T>
        </Button>
      )}
    </View>
  );
}

export function Details({
  findLogo,
  e,
  edit,
  attach,
  reread,
  change,
  original,
  photo,
}: {
  findLogo?: Finder;
  e: Entry;
  edit: () => void;
  attach: () => void;
  reread: () => void;
  change: (c: string) => void;
  original?: Entry;
  photo?: string;
}) {
  const { s, ink, pale, blue, gray, green, light, bg, card } = usePalette();
  const { top, bottom } = useSafeAreaInsets();
  const closeTop =
    Platform.OS === "web" ? (android ? 40 : 56) : Math.max(12, top + 6);
  const [page, turn] = useState(0);
  const [extra, display] = useState<string>();
  const pageId = e.pageIds?.[page - 1];
  React.useEffect(() => {
    let active = true;
    display(undefined);
    if (pageId)
      getImage(pageId)
        .then((uri) => {
          if (active) display(uri);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [pageId]);
  const [panel, set] = useState("");
  const initial = original || seed.find((t) => t.id === e.id && t.receipt) || e;
  const synced = e.id.startsWith("server:");
  const lines = e.receiptLines ?? (e.hasItemLines === false ? [] : e.items);
  const priced = lines.filter((l) => l.price != null && l.price > 0);
  const largest = priced.reduce<(typeof priced)[number] | undefined>(
    (best, l) => (!best || l.price! > best.price! ? l : best),
    undefined,
  );
  const fallback = largest
    ? lines.length === 1
      ? `Du kjøpte ${largest.name} for ${money(largest.price!)}.`
      : `Kvitteringen har ${lines.length} varelinjer. Den største posten er ${largest.name} på ${money(largest.price!)}.`
    : lines.length
      ? "Varelinjene mangler prisinformasjon."
      : "Ingen varelinjer er registrert for dette kjøpet.";
  const summary = e.aiLong || e.aiShort || fallback;
  return (
    <View style={[s.block, { gap: 11 }]}>
      <View
        style={{
          borderRadius: 24,
          backgroundColor: pale,
          padding: 16,
          gap: 12,
        }}
      >
        <View style={s.row}>
          <Logo entry={e} />
          <View style={s.grow}>
            <T bold size={20}>
              {e.merchant}
            </T>
            <T size={13} color={gray}>
              {e.category} · {local(e.date)}
            </T>
          </View>
          <Round icon={Pencil} label="Rediger" on={edit} />
        </View>
        {findLogo && !identify(e.merchant) && <LogoLookup find={findLogo} />}
        <T size={36} one bold>
          −{money(total(e))}
        </T>
        <View style={{ gap: 7 }}>
          <View style={[s.row, { gap: 7 }]}>
            <GlimtMerke size={22} />
            <T bold size={14} color={light ? "#205440" : "#9adebf"}>
              Glimt · Sammendrag
            </T>
          </View>
          <T size={15} style={{ lineHeight: 22 }}>
            {summary}
          </T>
        </View>
      </View>
      <View style={s.between}>
        <T bold>Originalkvittering</T>
        <T size={14} color={e.receipt ? green : gray}>
          {e.receipt ? "Vedlagt" : "Mangler"}
        </T>
      </View>
      {synced ? (
        <>
          {e.receiptId && Platform.OS !== "web" ? (
            <Button label="Vis originalkvittering" on={() => set("original")}>
              <View
                style={[
                  s.between,
                  { padding: 15, backgroundColor: pale, borderRadius: 18 },
                ]}
              >
                <View style={s.row}>
                  <Paperclip size={18} color={blue} />
                  <T bold color={blue} size={15}>
                    Vis original
                  </T>
                </View>
                <ChevronRight size={18} color={blue} />
              </View>
            </Button>
          ) : e.receipt ? (
            <T color={gray}>Originalen er ikke tilgjengelig her.</T>
          ) : null}
          {panel === "original" && e.receiptId && (
            <Modal
              animationType="slide"
              presentationStyle="pageSheet"
              onRequestClose={() => set("")}
            >
              <View style={{ flex: 1, backgroundColor: "#000" }}>
                <View style={[s.between, { padding: 14 }]}>
                  <T bold color="#fff">
                    Originalkvittering
                  </T>
                  <Round
                    glass
                    label="Lukk originalkvittering"
                    icon={X}
                    on={() => set("")}
                  />
                </View>
                {Platform.OS === "android" ? (
                  <AndroidOriginal receiptId={e.receiptId} />
                ) : (
                  <AppleOriginal style={{ flex: 1 }} receiptId={e.receiptId} />
                )}
              </View>
            </Modal>
          )}
          {!!lines.length && (
            <View style={{ gap: 10, marginTop: 10 }}>
              <T bold>Varelinjer · {lines.length}</T>
              <View
                style={{
                  backgroundColor: pale,
                  borderRadius: 20,
                  paddingHorizontal: 15,
                }}
              >
                {lines.map((line, i) => (
                  <View
                    key={i}
                    style={[
                      s.row,
                      { alignItems: "flex-start", paddingVertical: 12 },
                      i < lines.length - 1 && s.line,
                    ]}
                  >
                    <T size={14} style={s.grow}>
                      {line.name}
                    </T>
                    <T size={14} bold>
                      {line.price == null
                        ? "–"
                        : (line.price < 0 ? "−" : "") + money(line.price)}
                    </T>
                  </View>
                ))}
              </View>
            </View>
          )}
        </>
      ) : (
        <>
          {e.receipt ? (
            <>
              <Button label="Vis originalkvittering" on={() => set("original")}>
                <Paper e={e} />
                <View style={[s.row, s.center, { minHeight: 44 }]}>
                  <T size={14} color={blue}>
                    Vis original
                  </T>
                  <ChevronRight size={16} color={blue} />
                </View>
              </Button>
              {panel === "original" && (
                <Modal
                  animationType="fade"
                  transparent
                  presentationStyle="overFullScreen"
                  onRequestClose={() => set("")}
                  statusBarTranslucent
                >
                  <View style={{ flex: 1 }}>
                    <ReceiptViewer
                      key={page}
                      photo={page ? extra : photo}
                      top={closeTop}
                      bottom={bottom}
                      close={() => set("")}
                    >
                      {e.imageId ? (
                        <T style={{ textAlign: "center" }}>
                          Bildet er ikke tilgjengelig på enheten.
                        </T>
                      ) : (
                        <Paper e={initial} />
                      )}
                    </ReceiptViewer>
                    {!!e.pageIds?.length && (
                      <View
                        style={{
                          position: "absolute",
                          alignSelf: "center",
                          bottom: bottom + 18,
                          backgroundColor: "#222",
                          borderRadius: 26,
                          flexDirection: "row",
                          alignItems: "center",
                        }}
                      >
                        <Button
                          label="Forrige bilde"
                          on={() => turn(Math.max(0, page - 1))}
                        >
                          <T color="#fff" style={{ padding: 14 }}>
                            ‹ Forrige
                          </T>
                        </Button>
                        <T color="#fff">
                          {page + 1} / {e.pageIds.length + 1}
                        </T>
                        <Button
                          label="Neste bilde"
                          on={() =>
                            turn(Math.min(e.pageIds?.length ?? 0, page + 1))
                          }
                        >
                          <T color="#fff" style={{ padding: 14 }}>
                            Neste ›
                          </T>
                        </Button>
                      </View>
                    )}
                    <View
                      style={{ position: "absolute", top: closeTop, right: 16 }}
                    >
                      {liquid ? (
                        <AppleButton
                          dark
                          label="Lukk originalkvittering"
                          on={() => set("")}
                          symbol="xmark"
                        />
                      ) : (
                        <Button
                          label="Lukk originalkvittering"
                          on={() => set("")}
                        >
                          <View
                            style={[
                              s.center,
                              {
                                width: 46,
                                height: 46,
                                backgroundColor: liquid
                                  ? "transparent"
                                  : "#242428",
                                borderRadius: android ? 15 : 23,
                                overflow: "hidden",
                              },
                              !android &&
                                !liquid && {
                                  borderWidth: 1,
                                  borderColor: "#ffffff44",
                                  borderTopColor: "#ffffff88",
                                  backgroundColor: "#10101780",
                                },
                            ]}
                          >
                            {!android && (
                              <>
                                <Frost dark radius={23} />
                                {!liquid && (
                                  <LinearGradient
                                    colors={[
                                      "#ffffff35",
                                      "#ffffff04",
                                      "#ffffff17",
                                    ]}
                                    style={StyleSheet.absoluteFill}
                                  />
                                )}
                              </>
                            )}
                            <X size={23} color="#fff" />
                          </View>
                        </Button>
                      )}
                    </View>
                  </View>
                </Modal>
              )}
              <Button
                label="La Glimt lese kvitteringen på nytt"
                on={() => (photo ? reread() : set("les"))}
              >
                <LinearGradient
                  colors={[
                    "#f98a67",
                    "#f2c14e",
                    "#56c4ae",
                    "#9780ed",
                    "#ff9378",
                  ]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ borderRadius: 28, padding: 1.5 }}
                >
                  <View
                    style={[
                      s.row,
                      s.center,
                      {
                        borderRadius: 27,
                        minHeight: 51,
                        backgroundColor: light ? "#191921" : "#f9f8fc",
                        paddingHorizontal: 12,
                        gap: 9,
                      },
                    ]}
                  >
                    <GlimtMerke size={25} />
                    <T
                      bold
                      size={15}
                      color={light ? "#fff" : "#15151a"}
                      style={{ flexShrink: 1, textAlign: "center" }}
                    >
                      La Glimt lese kvitteringen på nytt
                    </T>
                  </View>
                </LinearGradient>
              </Button>
              {panel === "les" && (
                <T color={gray} size={14}>
                  Demolesing fullført · {initial.items.length} varelinjer ·{" "}
                  {money(total(initial))}. Ingen endringer er lagret.
                </T>
              )}
            </>
          ) : (
            <>
              <T color={gray}>
                Ingen kvittering er koblet til denne transaksjonen.
              </T>
              <Action
                solid
                icon={Paperclip}
                title="Legg ved kvittering"
                on={attach}
              />
            </>
          )}
          <View style={s.row}>
            <Action solid secondary title="Rediger alt" on={edit} />
            <Action
              solid
              secondary
              title="Endre kategori"
              on={() => set(panel === "kategori" ? "" : "kategori")}
            />
          </View>
          {panel === "kategori" && (
            <Options
              current={e.category}
              values={categories}
              set={(c) => {
                change(c);
                set("");
              }}
            />
          )}
          <Action
            solid
            secondary
            title="Bankutskrift"
            on={() => set(panel === "bank" ? "" : "bank")}
          />
          {panel === "bank" && (
            <View style={[s.block, { gap: 11 }]}>
              <T bold>
                {e.account} · {local(e.date)}
              </T>
              <View style={s.between}>
                <T style={s.grow}>{e.merchant}</T>
                <T>−{money(total(e))}</T>
              </View>
            </View>
          )}
        </>
      )}
      <T color={gray} size={13}>
        {e.account} · {e.folder} · {e.source || "Demodata"}
      </T>
    </View>
  );
}
