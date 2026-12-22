import { Platform } from "react-native";
const params =
  Platform.OS === "web" && typeof window !== "undefined"
    ? new URLSearchParams(window.location.search)
    : undefined;
export const android =
  Platform.OS === "android" ||
  ["fold", "android"].includes(params?.get("device") || "");
export const glows = { red: "#aa2536", blue: "#1048b9", green: "#007454" };
export const initialGlow = Object.keys(glows).find(
  (k) => k === params?.get("glow"),
) as keyof typeof glows | undefined;
export const webVersion = params?.get("device") === "web";
