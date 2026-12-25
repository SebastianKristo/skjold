import { Platform, useWindowDimensions } from "react-native";

// The standalone phone preview has a fixed frame on a desktop browser.
export const framed =
  Platform.OS === "web" &&
  typeof document !== "undefined" &&
  !document.documentElement.hasAttribute("data-adaptive");
export function useLayout() {
  const size = useWindowDimensions();
  const width = framed && size.width > 500 ? 398 : size.width;
  const rail = width >= 600,
    expanded = width >= 820;
  return {
    width,
    rail,
    expanded,
    sidebar: expanded ? Math.min(296, Math.floor(width * 0.29)) : rail ? 76 : 0,
  };
}
