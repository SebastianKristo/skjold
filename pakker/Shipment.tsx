import { useSafeAreaInsets } from "react-native-safe-area-context";
import { trackingURL } from "./tracking";
import StatusArt from "./StatusArt";
import RouteMap from "./RouteMap";
import React, { useState, useEffect } from "react";
import {
  Pressable,
  Image,
  ScrollView,
  View,
  Linking,
  Platform,
  useWindowDimensions,
} from "react-native";
import { router } from "expo-router";
import { setStringAsync } from "expo-clipboard";
import {
  ExternalLink,
  ChevronRight,
  Maximize2,
  Check,
  Copy,
  Pencil,
  Share2,
  Users,
  Archive,
  ArchiveRestore,
  MapPin,
} from "lucide-react-native";
import { Page, T, Tap, Logo, blue, lime } from "./ui";
import { useTheme } from "./theme";
import { useStore } from "./store";
import { history, status, eta, kind, demoShipment, finalStep } from "./data";
export default function Shipment({
  id,
  embedded = false,
  hasCard = false,
}: {
  id: string;
  embedded?: boolean;
  hasCard?: boolean;
}) {
  const { s, ink, muted, soft, bg, dark, accent } = useTheme();
  const safe = useSafeAreaInsets(),
    { items, set } = useStore(),
    p = items.find((x) => x.id === id);
  const [failed, fail] = useState(false);
  const wide = useWindowDimensions().width >= 720 && !embedded;
  const [copied, copy] = useState(false);
  useEffect(() => {
    if (!embedded && p && !p.seen)
      set((old) => old.map((x) => (x.id === id ? { ...x, seen: true } : x)));
  }, [id, p?.seen]);
  if (!p)
    return (
      <Page title="Pakken er ikke tilgjengelig">
        <T>Sporingsnummeret finnes ikke i listen din.</T>
      </Page>
    );
  const url = trackingURL(p.carrier, id);
  const hasPhoto = p.deliveryPhoto && p.stage === 3;
  const Icon = p.archived ? ArchiveRestore : Archive;
  const actions = (
    <View style={s.row}>
      <Tap
        label="Del pakke"
        style={{
          ...s.circle,
          backgroundColor: p.sharedWith?.length ? lime : soft,
        }}
        on={() => router.push({ pathname: "/share", params: { id } })}
      >
        {p.sharedWith?.length ? (
          <Users color="#101116" size={20} />
        ) : (
          <Share2 color={ink} size={20} />
        )}
      </Tap>
      <Tap
        label="Rediger pakke"
        style={s.circle}
        on={() => router.push({ pathname: "/edit", params: { id } })}
      >
        <Pencil color={ink} size={20} />
      </Tap>
    </View>
  );
  function update(step: number, playing = false) {
    set((old) =>
      old.map((x) => (x.id === id ? demoShipment(x, step, playing) : x)),
    );
  }
  const body = (
    <View style={wide ? { flexDirection: "row", gap: 26 } : { gap: 18 }}>
      <View style={{ gap: 18, flex: wide ? 1 : undefined }}>
        {(!hasCard || hasPhoto) && (
          <View
            style={{
              backgroundColor: hasCard ? soft : blue,
              borderRadius: 28,
              padding: embedded ? 15 : 21,
              gap: 15,
            }}
          >
            {!embedded && (
              <View style={s.row}>
                <Logo brand={p.brand} />
                <View style={s.grow}>
                  <T size={20} color="white" font="extra">
                    {p.name}
                  </T>
                  <T color="white">{p.carrier}</T>
                </View>
                <StatusArt p={p} size={84} />
              </View>
            )}
            <View style={{ ...s.row, gap: 8 }}>
              <View style={{ flex: 1, gap: 12 }}>
                <T
                  color={hasCard ? ink : "white"}
                  size={embedded ? 19 : hasPhoto ? 24 : 26}
                  font="extra"
                >
                  {status(p)}
                </T>
                <T color={hasCard ? muted : "white"} size={embedded ? 13 : 15}>
                  {p.stage === 3 ? "Levert" : "Forventet levering"} ·{" "}
                  {p.stage === 2 ? "I dag kl. " : ""}
                  {eta(p)}
                </T>
              </View>
              {embedded && !hasPhoto && <StatusArt p={p} size={72} />}
              {hasPhoto && (
                <Tap
                  label="Åpne leveringsbilde"
                  on={() => router.push({ pathname: "/photo", params: { id } })}
                  style={{
                    width: 80,
                    height: 68,
                    marginHorizontal: 2,
                    borderRadius: 16,
                    borderWidth: 2,
                    borderColor: "#ffffffad",
                    overflow: "hidden",
                  }}
                >
                  <Image
                    source={require("./assets/door.png")}
                    style={{ width: "100%", height: "100%" }}
                  />
                  <View
                    style={{
                      position: "absolute",
                      bottom: 3,
                      right: 3,
                      borderRadius: 12,
                      backgroundColor: "#101116b8",
                      padding: 5,
                    }}
                  >
                    <Maximize2 color="white" size={13} />
                  </View>
                </Tap>
              )}
            </View>
          </View>
        )}
        {!!p.sharedWith?.length && (
          <Tap
            style={{ ...s.row, minHeight: 44 }}
            on={() => router.push({ pathname: "/share", params: { id } })}
          >
            <Users size={18} color={accent} />
            <View style={s.grow}>
              <T color={accent}>Delt med {p.sharedWith.join(", ")} · Demo</T>
            </View>
          </Tap>
        )}
        <RouteMap p={p} />
        {p.step != null && (
          <View
            style={{
              backgroundColor: soft,
              borderRadius: 22,
              padding: 16,
              gap: 12,
            }}
          >
            <View style={{ ...s.row, justifyContent: "space-between" }}>
              <T font="extra">Demorute til Bergen</T>
              <T size={13} color={muted}>
                {p.step + 1} av {finalStep + 1}
              </T>
            </View>
            <T size={14} color={muted}>
              {p.step === finalStep
                ? p.pickup
                  ? "Pakken er hentet i butikken."
                  : "Pakken ligger ved inngangsdøren."
                : p.nextScan
                  ? "Ny hendelse hvert 12. sekund mens appen er åpen."
                  : [
                      "Neste stopp er Billund. Pakken venter på transport fra Amsterdam.",
                      "Flyet er på vei til Gardermoen. Der skal pakken gjennom tollen.",
                      "Etter fortolling sendes pakken til terminalen i Bergen.",
                      p.pickup
                        ? "Pakken sorteres i Bergen før den sendes til hentestedet."
                        : "Pakken sorteres i Bergen før den lastes på bilen.",
                      p.pickup
                        ? "Pakken er på vei til hentestedet i Bergen."
                        : "Sjåføren leverer pakken ved inngangsdøren i Bergen.",
                    ][p.step]}
            </T>
            {!p.archived && (
              <View style={{ ...s.row, gap: 8 }}>
                {p.step < finalStep && (
                  <Tap
                    flex
                    style={{
                      ...s.cta,
                      minHeight: 46,
                      padding: 8,
                      backgroundColor: bg,
                    }}
                    on={() =>
                      set((old) =>
                        old.map((x) =>
                          x.id === id
                            ? {
                                ...x,
                                nextScan: x.nextScan
                                  ? undefined
                                  : Date.now() + 12000,
                              }
                            : x,
                        ),
                      )
                    }
                  >
                    <T size={14}>{p.nextScan ? "Pause" : "Spill av"}</T>
                  </Tap>
                )}
                <Tap
                  flex
                  style={{ ...s.cta, minHeight: 46, padding: 8 }}
                  on={() =>
                    update(p.step === finalStep ? 0 : p.step! + 1, !!p.nextScan)
                  }
                >
                  <T size={14} color={bg}>
                    {p.step === finalStep
                      ? "Start demoen på nytt"
                      : "Neste steg"}
                  </T>
                </Tap>
              </View>
            )}
          </View>
        )}
      </View>
      <View style={{ gap: 18, flex: wide ? 1 : undefined }}>
        <T font="extra" size={21}>
          Sporingshistorikk
        </T>
        <View>
          {history(p).map(([title, location, time], i, all) => (
            <Pressable
              key={title}
              accessibilityRole="button"
              accessibilityLabel={
                title + " · " + location + " · " + time + " · Vis på kart"
              }
              onPress={() =>
                router.push({
                  pathname: "/map",
                  params: { id, scan: String(i) },
                })
              }
              style={{ ...s.row, alignItems: "flex-start" }}
            >
              <View style={{ alignSelf: "stretch", alignItems: "center" }}>
                <View
                  style={{
                    ...s.circle,
                    width: 26,
                    height: 26,
                    backgroundColor: i ? soft : lime,
                  }}
                >
                  <Check color={i ? ink : "#101116"} size={15} />
                </View>
                {i < all.length - 1 && (
                  <View style={{ flex: 1, width: 2, backgroundColor: soft }} />
                )}
              </View>
              <View style={{ flex: 1, paddingBottom: 16, gap: 3 }}>
                <T font="bold" size={16}>
                  {title}
                </T>
                <T color={muted} size={14}>
                  {location} · {time}
                </T>
              </View>
              <ChevronRight color={muted} size={16} style={{ marginTop: 8 }} />
            </Pressable>
          ))}
        </View>
        <Tap
          label="Kopier sporingsnummer"
          on={async () => {
            copy(await setStringAsync(id));
          }}
          style={{
            ...s.row,
            backgroundColor: soft,
            borderRadius: 20,
            padding: 16,
          }}
        >
          <View style={s.grow}>
            <T size={13} color={muted}>
              {copied ? "Kopiert" : "Sporingsnummer"}
            </T>
            <T font="bold">{id}</T>
          </View>
          {copied ? <Check color={ink} /> : <Copy color={ink} size={20} />}
        </Tap>
        {url && (
          <Tap
            label={"Spor hos " + p.carrier}
            style={{ ...s.row, minHeight: 48, justifyContent: "center" }}
            on={() => {
              fail(false);
              if (Platform.OS === "web")
                window.open(url, "_blank", "noopener,noreferrer");
              else Linking.openURL(url).catch(() => fail(true));
            }}
          >
            <ExternalLink color={accent} size={19} />
            <T color={accent} font="bold">
              Spor hos {p.carrier}
            </T>
          </Tap>
        )}
        {failed && (
          <T color={muted}>
            Kunne ikke åpne sporingssiden. Kopier nummeret og prøv i
            nettleseren.
          </T>
        )}
        <View style={s.row}>
          <MapPin color={ink} size={21} />
          <View>
            <T color={muted} size={13}>
              {p.pickup || kind(p) === "shop"
                ? "Hentested"
                : "Leveringsadresse"}
            </T>
            <T>
              {p.step != null
                ? p.pickup
                  ? "Hentested i Bergen"
                  : "Hjemmeadresse i Bergen"
                : kind(p) === "shop"
                  ? "IKEA Brooklyn"
                  : "Brooklyn, NY 11201"}
            </T>
          </View>
        </View>
        <Tap
          style={{ ...s.cta, ...s.row, backgroundColor: soft }}
          on={() => {
            set(
              items.map((x) =>
                x.id === id
                  ? { ...x, archived: !p.archived, nextScan: undefined }
                  : x,
              ),
            );
            if (!embedded)
              router.canGoBack() ? router.back() : router.replace("/");
          }}
        >
          <Icon color={ink} size={20} />
          <T>{p.archived ? "Gjenopprett pakke" : "Arkiver pakke"}</T>
        </Tap>
      </View>
    </View>
  );
  return embedded ? (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: safe.top + 12,
        paddingBottom: safe.bottom + 18,
        gap: 14,
      }}
    >
      <View style={s.row}>
        <View style={s.grow}>
          <T font="extra" size={24} lines={1}>
            {p.name}
          </T>
          <T color={muted} size={14}>
            {p.carrier}
          </T>
        </View>
        {actions}
      </View>
      {body}
    </ScrollView>
  ) : (
    <Page wide={wide} title="Sporing" action={actions}>
      {body}
    </Page>
  );
}
