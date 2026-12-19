import { createContext } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useSegments } from 'expo-router';
import { api } from '../api';
import { useQuery } from '../hooks';
import { useLibraryVersion } from '../libraryVersion';
import { goTab } from '../nav';
import { colors } from '../theme';
import { AppMark } from './AppMark';
import { Icon } from './Icon';
import { Pressable } from './Trykk';
import { Cover, IconButton, T } from './ui';

export const PadSidebarVisible = createContext(false);
export const OpenPadSidebar = createContext<(() => void) | null>(null);

const tabs = [
  ['home', 'Hjem', 'home'],
  ['library', 'Bibliotek', 'library'],
  ['podcasts', 'Media', 'mic'],
  ['skjold', 'Skjold', 'speaker'],
  ['search', 'Søk', 'search'],
] as const;

export function PadSidebar({ close }: { close: () => void }) {
  const insets = useSafeAreaInsets();
  const version = useLibraryVersion();
  const lists = useQuery(() => api.playlists(), [version]);
  const segments = useSegments() as string[];
  const library = (path: string) => router.navigate(('/(library)/' + path) as never);
  return (
    <View style={[s.panel, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
      <View style={s.row}>
        <AppMark size={28} />
        <T size={20} weight="bold" style={{ flex: 1 }}>Musikk</T>
        <IconButton icon="sidebar" label="Skjul sidemeny" onPress={close} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 4, paddingVertical: 16 }}>
        {tabs.map(([tab, title, icon]) => {
          const selected = segments[1] === '(' + tab + ')';
          return (
            <Pressable key={tab} accessibilityRole="tab" accessibilityState={{ selected }}
              style={[s.row, selected && s.selected]}
              onPress={() => tab === 'skjold' ? router.navigate('/skjold') : goTab(tab)}>
              <Icon name={icon} color={colors.accent} size={21} />
              <T size={16} weight={selected ? 'bold' : 'medium'} color={selected ? colors.accent : colors.text}>{title}</T>
            </Pressable>
          );
        })}
        <T size={13} color={colors.textDim} style={{ marginLeft: 12, marginTop: 22, marginBottom: 6 }}>Spillelister</T>
        <Pressable style={s.row} onPress={() => library('favorites')} accessibilityRole="button">
          <View style={s.star}><Icon name="star" size={16} /></View><T>Favoritter</T>
        </Pressable>
        {lists.data?.playlists.map(p => (
          <Pressable key={p.id} style={s.row} onPress={() => library('playlist/' + encodeURIComponent(p.id))} accessibilityRole="button">
            <Cover coverId={p.coverId} seed={p.id} size={32} rounded={8} />
            <T numberOfLines={1} style={{ flex: 1 }}>{p.name}</T>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable style={s.row} onPress={() => router.navigate('/(home)/settings' as never)} accessibilityRole="button">
        <Icon name="settings" color={colors.accent} size={21} /><T size={16}>Innstillinger</T>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  panel: { flex: 1, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 48, gap: 12, borderRadius: 16 },
  selected: { backgroundColor: 'rgba(255,255,255,0.11)' },
  star: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#8255d7', alignItems: 'center', justifyContent: 'center' },
});
