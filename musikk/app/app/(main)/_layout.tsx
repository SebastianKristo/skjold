import { Stack } from 'expo-router';
import { Shell } from '../../src/components/Shell';
import { useBevarSide } from '../../src/bevarSide';
import { useIsWide } from '../../src/hooks';
import { colors } from '../../src/theme';

export default function MainLayout() {
  // Skallet bytter mellom telefon og bredt oppsett (iPhone Duo brettes ut, delt skjerm på iPad, Mac-vinduet dras
  // større). Da bygges navigasjonen på nytt; useBevarSide sørger for at du blir stående på samme side.
  useBevarSide(useIsWide());
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
    </Shell>
  );
}
