import { NativeShell, NativeTabsAktiv, nativeTabsMulig, Shell } from '../../src/components/Shell';
import { useIsWide } from '../../src/hooks';
import { useBevarSide } from '../../src/bevarSide';
import { colors } from '../../src/theme';
import { useLayoutEffect, useRef } from 'react';
import { select } from '../../src/store';
import { Stack, useSegments } from 'expo-router';

/**
 * Fanene. På iPhone: systemets fanelinje (NativeTabs), som iOS 26 tegner i Liquid Glass.
 * Brede vinduer har faner øverst på iPad og sidemeny på Android og web.
 */
export default function TabsLayout() {
  const wide = useIsWide();
  const [gruppe, fane] = useSegments() as string[];
  const forrige = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    // Et bilde åpnet over fanene eller en endring i skjermbredde er ikke et fanebytte.
    if (gruppe !== '(tabs)' || !fane) return;
    if (forrige.current && forrige.current !== fane && select.state().active) select.clear();
    forrige.current = fane;
  }, [gruppe, fane]);
  // Bytter oppsettet (iPhone Duo brettes ut, delt skjerm på iPad), blir du stående på samme side.
  useBevarSide(wide);
  if (nativeTabsMulig && !wide) return <NativeTabsAktiv.Provider value><NativeShell /></NativeTabsAktiv.Provider>;
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
    </Shell>
  );
}
