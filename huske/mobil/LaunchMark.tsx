import React from "react";
import { Appearance } from "react-native";
import { FamilyLaunch, Layer, type MarkProps } from "./FamilyLaunch";
import Svg, { Defs, LinearGradient, Stop, Path, Rect } from "react-native-svg";
function Mark(p: MarkProps) {
  return (
    <>
      <Layer {...p} index={0} turn={12} y={-8}>
        <Svg width={136} height={136} viewBox="0 0 1024 1024">
          <Defs>
            <LinearGradient id="huskeSky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#2B7BFF" />
              <Stop offset="1" stopColor="#8E8EFF" />
            </LinearGradient>
          </Defs>
          <Rect x="176" y="590" width="672" height="330" rx="160" fill="#A9DFFF" />
          <Path d="M512 112C800 112 916 200 916 452C916 704 800 792 512 792C224 792 108 704 108 452C108 200 224 112 512 112Z" fill="url(#huskeSky)" />
        </Svg>
      </Layer>
      <Layer {...p} index={2} turn={-8} y={14}>
        <Svg width={136} height={136} viewBox="0 0 1024 1024">
          <Path d="M318 462L452 588L668 363" fill="none" stroke="#FFFFFF" strokeWidth={74} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M668 363L694 336" fill="none" stroke="#FFC04A" strokeWidth={74} strokeLinecap="round" />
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
