import { forwardRef, useImperativeHandle, type ComponentRef } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';
import Animated, { cancelAnimation, scrollTo, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useReducedMotion, useScrollOffset, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { thud } from '../haptics';
import { motstand, TERSKEL } from './drag';

// Behold ScrollView, oppdateringsdraget og Screen sine hendelser. Bare innholdet
// under fingeren bremses. Ingen egen pan-gest som kan stjele volum eller spoling.
export const SpillerRull = forwardRef<ComponentRef<typeof ScrollView>, ScrollViewProps>(function SpillerRull(props, ref) {
  const rull = useAnimatedRef<ScrollView>();
  useImperativeHandle(ref, () => rull.current!, [rull]);
  const y = useScrollOffset(rull);
  const fri = useReducedMotion();
  const bremser = useSharedValue(false);
  const forskyvning = useSharedValue(0);
  const retur = useSharedValue(-1);

  useAnimatedReaction(() => y.value, pos => {
    if (!bremser.value) return;
    forskyvning.value = motstand(pos);
    if (pos >= TERSKEL) {
      bremser.value = false;
      forskyvning.value = withSpring(0, { duration: 340, dampingRatio: 0.9 });
      scheduleOnRN(thud);
    }
  });
  useAnimatedReaction(() => retur.value, pos => {
    if (pos >= 0) scrollTo(rull, 0, pos, false);
  });
  const stil = useAnimatedStyle(() => ({ transform: [{ translateY: forskyvning.value }] }));

  return <ScrollView {...props} ref={rull} scrollEventThrottle={16}
    onScrollBeginDrag={e => {
      props.onScrollBeginDrag?.(e);
      const paVeiTilbake = retur.value > 0;
      cancelAnimation(retur);
      retur.value = -1;
      bremser.value = !fri && (paVeiTilbake || Math.abs(e.nativeEvent.contentOffset.y) <= 18);
    }}
    onScrollEndDrag={e => {
      props.onScrollEndDrag?.(e);
      if (!bremser.value) return;
      bremser.value = false;
      const pos = e.nativeEvent.contentOffset.y;
      if (pos >= TERSKEL) thud();
      if (pos > 0 && pos < TERSKEL) {
        retur.value = pos;
        retur.value = withSpring(0, { duration: 320, dampingRatio: 0.74, overshootClamping: true });
      }
      forskyvning.value = withSpring(0, { duration: 320, dampingRatio: 0.74, overshootClamping: true });
    }}>
    <Animated.View style={stil}>{props.children}</Animated.View>
  </ScrollView>;
});
