import { useState, type ReactElement } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { showActions } from '../actions';
import { formatBytes, formatDate } from '../core/format';
import type { Entry } from '../core/types';
import { useOffline } from '../offline';
import { isPinned } from '../core/offline';
import { colors, radius } from '../theme';
import { FileIcon } from './FileIcon';
import { Icon } from './Icon';
import { useBottomInset } from './layout';
import { T } from './ui';

export interface FileListProps {
  entries: Entry[];
  layout: 'list' | 'grid';
  onOpen: (e: Entry) => void;
  selectedId?: string | null;
  header?: ReactElement | null;
  empty?: ReactElement | null;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Vis mappen filen ligger i (søk, nylige, stjernemerket). */
  showPath?: boolean;
  /** Papirkurven: egne knapper i stedet for menyen. */
  onMore?: (e: Entry) => void;
  inline?: boolean;
}

function subtitle(e: Entry, showPath?: boolean) {
  const parts: string[] = [];
  if (e.owner?.name) parts.push(e.owner.name);
  if (showPath && !e.owner) {
    const dir = e.path.slice(0, e.path.lastIndexOf('/')) || '/';
    parts.push(dir === '/' ? 'Min Drive' : dir.slice(1));
  }
  if (e.trashed_at) parts.push(`slettet ${formatDate(e.trashed_at)}`);
  else if (e.mtime) parts.push(formatDate(e.mtime));
  if (e.type === 'file' || e.size) parts.push(formatBytes(e.size));
  return parts.join(' · ');
}

function Badges({ e, offline }: { e: Entry; offline: boolean }) {
  if (!e.starred && !e.shared && !offline) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
      {e.starred ? <Icon name="starFilled" size={13} color={colors.accent} /> : null}
      {e.shared ? <Icon name="link" size={13} color={colors.dim} /> : null}
      {offline ? <Icon name="offlineOn" size={14} color={colors.ok} /> : null}
    </View>
  );
}

export function FileList({ entries, layout, onOpen, selectedId, header, empty, refreshing, onRefresh, showPath, onMore, inline }: FileListProps) {
  const bottom = useBottomInset();
  const off = useOffline();
  const [width, setWidth] = useState(0);
  const cols = layout === 'grid' ? Math.max(2, Math.floor((width - 16) / 172)) : 1;
  const cell = layout === 'grid' && width ? (width - 16 * 2 - (cols - 1) * 12) / cols : 0;
  const more = (e: Entry) => (onMore ? onMore(e) : void showActions(e, { inline }));

  return (
    <View style={{ flex: 1 }} onLayout={(ev) => setWidth(ev.nativeEvent.layout.width)}>
      {width ? (
        <FlatList
          key={`${layout}-${cols}`}
          data={entries}
          keyExtractor={(e) => e.id}
          numColumns={cols}
          ListHeaderComponent={header ?? undefined}
          ListEmptyComponent={empty ?? undefined}
          contentContainerStyle={{ paddingBottom: bottom + 96, paddingHorizontal: layout === 'grid' ? 16 : 0 }}
          columnWrapperStyle={cols > 1 ? { gap: 12 } : undefined}
          refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} /> : undefined}
          initialNumToRender={24}
          windowSize={9}
          renderItem={({ item: e }) => {
            const on = selectedId === e.id;
            const offline = isPinned(off, e.path) && !e.owner;
            if (layout === 'grid') {
              return (
                <Pressable onPress={() => onOpen(e)} onLongPress={() => more(e)} delayLongPress={350} style={(p) => [s.card, { width: cell }, on && s.cardOn, (p as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }, p.pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={e.name}>
                  <View style={[s.cardThumb, { height: cell * 0.72 }]}>
                    <FileIcon entry={e} size={Math.min(64, cell * 0.4)} fill={e.has_thumb} rounded={0} />
                  </View>
                  <View style={s.cardFoot}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T size={13.5} weight="medium" numberOfLines={1}>{e.name}</T>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                        <Badges e={e} offline={offline} />
                        <T size={11} color={colors.dim} numberOfLines={1} style={{ flex: 1 }}>{e.mtime ? formatDate(e.mtime) : ''}</T>
                      </View>
                    </View>
                    <Pressable onPress={() => more(e)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Mer for ${e.name}`}><Icon name="more" size={20} color={colors.dim} /></Pressable>
                  </View>
                </Pressable>
              );
            }
            return (
              <Pressable onPress={() => onOpen(e)} onLongPress={() => more(e)} delayLongPress={350} style={(p) => [s.row, on && { backgroundColor: colors.card3 }, (p as { hovered?: boolean }).hovered && !on && { backgroundColor: colors.card2 }, p.pressed && { backgroundColor: colors.card3 }]} accessibilityRole="button" accessibilityLabel={e.name}>
                <FileIcon entry={e} size={40} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={15} weight="medium" numberOfLines={1}>{e.name}</T>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                    <Badges e={e} offline={offline} />
                    <T size={12.5} color={colors.dim} numberOfLines={1} style={{ flex: 1 }}>{subtitle(e, showPath)}</T>
                  </View>
                </View>
                <Pressable onPress={() => more(e)} hitSlop={10} style={s.more} accessibilityRole="button" accessibilityLabel={`Mer for ${e.name}`}><Icon name="more" size={20} color={colors.dim} /></Pressable>
              </Pressable>
            );
          }}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 16, paddingRight: 6, minHeight: 64 },
  more: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  card: { marginBottom: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, overflow: 'hidden' },
  cardOn: { borderColor: colors.accentDeep },
  cardThumb: { backgroundColor: colors.card2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10 },
});
