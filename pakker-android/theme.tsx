import React, { useContext, createContext, useState, useEffect } from "react";
import { StyleSheet, useColorScheme, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "@react-navigation/native";
import { android } from "./androidLayout";
export const lime = "#ceff37",
  onLime = "#11141b";
export const modes = ["System", "Lys", "Mørk"] as const;
type Mode = (typeof modes)[number];
function palette(dark: boolean) {
  const ink = dark ? "#f6f7fb" : "#101116",
    muted = dark ? "#aeb6c6" : "#626775",
    soft = dark ? "#222631" : "#f3f4f6",
    bg = dark ? "#101219" : "#ffffff",
    accent = android ? (dark ? lime : "#426000") : dark ? "#90b9ff" : "#1059ef",
    selectedFill = android ? lime : ink,
    selectedInk = android ? onLime : bg;
  const s = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    grow: { flex: 1 },
    circle: {
      width: 46,
      height: 46,
      borderRadius: 25,
      backgroundColor: soft,
      alignItems: "center",
      justifyContent: "center",
    },
    line: { borderBottomWidth: 1, borderColor: dark ? "#2b3039" : "#eceef1" },
    input: {
      fontFamily: "semi",
      fontSize: 16,
      color: ink,
      backgroundColor: soft,
      paddingHorizontal: 17,
      paddingVertical: 15,
      borderRadius: 17,
      minHeight: 54,
    },
    cta: {
      backgroundColor: ink,
      borderRadius: 32,
      minHeight: 56,
      alignItems: "center",
      justifyContent: "center",
      padding: 14,
    },
  });

  return { s, ink, soft, muted, bg, dark, accent, selectedFill, selectedInk };
}
const light = palette(false),
  night = palette(true);
const Theme = createContext<
  ReturnType<typeof palette> & { mode: Mode; changeMode: (m: Mode) => void }
>(null!);
export const useTheme = () => useContext(Theme);
export function AppearanceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mode, set] = useState<Mode | null>(null);
  const scheme = useColorScheme();
  useEffect(() => {
    AsyncStorage.getItem("parcel.appearance")
      .then((v) => set(modes.find((m) => m === v) ?? "System"))
      .catch(() => set("System"));
  }, []);
  const dark = mode === "System" ? scheme === "dark" : mode === "Mørk";
  const theme = dark ? night : light;
  useEffect(() => {
    if (Platform.OS === "web") {
      document.documentElement.lang = "nb";
      document.documentElement.style.colorScheme = dark ? "dark" : "light";
      document.body.style.backgroundColor = theme.bg;
    }
  }, [dark]);
  if (!mode) return null;
  function changeMode(m: Mode) {
    set(m);
    void AsyncStorage.setItem("parcel.appearance", m).catch(() => {});
  }
  return (
    <Theme.Provider value={{ ...theme, mode, changeMode }}>
      <ThemeProvider value={dark ? DarkTheme : DefaultTheme}>
        {children}
      </ThemeProvider>
    </Theme.Provider>
  );
}
