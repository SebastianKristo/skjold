import React, { useCallback, useState } from "react";
import { View } from "react-native";
import * as SplashScreen from "expo-splash-screen";
import { FamilyLaunch, type MarkProps } from "./FamilyLaunch";
export { phase } from "./FamilyLaunch";
export type LaunchMarkProps = MarkProps;
void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 0, fade: false });
let finished = false;
export function SkjoldLaunch({
  name,
  accent,
  Mark,
  dark,
  ready,
  children,
}: {
  name: string;
  accent: string;
  Mark: React.ComponentType<LaunchMarkProps>;
  dark: boolean;
  ready: boolean;
  children: React.ReactNode;
}) {
  const [visible, setVisible] = useState(!finished);
  const complete = useCallback(() => {
    finished = true;
    setVisible(false);
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: dark ? "#0C0C0E" : "white" }}>
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={visible}
        importantForAccessibility={visible ? "no-hide-descendants" : "auto"}
      >
        {children}
      </View>
      {visible && (
        <FamilyLaunch
          {...{ name, accent, Mark, dark, ready }}
          onReady={() => SplashScreen.hide()}
          onDone={complete}
        />
      )}
    </View>
  );
}
