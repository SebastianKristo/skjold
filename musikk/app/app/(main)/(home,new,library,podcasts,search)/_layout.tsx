import { useFarger } from '../../../src/tema';
import { Sidevern } from '../../../src/components/Sidevern';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { NATIVE_TABS } from '../../../src/nav';
import { fonts } from '../../../src/theme';

// Hver fane har sin egen stabel (som NavigationStack i en SwiftUI-TabView). Album, artister og
// spillelister finnes i alle fanene; anchor sier hvilken side som er roten i hver fane.
export const unstable_settings = {
  anchor: 'index',
  new: { anchor: 'new' },
  library: { anchor: 'library' },
  search: { anchor: 'search' },
  podcasts: { anchor: 'podcasts' },
};

export default function TabStack() {
  const colors = useFarger();
  return (
    <Stack
      screenLayout={({ children }) => <Sidevern>{children}</Sidevern>}
      screenOptions={({ route }) => ({
        ...(NATIVE_TABS
          ? {
              // Systemets navigasjonslinje: store titler, glassknapper og kant-effekt når innhold ruller under.
              headerShown: !(Platform.OS === 'ios' && Platform.isPad && route.name === 'search'),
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
        ),
        ...((route.params as { fraSpiller?: string } | undefined)?.fraSpiller === '1' ? { animation: 'none' as const } : {}),
      })}
    />
  );
}
