import React, { useState } from "react";
import { View, Switch } from "react-native";
import { Mail, ArrowRight, PackageCheck, Info } from "lucide-react-native";
import { Page, T, Row, blue, lime } from "../ui";
import { useTheme } from "../theme";
import { useStore } from "../store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Tap } from "../ui";
import { demoShipment, demoNumber, initial } from "../data";

export default function Email() {
  const { s, ink, muted, soft, bg, dark, accent } = useTheme();
  const [enabled, toggle] = useState(true);
  const { items, set } = useStore();
  const [error, warn] = useState(false);
  React.useEffect(() => {
    AsyncStorage.getItem("parcel.import")
      .then((x) => toggle(x !== "off"))
      .catch(() => warn(true));
  }, []);
  const imports = items.filter(
    (x) => x.imported || initial.slice(0, 3).some((y) => x.id === y.id),
  );
  return (
    <Page title="E-postimport">
      <View
        style={{
          backgroundColor: blue,
          borderRadius: 28,
          padding: 22,
          gap: 13,
        }}
      >
        <View style={s.row}>
          <View style={{ ...s.circle, backgroundColor: "#ffffff30" }}>
            <Mail color="white" />
          </View>
          <ArrowRight color="white" size={20} />
          <View style={{ ...s.circle, backgroundColor: lime }}>
            <PackageCheck color="#101116" />
          </View>
        </View>
        <T color="white" size={26} font="extra">
          Spor pakker automatisk
        </T>
        <T color="white">
          Sporingsnumre legges til automatisk når du får en e-post om en ny
          sending.
        </T>
      </View>
      <View
        style={{
          ...s.row,
          backgroundColor: soft,
          padding: 17,
          borderRadius: 20,
        }}
      >
        <View style={s.grow}>
          <T font="extra" size={17}>
            Automatisk import
          </T>
          <T color={muted} size={14}>
            sebastian@example.com
          </T>
        </View>
        <Switch
          accessibilityLabel="Forhåndsvis automatisk import"
          thumbColor="white"
          value={enabled}
          onValueChange={(v) => {
            toggle(v);
            AsyncStorage.setItem("parcel.import", v ? "on" : "off").catch(() =>
              warn(true),
            );
          }}
          trackColor={{ true: blue }}
        />
      </View>
      <View style={{ ...s.row, alignItems: "flex-start" }}>
        <Info size={18} color={muted} />
        <View style={s.grow}>
          <T size={14} color={muted}>
            Demomodus bruker eksempelmeldinger. Ingen innboks er koblet til.
          </T>
        </View>
      </View>
      {error && <T>Kunne ikke lagre importvalget.</T>}
      {enabled && (
        <Tap
          style={s.cta}
          on={() => {
            const id = demoNumber();
            set((old) => [
              demoShipment(
                {
                  id,
                  name: "Fjellsko",
                  carrier: "Posten",
                  stage: 0,
                  day: 0,
                  origin: "Amsterdam",
                  imported: true,
                },
                1,
              ),
              ...old,
            ]);
          }}
        >
          <T color={bg}>Simuler ny e-post</T>
        </Tap>
      )}
      <T size={21} font="extra">
        {enabled ? "Nylig importert" : "Import satt på pause"}
      </T>
      {enabled ? (
        <View>
          {imports.map((p) => (
            <Row key={p.id} p={p} />
          ))}
        </View>
      ) : (
        <T color={muted}>Pakkene du har lagt til, blir værende i listen.</T>
      )}
    </Page>
  );
}
