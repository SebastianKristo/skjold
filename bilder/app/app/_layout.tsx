import { watchWidgets } from '../src/widgets';
import { BilderOppstart } from '../src/components/BilderOppstart';
import { PalettVert } from '../src/Palett';
import { useEffect } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { DarkTheme, Stack, ThemeProvider, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SystemUI from 'expo-system-ui';
import { useFonts, Sora_300Light, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono';
import { api } from '../src/api';
import { backupOffered, enableBackup, getSettings, markBackupOffered, startForegroundBackup } from '../src/backup/engine';
import { skalTilbyBackup } from '../src/backup/nett';
import { confirm, DialogHost, ToastHost } from '../src/components/Dialog';
import { DelFremdrift } from '../src/components/DelFremdrift';
import { DelArkVert } from '../src/components/DelArk';
import { NyheterVert } from '../src/components/Nyheter';
import { ryddDelte } from '../src/delFiler';
import { GodkjennHost, useGodkjennPoll } from '../src/godkjenn';
import { Button, Loading, T } from '../src/components/ui';
import { useApiVersion } from '../src/hooks';
import { installerKrasjlogg, loggFeil } from '../src/krasjlogg';
import { Feilgrense } from '../src/components/Feilgrense';
import { toast } from '../src/store';
import { colors } from '../src/theme';

const NAV_THEME = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, primary: colors.accent, text: colors.text, border: colors.line } };

if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('bilder-css')) {
  const st = document.createElement('style');
  st.id = 'bilder-css';
  // Tynne, mørke rullefelt og ingen blå fokusramme rundt felt.
  st.textContent = `html,body{background:${colors.bg};color-scheme:dark}*{scrollbar-width:thin;scrollbar-color:${colors.lineStrong} transparent}input,textarea{outline:none}`;
  document.head.appendChild(st);
  // Ikonskriften hentes med en gang. Ikonene vises først når den er klar, så navnene deres ikke står som tekst
  // i menyen under oppstart (public/material/bilder.css). Feiler lastingen, vises navnene heller enn ingenting.
  const klar = () => document.documentElement.classList.add('symboler');
  try {
    const skrift = new FontFace('BilderSymbols', 'url(/material/assets/1.woff2)');
    skrift.load().then((f) => { document.fonts.add(f); klar(); }, klar);
  } catch { klar(); }
}

// Feil utenfor tegningen (et trykk, en tidtaker): lagres og vises som en melding i stedet for at appen lukker seg.
installerKrasjlogg();
SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
const lokalDemo = Platform.OS === 'web' && process.env.EXPO_PUBLIC_BILDER_DEMO === '1';
if (lokalDemo) {
  api.ready = true;
  api.startDemo();
} else {
  api.load();
}
// Filer fra «Del» som ble liggende igjen (se delFiler.ts). På iOS er ingen andre apper i ferd med å lese dem nå.
void ryddDelte(Platform.OS === 'ios');

/**
 * Feil under tegning: vis feilen i stedet for å krasje appen. I et release-bygg lukker React Native appen ved en
 * uhåndtert feil, og da ser brukeren ingenting. Her står meldingen, så den kan sendes til oss.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  // Lagre feilen, så den kan kopieres fra Innstillinger → Om → Siste feil.
  useEffect(() => { loggFeil(error, 'rot'); }, [error]);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, gap: 14 }}>
      <T size={22} weight="semibold">Noe gikk galt</T>
      <T color={colors.dim}>Skjold Bilder møtte en feil. Prøv igjen. Skjer det igjen, send oss teksten under.</T>
      <T size={12} mono color={colors.dim} selectable>{`${error?.name ?? 'Error'}: ${error?.message ?? String(error)}`}</T>
      <Button title="Prøv igjen" onPress={() => void retry()} />
    </ScrollView>
  );
}

/** Sider du kan se uten å være logget inn. `s` er delte lenker (/s/<nøkkel>), `+not-found` er 404-siden. */
const PUBLIC = new Set(['login', 'auth', 'finn', 'tilbakestill', 's', '+not-found']);

