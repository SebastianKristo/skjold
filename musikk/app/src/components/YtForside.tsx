import { StyleSheet, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../api';
import { playFromYouTube } from '../downloads';
import { useQuery } from '../hooks';
import { useContentWidth } from './Shell';
import { go } from '../nav';
import { player } from '../player';
import { lagStil, useFarger } from '../tema';
import type { DiscItem, RemoteItem } from '../types';
import { ytId } from '../forhaand';
import { useForhaand } from '../useForhaand';
import { ytDirekte } from '../ytDirekteValg';
import { DiscSongRow } from './Download';
import { ChartsShelf } from './HomeShelves';
import { Icon } from './Icon';
import { Loading, SectionHeader, T, TapPressable } from './ui';

export type Sang = RemoteItem & Partial<Pick<DiscItem, 'have' | 'track'>>;

/** Forsiden på YouTube Music-siden: store kort, topplister og forslag, før du har søkt. */
export function YtForside() {
  const q = useQuery(() => api.whatsNew(), []);
  const bredde = useContentWidth();
  const [norge, trender] = q.data?.charts ?? [];
  const store = (norge?.items ?? []) as Sang[];
  const kort = bredde >= 700 ? 210 : 168;
  const kolonner = bredde >= 1000 ? 3 : bredde >= 680 ? 2 : 1;
  useForhaand(store);
  const rader = (tittel: string, kicker: string, sanger: Sang[], id?: string) => sanger.length ? (
    <View key={tittel}>
      <SectionHeader title={tittel} kicker={kicker} action={id ? 'Vis alle' : undefined} onAction={id ? () => go(`/chart/${id}`) : undefined} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {sanger.slice(0, kolonner === 1 ? 6 : kolonner * 3).map((x) => <View key={x.url} style={{ width: `${100 / kolonner}%` }}><DiscSongRow item={x} /></View>)}
      </View>
    </View>
  ) : null;
  if (q.loading && !q.data) return <Loading />;
  return (
    <View>
      {store.length ? (
        <>
          <SectionHeader title={norge!.title} action="Vis alle" onAction={() => go(`/chart/${norge!.id}`)} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 14 }}>
            {store.slice(0, 10).map((x) => <StortKort key={x.url} sang={x} bredde={kort} />)}
          </ScrollView>
        </>
      ) : null}
      {(q.data?.because ?? []).map((b) => rader(b.title, 'Artister fans også liker', b.items as Sang[]))}
      {trender ? rader(trender.title, 'Mest populært akkurat nå', trender.items as Sang[], trender.id) : null}
      <ChartsShelf />
    </View>
  );
}

/** Beste treff i søket: stort omslag, fargene derfra bak, og en tydelig spillknapp. */
export function Topptreff({ sang, onPress }: { sang: Sang; onPress?: () => void }) {
  const s = useStil();
  const kilde = bildekilde(sang, 220);
  const id = ytId(sang.url);
  return (
    <TapPressable onPress={onPress ?? (() => void playFromYouTube(sang))} onPressIn={(!sang.have || api.lokal) && id ? () => { api.ytWarm([id]); void ytDirekte.finn(`youtube:${id}`); } : undefined}
      style={[s.kort, s.topp]} accessibilityRole="button" accessibilityLabel={`Spill ${sang.title} av ${sang.artist}${sang.have ? '' : ' fra YouTube Music'}`}>
      <Farge kilde={kilde} />
      {kilde ? <Image source={kilde} style={s.toppbilde} contentFit="cover" cachePolicy="memory-disk" /> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <T size={12} weight="semibold" color="rgba(250,250,250,0.78)">{sang.have && !(api.lokal && sang.track?.id.startsWith('youtube:')) ? 'I biblioteket ditt' : 'YouTube Music'}</T>
        <T weight="extrabold" size={20} numberOfLines={2} color="#FAFAFA">{sang.title}</T>
        <T size={13} numberOfLines={1} color="rgba(250,250,250,0.78)">{sang.artist}</T>
      </View>
      <View style={s.knapp}><Icon name="play" size={21} color="#0B0B0C" /></View>
    </TapPressable>
  );
}

function bildekilde(sang: Sang, str: number) {
  const uri = sang.track?.coverId ? api.coverUrl(sang.track.coverId, 600) : sang.thumbnail ? api.imageUrl(sang.thumbnail, str * 2) : undefined;
  return uri ? { uri, cacheKey: api.imageKey(uri) } : undefined;
}

/** Omslaget, kraftig uskarpt og mørkere, så lys tekst alltid kan leses. */
function Farge({ kilde }: { kilde?: { uri: string } }) {
  return (
    <>
      {kilde ? <Image source={kilde} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.6 }] }]} blurRadius={30} contentFit="cover" cachePolicy="memory-disk" /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.46)' }]} />
    </>
  );
}

/** Høyt kort: omslaget øverst, og fargene derfra videre under teksten. */
function StortKort({ sang, bredde }: { sang: Sang; bredde: number }) {
  const s = useStil();
  const colors = useFarger();
  const kilde = bildekilde(sang, bredde);
  const min = sang.have ? sang.track : undefined;
  return (
    <TapPressable onPress={() => min ? player.playList([min]) : void playFromYouTube(sang)} style={[s.kort, { width: bredde }]}
      accessibilityRole="button" accessibilityLabel={`Spill ${sang.title} av ${sang.artist}${min ? '' : ' fra YouTube Music'}`}>
      <Farge kilde={kilde} />
      <View style={{ width: bredde, height: bredde, backgroundColor: colors.surface3 }}>
        {kilde ? <Image source={kilde} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" /> : null}
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.42)']} locations={[0.6, 1]} style={StyleSheet.absoluteFill} />
        <View style={s.spill}><Icon name="play" size={19} color="#0B0B0C" /></View>
      </View>
      <View style={s.tekst}>
        <T weight="bold" size={15} numberOfLines={1} color="#FAFAFA">{sang.title}</T>
        <T size={13} numberOfLines={1} color="rgba(250,250,250,0.78)">{sang.artist}</T>
      </View>
    </TapPressable>
  );
}

const useStil = lagStil((colors) => StyleSheet.create({
  kort: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#2A2A2E', borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.12)` },
  topp: { marginHorizontal: 16, marginTop: 14, padding: 14, gap: 14, flexDirection: 'row', alignItems: 'center' },
  toppbilde: { width: 96, height: 96, borderRadius: 12 },
  knapp: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#FAFAFA', alignItems: 'center', justifyContent: 'center' },
  spill: { position: 'absolute', right: 10, bottom: 10, width: 40, height: 40, borderRadius: 20, backgroundColor: '#FAFAFA', alignItems: 'center', justifyContent: 'center' },
  tekst: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 13, gap: 2 },
}));
