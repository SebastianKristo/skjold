import { Stack } from 'expo-router';
import { NativeShell, nativeTabs, Shell } from '../../src/components/Shell';
import { colors } from '../../src/theme';

/**
 * Fanene. På iOS: systemets fanelinje (NativeTabs), som iOS 26 tegner i Liquid Glass.
 * På Android og web: vårt eget skall (bunnmeny med + på telefon, sidestolpe på brede skjermer) rundt en Stack.
 */
export default function DriveLayout() {
  if (nativeTabs) return <NativeShell />;
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }} />
    </Shell>
  );
}
