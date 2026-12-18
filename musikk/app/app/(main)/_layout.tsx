import { api } from '../../src/api';
import { useAuth } from '../../src/hooks';
import { lokalEnhetsside } from '../../src/skjold/lokal';
import { LAN_SOK } from '../../modules/klang-lan';
import { Slot, Stack, useSegments } from 'expo-router';
import { Shell } from '../../src/components/Shell';
import { useBevarSide } from '../../src/bevarSide';
import { useIsWide } from '../../src/hooks';
import { colors } from '../../src/theme';

export default function MainLayout() {
  useAuth();
  const sti = useSegments();
  // Ikke start bibliotek, spiller eller serveravhengige faner i lokal modus.
  if (!api.loggedIn) return lokalEnhetsside(sti, LAN_SOK) ? <Slot /> : null;
  return <MusikkLayout />;
}

function MusikkLayout() {
  // Skallet bytter mellom telefon og bredt oppsett (iPhone Duo brettes ut, delt skjerm på iPad, Mac-vinduet dras
  // større). Da bygges navigasjonen på nytt; useBevarSide sørger for at du blir stående på samme side.
  useBevarSide(useIsWide());
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
    </Shell>
  );
}
