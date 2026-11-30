import { type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { useApiVersion, useIsWide } from '../hooks';
import { offlineSupported } from '../offline';
import { colors, fonts } from '../theme';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { MeAvatar } from './SkjoldRing';
import { StorageMeter } from './StorageMeter';
import { UploadPanel } from './UploadPanel';
import { BottomInset, SidebarLayout } from './layout';
import { T } from './ui';

// Skallet: fanelinje nederst på telefon, sidestolpe på iPad, nettbrett og web.

type Nav = { href: string; label: string; icon: IconName; match: (p: string) => boolean };

const NAV: Nav[] = [
  { href: '/', label: 'Min Drive', icon: 'drive', match: (p) => p === '/' },
  { href: '/aktivitet', label: 'Aktivitet', icon: 'bell', match: (p) => p.startsWith('/aktivitet') },
  { href: '/delt', label: 'Delt med meg', icon: 'users', match: (p) => p.startsWith('/delt') },
  { href: '/nylige', label: 'Nylige', icon: 'clock', match: (p) => p.startsWith('/nylige') },
  { href: '/stjernemerket', label: 'Stjernemerket', icon: 'star', match: (p) => p.startsWith('/stjernemerket') },
  ...(offlineSupported ? [{ href: '/offline', label: 'Offline', icon: 'offline' as IconName, match: (p: string) => p.startsWith('/offline') }] : []),
  { href: '/papirkurv', label: 'Papirkurv', icon: 'trash', match: (p) => p.startsWith('/papirkurv') },
];

const TABS: Nav[] = [
  NAV[0],
  { href: '/sok', label: 'Søk', icon: 'search', match: (p) => p.startsWith('/sok') },
  { href: '/nylige', label: 'Nylige', icon: 'clock', match: (p) => p.startsWith('/nylige') },
  { href: '/delt', label: 'Delt', icon: 'users', match: (p) => p.startsWith('/delt') },
  { href: '/meg', label: 'Meg', icon: 'person', match: (p) => ['/meg', '/innstillinger', '/aktivitet', '/stjernemerket', '/papirkurv', '/offline'].some((x) => p.startsWith(x)) },
];

const TAB_H = 62;

export function Shell({ children }: { children: ReactNode }) {
  return useIsWide() ? <WideShell>{children}</WideShell> : <PhoneShell>{children}</PhoneShell>;
}

function PhoneShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const bottom = Math.max(insets.bottom, 10);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BottomInset.Provider value={TAB_H + bottom}>
        {children}
        <UploadPanel />
      </BottomInset.Provider>
      <View style={[s.tabbar, { paddingBottom: bottom, height: TAB_H + bottom }]} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t.match(path);
          return (
            <Pressable key={t.href} onPress={() => router.navigate(t.href as never)} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
              <View style={[s.tabPill, on && s.tabPillOn]}>
                {t.href === '/meg' ? <MeAvatar size={26} background={on ? '#2a2618' : colors.card} /> : <Icon name={t.icon} size={22} color={on ? colors.accent : colors.dim} strokeWidth={on ? 2.1 : 1.8} />}
              </View>
              <T size={10.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.text : colors.dim}>{t.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function SideItem({ n, path }: { n: Nav; path: string }) {
  const on = n.match(path);
  return (
    <Pressable onPress={() => router.navigate(n.href as never)} accessibilityRole="link" accessibilityState={{ selected: on }} style={(st) => [s.side, on && s.sideOn, !on && (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }]}>
      <Icon name={n.icon} size={20} color={on ? colors.accent : colors.dim} />
      <T size={14.5} weight={on ? 'semibold' : 'medium'}>{n.label}</T>
    </Pressable>
  );
}

function WideShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  useApiVersion();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bgDeep, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={s.sidebar}>
        <Pressable onPress={() => router.navigate('/' as never)} style={s.brand} accessibilityRole="link" accessibilityLabel="Skjold Drive, til Min Drive">
          <Wordmark size={20} />
        </Pressable>
        <Pressable onPress={() => router.navigate('/sok' as never)} style={(p) => [s.search, (p as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]} accessibilityRole="search" accessibilityLabel="Søk i Drive">
          <Icon name="search" size={18} color={colors.dim} />
          <T size={14} color={colors.dim}>Søk i Drive</T>
        </Pressable>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }}>
          {NAV.map((n) => <SideItem key={n.href} n={n} path={path} />)}
          <T style={s.group}>LAGRING</T>
          <View style={{ paddingHorizontal: 12 }}><StorageMeter /></View>
        </ScrollView>
        {api.user ? (
          <Pressable onPress={() => router.navigate('/innstillinger' as never)} style={(p) => [s.me, (p as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]} accessibilityRole="link" accessibilityLabel="Innstillinger og konto">
            <MeAvatar size={38} background={colors.card} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13} weight="medium" numberOfLines={1}>{api.user.name || api.user.username}</T>
              <T size={11} color={colors.dim} numberOfLines={1} mono>{api.serverUrl.replace(/^https?:\/\//, '')}</T>
            </View>
            <Icon name="settings" size={18} color={colors.dim} />
          </Pressable>
        ) : null}
      </View>
      <View style={[s.main, { marginBottom: Math.max(insets.bottom, 8) }]}>
        <SidebarLayout.Provider value>
          <BottomInset.Provider value={0}>
            {children}
            <UploadPanel />
          </BottomInset.Provider>
        </SidebarLayout.Provider>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingTop: 6, backgroundColor: 'rgba(20,20,21,0.97)', borderTopWidth: 1, borderTopColor: colors.line },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  tabPill: { width: 54, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tabPillOn: { backgroundColor: colors.accentSoft },
  sidebar: { width: Platform.OS === 'web' ? 280 : 270, paddingHorizontal: 12, paddingBottom: 12 },
  brand: { height: 76, justifyContent: 'center', paddingHorizontal: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, paddingHorizontal: 14, borderRadius: 21, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, marginBottom: 14 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 42, paddingHorizontal: 12, borderRadius: 10, marginBottom: 2 },
  sideOn: { backgroundColor: colors.card3 },
  group: { fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.5, color: colors.faint, marginTop: 22, marginBottom: 8, paddingHorizontal: 12 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  main: { flex: 1, backgroundColor: colors.bg, borderRadius: 14, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginRight: 8 },
});
