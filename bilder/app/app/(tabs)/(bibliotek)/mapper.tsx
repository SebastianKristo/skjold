import { useMemo, useSyncExternalStore } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { laasAlle, listFolders, nyLaastMappe, unlocked } from '../../../src/avlukket';
import { folderSubtitle } from '../../../src/avlukketLogikk';
import { Icon } from '../../../src/components/Icon';
import { bucketsFrom, PhotoGrid } from '../../../src/components/PhotoGrid';
import { defaultActions, SelectionBar } from '../../../src/components/SelectionBar';
import { AssetImage } from '../../../src/components/Thumb';
import { Empty, ErrorView, Header, Loading, T } from '../../../src/components/ui';
import { count } from '../../../src/format';
import { useQuery } from '../../../src/hooks';
import { toast } from '../../../src/store';
import { colors } from '../../../src/theme';

/**
 * Låste mapper og mappene på serveren: øverst de låste mappene (med lås-ikon; bildene der vises bare inne i mappa),
 * «Ny låst mappe» og «Lås alle nå», så bildene etter mappen de ligger i på serveren. Undermappene øverst, bildene i
 * mappen under. (I koden og kontrakten heter de låste mappene «avlukkede mapper».)
 */
export default function Folders() {
  const { path } = useLocalSearchParams<{ path?: string }>();
  const q = useQuery(() => api.folders(path || undefined), [path]);
  // De avlukkede mappene vises bare på toppnivået.
  const priv = useQuery(() => (path ? Promise.resolve([]) : listFolders()), [path]);
  const pf = priv.data ?? [];
  const åpne = useSyncExternalStore((l) => unlocked.abonner(l), () => unlocked.apne().length, () => 0);
  const ny = async () => {
    const m = await nyLaastMappe();
    if (m) { toast(`«${m.name}» er laget`); priv.reload(); router.push(`/mappe/${encodeURIComponent(m.id)}` as never); }
  };
  const data = q.data;
  const buckets = useMemo(() => bucketsFrom(data?.assets ?? []), [data]);
  const lookup = (id: string) => data?.assets.find((a) => a.id === id);
  const name = data && data.path !== data.root ? data.path.slice(data.path.lastIndexOf('/') + 1) : 'Mapper';
  const crumbs = data && data.path !== data.root ? data.path.slice(data.root.length + 1).split('/') : [];
  const open = (p: string) => router.push({ pathname: '/mapper', params: { path: p } } as never);

  const top = data?.folders.length || pf.length || !path ? (
    <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
      {!path ? (
        <View style={s.handlinger}>
          <Pressable onPress={() => void ny()} style={(st) => [s.ny, st.pressed && { opacity: 0.75 }]} accessibilityRole="button" accessibilityLabel="Ny låst mappe">
            <Icon name="plus" size={16} color={colors.bgDeep} />
            <T size={13} weight="semibold" color={colors.bgDeep}>Ny låst mappe</T>
          </Pressable>
          {åpne ? (
            <Pressable onPress={() => { void laasAlle(); toast('Alle mappene er låst'); }} style={(st) => [s.laasAlle, st.pressed && { opacity: 0.75 }]} accessibilityRole="button" accessibilityLabel="Lås alle nå">
              <Icon name="lock" size={15} color={colors.gold} />
              <T size={13} weight="semibold" color={colors.gold}>Lås alle nå</T>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {pf.map((f, i) => (
        <Pressable
          key={f.id}
          onPress={() => router.push(`/mappe/${encodeURIComponent(f.id)}` as never)}
          style={(st) => [s.row, (i < pf.length - 1 || Boolean(data?.folders.length)) && s.line, st.pressed && { opacity: 0.6 }]}
          accessibilityRole="link"
          accessibilityLabel={`Låst mappe ${f.name}${f.requireUnlock ? '' : ', ikke låst'}`}
        >
          <View style={[s.cover, s.vault]}>
            {f.coverId ? <AssetImage id={f.coverId} /> : <Icon name={f.requireUnlock ? 'keyhole' : 'vault'} size={24} color={colors.gold} />}
            <View style={s.badge}><Icon name={f.requireUnlock && unlocked.isOpen(f.id) ? 'unlock' : 'lock'} size={13} color={colors.gold} /></View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={15} weight="medium" numberOfLines={1}>{f.name}</T>
            <T size={12} mono color={colors.faint}>{folderSubtitle(f)}</T>
          </View>
          <Icon name="chevronRight" size={16} color={colors.faint} />
        </Pressable>
      ))}
      {(data?.folders ?? []).map((f, i) => (
        <Pressable key={f.path} onPress={() => open(f.path)} style={(st) => [s.row, i < (data?.folders.length ?? 0) - 1 && s.line, st.pressed && { opacity: 0.6 }]} accessibilityRole="link" accessibilityLabel={`Mappe ${f.name}, ${f.count} bilder`}>
          <View style={s.cover}>
            {f.cover ? <AssetImage id={f.cover} /> : null}
            <View style={s.badge}><Icon name="folder" size={13} color={colors.text} /></View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={15} weight="medium" numberOfLines={1}>{f.name}</T>
            <T size={12} mono color={colors.faint}>{count(f.count)} {f.count === 1 ? 'element' : 'elementer'}</T>
          </View>
          <Icon name="chevronRight" size={16} color={colors.faint} />
        </Pressable>
      ))}
    </View>
  ) : null;
  const topH = ((data?.folders.length ?? 0) + pf.length) * 66 + 8 + (path ? 0 : 52);

  return (
    <View style={{ flex: 1 }}>
      <Header back title={name} kicker={crumbs.length > 1 ? crumbs.slice(0, -1).join(' / ') : undefined} />
      {q.loading && !data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : path && !data?.folders.length && !data?.assets.length && !pf.length ? (
        <Empty icon="folder" title="Tom mappe" text="Det er ingen bilder her." />
      ) : data?.assets.length ? (
        <PhotoGrid buckets={buckets} groupByDay={false} showMonths={false} scroller={false} top={top} topHeight={topH} />
      ) : (
        <ScrollView>{top}</ScrollView>
      )}
      <SelectionBar hentAlle={async () => buckets.flatMap(g => g.assets?.map(a => a.id) ?? [])} actions={defaultActions(lookup)} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 66 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  cover: { width: 50, height: 50, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.card2 },
  vault: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(217,164,65,0.45)', backgroundColor: colors.goldSoft },
  handlinger: { flexDirection: 'row', gap: 8, height: 52, alignItems: 'center' },
  ny: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.goldDeep },
  laasAlle: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(217,164,65,0.45)' },
  badge: { position: 'absolute', right: 3, bottom: 3, width: 20, height: 20, borderRadius: 6, backgroundColor: 'rgba(11,11,12,0.75)', alignItems: 'center', justifyContent: 'center' },
});
