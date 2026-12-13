import { Stack } from 'expo-router';
import { NativeShell, NativeTabsAktiv, nativeTabsMulig, Shell } from '../../src/components/Shell';
import { useBevarSide } from '../../src/bevarSide';
import { useIsWide } from '../../src/hooks';
import { colors } from '../../src/theme';

/**
 * Fanene. På iPhone, og på iPad i smalt vindu (Split View): systemets fanelinje (NativeTabs), som iOS 26 tegner i
 * Liquid Glass. På iPad i bred visning: sidepanel til venstre og flytende kapsel når panelet er skjult, som Skjold Bilder.
 * På Android og web: vårt eget skall (bunnmeny med + på telefon, sidestolpe på brede skjermer) rundt en Stack.
 */
export default function DriveLayout() {
  const wide = useIsWide();
  // Bytter oppsettet (delt skjerm på iPad, vinduet dras større), blir du stående på samme side.
  useBevarSide(wide);
  if (nativeTabsMulig && !wide) return <NativeTabsAktiv.Provider value><NativeShell /></NativeTabsAktiv.Provider>;
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
    </Shell>
  );
}
