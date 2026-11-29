import { useMemo } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { shareAlbum } from '../../../src/actions';
import { api } from '../../../src/api';
import { confirm, prompt } from '../../../src/components/Dialog';
import { bucketsFrom, PhotoGrid } from '../../../src/components/PhotoGrid';
import { defaultActions, SelectionBar, type SelAction } from '../../../src/components/SelectionBar';
import { Button, Empty, ErrorView, Header, IconButton, Loading } from '../../../src/components/ui';
import { plural } from '../../../src/format';
import { useQuery } from '../../../src/hooks';
import { select, toast } from '../../../src/store';
import { colors } from '../../../src/theme';

/** Ett album: bildene, legg til flere, del, gi nytt navn og slett. */
export default function AlbumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => api.album(id), [id]);
  const a = q.data;
  const buckets = useMemo(() => bucketsFrom(a?.assets ?? []), [a]);
  const lookup = (x: string) => a?.assets.find((y) => y.id === x);

  const rename = async () => {
    const name = await prompt('Gi albumet nytt navn', { initial: a?.name });
    if (name) await api.updateAlbum(id, { name }).catch((e: Error) => toast(e.message));
  };
  const remove = async () => {
    if (!(await confirm(`Slette «${a?.name}»?`, 'Bildene blir liggende i tidslinjen. Bare albumet slettes.', { ok: 'Slett album', danger: true }))) return;
    try { await api.deleteAlbum(id); router.back(); } catch (e) { toast((e as Error).message); }
  };

  const removeFromAlbum: SelAction = {
    icon: 'minus', label: 'Ta ut av albumet',
    run: async (ids) => {
      try { await api.removeFromAlbum(id, ids); select.clear(); toast(`Tok ${plural(ids.length, 'bilde', 'bilder')} ut av albumet`); } catch (e) { toast((e as Error).message); }
    },
  };

  const top = (
    <Header
      back
      kicker={a ? plural(a.count || a.assets.length, 'bilde', 'bilder') : undefined}
      title={a?.name ?? 'Album'}
      right={
        <>
          <IconButton icon="plus" label="Legg til bilder" onPress={() => router.push(`/velg/${encodeURIComponent(id)}` as never)} color={colors.accent} />
          <IconButton icon="share" label="Del albumet" onPress={() => a && void shareAlbum(id, a.name)} />
          <IconButton icon="edit" label="Gi nytt navn" onPress={rename} />
          <IconButton icon="trash" label="Slett albumet" onPress={remove} color={colors.danger} />
        </>
      }
    />
  );

  if (q.loading && !a) return <View style={{ flex: 1 }}>{top}<Loading /></View>;
  if (q.error && !a) return <View style={{ flex: 1 }}>{top}<ErrorView message={q.error} onRetry={q.reload} /></View>;

  return (
    <View style={{ flex: 1 }}>
      {top}
      <PhotoGrid
        buckets={buckets}
        groupByDay={false}
        scroller={false}
        emptyView={
          <Empty icon="album" title="Albumet er tomt" text="Legg til bilder fra tidslinjen.">
            <Button title="Legg til bilder" icon="plus" onPress={() => router.push(`/velg/${encodeURIComponent(id)}` as never)} style={{ marginTop: 8 }} />
          </Empty>
        }
      />
      <SelectionBar actions={[removeFromAlbum, ...defaultActions(lookup).filter((x) => x.label !== 'Legg i album')]} />
    </View>
  );
}
