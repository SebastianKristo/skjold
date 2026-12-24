import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import paths from "./assets/mark.json";
import { phase, type LaunchMarkProps } from "./SkjoldLaunch";
const layers = [
  { id: "lower", x: -12, y: 25, angle: -10 },
  { id: "upper", x: 12, y: -25, angle: 10 },
  { id: "dot", x: 0, y: -31, angle: 0 },
] as const;
function Piece({
  layer,
  delay,
  time,
  reduced,
  dark,
  accent,
}: LaunchMarkProps & { layer: (typeof layers)[number]; delay: number }) {
  const { x, y, angle, id } = layer;
  const motion = useAnimatedStyle(() => {
    const t = reduced ? 1 : phase(time.get(), delay, delay + 420);
    // Damped return to the original path, ending with no residual displacement.
    const offset =
      t === 1
        ? 0
        : Math.exp(-6 * t) * (Math.cos(8 * t) + 0.75 * Math.sin(8 * t));
    return {
      opacity: Math.min(1, t * 3),
      transform: [
        { translateX: x * offset },
        { translateY: y * offset },
        { rotate: angle * offset + "deg" },
        { scale: id === "dot" ? 1 - 0.55 * offset : 1 },
      ],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, motion]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100">
        <Path
          d={paths[id]}
          fill={id === "upper" ? (dark ? "#e1e7f0" : "#455369") : accent}
        />
      </Svg>
    </Animated.View>
  );
}
export default function ParcelLaunchMark(props: LaunchMarkProps) {
  return (
    <>
      {layers.map((layer, i) => (
        <Piece key={layer.id} {...props} layer={layer} delay={135 + i * 60} />
      ))}
    </>
  );
}
