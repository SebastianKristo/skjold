import { NativeShell, NativeTabsAktiv, nativeTabsMulig, Shell } from '../../src/components/Shell';
import { useIsWide } from '../../src/hooks';
import { colors } from '../../src/theme';
import { Stack } from 'expo-router';

/**
 * Fanene. På iPhone: systemets fanelinje (NativeTabs), som iOS 26 tegner i Liquid Glass.
 * På iPad, Android og web: vårt eget skall (glasskapsel på telefon, sidepanel og flytende kapsel på brede skjermer)
 * rundt en Stack. iPad får sidepanelet som bildeappene på iPadOS; blir vinduet smalt (Split View), byttes det til fanelinja.
 */
export default function TabsLayout() {
  const wide = useIsWide();
  if (nativeTabsMulig && !wide) return <NativeTabsAktiv.Provider value><NativeShell /></NativeTabsAktiv.Provider>;
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
    </Shell>
  );
}
