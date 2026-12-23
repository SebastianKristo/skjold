import React from "react";
import { View } from "react-native";
import { SvgXml } from "react-native-svg";
import { comparisonSvg } from "./parcelScale";
import { T, Tap } from "./ui";
import { useTheme } from "./theme";
import type { Parcel } from "./data";

export default function SizeCard({ p }: { p: Parcel }) {
  const [side, rotate] = React.useState(false);
  const { soft, muted, dark, accent, s } = useTheme();
  const size = p.posten ? p.posten.size : { cm: [26, 20, 9], kg: 0.5 };
  if (!size) return null;
  const num = (n: number) => String(n).replace(".", ",");
  const weight = size.kg ? num(size.kg) + " kg" : "";
  return (
    <View
      style={{ backgroundColor: soft, borderRadius: 24, padding: 18, gap: 13 }}
    >
      <T size={20} font="extra">
        Mål og vekt
      </T>
      <View
        style={{
          ...s.row,
          alignItems: "flex-start",
          flexWrap: "wrap",
          justifyContent: "space-between",
        }}
      >
        {size.cm && (
          <View>
            <T color={muted} size={13}>
              Dimensjoner
            </T>
            <T size={16}>{size.cm.map(num).join(" × ")} cm</T>
          </View>
        )}
        {!!weight && (
          <View>
            <T color={muted} size={13}>
              Vekt
            </T>
            <T size={16}>{weight}</T>
          </View>
        )}
      </View>
      {size.cm && (
        <View
          accessible
          accessibilityLabel="Størrelsessammenligning med en person på 170 cm"
        >
          <SvgXml
            xml={comparisonSvg(size.cm, size.kg, dark, side)}
            width="100%"
            height={244}
          />
        </View>
      )}
      {size.cm && size.cm[0] !== size.cm[1] && (
        <Tap
          on={() => rotate(!side)}
          style={{
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <T size={14} color={accent}>
            {side ? "Vis lengden" : "Vis bredden"}
          </T>
        </Tap>
      )}
      {!p.posten && (
        <T color={muted} size={12}>
          Eksempelmål fra demoen
        </T>
      )}
    </View>
  );
}
