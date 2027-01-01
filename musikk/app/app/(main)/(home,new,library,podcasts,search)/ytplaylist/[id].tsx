import { bildeKilde } from '../../../../src/bildeKilde';
import { lagStil, useFarger } from '../../../../src/tema';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../../src/api';
import { download, youtubeTrack } from '../../../../src/downloads';
import { saveAsPlaylist } from '../../../../src/saveAsPlaylist';
import { useQuery } from '../../../../src/hooks';
import { player, usePlayerValue } from '../../../../src/player';
import { valgBunn } from '../../../../src/valgbunn';
import { toast } from '../../../../src/toast';
import { Screen } from '../../../../src/components/Screen';
import { DiscSongRow } from '../../../../src/components/Download';
import { Icon } from '../../../../src/components/Icon';
import { ErrorView, Loading, T } from '../../../../src/components/ui';
import { Glass } from '../../../../src/components/Glass';
import { NATIVE_TABS } from '../../../../src/nav';
import { useBottomInset } from '../../../../src/components/Shell';
import { select, success } from '../../../../src/haptics';
import type { DiscItem, Track } from '../../../../src/types';

// En offentlig spilleliste fra YouTube Music (fra søket). Det du har spilles fra serverne dine, resten
// strømmes fra YouTube Music. «Last ned» sender hele lista til Yubal, så den havner i biblioteket.

const asTrack = (x: DiscItem): Track | null => (x.have && x.track ? x.track : youtubeTrack(x));

