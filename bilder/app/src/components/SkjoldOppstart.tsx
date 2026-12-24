import React, { type ComponentType } from "react";
import { Platform } from "react-native";
import * as SplashScreen from "expo-splash-screen";
import { FamilyLaunch, type MarkProps } from "./FamilyLaunch";
export type LogoProps = { tid: MarkProps["time"]; redusert: boolean };
export function SkjoldOppstart({
  navn,
  aksent,
  Logo,
}: {
  navn: string;
  aksent: string;
  Logo: ComponentType<LogoProps>;
}) {
  const Mark = React.useMemo(
    () =>
      function PhotoMark({ time, reduced }: MarkProps) {
        return <Logo tid={time} redusert={reduced} />;
      },
    [Logo],
  );
  return (
    <FamilyLaunch
      name={navn}
      accent={aksent}
      Mark={Mark}
      onReady={() => {
        if (Platform.OS !== "web") SplashScreen.hide();
      }}
    />
  );
}
