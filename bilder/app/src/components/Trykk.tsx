import { forwardRef, useCallback, useRef, useState, type ElementRef, type ReactNode } from 'react';
import { Animated, Platform, Pressable as RNPressable, StyleSheet, type GestureResponderEvent, type LayoutChangeEvent, type PressableProps, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';
import { FJAER, KURVE_INN, NATIVE, reduserBevegelse, TRYKK, VARIGHET } from '../bevegelse';
import { autoTap, hapticCount, holdFeedback } from '../haptikk';

// Trykkflaten i hele appen (byttes inn for Pressable fra react-native, se scripts/bytt-pressable.py).
// - Krymper med en gang fingeren ligger på (0,97; store kort 0,985), og fjærer tilbake uten å sprette når du slipper
//   (verdiene i bevegelse.ts). Med «Reduser bevegelse» krymper ingenting; trykkfargen i stilen viser trykket.
// - Android gir et tikk ved fanebytte, iOS ved trykk, hvis knappen ikke selv ga et signal.
// - Langt trykk gir et kraftigere dunk.
// Slå av med trykk={false} (f.eks. flater som drar eller scroller selv) eller haptikk={false}.
// Har stilen allerede en transform (egen trykkeffekt), legges ikke krympingen på.

const AnimertPressable = Animated.createAnimatedComponent(RNPressable);
const mobil = Platform.OS === 'ios' || Platform.OS === 'android';

export type TrykkProps = PressableProps & { trykk?: boolean; haptikk?: boolean };

export const Pressable = forwardRef<ElementRef<typeof RNPressable>, TrykkProps>(function Pressable(
  { trykk = true, haptikk = true, style, children, onPress, onLongPress, onPressIn, onPressOut, onLayout, onHoverIn, onHoverOut, disabled, ...rest },
  ref,
) {
  const skala = useRef(new Animated.Value(1)).current;
  const bredde = useRef(0);
  const høyde = useRef(0);
  const [pressed, setPressed] = useState(false);
  // Musa over (web og Mac): sendes videre til stilen og barna, så knappene kan vise at de kan trykkes.
  const [hovered, setHovered] = useState(false);
  const aktiv = trykk && !disabled && Boolean(onPress || onLongPress);

  const inn = useCallback((e: GestureResponderEvent) => {
    setPressed(true);
    // Store flater (bakgrunnen bak menyer, hele skjermer) krymper ikke
    if (aktiv && høyde.current < 320) {
      if (!reduserBevegelse()) {
        skala.stopAnimation();
        Animated.timing(skala, { toValue: bredde.current > 260 ? TRYKK.stor : TRYKK.liten, duration: VARIGHET.kort, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
      }
    }
    onPressIn?.(e);
  }, [aktiv, onPressIn, skala]);
  const ut = useCallback((e: GestureResponderEvent) => {
    setPressed(false);
    if (aktiv) Animated.spring(skala, { toValue: 1, ...FJAER, useNativeDriver: NATIVE }).start();
    onPressOut?.(e);
  }, [aktiv, onPressOut, skala]);
  const fane = rest.accessibilityRole === 'tab' && !rest.accessibilityState?.selected;
  const klikk = useCallback((e: GestureResponderEvent) => {
    const før = hapticCount();
    onPress?.(e);
    if (haptikk && mobil && hapticCount() === før) autoTap(fane);
  }, [haptikk, onPress, fane]);
  const langt = useCallback((e: GestureResponderEvent) => {
    const før = hapticCount();
    onLongPress?.(e);
    if (haptikk && mobil && hapticCount() === før) holdFeedback();
  }, [haptikk, onLongPress]);
  const layout = useCallback((e: LayoutChangeEvent) => { bredde.current = e.nativeEvent.layout.width; høyde.current = e.nativeEvent.layout.height; onLayout?.(e); }, [onLayout]);

  const hoverInn = useCallback((e: Parameters<NonNullable<PressableProps['onHoverIn']>>[0]) => { setHovered(true); onHoverIn?.(e); }, [onHoverIn]);
  const hoverUt = useCallback((e: Parameters<NonNullable<PressableProps['onHoverOut']>>[0]) => { setHovered(false); onHoverOut?.(e); }, [onHoverOut]);

  const state = { pressed, hovered: hovered && !disabled } as PressableStateCallbackType;
  const egen = typeof style === 'function' ? style(state) : style;
  const flat = (StyleSheet.flatten(egen as StyleProp<ViewStyle>) ?? {}) as ViewStyle;
  const fyller = flat.position === 'absolute' && flat.top === 0 && flat.bottom === 0;
  // På web: hånd-markør over alt som kan trykkes.
  const peker = Platform.OS === 'web' && aktiv ? ({ cursor: 'pointer' } as unknown as ViewStyle) : null;
  const animert = aktiv && !flat.transform && !fyller ? [egen, peker, { transform: [{ scale: skala }] }] : [egen, peker];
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
      onHoverIn={hoverInn}
      onHoverOut={hoverUt}
      style={animert as never}
    >
      {innhold}
    </AnimertPressable>
  );
});
