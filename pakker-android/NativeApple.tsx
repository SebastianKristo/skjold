import { Platform, ViewStyle } from "react-native";
import { requireNativeView, requireOptionalNativeModule } from "expo";
const ios = Platform.OS === "ios" ? parseInt(String(Platform.Version), 10) : 0;
export const Apple =
  ios >= 17 && requireOptionalNativeModule("ExpoAppleMaps")
    ? (require("expo-maps") as typeof import("expo-maps")).AppleMaps
    : null;
export const NativeTabs =
  ios >= 26 && requireOptionalNativeModule("PakkerTabs")
    ? requireNativeView<{
        style: ViewStyle;
        selected: number;
        unread: number;
        dark: boolean;
        onSelect: (e: { nativeEvent: { index: number } }) => void;
      }>("PakkerTabs")
    : null;
