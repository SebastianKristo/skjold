import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, LayoutAnimation, Platform } from 'react-native';
import { DUR, utAnim } from '../motion';
import { useDismissed } from '../dismissed';
import type { Track } from '../types';

/** Krymper og toner ut kortet/raden når sangen får «Ikke interessert», og fjerner den så. */
export function Dismissable({ track, children }: { track: Pick<Track, 'title' | 'artist'>; children: ReactNode }) {
  const dismissed = useDismissed(track);
  const v = useRef(new Animated.Value(1)).current;
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!dismissed) return;
    utAnim(v, 0, DUR.lang).start(() => {
      // La naboene gli inn på plassen i stedet for å hoppe (web har ikke LayoutAnimation).
      if (Platform.OS !== 'web') LayoutAnimation.configureNext(LayoutAnimation.create(DUR.middels, 'easeInEaseOut', 'opacity'));
      setGone(true);
    });
  }, [dismissed, v]);
  if (gone) return null;
  if (!dismissed) return <>{children}</>;
  return (
    <Animated.View style={{ opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }}>
      {children}
    </Animated.View>
  );
}
