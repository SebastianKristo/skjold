import { useFarger } from '../../src/tema';
import { useEffect } from 'react';
import { api } from '../../src/api';
import { useAuth } from '../../src/hooks';
import { lokalEnhetsside } from '../../src/skjold/lokal';
import { LAN_SOK } from '../../modules/klang-lan';
import { Slot, Stack, useSegments } from 'expo-router';
import { MainWidth, Shell } from '../../src/components/Shell';
import { IS_MAC } from '../../modules/klang-airplay';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import { setCurrentTab } from '../../src/nav';
import { usePlayerValue } from '../../src/player';
import { AccessoryPlayer } from '../../src/components/AccessoryPlayer';
import { PadMiniPlayer } from '../../src/components/PadMiniPlayer';
import { Platform, View, useWindowDimensions } from 'react-native';

/**
 * iPhone og iPad: Apples egen fanelinje (UITabBarController) med Liquid Glass, satt opp slik Apple
 * beskriver for SwiftUI i iOS 26:
 *  - TabView med Tab(role: .search)        → Søk som egen glassknapp til høyre
 *  (Ikke .tabBarMinimizeBehavior: i krympet modus tegnes minispilleren som et stillbilde som ikke
 *   oppdateres og ikke tar imot trykk.)
 *  - .tabViewBottomAccessory { … }          → minispilleren over fanelinjen
 *  - iPad bruker bare fanelinjen, også i liggende visning.
 */
export default function MainLayoutIOS() {
  useAuth();
  const sti = useSegments();
  // Ikke start bibliotek, spiller eller serveravhengige faner i lokal modus.
  if (!api.loggedIn) return lokalEnhetsside(sti, LAN_SOK) ? <Slot /> : null;
  return <MusikkLayout />;
}

function MusikkLayout() {
  const colors = useFarger();
  // Mac: samme oppsett som på web (som Spotify: sidemeny med biblioteket, spillelinje nederst).
  if (IS_MAC) return <Shell><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} /></Shell>;
  return <NativeTabsLayout />;
}

function NativeTabsLayout() {
  const colors = useFarger();
  const segments = useSegments() as string[];
  useEffect(() => setCurrentTab(segments[1]), [segments]);
  const harSpor = usePlayerValue((s) => s.queue.length > 0);
  const enhet = segments.includes('skjold-enhet');
  const hasTrack = harSpor && !enhet;

  // iPad: egen kapsel midt nederst (Apple Music); iPhone: systemets minispiller over fanelinjen.
  const pad = Platform.OS === 'ios' && Platform.isPad;
  const { width } = useWindowDimensions();
  return (
    <MainWidth.Provider value={width}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <NativeTabs hidden={enhet} sidebarAdaptable={false} tintColor={colors.accent}>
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
        {hasTrack && pad ? <View pointerEvents="box-none" style={{ position: 'absolute', right: 0, bottom: 0, top: 0, left: 0 }}>
          <PadMiniPlayer />
        </View> : null}
      </View>
    </MainWidth.Provider>
  );
}
