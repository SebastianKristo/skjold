import React from "react";
export const SimulatedScreen = React.createContext(false);
export type KeyProps = { onKey: (key: string) => void };
export default function Keyboard(_: KeyProps) {
  return null;
}
