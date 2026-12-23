import { AppState, Platform } from "react-native";
import * as H from "expo-haptics";
export function feedback(
  kind: "select" | "tap" | "success" | "error" = "select",
) {
  if (Platform.OS === "web" || AppState.currentState !== "active") return;
  void (
    kind === "select"
      ? H.selectionAsync()
      : kind === "tap"
        ? H.impactAsync(H.ImpactFeedbackStyle.Light)
        : H.notificationAsync(
            kind === "success"
              ? H.NotificationFeedbackType.Success
              : H.NotificationFeedbackType.Error,
          )
  ).catch(() => {});
}
