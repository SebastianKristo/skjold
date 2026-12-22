import { gestureTick } from '../haptikk';
import { useRef, useState, type ReactElement } from 'react';
import { visNavn } from '../core/snarvei';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { folderColor, labelColor } from '../core/color';
import { formatBytes, formatDate } from '../core/format';
import { isPinned } from '../core/offline';
import type { Entry } from '../core/types';
import { useOffline } from '../offline';
import { material, colors, radius, themed, tint } from '../theme';
import { FolderArt } from './Art';
import { showActions } from './EntrySheet';
import { FileIcon } from './FileIcon';
import { Icon } from './Icon';
import { useBottomInset } from './layout';
import { InnToning, T } from './ui';

// Lista og rutenettet. Mapper vises som mappetegninger i mappens farge. Langt trykk starter flervalg.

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
  /** Papirkurven: egne knapper i stedet for arket. */
  onMore?: (e: Entry) => void;
  inline?: boolean;
  /** Flervalg: id-ene som er valgt, og hva som skjer ved trykk/langt trykk. Uten `onSelect` er flervalg av. */
  picked?: Set<string>;
  onSelect?: (e: Entry) => void;
  /** Velg-modus er på (fra «Velg» på iPad), også før noe er valgt. */
  velger?: boolean;
  /** Under lista (iPad: antallet, som i Filer). Vises bare når lista ikke er tom. */
  footer?: ReactElement;
  /** Ekstra plass nederst (handlingslinja ved flervalg). */
  extraBottom?: number;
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
  const labels = e.labels ?? [];
  if (!e.starred && !e.shared && !offline && !labels.length) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
      {labels.length ? (
        <View style={{ flexDirection: 'row', marginRight: 2 }}>
          {labels.map((l, i) => <View key={l} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: labelColor(l), marginLeft: i ? -3 : 0, borderWidth: 1, borderColor: colors.bg }} />)}
        </View>
      ) : null}
      {e.starred ? <Icon name="starFilled" size={13} color={colors.gold} /> : null}
      {e.shared ? <Icon name={e.link_shared ? 'link' : 'users'} size={13} color={colors.dim} /> : null}
      {offline ? <Icon name="offlineOn" size={14} color={colors.ok} /> : null}
    </View>
  );
}

function Check({ on }: { on: boolean }) {
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? colors.accent : colors.lineStrong, backgroundColor: on ? colors.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      {on ? <Icon name="check" size={14} color={colors.onAccent} strokeWidth={3} /> : null}
    </View>
  );
}

