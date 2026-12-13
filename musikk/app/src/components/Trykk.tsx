import { forwardRef, useCallback, useRef, useState, type ElementRef, type ReactNode } from 'react';
import { Animated, Platform, Pressable as RNPressable, StyleSheet, type GestureResponderEvent, type LayoutChangeEvent, type PressableProps, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';
import { autoTap, hapticCount, thud } from '../haptics';
import { DUR, FJAER, NATIVE, TRYKK, reduceMotion } from '../motion';

// Trykkflaten i hele appen (byttes inn for Pressable fra react-native, se scripts/bytt-pressable.py).
// - Krymper litt mens fingeren ligger på (med en gang, uten fjær inn), og fjærer tilbake når du slipper.
//   Store rader og kort krymper mindre enn knapper. Med «Reduser bevegelse» krymper ingenting.
// - Gir et lett dunk når trykket blir et klikk, med mindre knappen ga sitt eget (tap, select, success …).
// - Langt trykk gir et kraftigere dunk.
// Slå av med trykk={false} (f.eks. flater som drar eller scroller selv) eller haptikk={false}.
// Har stilen allerede en transform (egen trykkeffekt), legges ikke krympingen på.

const AnimertPressable = Animated.createAnimatedComponent(RNPressable);
const mobil = Platform.OS === 'ios' || Platform.OS === 'android';

export type TrykkProps = PressableProps & { trykk?: boolean; haptikk?: boolean };

export const Pressable = forwardRef<ElementRef<typeof RNPressable>, TrykkProps>(function Pressable(
  { trykk = true, haptikk = true, style, children, onPress, onLongPress, onPressIn, onPressOut, onHoverIn, onHoverOut, onLayout, disabled, ...rest },
  ref,
) {
  const skala = useRef(new Animated.Value(1)).current;
  const bredde = useRef(0);
  const høyde = useRef(0);
  const [pressed, setPressed] = useState(false);
  // Musepekeren over (web, Mac og iPad med mus). Før sto den alltid som false her, så ingen hover-stil virket:
  // verken streken under tittelen i spillerlinja eller markeringen i sidepanelet og listene.
  const [hovered, setHovered] = useState(false);
  const aktiv = trykk && !disabled && Boolean(onPress || onLongPress);

  const inn = useCallback((e: GestureResponderEvent) => {
    setPressed(true);
    // Store flater (bakgrunnen bak menyer, hele skjermer) krymper ikke
    if (aktiv && høyde.current < 320) {
      const stor = bredde.current > 260 || høyde.current > 120;
      skala.stopAnimation();
      Animated.timing(skala, { toValue: stor ? TRYKK.stor : TRYKK.liten, duration: DUR.kort * 0.6, useNativeDriver: NATIVE }).start();
    }
    onPressIn?.(e);
  }, [aktiv, onPressIn, skala]);
  const ut = useCallback((e: GestureResponderEvent) => {
    setPressed(false);
    if (aktiv) Animated.spring(skala, { ...FJAER.trykk, toValue: 1, useNativeDriver: NATIVE, restDisplacementThreshold: 0.001, restSpeedThreshold: 0.001 }).start();
    onPressOut?.(e);
  }, [aktiv, onPressOut, skala]);
  const klikk = useCallback((e: GestureResponderEvent) => {
    const før = hapticCount();
    onPress?.(e);
    if (haptikk && mobil && hapticCount() === før) autoTap();
  }, [haptikk, onPress]);
  const langt = useCallback((e: GestureResponderEvent) => {
    const før = hapticCount();
    onLongPress?.(e);
    if (haptikk && mobil && hapticCount() === før) thud();
  }, [haptikk, onLongPress]);
  const over = useCallback((e: Parameters<NonNullable<PressableProps['onHoverIn']>>[0]) => { setHovered(true); onHoverIn?.(e); }, [onHoverIn]);
  const forbi = useCallback((e: Parameters<NonNullable<PressableProps['onHoverOut']>>[0]) => { setHovered(false); onHoverOut?.(e); }, [onHoverOut]);
  const layout = useCallback((e: LayoutChangeEvent) => { bredde.current = e.nativeEvent.layout.width; høyde.current = e.nativeEvent.layout.height; onLayout?.(e); }, [onLayout]);

  const state = { pressed, hovered } as PressableStateCallbackType;
  const egen = typeof style === 'function' ? style(state) : style;
  const flat = (StyleSheet.flatten(egen as StyleProp<ViewStyle>) ?? {}) as ViewStyle;
  const fyller = flat.position === 'absolute' && flat.top === 0 && flat.bottom === 0;
  // «Reduser bevegelse»: ingen krymping; flatene har egen trykkfarge eller -toning.
  const animert = aktiv && !flat.transform && !fyller && !reduceMotion() ? [egen, { transform: [{ scale: skala }] }] : egen;
  const innhold = typeof children === 'function' ? (children as (s: PressableStateCallbackType) => ReactNode)(state) : children;

  return (
    <AnimertPressable
      ref={ref as never}
      {...rest}
      disabled={disabled}
      onPress={onPress ? klikk : undefined}
      onLongPress={onLongPress ? langt : undefined}
      onPressIn={inn}
      onPressOut={ut}
      onHoverIn={over}
      onHoverOut={forbi}
      onLayout={layout}
      style={animert as never}
    >
      {innhold}
    </AnimertPressable>
  );
});
