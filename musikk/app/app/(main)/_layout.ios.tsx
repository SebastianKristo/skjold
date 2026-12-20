import { useQuery } from '../../src/hooks';
import { useLibraryVersion } from '../../src/libraryVersion';
import { padPanel } from '../../src/brettLayout';
import { requireNativeView } from 'expo';
import { Split } from 'react-native-screens/experimental';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PadSidebarVisible, PadSidebar, OpenPadSidebar } from '../../src/components/PadSidebar';
import { useEffect, useState } from 'react';
import { api } from '../../src/api';
import { useAuth } from '../../src/hooks';
import { lokalEnhetsside } from '../../src/skjold/lokal';
import { LAN_SOK } from '../../modules/klang-lan';
import { router, Slot, Stack, useSegments } from 'expo-router';
import { MainWidth, Shell } from '../../src/components/Shell';
import { IS_MAC } from '../../modules/klang-airplay';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { setCurrentTab } from '../../src/nav';
import { usePlayer, usePlayerValue } from '../../src/player';
import { AccessoryPlayer } from '../../src/components/AccessoryPlayer';
import { PadMiniPlayer } from '../../src/components/PadMiniPlayer';
import { Platform, View, useWindowDimensions, type ViewProps } from 'react-native';
import { colors } from '../../src/theme';

const PadColumn = Platform.OS === 'ios' && Platform.isPad && !IS_MAC ? requireNativeView<ViewProps & {
  lister?: string[][];
  onValg?: (e: { nativeEvent: { sti: string } }) => void;
  onBredde?: (e: { nativeEvent: { bredde: number } }) => void;
}>('KlangPadColumn') : null;

function PadSnarveier({ endre }: { endre: (bredde: number) => void }) {
  const versjon = useLibraryVersion();
  const lister = useQuery(() => api.playlists(), [versjon]);
  return PadColumn ? <PadColumn pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1 }}
    lister={(lister.data?.playlists ?? []).map(l => [l.name, '/(library)/playlist/' + encodeURIComponent(l.id)])}
    onValg={e => router.navigate(e.nativeEvent.sti as never)}
    onBredde={e => endre(e.nativeEvent.bredde)} /> : null;
}

function PadColumnInsets() {
  return PadColumn ? <PadColumn pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, width: 1, height: 1 }} /> : null;
}

/**
 * iPhone og iPad: Apples egen fanelinje (UITabBarController) med Liquid Glass, satt opp slik Apple
 * beskriver for SwiftUI i iOS 26:
 *  - TabView med Tab(role: .search)        → Søk som egen glassknapp til høyre
 *  (Ikke .tabBarMinimizeBehavior: i krympet modus tegnes minispilleren som et stillbilde som ikke
 *   oppdateres og ikke tar imot trykk.)
 *  - .tabViewBottomAccessory { … }          → minispilleren over fanelinjen
 *  - På iPad får sidemenyen en egen kolonne som gjør hovedområdet smalere.
 */
export default function MainLayoutIOS() {
  useAuth();
  const sti = useSegments();
  // Ikke start bibliotek, spiller eller serveravhengige faner i lokal modus.
  if (!api.loggedIn) return lokalEnhetsside(sti, LAN_SOK) ? <Slot /> : null;
  return <MusikkLayout />;
}

function MusikkLayout() {
  // Mac: samme oppsett som på web (som Spotify: sidemeny med biblioteket, spillelinje nederst).
  if (IS_MAC) return <Shell><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} /></Shell>;
  return <NativeTabsLayout />;
}

