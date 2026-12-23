import React, { useState } from "react";
import { ArrowBigUp, Delete, Keyboard as Down } from "lucide-react-native";
import { useTheme } from "./theme";
export const SimulatedScreen = React.createContext(false);
export type KeyProps = { onKey: (key: string) => void };
export default function Keyboard({ onKey }: KeyProps) {
  const { dark, ink } = useTheme();
  const [upper, shift] = useState(false),
    [numbers, num] = useState(false),
    [symbols, sym] = useState(false);
  const rows = numbers
    ? symbols
      ? ["[]{}#%^*+=", "_\\|~<>€£¥•", ".,?!’"]
      : ["1234567890", "-/:;()kr&@", ".,?!’"]
    : ["qwertyuiopå", "asdfghjkløæ", "zxcvbnm"];
  function key(
    value: string,
    title: React.ReactNode = value,
    weight = 1,
    special = false,
  ) {
    return (
      <button
        key={value}
        aria-label={value}
        tabIndex={-1}
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => {
          if (value === "Skift") return shift(!upper);
          if (value === "123" || value === "ABC") {
            sym(false);
            return num(!numbers);
          }
          if (value === "#+=" || value === "12") return sym(!symbols);
          onKey(value);
          shift(false);
        }}
        style={{
          height: 44,
          flex: weight,
          minWidth: 0,
          padding: 0,
          border: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background:
            value === "Søk"
              ? "#1765f3"
              : special
                ? dark
                  ? "#424653"
                  : "#b4bbc7"
                : dark
                  ? "#656976"
                  : "white",
          color: value === "Søk" ? "white" : ink,
          borderRadius: 7,
          boxShadow: "0 1px 1px #15172055",
          fontSize: value.length === 1 ? 22 : 16,
          fontFamily: "-apple-system,Arial,sans-serif",
          cursor: "pointer",
        }}
      >
        {title}
      </button>
    );
  }
  return (
    <div
      aria-label="Norsk tastatur"
      style={{
        backgroundColor: dark ? "#2c2f38" : "#d5dbe4",
        padding: "13px 5px 33px",
        borderRadius: "19px 19px 0 0",
        display: "grid",
        gap: 10,
        color: ink,
      }}
    >
      {rows.map((row, i) => (
        <div key={i} style={{ display: "flex", gap: 5 }}>
          {i === 2 &&
            (numbers
              ? key(symbols ? "12" : "#+=", undefined, 1.6, true)
              : key(
                  "Skift",
                  <ArrowBigUp color={ink} fill={upper ? ink : "none"} />,
                  1.6,
                  true,
                ))}
          {[...row].map((c) => key(upper ? c.toUpperCase() : c))}
          {i === 2 && key("Slett", <Delete color={ink} />, 1.6, true)}
        </div>
      ))}
      <div style={{ display: "flex", gap: 6 }}>
        {key(numbers ? "ABC" : "123", undefined, 1.3, true)}
        {key("Mellomrom", "mellomrom", 3.3)}
        {key("Søk", "Søk", 1.45)}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          padding: "4px 18px 0",
        }}
      >
        <span
          style={{ fontFamily: "-apple-system,Arial,sans-serif", fontSize: 14 }}
        >
          Norsk bokmål
        </span>
        <button
          aria-label="Skjul tastatur"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => onKey("Søk")}
          style={{ cursor: "pointer", background: "none", border: 0 }}
        >
          <Down color={ink} />
        </button>
      </div>
    </div>
  );
}
