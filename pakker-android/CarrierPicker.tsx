import React, { useState } from "react";
import { View, TextInput } from "react-native";
import { CarrierLogo } from "./CarrierLogo";
import { T, Tap } from "./ui";
import { useTheme } from "./theme";
import { ChevronDown, Check, Package } from "lucide-react-native";
import { allNames, integrated, provider, usesPage } from "./tracking";
export default function CarrierPicker({
  value,
  choose,
  locked,
}: {
  value: string;
  choose: (x: string) => void;
  locked: boolean;
}) {
  const { s, muted, soft, ink, accent } = useTheme();
  const [open, toggle] = useState(false),
    [q, search] = useState(""),
    [count, more] = useState(14);
  const clean = (x: string) =>
    x
      .normalize("NFD")
      .replace(/[\u0300-\u036f\s.-]/g, "")
      .toLowerCase();
  const query = clean(q);
  const results = open
    ? allNames.filter(
        (n) =>
          clean(n).includes(query) ||
          (n === "Porterbuddy" && "potabudy".includes(query)),
      )
    : [value];
  function row(n: string) {
    return (
      <Tap
        key={n}
        label={n || "Velg transportør"}
        style={{ ...s.row, paddingHorizontal: 14, minHeight: 60 }}
        on={() => {
          if (locked) return;
          if (open) choose(n);
          toggle(!open);
          search("");
          more(14);
        }}
      >
        {n ? (
          <CarrierLogo name={n} size={37} />
        ) : (
          <View style={{ width: 37, alignItems: "center" }}>
            <Package size={24} color={muted} />
          </View>
        )}
        <View style={s.grow}>
          <T font="bold" lines={1}>
            {n || "Velg transportør"}
          </T>
          <T size={12} color={muted}>
            {!n
              ? "Søk i transportørlisten"
              : usesPage(n)
                ? n === "Porterbuddy"
                  ? "Via SMS-lenke"
                  : "Automatisk på mobil · Beta"
                : integrated(n)
                  ? "Automatisk sporing"
                  : provider(n) === "17TRACK"
                    ? "Lokal historikk · 17TRACK"
                    : provider(n)
                      ? "Lokal historikk · Sporingslenke"
                      : "Lokal historikk"}
          </T>
        </View>
        {!locked &&
          (!open ? (
            <ChevronDown color={ink} size={18} />
          ) : value === n ? (
            <Check color={accent} />
          ) : null)}
      </Tap>
    );
  }
  return (
    <View
      style={{ backgroundColor: soft, borderRadius: 22, overflow: "hidden" }}
    >
      {open && (
        <View style={{ padding: 10, gap: 8 }}>
          <TextInput
            autoFocus
            accessibilityLabel="Søk etter transportør"
            style={{ ...s.input, color: ink, backgroundColor: "transparent" }}
            value={q}
            autoCorrect={false}
            onChangeText={(v) => {
              search(v);
              more(14);
            }}
            placeholder={
              "Søk blant " + (allNames.length - 1) + " transportører"
            }
            placeholderTextColor={muted}
          />
          <Tap
            on={() => toggle(false)}
            style={{ alignSelf: "flex-end", padding: 8 }}
          >
            <T color={accent}>Avbryt</T>
          </Tap>
        </View>
      )}
      {results.slice(0, count).map(row)}
      {!results.length && row("Annen")}
      {results.length > count && (
        <Tap
          on={() => more(count + 25)}
          style={{ padding: 18, alignItems: "center" }}
        >
          <T color={accent}>Vis flere</T>
        </Tap>
      )}
    </View>
  );
}
