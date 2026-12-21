import { useMemo, useState } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassKapsel, GlassKnapp, KapselKnapp, TekstKapsel } from '../../../../src/components/visning/Kontroller';
import { AssetImage } from '../../../../src/components/Thumb';
import { LinearGradientFallback } from '../../../../src/components/Gradient';
import { MinneSpiller } from '../../../../src/components/MinneSpiller';
import { useBottomInset, useSidebarLayout } from '../../../../src/components/layout';
import { useSelection } from '../../../../src/store';
import { shortDate, dayKey } from '../../../../src/format';
import { router, useLocalSearchParams } from 'expo-router';
import { shareAlbum } from '../../../../src/actions';
import { apneDelArk } from '../../../../src/components/DelArk';
import { api } from '../../../../src/api';
import { choose, confirm, prompt } from '../../../../src/components/Dialog';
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
  const { height } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const ios = Platform.OS === 'ios' && !sidebar;
  const kant = useSafeAreaInsets();
  const bunn = useBottomInset();
  const sel = useSelection();
  const [spill, start] = useState(false);
  const [sort, sorter] = useState('standard');
  const bilder = useMemo(() => {
    const liste = a?.assets ?? [];
    if (sort === 'standard') return liste;
    return [...liste].sort((x, y) => (Date.parse(x.takenAt) - Date.parse(y.takenAt)) * (sort === 'ny' ? -1 : 1));
  }, [a, sort]);
  const buckets = useMemo(() => ios && bilder.length
    ? [{ key: dayKey(bilder[0].takenAt).slice(0, 7), assets: bilder, count: bilder.length }]
    : bucketsFrom(bilder), [bilder, ios]);
  const dato = useMemo(() => {
    if (!bilder.length || !ios) return '';
    let fra = bilder[0].takenAt, til = fra;
    for (const bilde of bilder) {
      if (bilde.takenAt < fra) fra = bilde.takenAt;
      if (bilde.takenAt > til) til = bilde.takenAt;
    }
    return [...new Set([shortDate(fra), shortDate(til)])].join(' – ');
  }, [bilder, ios]);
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

  const del = () => {
    if (!a) return;
    if (eier) apneDelArk({ ids: [], albumId: id, albumNavn: a.name });
    else void shareAlbum(id, a.name);
  };
  const leggTil = () => router.push(('/velg/' + encodeURIComponent(id)) as never);
  const sorterBilder = async () => {
    const valgt = await choose('Sorter bilder', [{ label: 'Albumrekkefølge', value: 'standard' }, { label: 'Nyeste først', value: 'ny' }, { label: 'Eldste først', value: 'eldre' }]);
    if (valgt) sorter(valgt);
  };
  const meny = async () => {
    const valg = [
      { label: 'Del albumet', run: del },
      ...((eier || a?.role === 'editor') ? [{ label: 'Legg til bilder', run: leggTil }] : []),
      { label: 'Sorter bilder', run: sorterBilder },
      { label: 'Lag fotobok', run: () => router.navigate(('/fotobok?album=' + encodeURIComponent(id)) as never) },
      ...(eier ? [{ label: 'Inviter med e-post', run: () => setInviter(true) }, { label: 'Gi nytt navn', run: rename }, { label: 'Slett albumet', run: remove }] : []),
    ];
    const valgt = await choose(a?.name ?? 'Album', valg.map(v => ({ value: v.label, label: v.label })));
    valg.find(v => v.label === valgt)?.run();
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

  const delt = a?.shared || !!a?.members.length;
  const omslag = a?.coverAssetId || a?.assets[0]?.id;
  const h = Math.max(195, Math.round(height * (delt ? 0.65 : 0.56)));
  const forside = ios && a && omslag && bilder.length ? (
    <View style={{ height: h - 2, justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', inset: 0 }}>
        <AssetImage id={omslag} kind="preview" />
        <LinearGradientFallback style={{ position: 'absolute', inset: 0, top: '33%' }} />
      </View>
      {delt ? <View style={{ alignItems: 'center', padding: 18, gap: 10 }}>
        <T size={54} weight="bold" numberOfLines={2} adjustsFontSizeToFit color="#fff" style={{ textAlign: 'center' }}>{a.name.toUpperCase()}</T>
        <T size={14} weight="semibold" color="#fff">{dato}</T>
        <GlassKapsel hoyde={40}>
          {a.members.slice(0, 3).map(m => <UserAvatar key={m.userId} name={m.name} email={m.email} size={24} uri={m.avatarUrl} ring={m.skjold} />)}
          <T size={14} color="#fff" style={{ marginLeft: 6 }}>Delt</T>
          <KapselKnapp hoyde={40} icon="link" label="Del albumet" onPress={del} />
        </GlassKapsel>
      </View> : <View style={{ flexDirection: 'row', alignItems: 'flex-end', padding: 16 }}>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={32} numberOfLines={2} color="#fff">{a.name}</T>
          <T weight="semibold" size={15} color="#fff">{plural(bilder.length, 'element', 'elementer')}</T>
        </View>
        <GlassKnapp icon="play" symbol="play.fill" label="Spill av album" onPress={() => start(true)} />
      </View>}
    </View>
  ) : null;

  if (q.loading && !a) return <View style={{ flex: 1 }}>{top}<Loading /></View>;
  if (q.error && !a) return <View style={{ flex: 1 }}>{top}<ErrorView message={q.error} onRetry={q.reload} /></View>;

  return (
    <View style={{ flex: 1 }}>
      {!forside && top}
      {!forside && members}
      <PhotoGrid top={forside} topHeight={forside ? h : 0} showMonths={!forside} kolonner={forside ? 3 : undefined}
        buckets={buckets}
        groupByDay={false}
        scroller={false}
        emptyView={
          <Empty icon="album" title="Albumet er tomt" text="Legg til bilder fra tidslinjen.">
            <Button title="Legg til bilder" icon="plus" onPress={() => router.push(`/velg/${encodeURIComponent(id)}` as never)} style={{ marginTop: 8 }} />
          </Empty>
        }
      />
      {forside && !sel.active && <View pointerEvents="box-none" style={{ position: 'absolute', top: kant.top + 6, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <GlassKnapp icon="back" symbol="chevron.left" label="Tilbake" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
        <View style={{ flex: 1 }} />
        <GlassKapsel>
          <KapselKnapp icon="sort" symbol="line.3.horizontal.decrease" label="Sorter bilder" onPress={sorterBilder} />
          <KapselKnapp icon="more" symbol="ellipsis" label="Mer" onPress={meny} />
        </GlassKapsel>
        <TekstKapsel tekst="Velg" onPress={() => select.start()} />
      </View>}
      {forside && delt && !sel.active && <View style={{ position: 'absolute', bottom: Math.max(bunn, kant.bottom) + 8, alignSelf: 'center' }}>
        <GlassKapsel>
          <KapselKnapp icon="share" symbol="square.and.arrow.up" label="Del albumet" onPress={del} />
          {(eier || a?.role === 'editor') && <KapselKnapp icon="plus" symbol="photo.badge.plus" label="Legg til bilder" onPress={leggTil} />}
          <KapselKnapp icon="people" label="Deltakere" onPress={() => void choose('Deltakere', (a?.members ?? []).map(m => ({ value: m.userId, label: m.name || m.email || 'Deltaker' })), a?.ownerName ?? undefined)} />
          {eier && <KapselKnapp icon="edit" symbol="pencil" label="Gi nytt navn" onPress={rename} />}
        </GlassKapsel>
      </View>}
      {spill && a && bilder.length > 0 && <MinneSpiller album liste={[{ title: a.name, assets: bilder }]} start={0} lukk={() => start(false)} />}
      <SelectionBar hentAlle={async () => buckets.flatMap(g => g.assets?.map(a => a.id) ?? [])} actions={[removeFromAlbum, ...defaultActions(lookup).filter((x) => x.label !== 'Legg i album')]} />
      {a && eier ? <InviterArk apen={inviter} onLukk={() => setInviter(false)} albumId={id} albumNavn={a.name} /> : null}
    </View>
  );
}
