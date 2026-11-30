import { type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { addMenu, openEntry, remember } from '../actions';
import { breadcrumbs } from '../core/paths';
import { SORT_LABEL, sortEntries } from '../core/sort';
import type { Entry, SortKey } from '../core/types';
import { useQuery, useTwoColumns } from '../hooks';
import { setPrefs, usePrefs, useSelected } from '../store';
import { colors, radius } from '../theme';
import { choose } from './Dialog';
import { DetailPane } from './DetailPane';
import { FileList } from './FileList';
import { Icon, type IconName } from './Icon';
import { useBottomInset } from './layout';
import { Empty, ErrorView, Header, IconButton, Loading, T } from './ui';

// Felles side for mapper og lister (nylige, stjernemerket, delt, søk): topptekst, verktøylinje, liste/rutenett,
// «+»-knapp i mapper, og høyre kolonne på iPad.

export interface BrowserProps {
  title: string;
  kicker?: string;
  back?: boolean;
  load: () => Promise<Entry[]>;
  deps: unknown[];
  /** Mappen vi står i (gir «+», brødsmuler og sortering). */
  folder?: string | null;
  /** Behold rekkefølgen fra serveren (nylige). */
  keepOrder?: boolean;
  showPath?: boolean;
  empty: { icon: IconName; title: string; text?: string };
  right?: ReactNode;
  top?: ReactNode;
  onMore?: (e: Entry) => void;
  enabled?: boolean;
  onBreadcrumb?: (path: string) => void;
  /** Trykk på en oppføring (standard: åpne). */
  onOpen?: (e: Entry) => void;
}

export function FileBrowser({ title, kicker, back, load, deps, folder, keepOrder, showPath, empty, right, top, onMore, enabled = true, onBreadcrumb, onOpen }: BrowserProps) {
  const prefs = usePrefs();
  const two = useTwoColumns();
  const sel = useSelected();
  const bottom = useBottomInset();
  const q = useQuery(async () => { const r = await load(); remember(r); return r; }, deps, enabled);
  const list = q.data ? (keepOrder ? q.data : sortEntries(q.data, prefs.sort, prefs.order)) : [];

  const sortMenu = async () => {
    const v = await choose('Sorter etter', (['name', 'mtime', 'size'] as SortKey[]).flatMap((k) => [
      { value: `${k}:asc`, label: `${SORT_LABEL[k]}, ${k === 'name' ? 'A–Å' : k === 'mtime' ? 'eldste først' : 'minste først'}`, icon: (prefs.sort === k && prefs.order === 'asc' ? 'check' : 'sort') as 'check' },
      { value: `${k}:desc`, label: `${SORT_LABEL[k]}, ${k === 'name' ? 'Å–A' : k === 'mtime' ? 'nyeste først' : 'største først'}`, icon: (prefs.sort === k && prefs.order === 'desc' ? 'check' : 'sort') as 'check' },
    ]));
    if (v) { const [sort, order] = v.split(':') as [SortKey, 'asc' | 'desc']; setPrefs({ sort, order }); }
  };

  const toolbar = (
    <View>
      {top}
      {folder && folder !== '/' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.crumbs}>
          {breadcrumbs(folder).map((c, i, a) => (
            <View key={c.path} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {i > 0 ? <Icon name="chevronRight" size={13} color={colors.faint} /> : null}
              <Pressable disabled={i === a.length - 1} onPress={() => onBreadcrumb?.(c.path)} hitSlop={6} accessibilityRole="link">
                <T size={12.5} color={i === a.length - 1 ? colors.text : colors.dim} weight={i === a.length - 1 ? 'medium' : 'regular'}>{c.name}</T>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : null}
      <View style={s.tools}>
        {!keepOrder ? (
          <Pressable onPress={sortMenu} style={s.sort} accessibilityRole="button" accessibilityLabel={`Sortert etter ${SORT_LABEL[prefs.sort]}`}>
            <T size={13} weight="medium">{SORT_LABEL[prefs.sort]}</T>
            <Icon name={prefs.order === 'asc' ? 'chevronDown' : 'chevronDown'} size={14} color={colors.dim} />
            <T size={11} mono color={colors.dim}>{prefs.order === 'asc' ? '↑' : '↓'}</T>
          </Pressable>
        ) : <T size={12.5} color={colors.dim}>{q.data ? `${q.data.length} ${q.data.length === 1 ? 'element' : 'elementer'}` : ''}</T>}
        <View style={{ flex: 1 }} />
        <View style={s.seg}>
          {(['list', 'grid'] as const).map((l) => (
            <Pressable key={l} onPress={() => setPrefs({ layout: l })} style={[s.segBtn, prefs.layout === l && s.segOn]} accessibilityRole="button" accessibilityState={{ selected: prefs.layout === l }} accessibilityLabel={l === 'list' ? 'Liste' : 'Rutenett'}>
              <Icon name={l} size={17} color={prefs.layout === l ? colors.accent : colors.dim} />
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );

  let body: ReactNode;
  if (q.error && !q.data) body = <ErrorView message={q.error} onRetry={q.reload} />;
  else if (!q.data) body = <Loading />;
  else {
    body = (
      <FileList
        entries={list}
        layout={prefs.layout}
        onOpen={onOpen ?? ((e) => openEntry(e, { inline: two }))}
        selectedId={two ? sel?.id : null}
        header={toolbar}
        empty={<Empty icon={empty.icon} title={empty.title} text={empty.text} />}
        refreshing={q.loading && Boolean(q.data)}
        onRefresh={q.reload}
        showPath={showPath}
        onMore={onMore}
        inline={two}
      />
    );
  }

  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={{ flex: 1 }}>
        <Header title={title} kicker={kicker} back={back} right={right} />
        {body}
        {folder ? (
          <Pressable onPress={() => void addMenu(folder)} style={(p) => [s.fab, { bottom: bottom + 18 }, p.pressed && { transform: [{ scale: 0.96 }] }]} accessibilityRole="button" accessibilityLabel="Legg til: last opp eller ny mappe">
            <Icon name="plus" size={26} color={colors.bgDeep} strokeWidth={2.4} />
          </Pressable>
        ) : null}
      </View>
      {two ? <DetailPane entry={sel && list.some((x) => x.id === sel.id) ? sel : null} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  crumbs: { paddingHorizontal: 16, paddingBottom: 6, gap: 4, alignItems: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10, gap: 8 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  seg: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, padding: 2 },
  segBtn: { width: 36, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.card3 },
  fab: { position: 'absolute', right: 18, width: 58, height: 58, borderRadius: 20, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
});
