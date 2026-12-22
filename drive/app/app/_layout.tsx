import { useWidgetSync } from '../src/widgets';
import { androidOppsett } from '../src/core/material';
import { useEffect } from 'react';
import { Platform, View, Button, useColorScheme, useWindowDimensions } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SystemUI from 'expo-system-ui';
import { useFonts, Sora_300Light, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { api } from '../src/api';
import { DialogHost, ToastHost } from '../src/components/Dialog';
import { LaastHost } from '../src/components/Laast';
import { FolderPickerHost } from '../src/components/FolderPicker';
import { Loading } from '../src/components/ui';
import { useApiVersion } from '../src/hooks';
import { startOfflineSync } from '../src/offline';
import { SheetHost } from '../src/components/Sheet';
import { GodkjennHost, useGodkjennPoll } from '../src/godkjenn';
import { material, applyScheme, colors, currentScheme, useThemeMode } from '../src/theme';
import { NyheterHost } from '../src/components/NyheterArk';
import { driveNyheter } from '../src/nyheter';

function webCss() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  let st = document.getElementById('drive-css');
  if (!st) { st = document.createElement('style'); st.id = 'drive-css'; document.head.appendChild(st); }
  st.textContent = `html,body{background:${colors.bg};color-scheme:${currentScheme()}}*{scrollbar-width:thin;scrollbar-color:${colors.lineStrong} transparent}input,textarea{outline:none}`;
}

void api.load();

/** Sider du kan se uten å være logget inn. */
const PUBLIC = new Set(['velkommen', 'login', 'auth', 'finn']);

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Sora_300Light, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold, IBMPlexMono_400Regular, IBMPlexMono_500Medium });
  useApiVersion();
  useWidgetSync();
  const mode = useThemeMode();
  const system = useColorScheme();
  const scheme = mode === 'system' ? (system === 'light' ? 'light' : 'dark') : mode;
  // Byttes før noe tegnes, så alle stiler får riktig palett. Skallet tegnes helt på nytt (key) når temaet endres.
  const { width, height } = useWindowDimensions();
  const fold = material && androidOppsett(width, height) === 'fold';
  applyScheme(scheme, fold);
  useEffect(() => { webCss(); SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined); }, [scheme, fold]);
  const segments = useSegments() as string[];
  const first = segments[0] ?? '';

  useEffect(() => {
    if (!api.ready) return;
    if (!api.loggedIn && !PUBLIC.has(first)) router.replace('/velkommen');
    if (api.loggedIn && (first === 'login' || first === 'velkommen')) router.replace('/');
  }, [api.ready, api.loggedIn, first]);

  useEffect(() => { if (api.ready && api.loggedIn && !api.demo) startOfflineSync(); }, [api.ready, api.loggedIn]);
  // «Er det deg?»: spør etter innlogginger som venter på godkjenning (bare i forgrunnen)
  useGodkjennPoll(api.ready && api.loggedIn && !api.demo);

  if (!fontsLoaded || !api.ready) return <View style={{ flex: 1, backgroundColor: colors.bg }}><Loading /></View>;

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, dark: scheme === 'dark', colors: { ...base.colors, background: colors.bg, card: colors.bg, primary: colors.accent, text: colors.text, border: colors.line } };
  return (
    <SafeAreaProvider key={scheme}>
      <ThemeProvider value={navTheme}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        {api.demo && <View style={{paddingTop:44}}><Button title="Avslutt demo" onPress={() => void api.logout()} /></View>}
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
          <Stack.Screen name="(drive)" />
          <Stack.Screen name="velkommen" />
          <Stack.Screen name="login" />
          <Stack.Screen name="fil" options={{ presentation: Platform.OS === 'web' ? 'transparentModal' : 'fullScreenModal', animation: Platform.OS === 'ios' ? 'slide_from_bottom' : 'fade', contentStyle: { backgroundColor: colors.bgDeep } }} />
        </Stack>
        <FolderPickerHost />
        <SheetHost />
        <GodkjennHost />
        <DialogHost />
        <LaastHost />
        <ToastHost />
        {/* «Nytt i Skjold Drive» etter en oppdatering: bare inne i selve appen, aldri under innlogging eller oppsett. */}
        <NyheterHost app="Skjold Drive" lager={driveNyheter} klar={api.ready} innlogget={api.loggedIn} aktiv={!api.demo && api.loggedIn && first === '(drive)'} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
