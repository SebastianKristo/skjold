import { type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { useApiVersion, useIsWide } from '../hooks';
import { colors, fonts } from '../theme';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { SearchOverlay } from './SearchPanel';
import { MeAvatar } from './SkjoldRing';
import { TopBar } from './TopBar';
import { BottomInset, SidebarLayout } from './layout';
import { T } from './ui';

// Skallet rundt hovedsidene: fanelinje nederst på mobil, sidemeny på iPad, nettbrett og web.

type Nav = { href: string; label: string; icon: IconName; match: (p: string) => boolean };

export const TABS: Nav[] = [
  { href: '/', label: 'Bilder', icon: 'photos', match: (p) => p === '/' || p.startsWith('/minne') },
  { href: '/utforsk', label: 'Utforsk', icon: 'compass', match: (p) => ['/utforsk', '/sted', '/ting', '/sok'].some((x) => p.startsWith(x)) },
  { href: '/kart', label: 'Kart', icon: 'map', match: (p) => p.startsWith('/kart') },
  { href: '/album', label: 'Album', icon: 'album', match: (p) => p.startsWith('/album') },
  { href: '/bibliotek', label: 'Bibliotek', icon: 'library', match: (p) => ['/bibliotek', '/favoritter', '/arkiv', '/papirkurv', '/delt', '/videoer', '/personer', '/backup', '/innstillinger', '/admin'].some((x) => p.startsWith(x)) },
];

const LIBRARY: Nav[] = [
  { href: '/favoritter', label: 'Favoritter', icon: 'heart', match: (p) => p.startsWith('/favoritter') },
  { href: '/personer', label: 'Personer', icon: 'people', match: (p) => p.startsWith('/personer') },
  { href: '/videoer', label: 'Videoer', icon: 'video', match: (p) => p.startsWith('/videoer') },
  { href: '/delt', label: 'Delte lenker', icon: 'link', match: (p) => p.startsWith('/delt') },
  { href: '/arkiv', label: 'Arkiv', icon: 'archive', match: (p) => p.startsWith('/arkiv') },
  { href: '/papirkurv', label: 'Papirkurv', icon: 'trash', match: (p) => p.startsWith('/papirkurv') },
];

const TAB_H = 64;

export function Shell({ children }: { children: ReactNode }) {
  const wide = useIsWide();
  if (wide) return <WideShell>{children}</WideShell>;
  return <PhoneShell>{children}</PhoneShell>;
}

function PhoneShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const bottom = Math.max(insets.bottom, 10);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BottomInset.Provider value={TAB_H + bottom + 8}>{children}</BottomInset.Provider>
      <View style={[s.tabbar, { paddingBottom: bottom, height: TAB_H + bottom }]} accessibilityRole="tablist">
        {TABS.map((t) => {
          const on = t.match(path);
          return (
            <Pressable key={t.href} onPress={() => router.navigate(t.href as never)} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
              <View style={[s.tabPill, on && s.tabPillOn]}>
                <Icon name={t.icon} size={22} color={on ? colors.accent : colors.dim} strokeWidth={on ? 2.1 : 1.8} />
              </View>
              <T size={10.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.text : colors.dim}>{t.label}</T>
            </Pressable>
          );
        })}
      </View>
      <SearchOverlay />
    </View>
  );
}

function SideItem({ n, path, indent }: { n: Nav; path: string; indent?: boolean }) {
  const on = n.match(path);
  return (
    <Pressable
      onPress={() => router.navigate(n.href as never)}
      accessibilityRole="link"
      accessibilityState={{ selected: on }}
      style={(st) => [s.side, indent && { height: 38 }, on && s.sideOn, !on && (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }]}
    >
      <Icon name={n.icon} size={indent ? 18 : 20} color={on ? colors.accent : colors.dim} />
      <T size={indent ? 13.5 : 14.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.text : indent ? colors.dim : colors.text}>{n.label}</T>
    </Pressable>
  );
}

function WideShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  useApiVersion();
  const extra: Nav[] = [
    { href: '/backup', label: Platform.OS === 'web' ? 'Last opp' : 'Backup', icon: 'backup', match: (p) => p.startsWith('/backup') },
    ...(api.isAdmin ? [{ href: '/admin', label: 'Administrasjon', icon: 'server' as IconName, match: (p: string) => p.startsWith('/admin') }] : []),
    { href: '/innstillinger', label: 'Innstillinger', icon: 'settings', match: (p) => p.startsWith('/innstillinger') },
  ];
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bgDeep, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={s.sidebar}>
        <Pressable onPress={() => router.navigate('/' as never)} style={s.brand} accessibilityRole="link" accessibilityLabel="Skjold Bilder, til tidslinjen">
          <Wordmark size={21} markScale={1.9} />
        </Pressable>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }}>
          {TABS.map((t) => <SideItem key={t.href} n={t.href === '/bibliotek' ? { ...t, match: (p) => p.startsWith('/bibliotek') } : t} path={path} />)}
          <T style={s.group}>BIBLIOTEK</T>
          {LIBRARY.map((t) => <SideItem key={t.href} n={t} path={path} indent />)}
          <T style={s.group}>MER</T>
          {extra.map((t) => <SideItem key={t.href} n={t} path={path} indent />)}
        </ScrollView>
        {api.user ? (
          <Pressable onPress={() => router.navigate('/innstillinger' as never)} style={s.me} accessibilityRole="link">
            <MeAvatar size={38} background={colors.card} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13} weight="medium" numberOfLines={1}>{api.user.name || api.user.email}</T>
              <T size={11} color={colors.dim} numberOfLines={1} mono>{api.serverUrl.replace(/^https?:\/\//, '')}</T>
            </View>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <TopBar />
        <View style={[s.main, { marginBottom: Math.max(insets.bottom, 8) }]}>
          <SidebarLayout.Provider value>
            <BottomInset.Provider value={0}>{children}</BottomInset.Provider>
          </SidebarLayout.Provider>
        </View>
      </View>
      <SearchOverlay />
    </View>
  );
}

const s = StyleSheet.create({
  tabbar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingTop: 6,
    backgroundColor: 'rgba(20,20,21,0.97)', borderTopWidth: 1, borderTopColor: colors.line,
  },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  tabPill: { width: 54, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tabPillOn: { backgroundColor: colors.accentSoft },
  sidebar: { width: 300, paddingHorizontal: 12, paddingBottom: 12 },
  brand: { height: 88, justifyContent: 'center', paddingHorizontal: 12 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 42, paddingHorizontal: 12, borderRadius: 10, marginBottom: 2 },
  sideOn: { backgroundColor: colors.card3 },
  group: { fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.5, color: colors.faint, marginTop: 20, marginBottom: 6, paddingHorizontal: 12 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  main: { flex: 1, backgroundColor: colors.bg, borderRadius: 14, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginRight: 8 },
});
