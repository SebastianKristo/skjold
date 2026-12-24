import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { colors } from '../theme';
import { blender } from '../oppstart';
import { BilderMark } from './Brand';
import { SkjoldOppstart, type LogoProps } from './SkjoldOppstart';

const size = 136 / 1.28;
function Blad({ tid, redusert, lag }: LogoProps & { lag: number }) {
  const stil = useAnimatedStyle(() => {
    const { synlig, posisjon } = blender(tid.get(), lag);
    const rest = redusert ? 0 : 1 - posisjon;
    return {
      opacity: redusert ? 1 : synlig,
      transform: [{ translateY: rest * 9 }, { rotate: (2 - lag) * 36 * rest + 'deg' }, { scale: 1 - rest * 0.35 }],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: '50% 79%' }, stil]}>
      <BilderMark size={size} lag={lag} />
    </Animated.View>
  );
}

function Blender(props: LogoProps) {
  return (
    <View style={{ width: size * 1.28, height: size }}>
      {colors.fan.map((farge, lag) => (
        <Blad key={farge} lag={lag} {...props} />
      ))}
    </View>
  );
}

export function BilderOppstart() {
  return <SkjoldOppstart navn="Bilder" aksent={colors.accent} Logo={Blender} />;
}
