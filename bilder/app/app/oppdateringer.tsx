import { useIpadOppsett } from '../src/components/layout';
import { MaterialKnapp } from '../src/components/visning/MaterialKnapper';
import { android } from '../src/components/MaterialValg';
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useInterval } from '../src/hooks';
import { toast } from '../src/store';
import { router } from 'expo-router';
import { Platform, BackHandler, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { api } from '../src/api';
import { useQuery } from '../src/hooks';
import { useFarger } from '../src/Palett';
import { albumNytt } from '../src/oppdateringer';
import { useVarsler } from '../src/components/TopBar';
import { GlassKnapp } from '../src/components/visning/Kontroller';
import { Pressable } from '../src/components/Trykk';
import { AssetImage } from '../src/components/Thumb';
import { Icon, type IconName } from '../src/components/Icon';
import { Empty, Loading, T } from '../src/components/ui';
import { choose } from '../src/components/Dialog';

function vis(href: string) { if (href.startsWith('/samtale?')) return router.push(href as never); router.dismissTo(href as never); }

function Rad({ icon, tittel, tekst, bilder = [], lenke, href, initial }: {
  icon: IconName; tittel: string; tekst?: string; bilder?: string[]; lenke: string; href: string; initial?: string;
}) {
  const f = useFarger();
  const ipad = useIpadOppsett();
  if (Platform.OS === 'web') return <button onClick={() => vis(href)}>
    <i>{icon === 'star' ? 'star' : icon === 'activity' ? 'monitor_heart' : icon === 'album' ? 'photo_album' : 'chat_bubble'}</i>
    <span><strong>{tittel}</strong>{tekst && <small>{tekst}</small>}
      {!!bilder.length && <span className="collage">{[...new Set(bilder)].slice(0,2).map(id =>
        <img key={id} src={api.fileUrl(id,'preview')} alt="" />)}</span>}
      <small>{lenke}<i>arrow_forward</i></small>
    </span>
  </button>;
  if (android && (icon === 'star' || icon === 'activity')) {
    const minner = icon === 'star';
    return (
      <Pressable accessibilityRole="button" onPress={() => vis(href)} style={{ padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={minner ? [s.ikon, { width: 40, height: 40, backgroundColor: '#57332c' }] : undefined}>
            <Icon name={minner ? 'sparkle' : icon} size={22} color={f.accentLight} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <T size={minner ? 16 : 14} weight="semibold">{tittel}</T>
            {!minner && <T size={12} color="#cdc5c4">{lenke}</T>}
          </View>
          {!minner && <Icon name="chevronRight" size={17} />}
        </View>
        {!!bilder.length && <View style={s.bilder}>
          {Array.from(new Set(bilder)).slice(0, 2).map((id, i) => <View key={id} style={{ flex: i ? 1 : 2 }}><AssetImage id={id} /></View>)}
        </View>}
        {minner && <View style={[s.brikk, { alignSelf: 'flex-start', backgroundColor: '#57332c' }]}>
          <Icon name="play" size={18} color={f.accentLight} /><T size={13} color={f.accentLight}>{lenke}</T>
        </View>}
      </Pressable>
    );
  }
  return (
    <Pressable accessibilityRole="button" onPress={() => vis(href)} style={s.rad}>
      <View style={[s.ikon, { backgroundColor: f.accentSoft }]}>
        {initial ? <T weight="bold" size={20} color={f.accentLight}>{initial}</T> : <Icon name={icon} size={24} color={f.accentLight} />}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <T size={16} weight="bold">{tittel}</T>
        {tekst && <T size={14} color={f.dim}>{tekst}</T>}
        {!!bilder.length && <View style={[s.bilder, ipad && { height: 164 }]}>
          {Array.from(new Set(bilder)).slice(0, ipad ? 6 : 2).map((id, i) => <View key={id} style={{ flex: ipad || i ? 1 : 2, maxWidth: ipad ? 260 : undefined }}><AssetImage id={id} /></View>)}
        </View>}
        <T size={14} weight="semibold" color={f.accentLight}>{lenke}</T>
      </View>
    </Pressable>
  );
}

function Periode({ navn }: { navn: string }) {
  const f = useFarger();
  return (
    <View style={s.periode}>
      <T size={13} weight="semibold" color={f.dim}>{navn}</T>
      {navn !== 'I dag' && <View style={{ flex: 1, overflow: 'hidden' }}>
        <Svg height={12} width={900}><Path d={'M0 6' + 'q10 -8 20 0t20 0'.repeat(23)} fill="none" stroke={f.lineStrong} /></Svg>
      </View>}
    </View>
  );
}

export default function Oppdateringer() {
  const f = useFarger();
  const kant = useSafeAreaInsets();
  const ipad = useIpadOppsett();
  const { mem, jobs, notes } = useVarsler();
  const album = useQuery(() => api.albums(), []);
  const samtaler = useQuery(() => api.samtaler(), []);
  useFocusEffect(useCallback(() => { samtaler.reload(); }, [samtaler.reload]));
  useInterval(samtaler.reload, 15000);
  const ny = async () => {
    try {
      const { forslag } = await api.delingForslag();
      const personer = forslag.filter(p => p.bruker && p.id);
      if (!personer.length) return toast('Ingen andre brukere på serveren');
      const id = await choose('Ny samtale', personer.map(p => ({ label: p.navn + ' · ' + p.email, value: p.id! })));
      if (id) vis('/samtale?id=' + encodeURIComponent(id));
    } catch (e) { toast((e as Error).message); }
  };
  const grupper = albumNytt(album.data ?? []);
  const snarvei = grupper.values().next().value?.[0];
  const laster = mem.loading || album.loading || (api.isAdmin && jobs.loading);
  const feil = samtaler.error || mem.error || album.error || (api.isAdmin && jobs.error);
  const tom = !samtaler.data?.length && !notes.length && !grupper.size;
  const oppdater = () => { samtaler.reload(); mem.reload(); album.reload(); if (api.isAdmin) jobs.reload(); };
  const [visMeny, setVisMeny] = useState(false);
  useFocusEffect(useCallback(() => {
    if (!visMeny) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setVisMeny(false); return true; });
    return () => back.remove();
  }, [visMeny]));
  const meny = async () => {
    const valg = await choose('Oppdateringer', [
      { label: 'Oppdater nå', value: 'oppdater' }, { label: 'Innstillinger', value: 'innstillinger' },
    ]);
    if (valg === 'oppdater') oppdater();
    if (valg === 'innstillinger') vis('/innstillinger');
  };
  const albumSti = (id: string) => '/album/' + encodeURIComponent(id);
  const web = Platform.OS === 'web';
  if (web) return <section className="m3 bside updates">
    <div className="line"><button className="round" aria-label="Tilbake" title="Tilbake" onClick={() => router.canGoBack() ? router.back() : router.replace('/')}><i>arrow_back</i></button>
      <h1>Oppdateringer</h1><button className="round" title="Flere valg" onClick={meny}><i>more_horiz</i></button></div>
    <div className="updateActions">
      {samtaler.data && <button className="primary" onClick={ny}><i>add</i>Ny samtale</button>}
      <button onClick={() => vis('/album')}>Alle album<i>chevron_right</i></button>
    </div>
    {feil && <button onClick={oppdater}>Kunne ikke hente alle oppdateringer. Prøv igjen</button>}
    {laster && tom && <Loading />}
    {!!samtaler.data?.length && <><h3>Samtaler</h3><div className="feed">{samtaler.data.map(m =>
      <Rad key={m.id} icon="photos" tittel={m.name} tekst={m.tekst ?? undefined} bilder={m.bilder} lenke={m.ulest ? 'Ulest · Åpne samtale' : 'Åpne samtale'} href={'/samtale?id=' + m.id}/>)}</div></>}
    <h3>I dag</h3><div className="feed">
      {notes.map(n => <Rad key={n.text} icon={n.icon} tittel={n.text} href={n.href} lenke={n.icon === 'star' ? 'Vis minner' : 'Vis jobber'}
        bilder={n.icon === 'star' ? mem.data?.flatMap(m => m.assets.slice(0,1).map(a => a.id)) : undefined} />)}
      {api.isAdmin && jobs.data && !notes.some(n => n.icon === 'activity') &&
        <button onClick={() => vis('/admin/jobber')}><i>task_alt</i><span><strong>Alle jobber er ferdige</strong><small>Vis jobber<i>arrow_forward</i></small></span></button>}
      {tom && !laster && !feil && !api.isAdmin && <p>Ingen nye oppdateringer</p>}
    </div>
    {[...grupper].map(([navn,liste]) => <section key={navn}><h3>{navn}</h3><div className="feed">{liste.map(a =>
      <Rad key={a.id} icon="album" tittel={a.name} tekst={[a.ownerName,a.count === 1 ? '1 bilde' : a.count + ' bilder'].filter(Boolean).join(' · ')}
        bilder={a.coverAssetId ? [a.coverAssetId] : []} lenke="Vis delt album" href={albumSti(a.id)} />)}</div></section>)}
  </section>;
  return (
    <View style={[s.side, (ipad || Platform.OS === 'web') && { maxWidth: undefined }, { backgroundColor: f.bg, paddingTop: kant.top, paddingLeft: kant.left, paddingRight: kant.right }]}>
      {android ? (
        <View style={[s.topp, { paddingVertical: 6, gap: 12 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Tilbake" hitSlop={12} onPress={() => router.canGoBack() ? router.back() : router.replace('/')}>
            <Icon name="back" size={24} />
          </Pressable>
          <T accessibilityRole="header" size={20} weight="semibold" style={{ flex: 1 }}>Oppdateringer</T>
          <MaterialKnapp ikon="more_vert" label="Flere valg" onPress={() => setVisMeny(true)} />
        </View>
      ) : <View style={s.topp}>
        <GlassKnapp icon="back" symbol="chevron.left" size={24} style={s.knapp} label="Tilbake" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
        <T accessibilityRole="header" size={Platform.OS === 'web' ? 24 : 17} weight="semibold">Oppdateringer</T>
        <GlassKnapp icon="more" symbol="ellipsis" style={s.knapp} label="Flere valg" onPress={meny} />
      </View>}
      <ScrollView contentContainerStyle={{ paddingBottom: kant.bottom + 28 }}
        refreshControl={<RefreshControl refreshing={laster && !tom} onRefresh={oppdater} tintColor={f.accent} />}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.snarveier}>
          {samtaler.data && <Pressable style={[s.brikk, { backgroundColor: android ? '#ffb4a3' : f.accentSoft }]} accessibilityRole="button" onPress={ny}>
            <Icon name="plus" size={18} color={android ? '#531a0c' : f.accentLight} /><T size={android ? 13 : 15} weight="semibold" color={android ? '#531a0c' : f.accentLight}>Ny samtale</T>
          </Pressable>}
          {snarvei && <Pressable style={[s.brikk, { backgroundColor: f.accentSoft }]} accessibilityRole="button" onPress={() => vis(albumSti(snarvei.id))}>
            {snarvei.coverAssetId && <View style={s.omslag}><AssetImage id={snarvei.coverAssetId} /></View>}
            <T numberOfLines={1} style={{ maxWidth: 175 }} size={14} weight="semibold" color={f.accentLight}>{snarvei.name}</T>
          </Pressable>}
          <Pressable style={[s.brikk, { backgroundColor: f.accentSoft }]} accessibilityRole="button" onPress={() => vis('/album')}>
            <T size={14} weight="semibold" color={f.accentLight}>Alle album</T>
            <Icon name="chevronRight" size={18} color={f.accentLight} />
          </Pressable>
        </ScrollView>
        {feil ? <Pressable style={{ padding: 16 }} accessibilityRole="button" onPress={oppdater}>
          <T color={f.accentLight}>Kunne ikke hente alle oppdateringer. Prøv igjen</T>
        </Pressable> : null}
        {tom && laster ? <Loading /> : tom && !feil ? <Empty icon="bell" title="Ingen nye oppdateringer" text="Her vises minner og delte album." /> : null}
        {!!samtaler.data?.length && <Periode navn="Samtaler" />}
        {samtaler.data?.map(m => <View key={m.id} style={{ backgroundColor: m.ulest ? f.card : f.bg }}>
          <Rad icon="photos" initial={m.name[0]?.toUpperCase()} tittel={m.bilder.length ? (m.egen ? 'Du sendte bilder til ' + m.name : m.name + ' sendte deg bilder') : m.name}
            tekst={[m.egen && m.tekst ? 'Du skrev «' + m.tekst + '»' : m.tekst, new Date(m.tid).toLocaleString('nb-NO', {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})].filter(Boolean).join(' · ')}
            bilder={m.bilder} lenke={m.ulest ? 'Ulest · Åpne samtale' : 'Åpne samtale'} href={'/samtale?id=' + m.id} />
        </View>)}
        {notes.length > 0 && <Periode navn="I dag" />}
        {notes.map(n => <View key={n.text} style={android ? s.kort : [(ipad || Platform.OS === 'web') && s.ipadKort, { backgroundColor: f.card }]}>
          <Rad icon={n.icon} tittel={n.text} href={n.href} lenke={n.icon === 'star' ? 'Vis minner' : 'Vis jobber'}
            bilder={n.icon === 'star' ? mem.data?.flatMap(m => m.assets.slice(0, 1).map(a => a.id)) : undefined} />
        </View>)}
        {[...grupper].map(([navn, liste]) => <View key={navn}>
          {(!notes.length || navn !== 'I dag') && <Periode navn={navn} />}
          {liste.map(a => <Rad key={a.id} icon="album" tittel={a.name} initial={a.ownerName?.[0]?.toUpperCase()}
            tekst={[a.ownerName, a.count === 1 ? '1 bilde' : a.count + ' bilder'].filter(Boolean).join(' · ')}
            bilder={a.coverAssetId ? [a.coverAssetId] : []} lenke="Vis delt album" href={albumSti(a.id)} />)}
        </View>)}
      </ScrollView>
      {visMeny && <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0005' }]} accessibilityViewIsModal>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Lukk menyen" onPress={() => setVisMeny(false)} />
        <View style={{ position: 'absolute', top: kant.top + 58, right: kant.right + 14, width: 206, borderRadius: 24, backgroundColor: '#353236', elevation: 8, padding: 6 }}>
          <Pressable accessibilityRole="menuitem" style={s.valg} onPress={() => { setVisMeny(false); oppdater(); }}>
            <Icon name="refresh" color={f.accentLight} /><T size={14}>Oppdater nå</T>
          </Pressable>
          <Pressable accessibilityRole="menuitem" style={s.valg} onPress={() => { setVisMeny(false); vis('/innstillinger'); }}>
            <Icon name="settings" color={f.accentLight} /><T size={14}>Innstillinger</T>
          </Pressable>
        </View>
      </View>}
    </View>
  );
}

const s = StyleSheet.create({
  ipadKort: { marginHorizontal: 16, marginBottom: 8, borderRadius: 22, overflow: 'hidden' },
  kort: { marginHorizontal: 14, marginBottom: 14, backgroundColor: '#2a282b', borderRadius: 26 },
  valg: { flexDirection: 'row', gap: 14, alignItems: 'center', padding: 14, minHeight: 54 },
  side: { flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? '100%' : 760, alignSelf: 'center' },
  topp: { paddingTop: Platform.OS === 'web' ? 16 : 0, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8 },
  knapp: { width: 44, height: 44 },
  snarveier: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  brikk: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 24, paddingHorizontal: 14, minHeight: 44 },
  omslag: { height: 28, width: 28, marginLeft: -7, borderRadius: 14, overflow: 'hidden' },
  periode: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 48 },
  rad: { flexDirection: 'row', gap: 16, paddingHorizontal: 16, paddingVertical: 20 },
  ikon: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 24 },
  bilder: { flexDirection: 'row', gap: 2, height: Platform.OS === 'web' ? 210 : 134, borderRadius: 24, overflow: 'hidden', marginVertical: 6 },
});