export default function YouTubePlaylistScreen() {
  const s = useStil();
  const colors = useFarger();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => api.ytPlaylist(id), [id]);
  const insets = useSafeAreaInsets();
  const shellBottom = useBottomInset();
  const harSpor = usePlayerValue((x) => x.queue.length > 0);
  // Velg bare noen av sangene (hold inne på en sang) og last ned dem.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const selecting = picked.size > 0;
  const p = q.data;
  const items = p?.items ?? [];
  const have = items.filter((x) => x.have).length;
  const queue = items.map(asTrack).filter((t): t is Track => Boolean(t));

  const play = async (start = 0, shuffle = false) => {
    if (!queue.length) return;
    const list = shuffle ? [...queue].sort(() => Math.random() - 0.5) : queue;
    const first = list[start];
    // Spill med en gang; serveren slår opp YouTube-strømmen mens avspillingen starter (feil vises som melding).
    player.playList(list, start);
    if (first?.id.startsWith('youtube:')) api.ytPrepare(first.id.slice('youtube:'.length)).catch((e) => toast(`Fikk ikke spilt fra YouTube Music: ${(e as Error).message}`));
  };

  const missing = items.filter((x) => !x.have);
  const toggle = (url: string) => setPicked((cur) => {
    const next = new Set(cur);
    if (next.has(url)) next.delete(url); else next.add(url);
    return next;
  });
  const downloadPicked = () => {
    const list = missing.filter((x) => picked.has(x.url));
    if (!list.length) return;
    success();
    list.forEach((x) => download({ ...x, kind: 'song' }));
    toast(`${list.length} ${list.length === 1 ? 'sang' : 'sanger'} sendt til Yubal – havner i biblioteket når de er lastet ned.`);
    setPicked(new Set());
  };

  return (
    <View style={{ flex: 1 }}>
    <Screen back bleed onRefresh={q.reload} extraBottom={selecting ? 66 : 0}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 440, overflow: 'hidden' }}>
        {p?.thumbnail ? <Image source={bildeKilde(p.thumbnail, 160)} style={StyleSheet.absoluteFill} blurRadius={40} /> : null}
        <LinearGradient colors={[colors.bg + '59', colors.bg]} style={StyleSheet.absoluteFill} />
      </View>
      <View style={{ paddingTop: insets.top + 64, paddingHorizontal: 20, alignItems: 'center' }}>
        {p?.thumbnail ? <Image source={bildeKilde(p.thumbnail, 900)} style={s.cover} cachePolicy="memory-disk" /> : <View style={[s.cover, { backgroundColor: colors.surface3 }]} />}
        <T weight="extrabold" size={28} style={{ letterSpacing: -0.8, marginTop: 18, textAlign: 'center' }}>{p?.title ?? ''}</T>
        {p ? (
          <T size={13} color={`rgba(${colors.blekk},0.75)`} style={{ marginTop: 6, textAlign: 'center' }}>
            {/youtube/i.test(p.owner) ? 'YouTube Music' : `${p.owner} · YouTube Music`} · {items.length} sanger{have ? ` · du har ${have}` : ''}
          </T>
        ) : null}
        <View style={s.actions}>
          <Pressable onPress={() => { if (p) { download({ kind: 'album', title: p.title, artist: p.owner, url: p.url }); toast('Sendt til Yubal – sangene havner i biblioteket når de er lastet ned.'); } }} disabled={!p || p.requested} style={[s.pill, (!p || p.requested) && { opacity: 0.5 }]} accessibilityRole="button">
            <Icon name="download" size={18} />
            <T weight="bold" size={14}>{p?.requested ? 'I kø hos Yubal' : 'Last ned'}</T>
          </Pressable>
          <Pressable onPress={() => p && saveAsPlaylist(p.title, items)} disabled={!p} style={[s.round, !p && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Lagre som spilleliste">
            <Icon name="plusCircle" size={22} />
          </Pressable>
          <Pressable onPress={() => void play(0, true)} disabled={!queue.length} style={[s.pill, !queue.length && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Tilfeldig">
            <Icon name="shuffle" size={18} />
          </Pressable>
          <Pressable onPress={() => void play(0)} disabled={!queue.length} style={[s.play, !queue.length && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Spill av">
            <Icon name="play" size={26} color={colors.bgDeep} />
          </Pressable>
        </View>
      </View>
      {q.loading && !p ? <Loading /> : null}
      {q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : null}
      <View style={{ marginTop: 12 }}>
        {items.map((x) => (
          <DiscSongRow key={x.url} item={x}
            onPlayAny={() => void play(Math.max(0, queue.findIndex((t) => t.id === asTrack(x)?.id)))}
            onLongPress={x.have ? undefined : () => { select(); toggle(x.url); }}
            {...(selecting && !x.have ? { picked: picked.has(x.url), onPick: () => toggle(x.url) } : null)}
          />
        ))}
      </View>
    </Screen>
    {selecting ? (
      <View pointerEvents="box-none" style={[s.selectWrap, { bottom: NATIVE_TABS ? valgBunn({ innerst: insets.bottom, vindu: initialWindowMetrics?.insets.bottom ?? 34, harSpor, pad: Platform.OS === 'ios' && Platform.isPad }) : shellBottom + 12 }]}>
        <Glass radius={24} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(26,26,26,0.92)'} style={s.selectBar}>
          <Pressable onPress={() => setPicked(new Set())} hitSlop={8} style={s.selectX} accessibilityRole="button" accessibilityLabel="Avbryt valg">
            <Icon name="close" size={17} />
          </Pressable>
          <T weight="bold" size={15} numberOfLines={1} style={{ flex: 1 }}>{picked.size} {picked.size === 1 ? 'sang' : 'sanger'}</T>
          <Pressable onPress={() => { select(); setPicked(picked.size === missing.length ? new Set() : new Set(missing.map((x) => x.url))); }} style={s.selectBtn} accessibilityRole="button">
            <T weight="semibold" size={14}>{picked.size === missing.length ? 'Ingen' : 'Alle'}</T>
          </Pressable>
          <Pressable onPress={downloadPicked} style={[s.selectBtn, s.selectPrimary]} accessibilityRole="button" accessibilityLabel={`Last ned ${picked.size} sanger`}>
            <Icon name="download" size={17} color={colors.bgDeep} />
            <T weight="bold" size={14} color={colors.bgDeep}>Last ned</T>
          </Pressable>
        </Glass>
      </View>
    ) : null}
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  cover: { width: 220, height: 220, borderRadius: 14, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18 },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.35)`, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.35)` },
  selectWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 12 },
  selectBar: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 6, alignSelf: 'stretch', maxWidth: 520, width: '100%' },
  selectX: { width: 40, height: 40, borderRadius: 20, backgroundColor: `rgba(${colors.blekk},0.1)`, alignItems: 'center', justifyContent: 'center' },
  selectBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: `rgba(${colors.blekk},0.12)` },
  selectPrimary: { backgroundColor: colors.accent },
  play: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
}));
