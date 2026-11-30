import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { DarkTheme, Stack, ThemeProvider, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SystemUI from 'expo-system-ui';
import { useFonts, Sora_300Light, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { api } from '../src/api';
import { startForegroundBackup } from '../src/backup/engine';
import { DialogHost, ToastHost } from '../src/components/Dialog';
import { GodkjennHost, useGodkjennPoll } from '../src/godkjenn';
import { Loading } from '../src/components/ui';
import { useApiVersion } from '../src/hooks';
import { colors } from '../src/theme';

const NAV_THEME = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, primary: colors.accent, text: colors.text, border: colors.line } };

if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('bilder-css')) {
  const st = document.createElement('style');
  st.id = 'bilder-css';
  // Tynne, mørke rullefelt og ingen blå fokusramme rundt felt.
  st.textContent = `html,body{background:${colors.bg};color-scheme:dark}*{scrollbar-width:thin;scrollbar-color:${colors.lineStrong} transparent}input,textarea{outline:none}`;
  document.head.appendChild(st);
}

SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
api.load();

/** Sider du kan se uten å være logget inn. */
const PUBLIC = new Set(['login', 'auth']);

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Sora_300Light, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold, IBMPlexMono_400Regular, IBMPlexMono_500Medium });
  useApiVersion();
  const segments = useSegments() as string[];
  const first = segments[0] ?? '';

  useEffect(() => {
    if (!api.ready) return;
    if (!api.loggedIn && !PUBLIC.has(first)) router.replace('/login');
    if (api.loggedIn && first === 'login') router.replace('/');
  }, [api.ready, api.loggedIn, first]);

  // Backup mens appen er åpen (hvis den er slått på).
  useEffect(() => {
    if (api.ready && api.loggedIn && Platform.OS !== 'web') void startForegroundBackup();
  }, [api.ready, api.loggedIn]);

  // «Er det deg?»: spør etter innlogginger som venter på godkjenning (bare i forgrunnen)
  useGodkjennPoll(api.ready && api.loggedIn);

  if (!fontsLoaded || !api.ready) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }}><Loading /></View>;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider value={NAV_THEME}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="login" />
          <Stack.Screen name="bilde/[id]" options={{ presentation: Platform.OS === 'web' ? 'transparentModal' : 'fullScreenModal', animation: 'fade', contentStyle: { backgroundColor: '#000' } }} />
        </Stack>
        <GodkjennHost />
        <DialogHost />
        <ToastHost />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
