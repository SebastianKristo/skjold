import { lagStil, useFarger } from '../../../../src/tema';
import { prov } from '../../../../src/prov';
import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../../src/api';
import { useQuery } from '../../../../src/hooks';
import { Screen } from '../../../../src/components/Screen';
import { Backdrop } from '../../../../src/components/Backdrop';
import { EpisodeRow } from '../../../../src/components/Podcast';
import { Icon } from '../../../../src/components/Icon';
import { toast } from '../../../../src/toast';
import { Button, Cover, ErrorView, Loading, T } from '../../../../src/components/ui';
import { player } from '../../../../src/player';
import { episodeTrack, progressOf } from '../../../../src/podcast';
import { AutoLagring } from '../../../../src/components/PodkastLagring';

/** Én podkast: stort bilde, Følg-knapp, beskrivelse og episodene (nyeste først). */
export default function PodcastScreen() {
  const s = useStil();
  const colors = useFarger();
  const { id } = useLocalSearchParams<{ id: string }>();
  const feedUrl = decodeURIComponent(id);
  const q = useQuery(() => api.podcastFeed(feedUrl), [feedUrl]);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [following, setFollowing] = useState<boolean | null>(null);
  const [more, setMore] = useState(false);
  const [antall, setAntall] = useState(100);
  const [filter, setFilter] = useState<'alle' | 'uhort'>('alle');
  const f = q.data;
  const subscribed = following ?? f?.subscribed ?? false;
  const size = Math.min(width * 0.5, 220);

  const episodes = (f?.episodes ?? []).map((e) => ({ ...e, progress: f?.progress[e.guid] ?? null }));
  const shown = filter === 'uhort' ? episodes.filter((e) => !progressOf(e)?.completed) : episodes;
  const toggleFollow = () => {
    const next = !subscribed;
    setFollowing(next);
    (next ? api.subscribePodcast(feedUrl) : api.unsubscribePodcast(feedUrl)).catch((e: Error) => { setFollowing(!next); toast(e.message); });
  };
  const playLatest = () => {
    const first = shown[0];
    if (first) player.playList(shown.slice(0, 20).map((e) => episodeTrack(e, f)), 0);
  };

  return (
    <Screen back bleed onRefresh={() => prov(api.podcastFeed(feedUrl, true).then(() => q.reload()))} refreshing={false}>
      <Backdrop coverId={f?.image ?? undefined} seed={feedUrl} height={insets.top + size + 260} />
      <View style={{ paddingTop: insets.top + 64, paddingHorizontal: 16, gap: 14 }}>
        {q.loading && !f ? <Loading /> : null}
        {q.error && !f ? <ErrorView message={q.error} onRetry={q.reload} /> : null}
        {f ? (
          <>
            <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-end' }}>
              <Cover coverId={f.image} seed={feedUrl} size={size} rounded={14} />
            </View>
            <View style={{ gap: 4 }}>
              <T weight="extrabold" size={28} style={{ letterSpacing: -0.6 }}>{f.title}</T>
              {f.author ? <T weight="semibold" color={`rgba(${colors.blekk},0.75)`}>{f.author}</T> : null}
              <T size={12} color={`rgba(${colors.blekk},0.6)`}>{[f.provider === 'podme' ? 'Podme' : 'Podkast', ...(f.categories ?? []).slice(0, 2), `${f.episodes.length} episoder`].join(' · ')}</T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Pressable onPress={toggleFollow} style={[s.follow, subscribed && s.following]} accessibilityRole="button">
                {subscribed ? <Icon name="check" size={16} color={colors.text} /> : null}
                <T weight="bold" size={14}>{subscribed ? 'Følger' : 'Følg'}</T>
              </Pressable>
              <View style={{ flex: 1 }} />
              <Pressable onPress={playLatest} style={s.playBig} accessibilityRole="button" accessibilityLabel="Spill nyeste episode">
                <Icon name="play" size={26} color={colors.bgDeep} />
              </Pressable>
            </View>
            {!api.lokal && (f.provider !== 'podme' || api.isAdmin) ? <AutoLagring feedUrl={feedUrl} podkast={f.title} /> : null}
            {f.description ? (
              <Pressable onPress={() => setMore((v) => !v)} accessibilityRole="button">
                <T size={14} color={colors.textDim} numberOfLines={more ? undefined : 3} style={{ lineHeight: 20 }}>{f.description}</T>
                {!more ? <T size={13} weight="bold" style={{ marginTop: 4 }}>Mer</T> : null}
              </Pressable>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['alle', 'uhort'] as const).map((k) => (
                <Pressable key={k} onPress={() => setFilter(k)} style={[s.chip, filter === k && { backgroundColor: colors.text }]} accessibilityRole="button">
                  <T size={13} weight="semibold" color={filter === k ? colors.bgDeep : colors.text}>{k === 'alle' ? 'Alle episoder' : 'Ikke hørt'}</T>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </View>
      <View style={{ marginTop: 6 }}>
        {shown.slice(0, antall).map((e) => <EpisodeRow key={e.guid} e={e} show={f!} queue={shown} />)}
        {shown.length > antall ? (
          <View style={{ alignItems: 'center', paddingVertical: 16 }}>
            <Button title={`Vis flere (${shown.length - antall} igjen)`} variant="secondary" onPress={() => setAntall((n) => n + 100)} />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  follow: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 16, borderRadius: 17, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.5)` },
  following: { borderColor: colors.teal, backgroundColor: 'rgba(61,214,198,0.15)' },
  playBig: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  chip: { height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.surface3, justifyContent: 'center' },
}));
