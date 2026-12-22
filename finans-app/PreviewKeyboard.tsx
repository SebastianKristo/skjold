import type { RefObject } from "react";
import type { TextInput } from "react-native";
export type KeyboardProps = {
  visible: boolean;
  input: RefObject<TextInput | null>;
  value: string;
  change: (v: string) => void;
  submit: () => void;
};
export const preview = false;
export function PreviewKeyboard(_: KeyboardProps) {
  return null;
}
