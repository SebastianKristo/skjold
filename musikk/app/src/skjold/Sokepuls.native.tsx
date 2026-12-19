import { useEffect } from 'react';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Sokeringer } from './Sokeringer';

export function Sokepuls() {
  const puls = useSharedValue(1);
  const rolig = useReducedMotion();
  useEffect(() => {
    if (rolig) return;
    puls.value = withRepeat(withTiming(0.78, { duration: 950, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(puls);
  }, [puls, rolig]);
  const stil = useAnimatedStyle(() => ({ opacity: puls.value, transform: [{ scale: puls.value }] }));
  return <Animated.View style={stil}><Sokeringer /></Animated.View>;
}
