import React, { useState } from "react";
import { trackingURL } from "../tracking";
import { setStringAsync } from "expo-clipboard";
import { View, Share as NativeShare, Platform } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Check, ShieldCheck } from "lucide-react-native";
import { Page, Tap, T, Logo, lime } from "../ui";
import { useTheme } from "../theme";
import { useStore } from "../store";
import { status } from "../data";
const people = [
  { name: "Nora Berg", color: "#ffd8c6" },
  { name: "Emil Hansen", color: "#c7e5ff" },
  { name: "Sara Lind", color: "#d7f4c7" },
  { name: "Oliver Dahl", color: "#e8d8ff" },
];
export default function Share() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { items, set } = useStore();
  const p = items.find((item) => item.id === id);
  const { s, ink, muted, soft, bg } = useTheme();
  const [feedback, notice] = useState("");
  const [selected, select] = useState(p?.sharedWith ?? []);
  if (!p)
    return (
      <Page title="Del pakke">
        <T>Pakken finnes ikke.</T>
      </Page>
    );
  const before = p.sharedWith ?? [];
  const changed =
    selected.length !== before.length ||
    selected.some((name) => !before.includes(name));
  function save() {
    set((old) =>
      old.map((item) =>
        item.id === id ? { ...item, sharedWith: selected } : item,
      ),
    );
    router.back();
  }
  return (
    <Page title="Del pakke">
      <View
        style={{
          ...s.row,
          backgroundColor: soft,
          padding: 15,
          borderRadius: 22,
        }}
      >
        <Logo brand={p.brand} />
        <View style={s.grow}>
          <T size={18} font="extra" lines={1}>
            {p.name}
          </T>
          <T size={14} color={muted}>
            {p.carrier} · {status(p)}
          </T>
        </View>
      </View>
      <Tap
        style={s.cta}
        on={async () => {
          const url = trackingURL(p.carrier, p.id);
          const message = [
            "Pakker · Demo",
            p.name + " · " + p.carrier + " · " + p.id,
            status(p),
            url,
          ]
            .filter(Boolean)
            .join("\n");
          try {
            if (Platform.OS === "web") {
              if (await setStringAsync(message))
                notice("Sporingsinformasjonen er kopiert.");
              else notice("Kunne ikke kopiere sporingsinformasjonen.");
            } else await NativeShare.share({ message });
          } catch {
            notice("Kunne ikke åpne deling. Prøv igjen.");
          }
        }}
      >
        <T color={bg} font="extra">
          {Platform.OS === "web"
            ? "Kopier sporingsinformasjon"
            : "Del via andre apper"}
        </T>
      </Tap>
      {!!feedback && <T color={muted}>{feedback}</T>}
      <T font="extra" size={19}>
        Del med demobrukere
      </T>
      <View>
        {people.map(({ name, color }) => {
          const on = selected.includes(name);
          return (
            <Tap
              key={name}
              label={name}
              selected={on}
              on={() =>
                select(
                  on ? selected.filter((n) => n !== name) : [...selected, name],
                )
              }
              style={{ ...s.row, ...s.line, paddingVertical: 12 }}
            >
              <View style={{ ...s.circle, backgroundColor: color }}>
                <T font="extra" color="#1a1d23">
                  {name
                    .split(" ")
                    .map((n) => n[0])
                    .join("")}
                </T>
              </View>
              <View style={s.grow}>
                <T size={16} font="bold">
                  {name}
                </T>
                {before.includes(name) && (
                  <T size={13} color={muted}>
                    Følger pakken
                  </T>
                )}
              </View>
              <View
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: on ? 0 : 1.5,
                  borderColor: muted,
                  backgroundColor: on ? lime : soft,
                }}
              >
                {on && <Check color="#101116" size={18} />}
              </View>
            </Tap>
          );
        })}
      </View>
      <View style={{ ...s.row, alignItems: "flex-start" }}>
        <ShieldCheck color={muted} size={21} />
        <View style={s.grow}>
          <T color={muted} size={14}>
            Mottakerne kan se status, kart og forventet levering. Dette er en
            demo. Ingen får tilsendt noe.
          </T>
        </View>
      </View>
      {changed ? (
        <Tap style={s.cta} on={save}>
          <T color={bg} font="bold" size={17}>
            {!selected.length
              ? "Stopp deling"
              : before.length
                ? "Lagre endringer"
                : "Del med " + selected.length}
          </T>
        </Tap>
      ) : before.length ? (
        <Tap style={s.cta} on={() => router.back()}>
          <T color={bg}>Ferdig</T>
        </Tap>
      ) : (
        <View style={{ ...s.cta, backgroundColor: soft }}>
          <T color={muted}>Velg mottaker</T>
        </View>
      )}
      {before.length > 0 && selected.length > 0 && (
        <Tap
          on={() => select([])}
          style={{ minHeight: 44, alignItems: "center" }}
        >
          <T color={muted}>Fjern alle mottakere</T>
        </Tap>
      )}
    </Page>
  );
}
