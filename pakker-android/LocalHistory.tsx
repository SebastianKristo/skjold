import React, { useState } from "react";
import { View, TextInput } from "react-native";
import { T, Tap } from "./ui";
import { useTheme } from "./theme";
import { useStore } from "./store";
import { type Parcel } from "./data";
import { applyPosten, locationFor } from "./posten";

export function record(p: Parcel, title: string, place = "", time = "") {
  const now = new Date();
  const date =
    time.trim() ||
    now.toLocaleDateString("nb-NO", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }) +
      " kl. " +
      now.toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
  const scan = { title, time: date, ...locationFor(place) };
  return {
    ...applyPosten(p, {
      heading: title,
      scans: [scan, ...(p.posten?.scans ?? [])],
      checked: now.getTime(),
      version: 2,
    }),
    local: true,
    seen: true,
  };
}
export default function LocalHistory({ p }: { p: Parcel }) {
  const { set } = useStore();
  const { s, soft, muted, bg, accent } = useTheme();
  const [open, change] = useState(false),
    [title, choose] = useState("Underveis"),
    [place, where] = useState(""),
    [time, when] = useState("");
  return (
    <View
      style={{ backgroundColor: soft, borderRadius: 22, padding: 16, gap: 12 }}
    >
      <T font="extra">Lokal historikk</T>
      <T color={muted} size={14}>
        Her lagrer du oppdateringer selv. De er tilgjengelige uten nett.
      </T>
      {open && (
        <>
          <View style={{ ...s.row, flexWrap: "wrap" }}>
            {[
              "Underveis",
              "På terminal",
              "Ute for levering",
              "Klar til henting",
              "Levert",
            ].map((t) => (
              <Tap
                key={t}
                on={() => choose(t)}
                style={{ backgroundColor: bg, borderRadius: 18, padding: 10 }}
              >
                <T size={13} color={t === title ? accent : muted}>
                  {t}
                </T>
              </Tap>
            ))}
          </View>
          <TextInput
            accessibilityLabel="Hendelse"
            value={title}
            onChangeText={choose}
            style={{ ...s.input, backgroundColor: bg }}
            maxLength={150}
          />
          <TextInput
            value={place}
            onChangeText={where}
            placeholder="Poststed (valgfritt)"
            placeholderTextColor={muted}
            style={{ ...s.input, backgroundColor: bg }}
            maxLength={70}
          />
          <TextInput
            value={time}
            onChangeText={when}
            placeholder="Tidspunkt (standard er nå)"
            placeholderTextColor={muted}
            style={{ ...s.input, backgroundColor: bg }}
            maxLength={42}
          />
          <Tap
            on={() => {
              if (!title.trim()) return;
              set((items) =>
                items.map((x) =>
                  x.id === p.id ? record(x, title.trim(), place, time) : x,
                ),
              );
              change(false);
              where("");
              when("");
            }}
            style={s.cta}
          >
            <T color={bg}>Lagre hendelse</T>
          </Tap>
        </>
      )}
      <Tap
        on={() => change(!open)}
        style={{ minHeight: 44, justifyContent: "center" }}
      >
        <T color={accent}>{open ? "Avbryt" : "Legg til hendelse"}</T>
      </Tap>
    </View>
  );
}
