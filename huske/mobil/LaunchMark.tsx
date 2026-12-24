import React from "react";
import { Appearance } from "react-native";
import { FamilyLaunch, Layer, type MarkProps } from "./FamilyLaunch";
import Svg, { Defs, LinearGradient, Stop, Path } from "react-native-svg";
function Mark(p: MarkProps) {
  return (
    <>
      <Layer {...p} index={0} turn={12} y={-8}>
        <Svg width={136} height={136} viewBox="0 0 144 144">
          <Defs>
            <LinearGradient id="huskeSky" x1="15%" y1="0%" x2="65%" y2="100%">
              <Stop offset="0%" stopColor="#247dff" />
              <Stop offset="55%" stopColor="#478bff" />
              <Stop offset="100%" stopColor="#978bff" />
            </LinearGradient>
          </Defs>
          <Path d="M22 78H122Q120 128 82 128H62Q24 128 22 78Z" fill="#a9dfff" />
          <Path d="M65 16H79C107 16 129 36 129 65S108 115 79 115H65C36 115 15 94 15 65S37 16 65 16Z" fill="url(#huskeSky)" />
        </Svg>
      </Layer>
      <Layer {...p} index={2} turn={-8} y={14}>
        <Svg width={136} height={136} viewBox="0 0 144 144">
          <Path d="M43 69A5 5 0 0 1 50 62L65 77L96 46A5 5 0 0 1 103 53L72 84Q65 91 58 84Z" fill="#ffffff" />
          <Path d="M97 45A5 5 0 0 1 104 52L99 57L92 50Z" fill="#ffd060" />
        </Svg>
      </Layer>
    </>
  );
}
export function LaunchMark() {
  // Oppstarten følger systemets tema. Verdien leses én gang, før resten av appen velger mørkt.
  const [dark] = React.useState(() => Appearance.getColorScheme() !== "light");
  return <FamilyLaunch Mark={Mark} name="Huske" accent="#478bff" dark={dark} />;
}
