import { useArtistforsmak } from '../../src/useArtistforsmak';
import { usePlayerValue } from '../../src/player';
import { useFarger } from '../../src/tema';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';
import { setCurrentTab } from '../../src/nav';
import { api } from '../../src/api';
import { useAuth } from '../../src/hooks';
import { lokalEnhetsside } from '../../src/skjold/lokal';
import { LAN_SOK } from '../../modules/klang-lan';
import { Slot, Stack, useSegments } from 'expo-router';
import { Shell } from '../../src/components/Shell';
import { useBevarSide } from '../../src/bevarSide';
import { useIsWide } from '../../src/hooks';

export default function MainLayout() {
  useAuth();
  const sti = useSegments();
  // Ikke start bibliotek, spiller eller serveravhengige faner i lokal modus.
  if (!api.loggedIn) return lokalEnhetsside(sti, LAN_SOK) ? <Slot /> : null;
  return <><NesteArtist />{Platform.OS === 'android' ? <AndroidFaner /> : <MusikkLayout />}</>;
}

function NesteArtist() {
  const id = usePlayerValue(s => s.playing && !s.buffering ? s.queue[s.index]?.artistId : undefined);
  useArtistforsmak(id, 1200);
  return null;
}

// Shell tegner den flytende bunnlinjen. Samme navigator blir stående
// når Fold åpnes. Bare undersidene inne i hver fane bruker stabelovergang.
function AndroidFaner() {
  const colors = useFarger();
  const gruppe = (useSegments() as string[])[1];
  useEffect(() => setCurrentTab(gruppe), [gruppe]);
  return (
    <Shell>
      <Tabs backBehavior="history" tabBar={() => null}
        screenOptions={{ headerShown: false, animation: 'none', lazy: true, sceneStyle: { backgroundColor: colors.bg } }}>
        <Tabs.Screen name="(home)" />
        <Tabs.Screen name="(library)" />
        <Tabs.Screen name="(podcasts)" />
        <Tabs.Screen name="(skjold)" />
        <Tabs.Screen name="(search)" />
        <Tabs.Screen name="(new)" />
      </Tabs>
    </Shell>
  );
}

function MusikkLayout() {
  const colors = useFarger();
  // Skallet bytter mellom telefon og bredt oppsett (iPhone Duo brettes ut, delt skjerm på iPad, Mac-vinduet dras
  // større). Da bygges navigasjonen på nytt; useBevarSide sørger for at du blir stående på samme side.
  useBevarSide(useIsWide());
  return (
    <Shell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
    </Shell>
  );
}
