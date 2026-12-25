import React, { useState } from "react";
import { View, Text, Pressable, Image } from "react-native";
import { Package, CloudSun, ChevronDown } from "lucide-react-native";
import { SvgXml } from "react-native-svg";
import { marks } from "./marks";
import { packages } from "./data";
export const examples = [
  [
    "Kalender",
    "Vis kalenderen min for tirsdag",
    "Tirsdag 22. desember",
    "1 hendelse",
    "Hele dagen",
    "Juleferie (fri)",
    "Fridag · Privat kalender",
  ],
  [
    "Pakker",
    "Hvor er pakkene mine?",
    "Mine pakker",
    "2 på vei · 1 til henting",
    "PostNord",
    "Kaffebrenneriet",
    "Klar til henting",
  ],
  [
    "Vær",
    "Hvordan blir været i Oslo?",
    "Oslo · −2 °C",
    "Lett snø · 3 m/s",
    "Kl. 15",
    "−1 °C · Skyet",
    "Kl. 18 · −3 °C · Opphold",
  ],
  [
    "Filer",
    "Vis de siste filene i Drive",
    "Sist endret",
    "2 filer i Drive",
    "PDF",
    "Reiseplan.pdf",
    "XLSX · Budsjett.xlsx",
  ],
  [
    "Finans",
    "Hvor mye brukte jeg på mat?",
    "Dagligvarer",
    "Forrige uke · 2 kjøp",
    "Totalt",
    "648,50 kr",
    "Kiwi · 389,00 kr\nMeny · 259,50 kr",
  ],
];
export function serviceIndex(q: string) {
  return [
    /hva skjer i dag|kalender|avtaler|kino|hendelser/i,
    /pakke|posten|fjellsport|helthjem|postnord|kaffebrenneriet|bokhandel/i,
    /vær|temperatur|regn/i,
    /filene|filer|drive|dokument/i,
    /finans|matbutikk|dagligvarer|brukte jeg/i,
  ].findIndex((r) => r.test(q));
}
export function ServiceCard({
  index,
  dark,
  open,
  rows,
}: {
  index: number;
  dark: boolean;
  open: (name: string) => void;
  rows: typeof packages;
}) {
  const [expanded, set] = useState(false);
  const [name, , heading, sub, key, value, details] = examples[index];
  const ink = dark ? "#fafafa" : "#211f1b",
    muted = dark ? "#c1bdbc" : "#716b65";
  const row = {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 13,
  } as const;
  const line = {
    borderTopWidth: 1,
    borderColor: dark ? "#ffffff20" : "#e7dfd5",
  };
  const text = { color: ink, fontSize: 15, fontFamily: "Manrope" };
  return (
    <View
      style={{
        backgroundColor: dark ? "#252526" : "white",
        borderWidth: 1,
        borderColor: line.borderColor,
        borderRadius: 22,
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={name + " detaljer"}
        accessibilityState={{ expanded }}
        onPress={() => set(!expanded)}
        style={row}
      >
        {index === 0 ? (
          <View
            style={{
              width: 40,
              borderRadius: 11,
              overflow: "hidden",
              backgroundColor: "white",
              boxShadow: "0 1px 4px #0002",
            }}
          >
            <Text
              style={{
                color: "white",
                backgroundColor: "#b83928",
                textAlign: "center",
                fontSize: 11,
                fontWeight: "700",
              }}
            >
              TIR
            </Text>
            <Text
              style={{
                fontSize: 21,
                color: "#222",
                textAlign: "center",
                fontWeight: "700",
              }}
            >
              22
            </Text>
          </View>
        ) : index === 1 ? (
          <Package color="#ef824e" size={32} />
        ) : index === 2 ? (
          <CloudSun color="#e4a334" size={34} />
        ) : index === 3 ? (
          <Image
            source={require("./drive.png")}
            style={{ width: 34, height: 34 }}
          />
        ) : (
          <SvgXml xml={marks.Finans} width={34} height={34} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={text}>{heading}</Text>
          <Text style={{ color: muted, fontSize: 13 }}>{sub}</Text>
        </View>
        <ChevronDown
          color={muted}
          size={16}
          style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }}
        />
      </Pressable>
      {index === 1 ? (
        rows.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={p.name}
            onPress={() => open(p.name)}
            style={[row, line]}
          >
            <Text style={[text, { flex: 1 }]}>{p.name}</Text>
            <Text style={{ color: muted, fontSize: 13 }}>{p.eta}</Text>
          </Pressable>
        ))
      ) : (
        <View style={[row, line]}>
          <View
            style={{
              width: 4,
              height: 23,
              borderRadius: 2,
              backgroundColor: ["#308357", "", "#eeb351", "#508ae0", "#ee8052"][
                index
              ],
            }}
          />
          <Text style={{ color: muted, fontSize: 13 }}>{key}</Text>
          <Text style={[text, { flex: 1 }]}>{value}</Text>
        </View>
      )}
      {expanded && (
        <Text style={[line, { padding: 14, lineHeight: 22, color: muted }]}>
          {index === 1
            ? rows.map((p) => p.carrier + " · " + p.id).join("\n")
            : details}
        </Text>
      )}
    </View>
  );
}
