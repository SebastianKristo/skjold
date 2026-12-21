import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { visNavn } from '../core/snarvei';
import { router } from 'expo-router';
import { åpneDelArk } from './DelArk';
import { move, remove, rename, sendTo, shareLink, toggleOffline, toggleStar } from '../actions';
import { api } from '../api';
import { KIND_LABEL, kindOf } from '../core/filetype';
import { formatBytes, formatDate } from '../core/format';
import { parentPath } from '../core/paths';
import type { Entry } from '../core/types';
import { useQuery } from '../hooks';
import { isOffline, offlineSupported, useOffline } from '../offline';
import { selected } from '../store';
import { colors, radius, themed } from '../theme';
import { Icon, type IconName } from './Icon';
import { Preview } from './Preview';
import { IconButton, Kicker, T } from './ui';

/** Høyre kolonne på iPad og web: forhåndsvisning, detaljer og knapper for den valgte filen. */
export function DetailPane({ entry }: { entry: Entry | null }) {
  const s = S();
  useOffline();
  const info = useQuery(() => api.client.info({ id: entry!.id }), [entry?.id, entry?.etag], Boolean(entry));
  if (!entry) {
    return (
      <View style={[s.pane, { alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
        <Icon name="eye" size={28} color={colors.faint} />
        <T size={14} color={colors.dim} style={{ marginTop: 10, textAlign: 'center' }}>Velg en fil for å se den her.</T>
      </View>
    );
  }
  const e = { ...entry, ...(info.data ?? {}) };
  const mine = !e.owner || e.owner.id === api.user?.id;
  const off = mine && isOffline(e.path);
  const act: { icon: IconName; label: string; on: () => void; active?: boolean }[] = [
    ...(mine ? [{ icon: 'link' as IconName, label: 'Del', on: () => åpneDelArk(e) }] : []),
    { icon: Platform.OS === 'web' ? 'download' : 'share', label: Platform.OS === 'web' ? 'Last ned' : 'Send', on: () => void sendTo(e) },
    ...(mine ? [{ icon: (e.starred ? 'starFilled' : 'star') as IconName, label: 'Stjerne', on: () => void toggleStar(e), active: e.starred }] : []),
    ...(mine && offlineSupported ? [{ icon: (off ? 'offlineOn' : 'offline') as IconName, label: 'Offline', on: () => void toggleOffline(e), active: off }] : []),
  ];
  return (
    <View style={s.pane}>
      <View style={s.head}>
        <T weight="semibold" size={16} numberOfLines={2} style={{ flex: 1 }}>{visNavn(e)}</T>
        <IconButton icon="open" label="Åpne i full skjerm" size={19} onPress={() => router.push({ pathname: '/fil', params: { id: e.id } })} />
        <IconButton icon="close" label="Lukk" size={19} onPress={() => selected.set(null)} />
      </View>
      <View style={s.preview}><Preview entry={e} /></View>
      <View style={s.actions}>
        {act.map((a) => (
          <Pressable key={a.label} onPress={a.on} style={(p) => [s.act, (p as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }]} accessibilityRole="button" accessibilityLabel={a.label}>
            <Icon name={a.icon} size={20} color={a.active ? colors.accent : colors.text} />
            <T size={11.5} color={colors.dim}>{a.label}</T>
          </Pressable>
        ))}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Kicker>Detaljer</Kicker>
        {[
          ['Type', KIND_LABEL[kindOf(e)]],
          ['Størrelse', formatBytes(e.size)],
          ['Endret', formatDate(e.mtime)],
          ['Ligger i', e.owner ? `Delt av ${e.owner.name ?? e.owner.username ?? 'en annen'}` : parentPath(e.path) === '/' ? 'Min Drive' : parentPath(e.path)],
          ...(info.data ? [['Versjoner', String(info.data.versions)], ['Delt', info.data.shares.length ? `${info.data.shares.length} ${info.data.shares.length === 1 ? 'deling' : 'delinger'}` : 'Nei']] : []),
          ...(off ? [['Offline', 'Lagret på enheten']] : []),
        ].map(([k, v]) => (
          <View key={k} style={{ flexDirection: 'row', gap: 12 }}>
            <T size={13} color={colors.dim} style={{ width: 88 }}>{k}</T>
            <T size={13} style={{ flex: 1 }} selectable>{v}</T>
          </View>
        ))}
        {mine ? (
          <View style={{ flexDirection: 'row', gap: 4, marginTop: 6 }}>
            <IconButton icon="edit" label="Gi nytt navn" size={19} onPress={() => void rename(e)} />
            <IconButton icon="move" label="Flytt" size={19} onPress={() => void move(e)} />
            <IconButton icon="trash" label="Flytt til papirkurven" size={19} color={colors.danger} onPress={() => void remove(e)} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const S = themed(() => StyleSheet.create({
  pane: { width: Platform.OS === 'android' ? '47%' : 380, maxWidth: 380, borderLeftWidth: 1, borderLeftColor: colors.line, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 16, paddingRight: 6, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  preview: { height: 300, backgroundColor: colors.bgDeep, borderBottomWidth: 1, borderBottomColor: colors.line },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  act: { alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: Platform.OS === 'android' ? 5 : 10, borderRadius: radius.md, minWidth: 64 },
}));
