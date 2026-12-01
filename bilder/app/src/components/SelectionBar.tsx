import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as A from '../actions';
import { moveToFolderAction } from '../avlukket';
import { count } from '../format';
import { select, useSelection } from '../store';
import { colors } from '../theme';
import type { Asset } from '../types';
import type { IconName } from './Icon';
import { useSidebarLayout } from './layout';
import { IconButton, T } from './ui';
import { ValgtArk } from './ValgtArk';

export type SelAction = { icon: IconName; label: string; run: (ids: string[]) => Promise<unknown> | void; danger?: boolean; fill?: string };

/** Standardhandlingene for flervalg. `lookup` brukes til å se om alle valgte allerede er favoritter. */
export function defaultActions(lookup: (id: string) => Asset | undefined, opts: { archived?: boolean } = {}): SelAction[] {
  return [
    {
      icon: 'heart', label: 'Favoritt',
      run: (ids) => A.toggleFavorite(ids, ids.every((i) => lookup(i)?.isFavorite)),
    },
    { icon: 'share', label: 'Del', run: (ids) => A.shareAssets(ids) },
    { icon: 'download', label: 'Last ned', run: (ids) => A.downloadMany(ids) },
    { icon: 'album', label: 'Legg i album', run: async (ids) => { if (await A.addToAlbum(ids)) select.clear(); } },
    // Avlukket mappe: bildene vises da bare inne i mappa (Bibliotek → Mapper).
    { icon: 'vault', label: 'Flytt til mappe', run: async (ids) => { if (await moveToFolderAction(ids)) select.clear(); } },
    { icon: 'archive', label: opts.archived ? 'Ta ut av arkivet' : 'Arkiver', run: async (ids) => { if (await A.archive(ids, opts.archived)) select.clear(); } },
    { icon: 'trash', label: 'Slett', danger: true, run: async (ids) => { if (await A.trash(ids)) select.clear(); } },
  ];
}

/** Linjen øverst mens du velger flere bilder: antall valgt og handlingene. */
export function SelectionBar({ actions }: { actions: SelAction[] }) {
  const sel = useSelection();
  const insets = useSafeAreaInsets();
  const sidebar = useSidebarLayout();
  if (!sel.active) return null;
  const ids = [...sel.ids];
  // Telefon: antall og ✕ øverst, handlingene i et ark nederst (ValgtArk). Nettbrett og web: alt i linjen øverst.
  const ark = !sidebar && Platform.OS !== 'web';
  return (
    <>
      <View style={[s.bar, { paddingTop: (sidebar ? 0 : insets.top) + 8 }]}>
        <IconButton icon="close" label="Avbryt valg" onPress={() => select.clear()} />
        <T weight="semibold" size={16} style={{ flex: 1 }}>{ids.length ? `${count(ids.length)} valgt` : 'Velg bilder'}</T>
        {ark ? null : actions.map((a) => (
          <IconButton key={a.label} icon={a.icon} label={a.label} disabled={!ids.length} color={a.danger ? colors.danger : colors.text} onPress={() => void a.run(ids)} />
        ))}
      </View>
      {ark ? <ValgtArk ids={ids} actions={actions} /> : null}
    </>
  );
}

const s = StyleSheet.create({
  bar: {
    position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20, flexDirection: 'row', alignItems: 'center', gap: 2,
    paddingHorizontal: 8, paddingBottom: 8, backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.line,
  },
});
