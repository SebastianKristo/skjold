import { lagStil, useFarger } from '../../../../src/tema';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { api } from '../../../../src/api';
import { useQuery } from '../../../../src/hooks';
import { go } from '../../../../src/nav';
import { Screen } from '../../../../src/components/Screen';
import { Icon, type IconName } from '../../../../src/components/Icon';
import { T } from '../../../../src/components/ui';

// Bibliotek → Bla gjennom: hele biblioteket etter kategori, med antall (som i Plexamp / Musikk-appen).

const n = (x: number | null | undefined, one: string, many: string) => (x == null ? '' : `${x.toLocaleString('nb-NO')} ${x === 1 ? one : many}`);

export default function Browse() {
  const s = useStil();
  const colors = useFarger();
  const q = useQuery(() => api.browse(), []);
  const c = q.data;
  const rows: { title: string; sub: string; icon: IconName; to: string }[] = [
    { title: 'Artister', sub: n(c?.artists, 'artist', 'artister'), icon: 'person', to: '/browse/artists' },
    { title: 'Album', sub: n(c?.albums, 'album', 'album'), icon: 'disc', to: '/browse/albums' },
    { title: 'Sjangre', sub: n(c?.genres, 'sjanger', 'sjangre'), icon: 'grid', to: '/browse/genres' },
    { title: 'Spillelister', sub: n(c?.playlists, 'spilleliste', 'spillelister'), icon: 'list', to: '/library' },
    { title: 'Favoritter', sub: 'Sanger du har stjernemerket', icon: 'star', to: '/favorites' },
    { title: 'Historikk', sub: 'Det du har spilt', icon: 'history', to: '/history' },
  ];
  return (
    <Screen title="Bla gjennom" back onRefresh={q.reload}>
      <View style={{ paddingVertical: 4 }}>
        {rows.map((r) => (
          <Pressable key={r.title} onPress={() => go(r.to)} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={r.title}>
            <View style={s.icon}><Icon name={r.icon} size={20} /></View>
            <View style={{ flex: 1 }}>
              <T weight="bold" size={18}>{r.title}</T>
              {r.sub ? <T size={14} color={colors.textDim} style={{ marginTop: 2 }}>{r.sub}</T> : null}
            </View>
            <Icon name="chevronRight" size={20} color={colors.textDim} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 14 },
  icon: { width: 40, height: 40, borderRadius: 10, backgroundColor: `rgba(${colors.blekk},0.08)`, alignItems: 'center', justifyContent: 'center' },
}));
