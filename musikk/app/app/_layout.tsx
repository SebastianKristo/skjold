import { useFarger } from '../src/tema';
import * as SplashScreen from 'expo-splash-screen';
import { NesteOmslag } from '../src/components/NesteOmslag';
import { MusicLaunch } from '../src/components/MusicLaunch';
import { Innloggingsvarsel } from '../src/components/Innloggingsvarsel';
import { OsGodkjenning } from '../src/components/OsGodkjenning';
import { Enhetskobling } from '../src/components/Enhetskobling';
import { useEffect, useState } from 'react';
import { syncWatch } from '../src/watch';
import { Platform, View, Button } from 'react-native';
import { DefaultTheme, DarkTheme, Stack, ThemeProvider, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { IBMPlexMono_400Regular } from '@expo-google-fonts/ibm-plex-mono';
import * as SystemUI from 'expo-system-ui';
import { LAN_SOK } from '../modules/klang-lan';
import { lokalEnhetsside } from '../src/skjold/lokal';
import { api } from '../src/api';
import { innlogging } from '../src/innlogging';
import { planleggBakgrunn } from '../src/bakgrunn';
import { loadOffline, startSmartSync } from '../src/offline';
import { setupMonthlyRecap } from '../src/monthlyRecap';
import { setupChromecast } from '../src/cast/setup';
import { promptAndroidUpdate } from '../src/androidUpdate';
import '../src/widgets';
import { forberedHjem } from '../src/hjemStart';
import { useLibraryVersion } from '../src/libraryVersion';
import { useAuth } from '../src/hooks';
import { MenuHost, noteTouch } from '../src/components/Menu';
import { ToastHost } from '../src/components/ToastHost';
import { MusicSetup } from '../src/components/MusicSetup';
import { OktUte } from '../src/components/OktUte';
import { bakSkjoldOs, nyBruker, startSkjoldOs } from '../src/skjoldOs';
import { NyheterHost, startNyheter } from '../src/components/Nyheter';
import { ErrorView, Loading } from '../src/components/ui';
import { colors, lyseFarger } from '../src/theme';
import { Systemtema } from '../src/tema';
import { NATIVE_TABS } from '../src/nav';
// Hopp over reklame i podkaster: følger spilleren hele tiden (også med spilleren lukket).
import '../src/adskip';
import { logg, startFeilsok } from '../src/feilsok';
import { oppstart, siderSomMelder } from '../src/oppstart';

startFeilsok();

// På web legger dialogene seg over siden (gjennomsiktig); på telefon er de vanlige ark.
const DIALOG = Platform.OS !== 'android'
  ? ({ presentation: 'transparentModal', animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } } as const)
  : ({ presentation: 'modal', animation: 'slide_from_bottom' } as const);

const NAV_THEME = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, primary: colors.accent } };

// Web: ingen synlige rullefelt (siden ruller fortsatt med mus, styreflate og tastatur), som i appene.
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('klang-scroll')) {
  const st = document.createElement('style');
  st.id = 'klang-scroll';
  st.textContent = '*{scrollbar-width:none;-ms-overflow-style:none}*::-webkit-scrollbar{display:none;width:0;height:0}';
  document.head.appendChild(st);
}

if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(() => undefined);
  SplashScreen.setOptions({ fade: false, duration: 0 });

}
const initialLogin = api.load().then(() => true, () => false);
// «Hva er nytt»: les hva som er sett før innloggingen kan lagres (ny installasjon = alt er sett).
startNyheter();
// Må kjøre før spilleren og sidene leser det som er lagret i nettleseren.
if (Platform.OS === 'web') api.subscribe(() => {
  if (!api.ready || api.demo || !api.user || !bakSkjoldOs(api.token)) return;
  startSkjoldOs();
  nyBruker(api.user.id);
});

const LYST_TEMA = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: lyseFarger.bg, card: lyseFarger.bg, primary: lyseFarger.accent } };

export default function RootLayout() {
  return <Systemtema><Rot /></Systemtema>;
}

function Rot() {
  const colors = useFarger();
  useEffect(() => {
    if (Platform.OS !== 'web') {
      void SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
    } else if (typeof document !== 'undefined') {
      document.documentElement.style.colorScheme = colors.lys ? 'light' : 'dark';
      document.body.style.backgroundColor = colors.bg;
    }
  }, [colors]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppContent />
      <MusicLaunch />
    </View>
  );
}

