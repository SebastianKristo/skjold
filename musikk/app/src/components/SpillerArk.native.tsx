import { useFarger } from '../tema';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, useWindowDimensions } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useNavigation } from 'expo-router';
import { androidLayout } from '../brettLayout';
import { lukkSpiller, spillerRamme } from '../lukkSpiller';
import { FJAER, useReduceMotion } from '../motion';
import { LIQUID_GLASS, SpillerGlassKlart } from './Glass';
import { maalMini } from './miniMaal';
import type { ArkApi } from './SpillerArk';

const android = Platform.OS === 'android';

function anslag(width: number, height: number, bottom: number, left: number, right: number) {
  if (android) {
    const { railWidth, contentWidth, navHeight } = androidLayout(width, height, left, right, false);
    const w = Math.min(contentWidth * 0.94, 540);
    return { x: railWidth + (railWidth ? 0 : left) + (contentWidth - w) / 2, y: height - bottom - navHeight - 82, w, h: 64 };
  }
  if (Platform.OS === 'ios' && Platform.isPad) {
    const w = Math.min(Math.max(width * 0.58, 600), 820, width - 40);
    return { x: (width - w) / 2, y: height - Math.max(bottom, 12) - 70, w, h: 62 };
  }
  return { x: 16, y: height - bottom - 106, w: width - 32, h: 48 };
}

export function SpillerArk({ children }: { children: (api: ArkApi) => ReactNode }) {
  const colors = useFarger();
  const { width, height } = useWindowDimensions();
  const { bottom, left, right } = useSafeAreaInsets();
  const rolig = useReduceMotion();
  const navigation = useNavigation();
  const lukker = useRef(false);
  const [åpnet, settÅpnet] = useState(false);
  const [aktiv, settAktiv] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    if (!LIQUID_GLASS) return;
    const abonnement = AppState.addEventListener('change', status => {
      if (status === 'background') settAktiv(false);
      if (status === 'active') settAktiv(true);
    });
    return () => abonnement.remove();
  }, []);
  const p = useSharedValue(1);
  const dy = useSharedValue(0);
  const bar = useSharedValue(anslag(width, height, bottom, left, right));
  useLayoutEffect(() => {
    let aktiv = true;
    bar.value = anslag(width, height, bottom, left, right);
    maalMini(width, height, r => { if (aktiv && !lukker.current) bar.value = r; });
    return () => { aktiv = false; };
  }, [width, height, bottom, left, right, bar]);

  useEffect(() => {
    if (lukker.current) return;
    // UIKit kan utelate effekten når foreldrene er gjennomsiktige under åpning.
    // Opprett glasset på nytt når hele arket er synlig.
    const visGlass = () => settÅpnet(true);
    p.value = withTiming(0, { duration: rolig ? 140 : 340, easing: Easing.bezier(0.2, 0.8, 0.2, 1) }, ferdig => {
      if (ferdig && LIQUID_GLASS) scheduleOnRN(visGlass);
    });
  }, [p, rolig]);

  const api = useMemo<ArkApi>(() => ({
    drag: {
      setValue(y) { if (!lukker.current) dy.value = y; },
      tilbake(vy = 0) {
        if (!lukker.current) dy.value = rolig ? 0 : withSpring(0, { ...FJAER.slipp, velocity: vy * 1000, overshootClamping: true });
      },
    },
    close(fraDra) {
      if (lukker.current) return;
      lukker.current = true;
      const tilbake = () => {
        if (navigation.isFocused()) lukkSpiller(router);
        else { lukker.current = false; settÅpnet(true); p.value = 0; dy.value = 0; }
      };
      const fart = Math.min(3, Math.max(0, fraDra?.vy ?? 0));
      p.value = withTiming(1, {
        duration: rolig ? 120 : (android ? 320 : 370) - 40 * fart,
        easing: android ? Easing.bezier(0.2, 0, 0, 1) : Easing.bezier(0.22, 0.72, 0.18, 1),
        reduceMotion: rolig ? ReduceMotion.Never : ReduceMotion.System,
      }, ferdig => { if (ferdig) scheduleOnRN(tilbake); });
    },
  }), [dy, p, rolig, navigation]);

  // La klippingen stå for overgangen på iOS med glass. Hvis begge lag tones
  // ut, kan UIKit beholde den matte flaten selv etter at arket er åpent.
  const ramme = useAnimatedStyle(() => {
    if (rolig) return { left: 0, top: dy.value, width, height, opacity: 1 - p.value, borderRadius: 0 };
    const v = p.value;
    return {
      ...spillerRamme(width, height, bar.value, dy.value, v),
      borderRadius: Math.min(1, dy.value / 100 + v * 3) * (android ? 24 : Math.min(32, bar.value.h / 2)),
      opacity: LIQUID_GLASS ? 1 : Math.min(1, (1 - v) * 4),
    };
  });
  // Klipp den store spilleren uten å strekke omslaget. Den ekte minispilleren ligger under.
  const innhold = useAnimatedStyle(() => ({ opacity: rolig || LIQUID_GLASS ? 1 : Math.min(1, (1 - p.value) * 2) }));
  return (
    <Animated.View style={[{ position: 'absolute', overflow: 'hidden', backgroundColor: colors.lys ? colors.surface2 : android ? '#262626' : '#262629' }, ramme]}>
      <Animated.View style={[{ width, height }, innhold]}>
        <SpillerGlassKlart.Provider value={!LIQUID_GLASS || (åpnet && aktiv)}>
          {children(api)}
        </SpillerGlassKlart.Provider>
      </Animated.View>
    </Animated.View>
  );
}
