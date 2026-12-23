import { Platform } from "react-native";
const preview =
  Platform.OS === "web" && typeof location !== "undefined"
    ? new URLSearchParams(location.search)
    : null;
export const android =
  Platform.OS === "android" ||
  !!(preview?.has("galaxy") || preview?.has("android"));
export const splitAt = 672;

export const tablet =
  !android &&
  (Platform.OS === "web" || (Platform.OS === "ios" && Platform.isPad));
export function usesSplitView(width: number) {
  return android ? width >= splitAt : tablet && width >= 720;
}
