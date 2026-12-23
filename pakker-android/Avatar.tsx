import { View } from "react-native";
import Svg, { Path, Circle } from "react-native-svg";
import { T } from "./ui";
const colors = ["#ffc854", "#ed7347", "#b04895", "#7985fc", "#54b8a1"];
function point(deg: number) {
  const a = (deg * Math.PI) / 180;
  return [35 + 32.5 * Math.cos(a), 35 + 32.5 * Math.sin(a)].join(" ");
}
export default function Avatar({ size = 46 }: { size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg
        width={size}
        height={size}
        viewBox="0 0 70 70"
        style={{ position: "absolute" }}
      >
        <Circle cx={35} cy={35} r={29.5} fill="#273653" />
        {colors.map((color, i) => (
          <Path
            key={color}
            d={`M${point(-123 + i * 72)} A32.5 32.5 0 0 1 ${point(-57 + i * 72)}`}
            fill="none"
            stroke={color}
            strokeWidth={3.7}
          />
        ))}
      </Svg>
      <T size={size * 0.36} color="white" font="bold">
        S
      </T>
    </View>
  );
}
