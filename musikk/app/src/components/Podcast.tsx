import { lagStil, useFarger } from '../tema';
import { Platform, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Icon } from './Icon';
import { Cover, T } from './ui';
import { showMenu, type MenuAction } from './Menu';
import { shareItem } from '../share';
import { toast } from '../toast';
import { api } from '../api';
import { go } from '../nav';
import { player, usePlayer } from '../player';
import { OFFLINE_SUPPORTED, offline } from '../offline';
import { DownloadedMark } from './OfflineButton';
import { progressOf, episodeTrack, formatEpisodeDate, formatEpisodeLength, saveEpisodeProgress, useEpisodeProgress } from '../podcast';
import type { PodcastEpisode, PodcastShow } from '../types';
import { lagreEpisode } from './PodkastLagring';

export const podcastPath = (feedUrl: string) => `/podcast/${encodeURIComponent(feedUrl)}`;

/** Kvadratisk podkastkort: bilde, navn og hvem som lager den. */
export function ShowCard({ show, size }: { show: PodcastShow; size: number }) {
  const s = useStil();
  const colors = useFarger();
  const open = () => go(podcastPath(show.feedUrl));
  const spillNyeste = async () => {
    try {
      const feed = await api.podcastFeed(show.feedUrl);
      const first = feed.episodes[0];
      if (!first) return toast('Ingen episoder tilgjengelig');
      await player.playList([episodeTrack(first, feed)]);
    } catch { toast('Kunne ikke spille episoden'); }
  };
  const hode = { title: show.title, subtitle: show.author ?? undefined, coverId: show.image ?? null, seed: show.feedUrl };
  // Samme ark som episodemenyen på alle plattformer, med store fliser øverst.
  const menu = () => showMenu({
    ...hode,
    quickStyle: 'tiles',
    quick: [
      { text: 'Spill nyeste', icon: 'play', onPress: spillNyeste },
      { text: 'Velg episode', icon: 'list', onPress: open },
    ],
    actions: [
      { text: 'Gå til podkast', icon: 'mic', detail: show.title, onPress: open },
    ],
  });
  return (
    <Pressable onPress={open} onLongPress={menu} style={{ width: size }} accessibilityRole="button" accessibilityLabel={show.title}>
      <View>
        <Cover coverId={show.image} seed={show.feedUrl} size={size} rounded={12} />
        {show.provider === 'podme' ? <View style={s.podme}><T size={10} weight="extrabold" color="#fff">PODME</T></View> : null}
        {show.feedUrl.startsWith('nrk:') ? <View style={[s.podme, { backgroundColor: '#1767CE' }]}><T size={10} weight="extrabold" color="#fff">NRK</T></View> : null}
        {show.unplayed ? (
          <View style={s.badge}><T size={11} weight="bold" color={colors.bgDeep}>{show.unplayed > 9 ? '9+' : show.unplayed}</T></View>
        ) : null}
      </View>
      <T weight="bold" size={13} numberOfLines={1} style={{ marginTop: 8 }}>{show.title}</T>
      {show.author ? <T size={12} color={colors.textDim} numberOfLines={1}>{show.author}</T> : null}
    </Pressable>
  );
}

type EpOpts = { show?: { title?: string; image?: string | null }; queue?: PodcastEpisode[]; showName?: boolean };

/** Avspilling, fremdrift og menyen for én episode (brukes av radene og kortene). */
export function useEpisode(e: PodcastEpisode, { show, queue, showName }: EpOpts = {}) {
  const st = usePlayer();
  const id = `podcast:${e.guid}`;
  const current = st.queue[st.index]?.id === id;
  const playingThis = current && st.playing;
  const p = useEpisodeProgress(e);
  const pos = current ? st.positionSec : p?.positionSec;
  const frac = e.durationSec && pos ? Math.min(1, pos / e.durationSec) : 0;
  const play = () => {
    if (current) return player.toggle();
    // Spill episoden, og de eldre episodene etter den.
    const list = queue ?? [e];
    const i = Math.max(0, list.findIndex((x) => x.guid === e.guid));
    player.playList(list.slice(i, i + 20).map((x) => episodeTrack(x, show)), 0);
  };
  const menu = () => episodeMenu(e, { show, showName });
  return { current, playingThis, p, pos, frac, play, menu, id };
}

