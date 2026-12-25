import React from "react";
import { FamilyLaunch, Layer, type MarkProps } from "./FamilyLaunch";
import Svg, { Path, Defs, RadialGradient, Stop } from "react-native-svg";
function Mark(p: MarkProps) {
  return (
    <>
      <Layer {...p} index={0} turn={-48} zoom={-0.18}>
        <Svg width={136} height={136} viewBox="0 0 144 144">
          <Path d="M37 81V41A25 25 0 0 1 87 41V54H76V41A14 14 0 0 0 48 41V81Z" fill="#ff784a" transform="rotate(0 72 72)" />
          <Path d="M37 81V41A25 25 0 0 1 87 41V54H76V41A14 14 0 0 0 48 41V81Z" fill="#ff784a" transform="rotate(90 72 72)" />
          <Path d="M37 81V41A25 25 0 0 1 87 41V54H76V41A14 14 0 0 0 48 41V81Z" fill="#ff784a" transform="rotate(180 72 72)" />
          <Path d="M37 81V41A25 25 0 0 1 87 41V54H76V41A14 14 0 0 0 48 41V81Z" fill="#ff784a" transform="rotate(270 72 72)" />
        </Svg>
      </Layer>
      <Layer {...p} index={2} turn={-72} zoom={-0.96}>
        <Svg width={136} height={136} viewBox="0 0 144 144">
          <Defs>
            <RadialGradient id="glimtCore" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#fff8db" />
              <Stop offset="48%" stopColor="#ffcf5c" />
              <Stop offset="100%" stopColor="#ff803e" />
            </RadialGradient>
          </Defs>
          <Path d="M70 56Q72 50 74 56Q77 67 88 70Q94 72 88 74Q77 77 74 88Q72 94 70 88Q67 77 56 74Q50 72 56 70Q67 67 70 56Z" fill="url(#glimtCore)" />
        </Svg>
      </Layer>
    </>
  );
}
export function LaunchMark() {
  return <FamilyLaunch Mark={Mark} name="Glimt" accent="#ff8050" />;
}
