import { NativeShell, NativeTabsAktiv, nativeTabsMulig, Shell } from '../../src/components/Shell';
import { useIsWide } from '../../src/hooks';
import { useBevarSide } from '../../src/bevarSide';
import { colors } from '../../src/theme';
import { Stack } from 'expo-router';

/**
 * Fanene. På iPhone: systemets fanelinje (NativeTabs), som iOS 26 tegner i Liquid Glass.
 * På iPad, Android og web: vårt eget skall rundt en Stack. Telefon: glasskapsel nederst. Brede skjermer: sidepanel
 * og flytende kapsel på iPad, sidemeny og toppstripe på web og Android (som før). iPad får sidepanelet som bildeappene på iPadOS; blir vinduet smalt (Split View), byttes det til fanelinja.
 */
export default function TabsLayout() {
  const wide = useIsWide();
  // Bytter oppsettet (iPhone Duo brettes ut, delt skjerm på iPad), blir du stående på samme side.
  useBevarSide(wide);
  if (nativeTabsMulig && !wide) return <NativeTabsAktiv.Provider value><NativeShell /></NativeTabsAktiv.Provider>;
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
    </Shell>
  );
}
