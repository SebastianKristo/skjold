import { Platform } from "react-native";
const preview =
  Platform.OS === "web" && typeof location !== "undefined"
    ? new URLSearchParams(location.search)
    : null;
export const android =
  Platform.OS === "android" ||
  !!(preview?.has("galaxy") || preview?.has("android"));
export const splitAt = 672;
