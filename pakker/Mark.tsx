import Svg, { Path } from "react-native-svg";
import paths from "./assets/mark.json";
export default function Mark({
  size = 36,
  dark = true,
  color,
}: {
  size?: number;
  dark?: boolean;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d={paths.upper} fill={color ?? (dark ? "#e1e7f0" : "#455369")} />
      <Path d={paths.lower} fill={color ?? (dark ? "#ff5847" : "#ed3e33")} />
      <Path d={paths.dot} fill={color ?? (dark ? "#ff5847" : "#ed3e33")} />
    </Svg>
  );
}
