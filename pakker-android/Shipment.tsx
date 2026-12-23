import ParcelPanel from "./ParcelPanel";
import { CarrierLogo } from "./CarrierLogo";
import { feedback } from "./feedback";
import { usesPage } from "./tracking";
import LocalHistory from "./LocalHistory";
import SizeCard from "./SizeCard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { trackingURL, provider } from "./tracking";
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
  RefreshCw,
  ExternalLink,
  ChevronRight,
  Maximize2,
  Check,
  Copy,
  Pencil,
  Share2,
  Archive,
  ArchiveRestore,
  MapPin,
} from "lucide-react-native";
import { Page, T, Tap, Logo, blue, lime } from "./ui";
import { useTheme } from "./theme";
import { useStore } from "./store";
import {
  statusColors,
  history,
  status,
  eta,
  kind,
  demoShipment,
  finalStep,
} from "./data";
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
    { items, set, refresh, sync } = useStore(),
    p = items.find((x) => x.id === id);
  useEffect(() => {
    if (
      p?.posten &&
      !p.local &&
      !p.archived &&
      p.stage !== 3 &&
      Date.now() - p.posten.checked >= 900000
    )
      void refresh(id);
  }, [id, refresh]);
  const [failed, fail] = useState(false);
  const { width, height } = useWindowDimensions();
  const wide = width >= 720 && !embedded;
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
  const url = p.privateLink || trackingURL(p.carrier, id);
  const linkName = "Spor hos " + (provider(p.carrier) ?? p.carrier);
  const hasPhoto = p.deliveryPhoto && p.stage === 3;
  const Icon = p.archived ? ArchiveRestore : Archive;
  const actions = (
    <View style={s.row}>
      <Tap
        label="Del pakke"
        style={{
          ...s.circle,
          backgroundColor: soft,
        }}
        on={() => router.push({ pathname: "/share", params: { id } })}
      >
        <Share2 color={ink} size={20} />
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
  const panel =
    height >= 540 &&
    !embedded &&
    !wide &&
    (!p.local || p.posten?.scans.some((e) => e.point)) &&
    history(p).length > 0;
  const carrier = (
    <View
      style={{ backgroundColor: soft, borderRadius: 22, padding: 16, gap: 9 }}
    >
      <View style={{ ...s.row, gap: 10 }}>
        <CarrierLogo name={p.carrier} size={38} />
        <View style={{ flex: 1 }}>
          <T font="extra" size={17}>
            {p.carrier}
          </T>
        </View>
        <Tap
          label="Kopier sporingsnummer"
          on={async () => copy(await setStringAsync(id))}
          style={{ ...s.circle, backgroundColor: bg }}
        >
          {copied ? (
            <Check color={accent} size={19} />
          ) : (
            <Copy color={ink} size={18} />
          )}
        </Tap>
        {url && (
          <Tap
            label={linkName}
            style={{ ...s.circle, backgroundColor: bg }}
            on={() => {
              fail(false);
              if (Platform.OS === "web")
                window.open(url, "_blank", "noopener,noreferrer");
              else Linking.openURL(url).catch(() => fail(true));
            }}
          >
            <ExternalLink size={19} color={ink} />
          </Tap>
        )}
      </View>
      <View style={{ gap: 3 }}>
        <T color={muted} size={13}>
          {copied ? "Kopiert" : "Sporingsnummer"}
        </T>
        <T font="bold" size={16}>
          {id}
        </T>
      </View>
      {failed && (
        <T color={muted}>
          Kunne ikke åpne sporingssiden. Kopier nummeret og prøv i nettleseren.
        </T>
      )}
    </View>
  );
  const body = (
    <View style={wide ? { flexDirection: "row", gap: 26 } : { gap: 18 }}>
      <View style={{ gap: 18, flex: wide ? 1 : undefined }}>
        {panel && carrier}
        {((!panel && !hasCard) || hasPhoto) && (
          <View
            style={{
              backgroundColor: hasCard ? soft : statusColors[kind(p)][1],
              borderRadius: 28,
              padding: embedded ? 15 : 21,
              gap: 15,
            }}
          >
            {!embedded && !panel && (
              <View style={s.row}>
                <Logo brand={p.brand} carrier={p.carrier} />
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
                  {panel ? "Leveringsbilde" : status(p)}
                </T>
                {panel ? (
                  <T color="white" size={14}>
                    Trykk på bildet for å forstørre
                  </T>
                ) : (
                  <T
                    color={hasCard ? muted : "white"}
                    size={embedded ? 13 : 15}
                  >
                    {p.posten
                      ? "Siste hendelse"
                      : p.stage === 3
                        ? "Levert"
                        : "Forventet levering"}{" "}
                    · {!p.posten && p.stage === 2 ? "I dag kl. " : ""}
                    {p.posten?.scans[0].time ?? eta(p)}
                  </T>
                )}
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
        {p.local ? (
          <>
            {usesPage(p.carrier) && (
              <View style={{ gap: 6 }}>
                {p.carrier === "Porterbuddy" && !p.privateLink ? (
                  <Tap
                    style={s.cta}
                    on={() =>
                      router.push({ pathname: "/edit", params: { id } })
                    }
                  >
                    <T color={bg}>Legg inn SMS-lenken</T>
                  </Tap>
                ) : (
                  <Tap style={s.cta} on={() => refresh(id, true, true)}>
                    <T color={bg}>
                      {sync[id] === "busy"
                        ? "Henter …"
                        : "Aktiver automatisk sporing"}
                    </T>
                  </Tap>
                )}
                <T size={13} color={muted}>
                  Henter fra {p.carrier} på mobilen og erstatter manuelle
                  hendelser ved treff.
                </T>
                {!!sync[id] && sync[id] !== "busy" && (
                  <T color={muted}>{sync[id]}</T>
                )}
              </View>
            )}
            <LocalHistory p={p} />
          </>
        ) : (
          p.posten && (
            <View style={{ gap: 8 }}>
              <View style={{ ...s.row, justifyContent: "space-between" }}>
                <View style={s.grow}>
                  <T font="bold">{p.carrier}</T>
                  <T color={muted} size={12}>
                    Sjekket{" "}
                    {new Date(p.posten.checked).toLocaleString("nb-NO", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </T>
                </View>
                <Tap
                  on={() => refresh(id, false, true)}
                  style={{
                    ...s.row,
                    minHeight: 44,
                    backgroundColor: soft,
                    borderRadius: 24,
                    paddingHorizontal: 14,
                  }}
                >
                  <RefreshCw size={16} color={accent} />
                  <T color={accent} size={14}>
                    {sync[id] === "busy" ? "Henter …" : "Oppdater"}
                  </T>
                </Tap>
              </View>
              {!!sync[id] && sync[id] !== "busy" && (
                <T size={14} color={muted}>
                  {sync[id]} Viser sist lagrede historikk.
                </T>
              )}
            </View>
          )
        )}
        {!panel && (!p.local || p.posten?.scans.some((e) => e.point)) && (
          <RouteMap p={p} />
        )}
        {p.posten?.scans.some((s) => s.point) && (
          <T size={12} color={muted}>
            Omtrentlig plassering fra poststedet ved skanning. Ingen
            GPS-sporing. Stedsdata © GeoNames, CC BY 4.0.
          </T>
        )}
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
              key={i + title}
              disabled={!!p.posten && !p.posten.scans[i].point}
              accessibilityRole={
                p.posten && !p.posten.scans[i].point ? "text" : "button"
              }
              accessibilityLabel={
                title +
                " · " +
                location +
                " · " +
                time +
                (p.posten && !p.posten.scans[i].point ? "" : " · Vis på kart")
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
                  {location ? location + " · " : ""}
                  {time}
                </T>
              </View>
              {(!p.posten || p.posten.scans[i].point) && (
                <ChevronRight
                  color={muted}
                  size={16}
                  style={{ marginTop: 8 }}
                />
              )}
            </Pressable>
          ))}
        </View>
        {!panel && carrier}
        <SizeCard p={p} />
        {!p.posten && (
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
        )}
        <Tap
          style={{ ...s.cta, ...s.row, backgroundColor: soft }}
          on={() => {
            feedback("tap");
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
  if (panel)
    return (
      <ParcelPanel p={p} actions={actions}>
        {body}
      </ParcelPanel>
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
