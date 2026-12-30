import { useFarger } from '../tema';
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast } from '../toast';
import { DUR, inn, useReduceMotion, utAnim } from '../motion';
import { T } from './ui';

/** Beskjeden toner inn og glir litt opp, og toner ut igjen (i stedet for å blinke inn og ut). */
export function ToastHost() {
  const colors = useFarger();
  const t = useToast();
  const insets = useSafeAreaInsets();
  const rolig = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  // Behold teksten mens den toner ut.
  const [vist, setVist] = useState(t);
  useEffect(() => {
    if (t) {
      setVist(t);
      inn(v, 1, DUR.middels).start();
    } else {
      utAnim(v, 0, DUR.middels).start(({ finished }) => { if (finished) setVist(null); });
    }
  }, [t, v]);
  if (!vist) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[s.wrap, { bottom: insets.bottom + 110, opacity: v, transform: rolig ? [] : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }]}
    >
      <Animated.View style={s.toast}><T size={14} weight="semibold" color="#0B0B0C" numberOfLines={2}>{vist.text}</T></Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000 },
  toast: { maxWidth: 420, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 10, backgroundColor: '#F2F0F5', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
});
