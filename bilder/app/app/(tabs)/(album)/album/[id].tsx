import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { shareAlbum } from '../../../../src/actions';
import { apneDelArk } from '../../../../src/components/DelArk';
import { api } from '../../../../src/api';
import { confirm, prompt } from '../../../../src/components/Dialog';
import { InviterArk } from '../../../../src/components/InviterArk';
import { bucketsFrom, PhotoGrid } from '../../../../src/components/PhotoGrid';
import { defaultActions, SelectionBar, type SelAction } from '../../../../src/components/SelectionBar';
import { Button, Empty, ErrorView, Header, IconButton, Loading, T } from '../../../../src/components/ui';
import { UserAvatar } from '../../../../src/components/SkjoldRing';
import { plural } from '../../../../src/format';
import { useQuery } from '../../../../src/hooks';
import { select, toast } from '../../../../src/store';
import { colors } from '../../../../src/theme';

/** Ett album: bildene, legg til flere, del, gi nytt navn og slett. */
export default function AlbumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => api.album(id), [id]);
  const a = q.data;
  const buckets = useMemo(() => bucketsFrom(a?.assets ?? []), [a]);
  const lookup = (x: string) => a?.assets.find((y) => y.id === x);
  const [inviter, setInviter] = useState(false);
  const eier = !a?.role || a.role === 'owner';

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
          {eier ? <IconButton icon="mail" label="Del med e-post" onPress={() => setInviter(true)} /> : null}
          {/* Eieren får Del-arket («Del med en person» med e-post, og lenken). Andre deler lenken som før. */}
          <IconButton icon="share" label="Del albumet" onPress={() => { if (!a) return; if (eier) apneDelArk({ ids: [], albumId: id, albumNavn: a.name }); else void shareAlbum(id, a.name); }} />
          <IconButton icon="file" label="Lag fotobok" onPress={() => router.navigate(`/fotobok?album=${encodeURIComponent(id)}` as never)} />
          <IconButton icon="edit" label="Gi nytt navn" onPress={rename} />
          <IconButton icon="trash" label="Slett albumet" onPress={remove} color={colors.danger} />
        </>
      }
    />
  );

  // Medlemmene av et delt album. Brukere med Skjold-konto får ringen.
  const members = a?.members.length ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingBottom: 12, flexWrap: 'wrap' }}>
      {a.ownerName ? <T size={12} color={colors.dim}>Delt av {a.ownerName}  ·</T> : null}
      {a.members.map((m) => (
        <View key={m.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel={`${m.name || m.email}${m.role === 'editor' ? ', kan legge til' : ''}`}>
          <UserAvatar size={30} name={m.name} email={m.email} uri={m.avatarUrl} ring={m.skjold} />
          <T size={12.5} color={colors.text}>{m.name || m.email}</T>
        </View>
      ))}
    </View>
  ) : null;

  if (q.loading && !a) return <View style={{ flex: 1 }}>{top}<Loading /></View>;
  if (q.error && !a) return <View style={{ flex: 1 }}>{top}<ErrorView message={q.error} onRetry={q.reload} /></View>;

  return (
    <View style={{ flex: 1 }}>
      {top}
      {members}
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
      <SelectionBar hentAlle={async () => buckets.flatMap(g => g.assets?.map(a => a.id) ?? [])} actions={[removeFromAlbum, ...defaultActions(lookup).filter((x) => x.label !== 'Legg i album')]} />
      {a && eier ? <InviterArk apen={inviter} onLukk={() => setInviter(false)} albumId={id} albumNavn={a.name} /> : null}
    </View>
  );
}