export function episodeMenu(e: PodcastEpisode, { show, showName = true }: EpOpts = {}) {
  const p = progressOf(e);
  const id = `podcast:${e.guid}`;
  const t = episodeTrack(e, show);
  const mobile = Platform.OS === 'android' || Platform.OS === 'ios';
  const queueActions: MenuAction[] = [
    { text: 'Spill neste', icon: 'playNext', onPress: () => player.playNext(t) },
    { text: 'Legg i kø', icon: 'queue', onPress: () => player.addToQueue(t) },
  ];
  showMenu({
    title: e.title,
    subtitle: show?.title ?? e.show,
    coverId: mobile ? t.coverId ?? null : undefined,
    seed: e.feedUrl,
    quickStyle: 'tiles',
    quick: mobile ? [
      ...queueActions,
      { text: 'Del', icon: 'share', onPress: () => void shareItem({ kind: 'episode', title: t.title, artist: t.artist, image: t.coverId }) },
    ] : undefined,
    actions: [
      ...(mobile ? [] : queueActions),
      p?.completed
        ? { text: 'Merk som ikke hørt', icon: 'history', onPress: () => void saveEpisodeProgress({ guid: e.guid, feedUrl: e.feedUrl, positionSec: 0, durationSec: e.durationSec, completed: false }) }
        : { text: 'Merk som hørt', icon: 'check', onPress: () => void saveEpisodeProgress({ guid: e.guid, feedUrl: e.feedUrl, positionSec: e.durationSec ?? 1, durationSec: e.durationSec, completed: true }) },
      // Lagre: i mediemappen på serveren eller på telefonen.
      { text: OFFLINE_SUPPORTED && offline.trackStatus(id) === 'done' ? 'Lagret på telefonen …' : 'Lagre episoden …', icon: 'download', keepOpen: true, onPress: () => void lagreEpisode(e, show ?? { title: e.show }) },
      ...(showName ? [{ text: 'Gå til podkast', icon: 'mic' as const, detail: mobile ? t.artist : undefined, onPress: () => go(podcastPath(e.feedUrl)) }] : []),
    ],
  });
}

/** Episode i en liste: dato og lengde, tittel, kort beskrivelse, fremdrift og en avspillingsknapp. */
export function EpisodeRow({ e, show, queue, showName }: { e: PodcastEpisode } & EpOpts) {
  const s = useStil();
  const colors = useFarger();
  const { current, playingThis, p, pos, frac, play, menu, id } = useEpisode(e, { show, queue, showName });
  return (
    <Pressable onPress={play} onLongPress={menu} style={({ pressed }) => [s.ep, pressed && { backgroundColor: colors.surface }]} accessibilityRole="button" accessibilityLabel={`Spill ${e.title}`}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {showName ? <Cover coverId={e.image} seed={e.feedUrl} size={56} rounded={8} /> : null}
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <DownloadedMark trackId={id} />
            <T size={12} color={colors.textDim} numberOfLines={1} style={{ flexShrink: 1 }}>
              {[showName ? e.show : null, formatEpisodeDate(e.publishedAt)].filter(Boolean).join(' · ')}
            </T>
          </View>
          <T weight="bold" size={15} numberOfLines={2} color={current ? colors.accent : p?.completed ? colors.textDim : colors.text}>{e.title}</T>
          {e.description && !showName ? <T size={13} color={colors.textDim} numberOfLines={2}>{e.description}</T> : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 }}>
        <View style={[s.play, current && { backgroundColor: colors.accent }]}>
          <Icon name={playingThis ? 'pause' : 'play'} size={14} color={current ? colors.bgDeep : colors.text} />
        </View>
        {p?.completed && !current ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="check" size={14} color={colors.teal} />
            <T size={12} color={colors.teal} weight="semibold">Hørt</T>
          </View>
        ) : (
          <>
            {frac > 0 ? (
              <View style={s.track}><View style={[s.fill, { width: `${frac * 100}%` }]} /></View>
            ) : null}
            <T size={12} color={colors.textDim}>{formatEpisodeLength(e.durationSec, frac > 0 ? pos : undefined)}</T>
          </>
        )}
        <View style={{ flex: 1 }} />
        <Pressable onPress={menu} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Valg for ${e.title}`}>
          <Icon name="more" size={20} color={colors.textDim} />
        </Pressable>
      </View>
    </Pressable>
  );
}

/** «Nye episoder» (som Apple Podcasts): stort kort med bildet øverst, tittel, beskrivelse og avspillingsknapp. */
export function EpisodeCard({ e, width, queue, compact = false }: { compact?: boolean; e: PodcastEpisode; width: number; queue?: PodcastEpisode[] }) {
  const s = useStil();
  const colors = useFarger();
  const { current, playingThis, pos, frac, play, menu } = useEpisode(e, { queue, showName: true });
  const height = Math.round(width * (compact ? 4 / 3 : 1.32));
  const art = e.image ? api.imageUrl(e.image, 900) : undefined;
  return (
    <Pressable onPress={play} onLongPress={menu} style={{ width, height, borderRadius: compact ? 16 : 22, overflow: 'hidden', backgroundColor: colors.surface2 }} accessibilityRole="button" accessibilityLabel={`Spill ${e.title}`}>
      {art ? <Image source={{ uri: art }} style={StyleSheet.absoluteFill} blurRadius={Platform.OS === 'android' ? 25 : 60} contentFit="cover" cachePolicy="memory-disk" /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bgDeep + '73' }]} />
      {art ? <Image source={{ uri: art }} style={{ width, height: width }} contentFit="cover" cachePolicy="memory-disk" transition={200} /> : <View style={{ width, height: width }} />}
      <LinearGradient colors={[colors.bgDeep + '00', colors.bgDeep + '8C', colors.bgDeep + 'D9']} locations={[0.35, 0.55, 1]} style={StyleSheet.absoluteFill} />
      <View style={s.cardBody}>
        <Cover coverId={e.image} seed={e.feedUrl} size={compact ? 46 : 56} rounded={8} />
        <T size={compact ? 11 : 13} weight="semibold" color={`rgba(${colors.blekk},0.65)`} style={{ marginTop: 10 }} numberOfLines={1}>{[formatEpisodeDate(e.publishedAt), e.show].filter(Boolean).join(' · ')}</T>
        <T weight="extrabold" size={compact ? 15 : 18} numberOfLines={2} color={current ? colors.accent : colors.text} style={{ marginTop: 2, lineHeight: compact ? 18 : 22 }}>{e.title}</T>
        {e.description ? <T size={compact ? 13 : 14} color={`rgba(${colors.blekk},0.75)`} numberOfLines={compact ? 1 : 2} style={{ marginTop: 4, lineHeight: compact ? 16 : 19 }}>{e.description}</T> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
          <View style={[s.pill, compact && { height: 28, paddingHorizontal: 10, gap: 5 }]}>
            <Icon name={playingThis ? 'pause' : 'play'} size={15} />
            {frac > 0 ? <View style={s.pillTrack}><View style={[s.fill, { width: `${frac * 100}%`, backgroundColor: colors.text }]} /></View> : null}
            <T weight="bold" size={compact ? 13 : 14}>{formatEpisodeLength(e.durationSec, frac > 0 ? pos : undefined).replace(' igjen', '')}</T>
          </View>
          <View style={{ flex: 1 }} />
          <Pressable onPress={menu} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Valg for ${e.title}`}>
            <Icon name="more" size={22} color={`rgba(${colors.blekk},0.8)`} />
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

