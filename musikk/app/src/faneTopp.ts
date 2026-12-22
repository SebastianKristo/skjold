import { useCallback, useRef, type ComponentRef, type RefObject } from 'react';
import { Platform, type ScrollView } from 'react-native';
import { useFocusEffect, useScrollToTop } from 'expo-router';
import { reduceMotion } from './motion';

let aktiv: (() => boolean) | undefined;

export function rullAktivFane(sti: string, maal: string) {
  return sti === maal && !!aktiv?.();
}

export function useFaneTopp(topp?: RefObject<number | null>) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const rull = useCallback(() => {
    if (!ref.current) return false;
    ref.current.scrollTo({ y: topp?.current ?? 0, animated: !reduceMotion() });
    return true;
  }, [topp]);
  // NativeTabs sender tabPress til den fokuserte roten. Android har egen fanelinje.
  useScrollToTop(useRef({ scrollToTop: rull }));
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android') return;
    aktiv = rull;
    return () => { if (aktiv === rull) aktiv = undefined; };
  }, [rull]));
  return ref;
}
