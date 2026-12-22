import { Mail, ChevronRight } from "lucide-react-native";
import React, { useState } from "react";
import { View, TextInput } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { notificationAsync, NotificationFeedbackType } from "expo-haptics";
import { Page, T, Tap } from "../ui";
import { useTheme } from "../theme";
import { useStore } from "../store";
import { carriers, Parcel, demoShipment, demoNumber } from "../data";
export default function Edit() {
  const { s, ink, muted, soft, bg, dark, accent } = useTheme();
  const { items, set } = useStore(),
    { id } = useLocalSearchParams<{ id: string }>(),
    p = items.find((x) => x.id === id);
  const [name, rename] = useState(p?.name || ""),
    [number, change] = useState(p?.id || ""),
    [carrier, select] = useState(p?.carrier || "Posten"),
    [pickup, setPickup] = useState(!!p?.pickup),
    [error, warn] = useState("");
  function save() {
    const code = number.toUpperCase().replace(/\s/g, "");
    if (!/^[A-Z0-9-]{5,40}$/.test(code) || !/[0-9]/.test(code))
      return warn(
        "Bruk 5–40 bokstaver, tall eller bindestreker. Ta med minst ett tall.",
      );
    if (!p && items.some((x) => x.id === code))
      return warn(
        "Pakken er allerede lagt til. Søk etter nummeret for å finne den, også i arkivet.",
      );
    const draft: Parcel = {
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
    const parcel = p ? draft : demoShipment({ ...draft, pickup });
    set(
      p ? items.map((x) => (x.id === p.id ? parcel : x)) : [parcel, ...items],
    );
    void notificationAsync(NotificationFeedbackType.Success);
    if (p) router.back();
    else router.replace({ pathname: "/detail", params: { id: code } });
  }
  return (
    <Page title={p ? "Rediger pakke" : "Legg til pakke"}>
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
              Se hvordan automatisk sporing fungerer
            </T>
          </View>
          <ChevronRight color={ink} size={19} />
        </Tap>
      )}
      <View style={{ ...s.row, justifyContent: "space-between" }}>
        <T>Sporingsnummer</T>
        {!p && (
          <Tap
            label="Lag demonummer"
            style={{ minHeight: 44, justifyContent: "center" }}
            on={() => {
              change(demoNumber());
              warn("");
            }}
          >
            <T color={accent}>Lag demonummer</T>
          </Tap>
        )}
      </View>
      <TextInput
        editable={!p}
        accessibilityLabel="Sporingsnummer"
        style={s.input}
        value={number}
        onChangeText={(x) => {
          warn("");
          change(x);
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
      <View style={{ ...s.row, gap: 8, flexWrap: "wrap" }}>
        {carriers.map((x) => (
          <Tap
            key={x}
            selected={carrier === x}
            on={() => select(x)}
            style={{
              backgroundColor: carrier === x ? ink : soft,
              padding: 13,
              borderRadius: 24,
            }}
          >
            <T color={carrier === x ? bg : ink}>{x}</T>
          </Tap>
        ))}
      </View>
      {!p && (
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
                  backgroundColor: pickup === !!i ? ink : soft,
                }}
                on={() => setPickup(!!i)}
              >
                <T color={pickup === !!i ? bg : ink}>{x}</T>
              </Tap>
            ))}
          </View>
        </>
      )}
      <Tap on={save} style={s.cta}>
        <T color={bg} size={17}>
          {p ? "Lagre endringer" : "Spor pakke"}
        </T>
      </Tap>
      <T size={14} color={muted}>
        Sporingshendelser og datoer er eksempler. Listen lagres på denne
        enheten.
      </T>
    </Page>
  );
}
