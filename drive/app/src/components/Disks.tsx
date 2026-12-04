import { View } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { api } from '../api';
import type { Disk } from '../core/types';
import { formatBytes } from '../core/format';
import { useQuery } from '../hooks';
import { colors, radius } from '../theme';
import { Icon } from './Icon';
import { Kicker, T } from './ui';

// Eksterne disker (Skjold Drive Lager) øverst i Min Drive: hver disk er en egen rotmappe, med statusprikk.
// En disk kobles til i web-appen (Lagring → «Koble til en disk»), der koden og oppskriften for TrueNAS står.

export function openDisk(d: Pick<Disk, 'id' | 'name'>, path = '/') {
  router.push({ pathname: '/disk', params: { id: d.id, name: d.name, ...(path === '/' ? {} : { path }) } });
}

export function DiskRows() {
  const q = useQuery(() => api.client.disks(), []);
  const disks = q.data ?? [];
  if (!disks.length) return null;
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8, gap: 8 }}>
      <Kicker>DISKER</Kicker>
      {disks.map((d) => (
        <Pressable key={d.id} onPress={() => openDisk(d)} accessibilityRole="button" accessibilityLabel={`${d.name}, ${d.online ? 'tilkoblet' : 'ikke tilkoblet'}`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: pressed ? colors.card2 : colors.card })}>
          <Icon name="disk" size={24} color={colors.gold} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="semibold" numberOfLines={1}>{d.name}</T>
            <T size={12} color={colors.dim} numberOfLines={1}>
              {d.online ? 'Tilkoblet' : 'Ikke tilkoblet'}
              {d.total_bytes ? ` · ${formatBytes(d.free_bytes ?? 0)} ledig` : ''}
              {d.read_only ? ' · bare lesing' : ''}
            </T>
          </View>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: d.online ? colors.ok : colors.faint }} />
        </Pressable>
      ))}
    </View>
  );
}