/** «Fortsett å spille»: omslag til venstre, tittel og en knapp med fremdrift og tid igjen. */
export function ContinueCard({ e, width }: { e: PodcastEpisode; width: number }) {
  const s = useStil();
  const colors = useFarger();
  const { current, playingThis, pos, frac, play, menu } = useEpisode(e, { showName: true });
  return (
    <Pressable onPress={play} onLongPress={menu} style={({ pressed }) => [{ width, flexDirection: 'row', gap: 14, alignItems: 'center' }, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`Fortsett ${e.title}`}>
      <Cover coverId={e.image} seed={e.feedUrl} size={104} rounded={10} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={13} weight="semibold" color={colors.textDim} numberOfLines={1}>{[formatEpisodeDate(e.publishedAt), e.show].filter(Boolean).join(' · ')}</T>
        <T weight="bold" size={16} numberOfLines={2} color={current ? colors.accent : colors.text} style={{ marginTop: 2, lineHeight: 20 }}>{e.title}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
          <View style={[s.pill, { backgroundColor: 'rgba(255,107,90,0.16)' }]}>
            <Icon name={playingThis ? 'pause' : 'play'} size={14} color={colors.accent} />
            <View style={s.pillTrack}><View style={[s.fill, { width: `${Math.max(0.04, frac) * 100}%` }]} /></View>
            <T weight="bold" size={13} color={colors.accent}>{formatEpisodeLength(e.durationSec, pos).replace(' igjen', '')}</T>
          </View>
          <View style={{ flex: 1 }} />
          <Pressable onPress={menu} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Valg for ${e.title}`}>
            <Icon name="more" size={20} color={colors.textDim} />
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  cardBody: { position: 'absolute', left: 16, right: 16, bottom: 16 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: `rgba(${colors.blekk},0.18)` },
  pillTrack: { width: 28, height: 4, borderRadius: 2, backgroundColor: `rgba(${colors.blekk},0.25)`, overflow: 'hidden' },
  podme: { position: 'absolute', left: 6, bottom: 6, paddingHorizontal: 6, height: 18, borderRadius: 4, backgroundColor: '#E5004B', justifyContent: 'center' },
  badge: { position: 'absolute', top: 6, right: 6, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  ep: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  play: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.3)`, alignItems: 'center', justifyContent: 'center' },
  track: { width: 56, height: 4, borderRadius: 2, backgroundColor: colors.surface3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent },
}));
