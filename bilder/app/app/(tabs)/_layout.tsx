import { NativeShell, nativeTabs, Shell } from '../../src/components/Shell';
import { colors } from '../../src/theme';
import { Stack } from 'expo-router';

/**
 * Fanene. På iOS: systemets fanelinje (NativeTabs), som iOS 26 tegner i Liquid Glass.
 * På Android og web: vårt eget skall (glasskapsel på telefon, sidemeny på brede skjermer) rundt en Stack.
 */
export default function TabsLayout() {
  if (nativeTabs) return <NativeShell />;
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
    </Shell>
  );
}
