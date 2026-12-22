import { androidFaneSti } from './brettLayout';
import { Platform } from 'react-native';
import { IS_MAC } from '../modules/klang-airplay';
import { router } from 'expo-router';

/**
 * På iPhone og iPad brukes Apples egne faner (UITabBarController, Liquid Glass) der hver fane har sin
 * egen navigasjonsstabel, som en TabView med NavigationStack i SwiftUI. Album, artister og spillelister
 * finnes i alle fanene, så vi åpner dem i fanen du står i.
 */
// iPhone og iPad: Apples faner. Mac (iPad-appen på Apple Silicon): samme oppsett som web, som Spotify på
// Mac: søkefelt øverst, biblioteket (spillelister, album, artister) i sidemenyen og spillelinje nederst.
export const NATIVE_TABS = Platform.OS === 'ios' && !IS_MAC;

export type TabName = 'home' | 'new' | 'library' | 'podcasts' | 'search';
const TAB_ROOT: Record<TabName, string> = { home: '/', new: '/new', library: '/library', podcasts: '/podcasts', search: '/search' };

let group: TabName = 'home';
export function setCurrentTab(g: string | undefined) {
  const name = g?.replace(/[()]/g, '') as TabName | undefined;
  if (name && name in TAB_ROOT) group = name;
}

const faneSti = (path: string) => NATIVE_TABS || Platform.OS === 'android' ? `/(${group})${path}` : path;

// Én felles rute for minispilleren, køen og sangteksten. Et nytt trykk skal gjenbruke spilleren.
export function åpneSpiller(side?: 'lyrics' | 'queue') {
  router.navigate(side ? `/player?side=${side}` : '/player');
}

// Lukk spilleren og åpne målet i samme handling, uten å vise forrige side imellom.
export function fraSpiller(path: string) {
  const sti = faneSti(path);
  router.dismissTo((Platform.OS === 'web' ? sti : sti + (sti.includes('?') ? '&' : '?') + 'fraSpiller=1') as never);
}

/** Åpne en side i fanen du står i. */
export function go(path: string) {
  router.push(faneSti(path) as never);
}

/** Bytt fane. */
export function goTab(tab: TabName) {
  const root = TAB_ROOT[tab];
  if (Platform.OS === 'android') return router.navigate(androidFaneSti(root) as never);
  router.navigate((NATIVE_TABS ? `/(${tab})${root === '/' ? '' : root}` : root) as never);
}
