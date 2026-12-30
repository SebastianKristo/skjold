import { useFarger } from '../../../src/tema';
import { Sidevern } from '../../../src/components/Sidevern';
import { Stack } from 'expo-router';
import { NATIVE_TABS } from '../../../src/nav';
import { fonts } from '../../../src/theme';

// Skjold-fanen: enhetene, rommene og «Legg til Skjold-enhet». Egen stabel, som de andre fanene.
export const unstable_settings = { anchor: 'skjold' };

export default function SkjoldStack() {
  const colors = useFarger();
  return (
    <Stack
      screenLayout={({ children }) => <Sidevern>{children}</Sidevern>}
      screenOptions={
        NATIVE_TABS
          ? {
              // iOS 26 bruker ellers horisontale drag over hele skjermen til å gå tilbake.
              // Behold tilbakebevegelsen langs kanten, også ved lokalt oppsett.
              fullScreenGestureEnabled: false,
              // Systemets navigasjonslinje: store titler, glassknapper og kant-effekt når innhold ruller under.
              headerShown: true,
              headerTransparent: true,
              headerLargeTitle: true,
              headerLargeTitleShadowVisible: false,
              headerShadowVisible: false,
              headerBackButtonDisplayMode: 'minimal',
              headerTintColor: colors.text,
              headerTitleStyle: { fontFamily: fonts.bold, color: colors.text },
              headerLargeTitleStyle: { fontFamily: fonts.extrabold, color: colors.text },
              contentStyle: { backgroundColor: colors.bg },
              title: '',
            }
          : { headerShown: false, contentStyle: { backgroundColor: colors.bg } }
      }
    />
  );
}
