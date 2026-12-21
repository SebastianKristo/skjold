import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Animated, PanResponder, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { lukkVedSveip } from '../brettLayout';
import { tap } from '../haptics';
import { reduceMotion } from '../motion';
import { player } from '../player';

export function SveipbarMini({ children, style }: { children: ReactNode; style: StyleProp<ViewStyle> }) {
  const x = useRef(new Animated.Value(0)).current;
  const bredde = useRef(360);
  const { width } = useWindowDimensions();
  useEffect(() => () => x.stopAnimation(), [x]);
  const sveip = useMemo(() => {
    const tilbake = () => Animated.spring(x, { toValue: 0, speed: 22, bounciness: 2, useNativeDriver: true }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => g.numberActiveTouches === 1 && g.dx < -10 && -g.dx > Math.abs(g.dy) * 1.5,
      onPanResponderGrant: () => x.stopAnimation(),
      onPanResponderMove: (_, g) => x.setValue(Math.min(0, g.dx)),
      onPanResponderTerminate: tilbake,
      onPanResponderRelease: (_, g) => {
        if (!lukkVedSveip(g.dx, g.dy, g.vx, bredde.current)) return tilbake();
        const spor = player.current;
        Animated.timing(x, { toValue: -width, duration: reduceMotion() ? 0 : 165, useNativeDriver: true })
          .start(({ finished }) => {
            if (!finished) return;
            if (spor !== player.current) return tilbake();
            tap();
            player.dismissMiniPlayer();
          });
      },
    });
  }, [width, x]);
  return (
    <Animated.View {...sveip.panHandlers} onLayout={e => { bredde.current = e.nativeEvent.layout.width; }}
      style={[style, { transform: [{ translateX: x }] }]}>
      {children}
    </Animated.View>
  );
}
