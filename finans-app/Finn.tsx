import { medFeil } from "./haptics";
import { usePalette } from "./ui";
import React, { useState } from "react";
import { View, Image, ScrollView } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Plus } from "lucide-react-native";
import { money, signed, day, local } from "./ledger";
import {
  Action,
  Options,
  Field,
  s,
  T,
  Button,
  gray,
  white,
  green,
  blue,
} from "./ui";
export function Photo({ index }: { index: number }) {
  return index < 0 ? (
    <Image
      source={require("./fjord.png")}
      style={{ width: "100%", height: "100%" }}
    />
  ) : (
    <View style={{ width: "100%", height: "100%", overflow: "hidden" }}>
      <Image
        source={require("./bilder.png")}
        resizeMode="stretch"
        style={{
          position: "absolute",
          width: "202%",
          height: "303%",
          left: index % 2 ? "-101%" : "0%",
          top: (["0%", "-101%", "-202%"] as const)[Math.floor(index / 2)],
        }}
      />
    </View>
  );
}
export type Trade = {
  id: string;
  title: string;
  price: number;
  type: string;
  status: string;
  index: number;
  date: string;
};
export const trades: Trade[] = [
  "NAS-stasjon Fractal Node",
  "UniFi Switch 24 PoE",
  "Lenestol i eik",
  "Systemkamera",
].map((title, i) => ({
  id: String(i),
  title,
  index: i + 2,
  price: [650000, 175000, 290000, 510000][i],
  type: i < 2 ? "Kjøpt" : "Solgt",
  status: i === 1 ? "På vei" : "Fullført",
  date: day(i + 1),
}));
export function Finn({
  data,
  save,
}: {
  data: Trade[];
  save: (v: Trade[]) => void;
}) {
  const { s, ink, blue, gray, green, light, bg, card } = usePalette();
  const [filter, set] = useState("Alle"),
    [draft, edit] = useState<Trade>(),
    [price, amount] = useState(""),
    [error, showError] = useState("");
  const fail = medFeil(showError);
  const year = data.filter((t) => t.date.slice(0, 4) === day().slice(0, 4));
  const sums = ["Kjøpt", "Solgt"].map((type) =>
    year.filter((t) => t.type === type).reduce((s, t) => s + t.price, 0),
  );
  function start(t: Trade) {
    edit(t);
    amount(t.price ? String(t.price / 100).replace(".", ",") : "");
    fail("");
  }
  if (draft)
    return (
      <View style={s.block}>
        <Field
          name="Vare"
          value={draft.title}
          onChangeText={(title) => edit({ ...draft, title })}
        />
        <Field
          name="Beløp i kroner"
          value={price}
          keyboardType="decimal-pad"
          onChangeText={amount}
        />
        <Options
          values={["Kjøpt", "Solgt"]}
          current={draft.type}
          set={(type) => edit({ ...draft, type })}
        />
        <Options
          values={["På vei", "Fullført"]}
          current={draft.status}
          set={(status) => edit({ ...draft, status })}
        />
        <T bold>Velg eksempelbilde</T>
        <View style={s.row}>
          {[2, 3, 4, 5].map((i) => (
            <Button
              key={i}
              label={"Bilde " + (i - 1)}
              on={() => edit({ ...draft, index: i })}
              style={{
                flex: 1,
                height: 62,
                overflow: "hidden",
                borderRadius: 12,
                borderColor: blue,
                borderWidth: draft.index === i ? 3 : 0,
              }}
            >
              <Photo index={i} />
            </Button>
          ))}
        </View>
        {error && <T>{error}</T>}
        <Action
          title="Lagre handel"
          on={() => {
            const value = Math.round(Number(price.replace(",", ".")) * 100);
            if (
              !draft.title.trim() ||
              !/^\d{1,9}([.,]\d{1,2})?$/.test(price) ||
              value <= 0
            )
              return fail("Fyll inn varenavn og gyldig beløp.");
            save([
              { ...draft, price: value },
              ...data.filter((t) => t.id !== draft.id),
            ]);
            set("Alle");
            edit(undefined);
          }}
        />
        <Action secondary title="Avbryt" on={() => edit(undefined)} />
      </View>
    );
  return (
    <View style={s.block}>
      <LinearGradient
        colors={["#063688", "#1762e6"]}
        style={{ borderRadius: 24, padding: 21, gap: 8 }}
      >
        <View style={s.between}>
          <T color={white}>Netto i år</T>
          <T size={14} color={white}>
            {year.length} handler
          </T>
        </View>
        <T bold size={32} color={white}>
          {signed(sums[1] - sums[0])}
        </T>
        {sums.map((v, i) => (
          <View key={i} style={{ gap: 5 }}>
            <View style={s.between}>
              <T size={14} color={white}>
                {i ? "Solgt" : "Kjøpt"}
              </T>
              <T bold size={14} color={white}>
                {money(v)}
              </T>
            </View>
            <View style={{ backgroundColor: "#ffffff44", borderRadius: 5 }}>
              <View
                style={{
                  height: 6,
                  borderRadius: 5,
                  backgroundColor: i ? "#8af3d3" : white,
                  width: `${(100 * v) / Math.max(...sums, 1)}%`,
                }}
              />
            </View>
          </View>
        ))}
      </LinearGradient>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Options
          values={["Alle", "På vei", "Kjøpt", "Solgt", "Fullført"]}
          current={filter}
          set={set}
        />
      </ScrollView>
      <Action
        secondary
        title="Legg til kjøp eller salg"
        icon={Plus}
        on={() =>
          start({
            id: String(Date.now()),
            title: "",
            price: 0,
            type: "Kjøpt",
            status: "Fullført",
            index: 2,
            date: day(),
          })
        }
      />
      <View
        style={[
          s.row,
          {
            flexWrap: "wrap",
            alignItems: "flex-start",
            justifyContent: "space-between",
            rowGap: 22,
          },
        ]}
      >
        {data
          .filter((t) => [t.type, t.status, "Alle"].includes(filter))
          .map((t) => (
            <Button style={{ width: "48%" }} key={t.id} on={() => start(t)}>
              <View
                style={{
                  borderRadius: 17,
                  overflow: "hidden",
                  aspectRatio: 1.25,
                  width: "100%",
                  marginBottom: 9,
                }}
              >
                <Photo index={t.index} />
                <View
                  style={{
                    position: "absolute",
                    left: 8,
                    top: 8,
                    backgroundColor: "#0b1736cb",
                    borderRadius: 16,
                    paddingVertical: 4,
                    paddingHorizontal: 10,
                  }}
                >
                  <T color={white} size={12}>
                    {t.status}
                  </T>
                </View>
              </View>
              <T bold color={t.type === "Solgt" ? green : undefined}>
                {t.type === "Solgt" ? "+" : "−"}
                {money(t.price)}
              </T>
              <T size={14}>{t.title}</T>
              <T color={gray} size={12}>
                {t.type} · {local(t.date)}
              </T>
            </Button>
          ))}
      </View>
    </View>
  );
}
