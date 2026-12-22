import { useCallback } from 'react';
import { Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';

// Behold Expo sin historikk og interne ID. Oppdater bare adressen til siden i fokus.
// En ny fane eller oppdatering går gjennom de navngitte rutene i artist/.
export function useWebPath(path?: string) {
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'web' || !path || typeof window === 'undefined') return;
    const frame = requestAnimationFrame(() => {
      const { history, location } = window;
      const next = new URL(path, location.origin);
      if (next.origin !== location.origin || next.pathname === location.pathname) return;
      history.replaceState(history.state, '', next.pathname + location.search + location.hash);
    });
    return () => cancelAnimationFrame(frame);
  }, [path]));
}
