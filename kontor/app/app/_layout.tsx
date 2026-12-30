import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SystemUI from 'expo-system-ui';
import { useFonts, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { api } from '../src/api';
import { useApi } from '../src/hooks';
import { harGlass, Laster } from '../src/ui';
import { taVentende, taVentendeÅpning } from '../src/ventende';
import { applyScheme, colors, useSystemScheme } from '../src/theme';
import { NyheterHost } from '../src/components/NyheterArk';
import { kontorNyheter } from '../src/nyheter';
import { VARIANT } from '../src/variant';

void api.load();

/** Sider du kan se uten å være logget inn. */
const ÅPNE = new Set(['velkommen', 'login', 'auth', 'finn', 'mottatt', 'fil']);

import {OfficeLaunch} from '../OfficeLaunch'
import { innlogging } from '../src/innlogging/lag';
import { UtstederFeil } from '../src/studio/UtstederFeil';
// Oppstarten fra Studio ligger over innholdet på alle plattformer (også web) og toner ut når den er ferdig.
export default function Rot(){return <><Content/><OfficeLaunch/></>}
function Content() {
  const [fonter] = useFonts({ Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold, IBMPlexMono_400Regular, IBMPlexMono_500Medium });
  useApi();
  const scheme = useSystemScheme();
  applyScheme(scheme);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.body.style.backgroundColor = colors.bg;
  }, [scheme]);
  // Sertifikatlåsing på lokal adresse: stemmer ikke serverens utsteder, vises bare varselet.
  const [sperret, settSperret] = useState(false);
  useEffect(() => {
    if (api.ready && api.loggedIn) void innlogging.kontrollerUtsteder().then((svar) => settSperret(svar === 'ulik'));
  }, [api.ready, api.loggedIn]);
  const segments = useSegments() as string[];
  const først = segments[0] ?? '';

  useEffect(() => {
    if (!api.ready) return;
    if (!api.loggedIn && !ÅPNE.has(først)) router.replace('/velkommen');
    if (api.loggedIn && (først === 'login' || først === 'velkommen')) {
      const å = taVentendeÅpning();
      if (å) { router.replace({ pathname: '/fil', params: å }); return; }
      const f = taVentende();
      router.replace(f ? { pathname: '/mottatt', params: { fil: f.uri, navn: f.navn ?? '' } } : '/');
    }
  }, [api.ready, api.loggedIn, først]);

  if (sperret && fonter) return <UtstederFeil ferdig={() => settSperret(false)} />;
  if (!fonter || !api.ready) return <View style={{ flex: 1, backgroundColor: colors.bg }}><Laster /></View>;

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const tema = { ...base, dark: scheme === 'dark', colors: { ...base.colors, background: colors.bg, card: colors.bg, primary: colors.accent, text: colors.text, border: colors.line } };
  // Arkene (Ny, Meg, Mottatt) er systemets ark. På iOS 26 har de systemets Liquid Glass, og hjørnene er
  // systemets. Flaten over glasset er nesten tett: et lyst regneark bak et mørkt ark gjorde ellers teksten uleselig. Eldre iOS og Android: tett flate og våre hjørner.
  const ark = harGlass
    ? { presentation: 'formSheet' as const, contentStyle: { backgroundColor: colors.card + 'e6' }, sheetGrabberVisible: true }
    : { presentation: Platform.OS === 'ios' ? 'formSheet' as const : 'modal' as const, sheetGrabberVisible: true, sheetCornerRadius: 28 };
  return (
    <SafeAreaProvider key={scheme}>
      <ThemeProvider value={tema}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        {api.demo && <DemoLinje />}
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
          <Stack.Screen name="(faner)" />
          <Stack.Screen name="velkommen" />
          <Stack.Screen name="login" />
          <Stack.Screen name="ny" options={{ ...ark, animation: Platform.OS === 'ios' ? 'default' : 'slide_from_bottom', sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="rediger" options={{ presentation: 'fullScreenModal', animation: Platform.OS === 'ios' ? 'slide_from_bottom' : 'fade_from_bottom', gestureEnabled: false }} />
          <Stack.Screen name="meg" options={{ ...ark, animation: Platform.OS === 'ios' ? 'default' : 'slide_from_bottom', sheetAllowedDetents: [0.75, 0.95] }} />
          <Stack.Screen name="del" options={{ ...ark, animation: Platform.OS === 'ios' ? 'default' : 'slide_from_bottom', sheetAllowedDetents: [0.75, 0.95] }} />
          <Stack.Screen name="fil" options={{ animation: 'fade' }} />
          <Stack.Screen name="mottatt" options={{ ...ark, sheetAllowedDetents: [0.75, 0.95] }} />
        </Stack>
        {/* «Hva er nytt» etter en oppdatering: bare på fanene, aldri under innlogging, oppsett eller i et dokument. */}
        <NyheterHost app={VARIANT.navn} lager={kontorNyheter} klar={api.ready} innlogget={api.loggedIn} aktiv={!api.demo && api.loggedIn && først === '(faner)'} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/** Demoen er isolert fra ekte kontoer. Linja viser at du er i den, og er veien ut. */
function DemoLinje() {
  const inn = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: inn.top + 6, paddingBottom: 6, paddingLeft: inn.left + 16, paddingRight: inn.right + 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: colors.bg }}>
      <Text style={{ flex: 1, fontFamily: 'Sora_600SemiBold', fontSize: 13, color: colors.dim }}>Demo · ingen ekte konto</Text>
      <Pressable accessibilityRole="button" onPress={() => void innlogging.loggUt()} hitSlop={8}
        style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.6 : 1 })}>
        <Text style={{ fontFamily: 'Sora_700Bold', fontSize: 13, color: colors.text }}>Avslutt demo</Text>
      </Pressable>
    </View>
  );
}