function NativeTabsLayout() {
  const segments = useSegments() as string[];
  useEffect(() => setCurrentTab(segments[1]), [segments]);
  const harSpor = usePlayerValue((s) => s.queue.length > 0);
  const enhet = segments.includes('skjold-enhet');
  const hasTrack = harSpor && !enhet;

  // iPad: egen kapsel midt nederst (Apple Music); iPhone: systemets minispiller over fanelinjen.
  const pad = Platform.OS === 'ios' && Platform.isPad;
  const { width } = useWindowDimensions();
  const [mounted, mount] = useState(false);
  const [sidebar, setSidebar] = useState(false);
  // På nyere iPadOS håndterer UIKit både menyknappen og hele overgangen.
  const adaptiv = pad && parseInt(String(Platform.Version), 10) >= 18;
  const [innhold, settInnhold] = useState(0);
  const available = padPanel(width, pad && !adaptiv && !enhet);
  const panel = sidebar ? available : 0;
  const content = (
    <PadSidebarVisible.Provider value={panel > 0}>
      <OpenPadSidebar.Provider value={available > 0 && !panel ? () => setSidebar(true) : null}>
        <MainWidth.Provider value={adaptiv && innhold ? Math.min(width, innhold) : width - panel}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <NativeTabs hidden={enhet || panel > 0} sidebarAdaptable={adaptiv} tintColor={colors.accent}>
              <NativeTabs.Trigger name="(home)">
                <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} />
                <NativeTabs.Trigger.Label>Hjem</NativeTabs.Trigger.Label>
              </NativeTabs.Trigger>
              {/* «Nytt» åpnes fra Hjem (brikken øverst), så Skjold får fanen og iPhone holder seg til fem faner. */}
              <NativeTabs.Trigger name="(library)">
                <NativeTabs.Trigger.Icon sf={{ default: 'square.stack', selected: 'square.stack.fill' }} />
                <NativeTabs.Trigger.Label>Bibliotek</NativeTabs.Trigger.Label>
              </NativeTabs.Trigger>
              <NativeTabs.Trigger name="(podcasts)">
                <NativeTabs.Trigger.Icon sf={{ default: 'mic', selected: 'mic.fill' }} />
                <NativeTabs.Trigger.Label>Media</NativeTabs.Trigger.Label>
              </NativeTabs.Trigger>
              {/* Skjold-enhetene (app/(main)/(skjold)/). */}
              <NativeTabs.Trigger name="(skjold)">
                <NativeTabs.Trigger.Icon sf={{ default: 'hifispeaker', selected: 'hifispeaker.fill' }} />
                <NativeTabs.Trigger.Label>Skjold</NativeTabs.Trigger.Label>
              </NativeTabs.Trigger>
              <NativeTabs.Trigger name="(search)" role="search">
                {/* iPad: bare forstørrelsesglasset i fanelinja (som Musikk-appen), ikke ordet «Søk». */}
                <NativeTabs.Trigger.Icon sf="magnifyingglass" />
                <NativeTabs.Trigger.Label hidden={pad}>Søk</NativeTabs.Trigger.Label>
              </NativeTabs.Trigger>
              {hasTrack && !pad ? (
                <NativeTabs.BottomAccessory>
                  <AccessoryPlayer />
                </NativeTabs.BottomAccessory>
              ) : null}
            </NativeTabs>
            {adaptiv && <PadSnarveier endre={settInnhold} />}
            {hasTrack && pad ? <View pointerEvents="box-none" style={{ position: 'absolute', right: 0, bottom: 0, top: 0,
              width: adaptiv && innhold ? Math.min(width, innhold) : '100%' }}><PadMiniPlayer /></View> : null}
          </View>
        </MainWidth.Provider>
      </OpenPadSidebar.Provider>
    </PadSidebarVisible.Provider>
  );
  if (!pad || adaptiv) return content;

  // UIKit beholder samme sekundærkolonne også mens menyen er skjult.
  const sidebarWidth = available || 290;
  // Monter først når verten er i vinduet. Ellers kan UIKit miste første kolonneoppdatering.
  return (
    <View collapsable={false} style={{ flex: 1, backgroundColor: colors.bg }} onLayout={() => mount(true)}>
      {mounted && <Split.Host preferredSplitBehavior="tile" primaryBackgroundStyle="sidebar"
        preferredDisplayMode={panel ? 'oneBesideSecondary' : 'secondaryOnly'}
        topColumnForCollapsing="secondary" displayModeButtonVisibility="never"
        presentsWithGesture={false} colorScheme="dark"
        columnMetrics={{ minimumPrimaryColumnWidth: sidebarWidth, maximumPrimaryColumnWidth: sidebarWidth,
          preferredPrimaryColumnWidthOrFraction: sidebarWidth }}>
        <Split.Column>
          <PadColumnInsets />
          <SafeAreaProvider>
            <PadSidebar close={() => setSidebar(false)} />
          </SafeAreaProvider>
        </Split.Column>
        <Split.Column>
          <PadColumnInsets />
          <SafeAreaProvider>{content}</SafeAreaProvider>
        </Split.Column>
      </Split.Host>}
    </View>
  );
}