function AppContent() {
  const colors = useFarger();
  const [fontsLoaded, fontError] = useFonts({ Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold, Sora_800ExtraBold, IBMPlexMono_400Regular });
  useAuth();
  const [loginFailed, setLoginFailed] = useState(false);
  useEffect(() => { void initialLogin.then(ok => setLoginFailed(!ok)); }, []);
  const retryLogin = () => {
    setLoginFailed(false);
    void api.load().catch(() => setLoginFailed(true));
  };
  const [setupActive, setSetupActive] = useState(false);
  const segments = useSegments();
  const lokal = lokalEnhetsside(segments, LAN_SOK);
  useEffect(() => {
    if (api.demo || api.lokal || !api.ready || !api.loggedIn) return;
    // Nedlastingene kan vente til startbildet er borte, så de ikke bremser første side.
    let stopp: (() => void) | undefined;
    const avbestill = oppstart.etter(() => { stopp = startSmartSync(); });
    return () => { avbestill(); stopp?.(); };
  }, [api.ready, api.loggedIn, api.user?.id]);
  useEffect(() => {
    if (api.ready && !api.demo && !api.lokal) return planleggBakgrunn();
  }, [api.ready, api.loggedIn, api.user?.id]);
  const onLogin = segments[0] === 'login';

  useEffect(() => {
    if (!api.demo && api.ready && api.loggedIn) {
      loadOffline();
      if (!api.lokal) setupMonthlyRecap();
      try { setupChromecast(); } catch { /* Chromecast ikke tilgjengelig */ }
      setTimeout(() => void promptAndroidUpdate(), 4000);
      // Apple Watch: send nye sanger i spillelistene som ligger på klokka.
      if (!api.lokal) setTimeout(() => void syncWatch().catch(() => undefined), 8000);
    }
  }, [api.ready, api.loggedIn]);

  useEffect(() => {
    if (!api.ready) return;
    // skjold-login fullfører «Logg inn med Skjold» selv og går videre etterpå. finn går tilbake til innloggingen.
    if (!api.loggedIn && !lokal && !onLogin && segments[0] !== 'skjold-login' && segments[0] !== 'finn') router.replace('/login');
    if (api.loggedIn && onLogin) router.replace('/');
  }, [api.ready, api.loggedIn, lokal, onLogin, segments[0]]);

  const lastet = (fontsLoaded || !!fontError) && api.ready;
  const versjon = useLibraryVersion();
  useEffect(() => {
    if (Platform.OS === 'ios' && !lastet && api.ready && api.loggedIn && !api.demo &&
        !oppstart.ferdig() && siderSomMelder(segments) && !onLogin) {
      forberedHjem(versjon);
    }
  }, [lastet, versjon, api.ready, api.loggedIn, api.user?.id, onLogin, segments]);
  const visFeil = loginFailed && !api.ready;
  const selvmeldt = siderSomMelder(segments);
  useEffect(() => { if (visFeil || (lastet && !selvmeldt)) oppstart.meldKlar(); }, [visFeil, lastet, selvmeldt]);
  useEffect(() => { oppstart.etter(() => logg('oppstart', `framme etter ${oppstart.brukt()} ms`)); }, []);

  if (visFeil) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
        <ErrorView message="Kunne ikke lese den lagrede innloggingen." onRetry={retryLogin} />
      </View>
    );
  }
  if (!lastet) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <Loading />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <NesteOmslag />
      <ThemeProvider value={colors.lys ? LYST_TEMA : NAV_THEME}>
      <StatusBar style={colors.lys ? 'dark' : 'light'} />
      {/* Hvor du sist trykket: menyene (•••, hold inne) åpnes der i stedet for midt på skjermen. */}
      <View style={{ flex: 1 }} onTouchStart={(e) => noteTouch(e.nativeEvent.pageX, e.nativeEvent.pageY)}>
      {api.demo && <View style={{paddingTop:46}}><Button title="Avslutt demo" onPress={()=>void innlogging.loggUt()} /></View>}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'fade' }}>
        <Stack.Screen name="(main)" />
        <Stack.Screen name="login" />
        {/* Web: klikk utenfor spilleren (topplinja) går gjennom til siden under. */}
        <Stack.Screen name="player" dangerouslySingular options={{ presentation: 'transparentModal', animation: NATIVE_TABS || Platform.OS === 'android' ? 'none' : 'slide_from_bottom', contentStyle: { backgroundColor: 'transparent', pointerEvents: 'box-none' } }} />
        <Stack.Screen name="add-to-playlist" options={DIALOG} />
        <Stack.Screen name="pick-playlist" options={DIALOG} />
        <Stack.Screen name="recognize" options={{ presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
        {/* Cast toner ut både bakteppet og kortet før ruten fjernes. */}
        <Stack.Screen name="cast" options={{ presentation: 'transparentModal', animation: 'none', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="skjold-login" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="finn" options={{ presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="qr-login" options={{ presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="video" options={{ presentation: 'fullScreenModal', animation: 'fade', contentStyle: { backgroundColor: '#000' } }} />
        <Stack.Screen name="recap" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="reader" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
      </Stack>
      </View>
      {Platform.OS === 'web' && <Enhetskobling innlogget={api.loggedIn} />}
      <MenuHost />
      <ToastHost />
      {Platform.OS === 'web' && <OktUte />}
      {/* «Nytt i Skjold Musikk» etter en oppdatering. Aldri under innlogging eller oppsett. */}
      {api.ready && api.loggedIn && !api.demo && api.user?.skjold_session && segments[0] === '(main)' &&
        <MusicSetup key={api.user.id} onActive={setSetupActive} />}
      <NyheterHost av={setupActive || !!api.demo || !api.loggedIn || onLogin || ['skjold-login', 'finn', 'qr-login'].includes(segments[0] ?? '')} />
      {Platform.OS !== 'web' && api.kanGodkjenne && <Innloggingsvarsel key={api.godkjennOkt} />}
      {Platform.OS !== 'web' && api.loggedIn && !api.demo && !api.lokal && <OsGodkjenning key={`${api.user?.id}-${api.serverUrl}`} />}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