export function FileList({ entries, layout, onOpen, selectedId, header, empty, refreshing, onRefresh, showPath, onMore, inline, picked, onSelect, velger, footer, extraBottom = 0 }: FileListProps) {
  const s = S();
  const bottom = useBottomInset();
  const off = useOffline();
  const [width, setWidth] = useState(0);
  const cols = layout === 'grid' ? Math.max(2, Math.floor((width - 16) / 176)) : 1;
  const cell = layout === 'grid' && width ? (width - 16 * 2 - (cols - 1) * 12) / cols : 0;
  const selecting = Boolean(onSelect && (velger || (picked && picked.size)));
  const more = (e: Entry) => (onMore ? onMore(e) : showActions(e, { inline }));
  const press = (e: Entry) => {
    if (selecting && onSelect) { gestureTick(); onSelect(e); }
    else onOpen(e);
  };
  const long = (e: Entry) => (onSelect ? onSelect(e) : more(e));
  // De første radene toner inn når innholdet kommer (ikke når du ruller tilbake til dem senere).
  const kom = useRef(0);
  if (!entries.length) kom.current = 0;
  else if (!kom.current) kom.current = Date.now();
  const tonInn = Date.now() - kom.current < 400;

  return (
    <View style={{ flex: 1 }} onLayout={(ev) => setWidth(ev.nativeEvent.layout.width)}>
      {width ? (
        <FlatList
          key={`${layout}-${cols}`}
          data={entries}
          keyExtractor={(e) => e.id}
          numColumns={cols}
          extraData={picked}
          ListHeaderComponent={header ? (layout === 'grid' ? <View style={{ marginHorizontal: -16 }}>{header}</View> : header) : undefined}
          ListFooterComponent={footer && entries.length ? (layout === 'grid' ? <View style={{ marginHorizontal: -16 }}>{footer}</View> : footer) : undefined}
          ListEmptyComponent={empty ? (layout === 'grid' ? <View style={{ marginHorizontal: -16 }}>{empty}</View> : empty) : undefined}
          contentContainerStyle={{ paddingBottom: bottom + 96 + extraBottom, paddingHorizontal: layout === 'grid' ? 16 : 0 }}
          columnWrapperStyle={cols > 1 ? { gap: 12 } : undefined}
          refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} /> : undefined}
          initialNumToRender={24}
          windowSize={9}
          renderItem={({ item: e, index }) => {
            const on = selectedId === e.id;
            const chosen = Boolean(picked?.has(e.id));
            const offline = isPinned(off, e.path) && !e.owner;
            const folder = e.type === 'folder';
            if (layout === 'grid') {
              const fc = folderColor(e);
              return (
                <InnToning index={index} aktiv={tonInn}>
                <Pressable onPress={() => press(e)} onLongPress={() => long(e)} delayLongPress={350}
                  style={(p) => [s.card, { width: cell }, folder && { backgroundColor: tint(fc, colors.tint * 0.7), borderColor: tint(fc, 0.28) }, (on || chosen) && s.cardOn, (p as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }, p.pressed && { opacity: 0.85 }]}
                  accessibilityRole="button" accessibilityLabel={e.name} accessibilityState={{ selected: chosen }}>
                  <View style={[s.cardThumb, { height: cell * 0.74 }, folder && { backgroundColor: 'transparent' }]}>
                    {folder ? <FolderArt color={fc} size={Math.min(cell * 0.78, 150)} /> : <FileIcon entry={e} size={Math.min(64, cell * 0.4)} fill={e.has_thumb} rounded={0} />}
                    {selecting ? <View style={{ position: 'absolute', top: 8, left: 8 }}><Check on={chosen} /></View> : null}
                  </View>
                  <View style={s.cardFoot}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T size={13.5} weight="semibold" numberOfLines={1}>{visNavn(e)}</T>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 }}>
                        <Badges e={e} offline={offline} />
                        <T size={11} color={colors.dim} numberOfLines={1} style={{ flex: 1 }}>{folder ? (e.mtime ? formatDate(e.mtime) : 'Mappe') : formatBytes(e.size)}</T>
                      </View>
                    </View>
                    {!selecting ? <Pressable onPress={() => more(e)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Mer for ${e.name}`}><Icon name="more" size={20} color={colors.dim} /></Pressable> : null}
                  </View>
                </Pressable>
                </InnToning>
              );
            }
            return (
              <InnToning index={index} aktiv={tonInn}>
              <Pressable onPress={() => press(e)} onLongPress={() => long(e)} delayLongPress={350}
                style={(p) => [s.row, material && { borderTopLeftRadius: index ? 6 : 24, borderTopRightRadius: index ? 6 : 24, borderBottomLeftRadius: index === entries.length - 1 ? 24 : 6, borderBottomRightRadius: index === entries.length - 1 ? 24 : 6 }, (on || chosen) && { backgroundColor: colors.accentSoft }, (p as { hovered?: boolean }).hovered && !on && !chosen && { backgroundColor: colors.card2 }, p.pressed && { backgroundColor: colors.card3 }]}
                accessibilityRole="button" accessibilityLabel={e.name} accessibilityState={{ selected: chosen }}>
                {selecting ? <Check on={chosen} /> : null}
                <FileIcon entry={e} size={42} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={15} weight="medium" numberOfLines={1}>{visNavn(e)}</T>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                    <Badges e={e} offline={offline} />
                    <T size={12.5} color={colors.dim} numberOfLines={1} style={{ flex: 1 }}>{subtitle(e, showPath)}</T>
                  </View>
                </View>
                {!selecting ? <Pressable onPress={() => more(e)} hitSlop={10} style={s.more} accessibilityRole="button" accessibilityLabel={`Mer for ${e.name}`}><Icon name="more" size={20} color={colors.dim} /></Pressable> : <View style={{ width: 8 }} />}
              </Pressable>
              </InnToning>
            );
          }}
        />
      ) : null}
    </View>
  );
}

const S = themed(() => StyleSheet.create({
  row: { ...(material && { backgroundColor: colors.card, marginHorizontal: 12, marginBottom: 3 }), flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 16, paddingRight: 6, minHeight: 66 },
  more: { width: material ? 48 : 40, height: material ? 48 : 40, alignItems: 'center', justifyContent: 'center' },
  card: { marginBottom: 12, borderRadius: radius.xl, borderWidth: material ? 0 : 1, borderColor: colors.line, backgroundColor: colors.card, overflow: 'hidden' },
  cardOn: { borderColor: colors.accent, borderWidth: 2 },
  cardThumb: { backgroundColor: colors.card2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10 },
}));