export default function RootLayout() {
  useEffect(watchWidgets, []);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppContent />
      <BilderOppstart />
    </View>
  );
}

function AppContent() {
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
    if (!api.demo && api.ready && api.loggedIn && Platform.OS !== 'web') void startForegroundBackup();
  }, [api.ready, api.loggedIn, api.serverUrl, api.user?.id]);

  // Første gang etter innlogging: tilby backup som går av seg selv. Vises bare én gang.
  useEffect(() => {
    if (api.demo || !api.ready || !api.loggedIn || Platform.OS === 'web') return;
    let avbrutt = false;
    const t = setTimeout(() => void (async () => {
      const [tilbudt, s] = await Promise.all([backupOffered(), getSettings()]);
      if (avbrutt || !skalTilbyBackup({ platform: Platform.OS, loggedIn: api.loggedIn, tilbudt, enabled: s.enabled })) {
        if (!tilbudt && s.enabled) await markBackupOffered();
        return;
      }
      await markBackupOffered();
      const ja = await confirm(
        'Ta vare på bildene automatisk?',
        'Skjold Bilder laster opp nye bilder og videoer fra telefonen til serveren din av seg selv, helst på Wi-Fi. Det som alt finnes på serveren, lastes ikke opp på nytt. Du kan endre dette under Backup.',
        { ok: 'Slå på', cancel: 'Ikke nå' },
      );
      if (!ja || avbrutt) return;
      if (await enableBackup()) toast('Backup er slått på');
      else toast('Gi Skjold Bilder tilgang til bildene i Innstillinger for å ta backup');
    })(), 1200);
    return () => { avbrutt = true; clearTimeout(t); };
  }, [api.ready, api.loggedIn, api.serverUrl, api.user?.id]);

  // «Er det deg?»: spør etter innlogginger som venter på godkjenning (bare i forgrunnen)
  useGodkjennPoll(!api.demo && api.ready && api.loggedIn);

  if (!fontsLoaded || !api.ready) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }}><Loading /></View>;
  }

  // GestureHandlerRootView: bevegelsene (dra ned for å lukke, dra for å velge, filmstripen) går på UI-tråden.
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
    <SafeAreaProvider>
      <PalettVert>
      <ThemeProvider value={NAV_THEME}>
        <StatusBar style="light" />
        {api.demo && !lokalDemo && <View style={{paddingTop:48}}><Button title="Avslutt demo" onPress={()=>void api.logout()} /></View>}
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="login" />
          <Stack.Screen name="samtale" options={{ animation: 'default' }} />
          <Stack.Screen name="oppdateringer" options={{ animation: 'default' }} />
          {/* Gjennomsiktig, så rutenettet synes under når du drar bildet ned for å lukke (visningen tegner sin egen svarte bakgrunn). */}
          <Stack.Screen name="bilde/[id]" options={{ presentation: 'transparentModal', animation: Platform.OS === 'ios' ? 'none' : 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
        </Stack>
        {/* Lagene over appen har hver sin feilgrense: en feil i ett av dem skjuler bare det laget, og appen virker. */}
        <Feilgrense navn="Godkjenn" stille><GodkjennHost /></Feilgrense>
        <Feilgrense navn="Dialog" stille><DialogHost /></Feilgrense>
        <Feilgrense navn="Melding" stille><ToastHost /></Feilgrense>
        <Feilgrense navn="Delefremdrift" stille><DelFremdrift /></Feilgrense>
        <Feilgrense navn="Del-arket" stille><DelArkVert /></Feilgrense>
        {/* «Hva er nytt» én gang etter en oppdatering, aldri på innloggings- og oppsettsidene (se nyheter.ts). */}
        <Feilgrense navn="Hva er nytt" stille><NyheterVert klar={api.ready} innlogget={api.loggedIn} tillatt={!api.demo && !PUBLIC.has(first)} /></Feilgrense>
      </ThemeProvider>
      </PalettVert>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
