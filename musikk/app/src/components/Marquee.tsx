import { useReduceMotion } from '../motion';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { T } from './ui';

// Lange titler ruller sakte bortover og begynner på nytt (som Apple Music og Podme),
// med en kort pause i starten. Korte titler står stille.

const GAP = 48;
const SPEED = 32; // punkter per sekund

export function Marquee({ children, style, containerStyle, ...text }: ComponentProps<typeof T> & { children: string; containerStyle?: StyleProp<ViewStyle> }) {
  const [boxW, setBoxW] = useState(0);
  const [textW, setTextW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const rolig = useReduceMotion();
  const overflow = !rolig && textW > boxW + 1 && boxW > 0;

  useEffect(() => {
    x.setValue(0);
    if (!overflow) return;
    const dist = textW + GAP;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(2200),
      Animated.timing(x, { toValue: -dist, duration: (dist / SPEED) * 1000, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(x, { toValue: 0, duration: 0, useNativeDriver: Platform.OS !== 'web' }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [overflow, textW, boxW, children, x]);

  return (
    <View style={[s.box, containerStyle]} onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}>
      {/* Måler hele bredden uten å bryte linja */}
      <View style={s.measure} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
        <T {...text} style={style} numberOfLines={1} onLayout={(e) => setTextW(e.nativeEvent.layout.width)}>{children}</T>
      </View>
      {overflow ? (
        <Animated.View style={{ flexDirection: 'row', transform: [{ translateX: x }] }}>
          <T {...text} style={[style, { width: textW }]} numberOfLines={1}>{children}</T>
          <View style={{ width: GAP }} />
          <T {...text} style={[style, { width: textW }]} numberOfLines={1}>{children}</T>
        </Animated.View>
      ) : (
        <T {...text} style={style} numberOfLines={1}>{children}</T>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  box: { overflow: 'hidden', alignSelf: 'stretch' },
  measure: { position: 'absolute', opacity: 0, flexDirection: 'row', width: 10000 },
});
