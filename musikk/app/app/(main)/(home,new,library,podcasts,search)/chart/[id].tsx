import { lagStil, useFarger } from '../../../../src/tema';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../../src/api';
import { download } from '../../../../src/downloads';
import { saveAsPlaylist } from '../../../../src/saveAsPlaylist';
import { useQuery } from '../../../../src/hooks';
import { player } from '../../../../src/player';
import { Screen } from '../../../../src/components/Screen';
import { DiscSongRow } from '../../../../src/components/Download';
import { Icon } from '../../../../src/components/Icon';
import { ErrorView, Loading, T } from '../../../../src/components/ui';
import type { Track } from '../../../../src/types';

// En toppliste (Topp 100 Norge osv.). Det du har spilles fra serverne dine; resten kan lastes ned med Yubal.

export default function ChartScreen() {
  const s = useStil();
  const colors = useFarger();
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => api.chart(id), [id]);
  const insets = useSafeAreaInsets();
  const c = q.data;
  const playable = (c?.items ?? []).filter((x) => x.have && x.track).map((x) => x.track!) as Track[];
  const missing = (c?.items ?? []).filter((x) => !x.have && !x.requested);
  const covers = (c?.items ?? []).slice(0, 4).map((x) => x.thumbnail).filter(Boolean) as string[];

  return (
    <Screen back bleed onRefresh={q.reload}>
      <LinearGradient colors={[c?.color ?? colors.accent, colors.bg]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 420 }} />
      <View style={{ paddingTop: insets.top + 64, paddingHorizontal: 20 }}>
        <View style={s.mosaic}>
          {covers.map((u, i) => <Image key={i} source={{ uri: u }} style={{ width: 120, height: 120 }} />)}
        </View>
        <T weight="extrabold" size={30} style={{ letterSpacing: -1, marginTop: 20 }}>{c?.name ?? ''}</T>
        {c ? (
          <T size={13} color={`rgba(${colors.blekk},0.75)`} style={{ marginTop: 6 }}>
            YouTube Music · {c.items.length} sanger · du har {playable.length}
          </T>
        ) : null}
        <View style={s.actions}>
          {missing.length ? (
            <Pressable onPress={() => missing.forEach((x) => download(x))} style={s.pill} accessibilityRole="button">
              <Icon name="download" size={18} />
              <T weight="bold" size={14}>Last ned {missing.length} som mangler</T>
            </Pressable>
          ) : null}
          <Pressable onPress={() => c && saveAsPlaylist(c.name, c.items)} disabled={!c} style={[s.round, !c && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Lagre som spilleliste">
            <Icon name="plusCircle" size={22} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => playable.length && player.playList(playable, 0)} disabled={!playable.length} style={[s.play, !playable.length && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel="Spill det du har">
            <Icon name="play" size={26} color={colors.bgDeep} />
          </Pressable>
        </View>
      </View>
      {q.loading && !c ? <Loading /> : null}
      {q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : null}
      <View style={{ marginTop: 10 }}>
        {c?.items.map((x) => (
          <DiscSongRow
            key={x.url}
            item={x}
            subtitle={`${x.rank}. ${x.artist}`}
            onPlay={() => x.track && player.playList(playable, Math.max(0, playable.findIndex((t) => t.id === x.track!.id)))}
          />
        ))}
      </View>
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  mosaic: { width: 240, height: 240, flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'center', borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surface3, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.35)` },
  round: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.35)`, alignItems: 'center', justifyContent: 'center' },
  play: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
}));
