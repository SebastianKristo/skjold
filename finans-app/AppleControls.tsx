import { holdFeedback } from "./haptics";
import React from "react";
import { Platform, ViewProps, NativeSyntheticEvent } from "react-native";
import { requireNativeViewManager } from "expo-modules-core";
type PickProps = ViewProps & {
  current: number;
  dark?: boolean;
  onPick: (e: NativeSyntheticEvent<{ index: number }>) => void;
};
function native<P>(name: string): React.ComponentType<P> {
  return Platform.OS === "ios"
    ? requireNativeViewManager<P>("FinansControls", name)
    : () => null;
}
export const AppleOriginal = native<ViewProps & { receiptId: string }>(
  "FinansOriginal",
);
export const PhotoEdge = native<ViewProps>("FinansPhotoEdge");
export const AppleTabs = native<PickProps>("FinansTabs");
export const AppleInterval = native<PickProps>("FinansInterval");
const Control = native<
  ViewProps & {
    options: Record<string, string>;
    onAction: () => void;
    onHold?: () => void;
  }
>("FinansButton");
export function AppleButton({
  title,
  symbol,
  label = title,
  dark,
  on,
  long,
  tone = "",
  size = 44,
  width = size,
  grow = false,
}: {
  title?: string;
  symbol?: string;
  label?: string;
  dark: boolean;
  on: () => void;
  long?: () => void;
  tone?: string;
  size?: number;
  width?: number;
  grow?: boolean;
}) {
  return (
    <Control
      style={grow ? { flex: 1, height: size } : { width, height: size }}
      options={{
        ...(title ? { title } : {}),
        ...(symbol ? { symbol } : {}),
        label: label || "",
        dark: dark ? "yes" : "no",
        tone,
        large: size >= 60 ? "yes" : "no",
        hold: long ? "yes" : "no",
      }}
      onAction={on}
      onHold={
        long &&
        (() => {
          holdFeedback();
          long();
        })
      }
    />
  );
}

export const AppleTransaction = native<
  ViewProps & { details: Record<string, string>; onOpen: () => void }
>("FinansTransaction");
