import { AddressEditor, cleanAddresses } from "../Addresses";
import CarrierPicker from "../CarrierPicker";
import { carrierHints, integrated, usesPage } from "../tracking";
import { record } from "../LocalHistory";
import { applyPosten } from "../posten";
import { Mail, ChevronRight } from "lucide-react-native";
import React, { useState, useEffect, useRef } from "react";
import { Platform, View, TextInput } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { notificationAsync, NotificationFeedbackType } from "expo-haptics";
import { Page, T, Tap } from "../ui";
import { useTheme } from "../theme";
import { useStore } from "../store";
import { Addresses, Parcel, demoShipment, demoNumber } from "../data";
export default function Edit() {
  const { s, ink, muted, soft, bg, dark, accent, selectedFill, selectedInk } =
    useTheme();
  const { items, set, request, demo: demoMode } = useStore(),
    { id } = useLocalSearchParams<{ id: string }>(),
    p = items.find((x) => x.id === id);
  const [name, rename] = useState(p?.name || ""),
    [number, change] = useState(p?.id || ""),
    [manual, select] = useState(p?.carrier || ""),
    [pickup, setPickup] = useState(!!p?.pickup),
    [error, warn] = useState("");
  const [demo, setDemo] = useState(!!p && !p.posten);
  const [addresses, setAddresses] = useState<Addresses>(p?.addresses ?? {});
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const hints = demo || p ? [] : carrierHints(number);
  const carrier =
    manual ||
    (demo || !number.trim() ? "Posten" : hints.length === 1 ? hints[0] : "");
  const live = integrated(carrier) && !demo;
  const [link, writeLink] = useState(p?.privateLink ?? "");
  const porter = carrier === "Porterbuddy" && !demo;
  async function save(pending = false) {
    if (busy) return;
    const code = number.toUpperCase().replace(/\s/g, "");
    if (!/^[A-Z0-9-]{5,40}$/.test(code) || !/[0-9]/.test(code))
      return warn(
        "Bruk 5–40 bokstaver, tall eller bindestreker. Ta med minst ett tall.",
      );
    if (!carrier) return warn("Velg transportør før du fortsetter.");
    if (!p && items.some((x) => x.id === code))
      return warn(
        "Pakken er allerede lagt til. Søk etter nummeret for å finne den, også i arkivet.",
      );
    if (
      porter &&
      link.trim() &&
      !/^https:\/\/(?:[a-z0-9-]+\.)*porterbuddy\.(?:com|no)\/\S+$/i.test(
        link.trim(),
      )
    )
      return warn(
        "Bruk en sporingslenke fra porterbuddy.com eller porterbuddy.no.",
      );
    const draft: Parcel = {
      privateLink: porter ? link.trim() : undefined,
      ...(p || {
        id: code,
        day: 3,
        stage: 0,
        origin: "Newark, NJ",
        seen: true,
      }),
      carrier,
      name: name.trim() || carrier,
    };
    let parcel = draft;
    if (!p && live && !pending) {
      setBusy(true);
      warn("");
      try {
        parcel = applyPosten(draft, await request(code, carrier, link.trim()));
        if (!mounted.current) return;
      } catch (e) {
        warn((e as Error).message);
        return;
      } finally {
        setBusy(false);
      }
    } else if (!p)
      parcel = demo
        ? demoShipment({ ...draft, pickup })
        : record(
            { ...draft, privateLink: porter ? link.trim() : undefined },
            "Lagret lokalt",
          );
    if (pending) {
      parcel.local = false;
      parcel.posten!.heading = "Venter på sporing";
      parcel.posten!.scans[0].title =
        "Nummer lagret. Ingen hendelser hentet ennå.";
    }
    const savedAddresses = cleanAddresses(addresses);
    set((old) =>
      p
        ? old.map((x) =>
            x.id === p.id
              ? {
                  ...x,
                  name: parcel.name,
                  addresses: savedAddresses,
                  posten:
                    x.posten &&
                    (carrier !== x.carrier ||
                      (porter && link.trim() !== x.privateLink))
                      ? { ...x.posten, addresses: undefined }
                      : x.posten,
                  privateLink: porter ? link.trim() : undefined,
                  carrier,
                }
              : x,
          )
        : [{ ...parcel, addresses: savedAddresses }, ...old],
    );
    void notificationAsync(NotificationFeedbackType.Success);
    if (p) router.back();
    else router.replace({ pathname: "/detail", params: { id: code } });
  }
  return (
    <Page title={p ? "Rediger pakke" : "Legg til pakke"}>
      <View pointerEvents={busy ? "none" : "auto"} style={{ gap: 16 }}>
        {!p && (
          <Tap
            on={() => router.push("/email")}
            style={{
              ...s.row,
              backgroundColor: dark ? "#182c52" : "#eaf1ff",
              borderRadius: 20,
              padding: 16,
            }}
          >
            <Mail color={accent} />
            <View style={s.grow}>
              <T font="extra" size={16}>
                Importer fra e-post
              </T>
              <T color={muted} size={13}>
                Demo av automatisk sporing
              </T>
            </View>
            <ChevronRight color={ink} size={19} />
          </Tap>
        )}
        <View style={{ ...s.row, justifyContent: "space-between" }}>
          <T>Sporingsnummer</T>
          {!p && (demoMode || Platform.OS === "web") && (
            <Tap
              label={demo ? "Bruk ekte nummer" : "Lag demonummer"}
              style={{ minHeight: 44, justifyContent: "center" }}
              on={() => {
                change(demo ? "" : demoNumber());
                setDemo(!demo);
                select("");
                warn("");
              }}
            >
              <T color={accent}>
                {demo ? "Bruk ekte nummer" : "Lag demonummer"}
              </T>
            </Tap>
          )}
        </View>
        <TextInput
          editable={!p && !busy}
          accessibilityLabel="Sporingsnummer"
          style={s.input}
          value={number}
          onChangeText={(x) => {
            warn("");
            change(x);
            if (!x.trim()) select("");
            if (demo && !x.startsWith("DEMO")) setDemo(false);
          }}
          placeholder="Skriv inn sporingsnummer"
          placeholderTextColor={muted}
          autoCorrect={false}
          autoCapitalize="characters"
        />
        {!!error && <T color={dark ? "#ff9999" : "#ab2222"}>{error}</T>}
        <T>Navn på pakken (valgfritt)</T>
        <TextInput
          accessibilityLabel="Navn på pakken"
          style={s.input}
          value={name}
          onChangeText={rename}
          placeholder="F.eks. løpesko"
          placeholderTextColor={muted}
          maxLength={50}
        />
        <T>Transportør</T>
        {!manual && number.trim() !== "" && !demo && (
          <View style={{ gap: 8 }}>
            <T size={13} color={muted}>
              {hints.length === 1
                ? "Foreslått ut fra nummeret. Du kan endre valget."
                : hints.length
                  ? "Flere transportører kan passe. Velg én."
                  : "Velg transportør hvis nummeret ikke gjenkjennes."}
            </T>
            {hints.length > 1 && (
              <View style={{ ...s.row, flexWrap: "wrap", gap: 6 }}>
                {hints.map((n) => (
                  <Tap
                    key={n}
                    on={() => {
                      select(n);
                      warn("");
                    }}
                    style={{
                      backgroundColor: soft,
                      padding: 12,
                      borderRadius: 18,
                    }}
                  >
                    <T color={accent} size={14}>
                      {n}
                    </T>
                  </Tap>
                ))}
              </View>
            )}
          </View>
        )}
        <CarrierPicker
          value={carrier}
          locked={!!p}
          choose={(x) => {
            select(x);
            warn("");
          }}
        />
        {porter && (
          <TextInput
            accessibilityLabel="Sporingslenke fra Porterbuddy"
            value={link}
            onChangeText={writeLink}
            placeholder="Sporingslenke fra SMS"
            autoCapitalize="none"
            autoCorrect={false}
            style={s.input}
            placeholderTextColor={muted}
          />
        )}
        {!!carrier && !p && !demo && !live && (
          <T size={14} color={muted}>
            Lagres lokalt. Legg til hendelser selv eller åpne sporingslenken for
            å se siste status.
          </T>
        )}
        {!p && demo && (
          <>
            <T>Demorute til Bergen</T>
            <View style={s.row}>
              {["Hjemlevering", "Hent i butikk"].map((x, i) => (
                <Tap
                  key={x}
                  flex
                  selected={pickup === !!i}
                  style={{
                    ...s.cta,
                    backgroundColor: pickup === !!i ? selectedFill : soft,
                  }}
                  on={() => setPickup(!!i)}
                >
                  <T color={pickup === !!i ? selectedInk : ink}>{x}</T>
                </Tap>
              ))}
            </View>
          </>
        )}
        <AddressEditor
          automatic={p?.posten?.addresses}
          value={addresses}
          onChange={setAddresses}
        />
        {live && !p && (
          <T size={14} color={muted}>
            {porter
              ? "Bruk lenken fra SMS for å hente historikken fra Porterbuddy."
              : usesPage(carrier)
                ? "Mobilappen prøver å lese hendelser direkte på sporingssiden til " +
                  carrier +
                  "."
                : "Nummeret sendes direkte til " +
                  carrier +
                  "s åpne sporingsside."}{" "}
            Historikken lagres på denne enheten.
          </T>
        )}
        {live && !p && !!error && !busy && (
          <Tap
            on={() => save(true)}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <T color={accent}>Lagre nummer og prøv igjen senere</T>
          </Tap>
        )}
        <Tap
          on={() => save()}
          style={{ ...s.cta, backgroundColor: selectedFill }}
        >
          <T color={selectedInk} size={17}>
            {busy
              ? "Henter fra " + carrier + " …"
              : p
                ? "Lagre endringer"
                : !carrier
                  ? "Velg transportør først"
                  : live
                    ? "Spor hos " + carrier
                    : demo
                      ? "Spor pakke"
                      : "Lagre pakke"}
          </T>
        </Tap>
        {demo && (
          <T size={14} color={muted}>
            Demo · Sporingshendelser og datoer er eksempler. Listen lagres på
            denne enheten.
          </T>
        )}
      </View>
    </Page>
  );
}
