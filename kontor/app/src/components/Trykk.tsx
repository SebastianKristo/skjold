import { forwardRef, useCallback, useRef, useState, type ElementRef, type ReactNode } from 'react';
import { Animated, Platform, Pressable as RNPressable, StyleSheet, type GestureResponderEvent, type LayoutChangeEvent, type PressableProps, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';
import { autoTap, hapticCount, thud } from '../haptikk';
import { fjær, INN, reduserBevegelse, VARIGHET } from '../bevegelse';
import { trykkSkala } from '../logikk/bevegelse';

// Trykkflaten i hele appen (byttes inn for Pressable fra react-native, se scripts/bytt-pressable.py).
// - Krymper med en gang fingeren ligger på (0,97, store kort og rader 0,985), og fjærer tilbake uten å sprette når du
//   slipper (docs/bevegelse.md). «Reduser bevegelse» på: ingen krymping, bare fargen i stilen.
// - Gir et lett dunk når trykket blir et klikk, med mindre knappen ga sitt eget (tap, select, success …).
// - Langt trykk gir et kraftigere dunk.
// Slå av med trykk={false} (f.eks. flater som drar eller scroller selv) eller haptikk={false}.
// Har stilen allerede en transform (egen trykkeffekt), legges ikke krympingen på.

const AnimertPressable = Animated.createAnimatedComponent(RNPressable);
const mobil = Platform.OS === 'ios' || Platform.OS === 'android';

export type TrykkProps = PressableProps & { trykk?: boolean; haptikk?: boolean };

export const Pressable = forwardRef<ElementRef<typeof RNPressable>, TrykkProps>(function Pressable(
  { trykk = true, haptikk = true, style, children, onPress, onLongPress, onPressIn, onPressOut, onLayout, disabled, ...rest },
  ref,
) {
  const skala = useRef(new Animated.Value(1)).current;
  const bredde = useRef(0);
  const høyde = useRef(0);
  const [pressed, setPressed] = useState(false);
  const aktiv = trykk && !disabled && Boolean(onPress || onLongPress);

  const inn = useCallback((e: GestureResponderEvent) => {
    setPressed(true);
    // Store flater (bakgrunnen bak menyer, hele skjermer) krymper ikke
    const mål = trykkSkala(bredde.current, høyde.current);
    if (aktiv && mål < 1 && !reduserBevegelse()) {
      skala.stopAnimation();
      Animated.timing(skala, { toValue: mål, duration: VARIGHET.kort, easing: INN, useNativeDriver: true }).start();
    }
    onPressIn?.(e);
  }, [aktiv, onPressIn, skala]);
  const ut = useCallback((e: GestureResponderEvent) => {
    setPressed(false);
    if (aktiv) Animated.spring(skala, fjær(1)).start();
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
  const layout = useCallback((e: LayoutChangeEvent) => { bredde.current = e.nativeEvent.layout.width; høyde.current = e.nativeEvent.layout.height; onLayout?.(e); }, [onLayout]);

  const state = { pressed, hovered: false } as PressableStateCallbackType;
  const egen = typeof style === 'function' ? style(state) : style;
  const flat = (StyleSheet.flatten(egen as StyleProp<ViewStyle>) ?? {}) as ViewStyle;
  const fyller = flat.position === 'absolute' && flat.top === 0 && flat.bottom === 0;
  const animert = aktiv && !flat.transform && !fyller ? [egen, { transform: [{ scale: skala }] }] : egen;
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
      onLayout={layout}
      style={animert as never}
    >
      {innhold}
    </AnimertPressable>
  );
});
