import React from "react";
import { StyleSheet } from "react-native";
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Rect,
  Path,
  Circle,
} from "react-native-svg";
import { FamilyLaunch, Layer, type MarkProps } from "./FamilyLaunch";
export function LaunchLogo({ finish }: { finish: () => void }) {
  return (
    <FamilyLaunch
      name="Finans"
      accent="#fe674c"
      Mark={Wallet}
      onDone={finish}
    />
  );
}
function Wallet(props: MarkProps) {
  const frame = { width: 136, height: 136, viewBox: "0 0 1024 1024" };
  return (
    <>
      <Svg {...frame}>
        <Path
          d="M168 442Q168 381 232 359L655 199Q717 179 717 247V591H168Z"
          fill="#c84638"
        />
      </Svg>
      <Layer {...props} index={0} y={23}>
        <Svg {...frame}>
          <Rect
            x={233}
            y={292}
            width={516}
            height={245}
            rx={41}
            transform="rotate(-13 491 414)"
            fill="#f4c260"
          />
        </Svg>
      </Layer>
      <Layer {...props} index={2} y={18}>
        <Svg {...frame}>
          <Rect
            x={262}
            y={325}
            width={530}
            height={240}
            rx={42}
            transform="rotate(-6 527 445)"
            fill="#61b9ae"
          />
        </Svg>
      </Layer>
      <Svg {...frame} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="leather" x2="15%" y2="100%">
            <Stop offset="0" stopColor="#ffab86" />
            <Stop offset=".28" stopColor="#fa7558" />
            <Stop offset="1" stopColor="#c33731" />
          </LinearGradient>
        </Defs>
        <Rect
          x={168}
          y={378}
          width={681}
          height={426}
          rx={87}
          fill="url(#leather)"
        />
        <Path
          d="M849 506H698a75 75 0 0 0 0 150H849q27 0 27-27v-96q0-27-27-27Z"
          fill="#45212a"
        />
        <Circle cx={704} cy={581} r={29} fill="#ffce81" />
      </Svg>
    </>
  );
}
