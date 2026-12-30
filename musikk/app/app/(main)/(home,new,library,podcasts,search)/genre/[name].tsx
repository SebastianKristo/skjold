import { useFarger } from '../../../../src/tema';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../../src/api';
import { useQuery } from '../../../../src/hooks';
import { player } from '../../../../src/player';
import { Screen } from '../../../../src/components/Screen';
import { AlbumCard } from '../../../../src/components/media';
import { tileColor } from '../../../../src/components/BrowseTile';
import { Button, Cover, ErrorView, Loading, T } from '../../../../src/components/ui';
import type { Album, Track } from '../../../../src/types';

/** Én sjanger: fargebanner med omslag, «Spill»/«Tilfeldig», og alle albumene på tvers av kildene. */
export default function GenreScreen() {
  const colors = useFarger();
  const { name: raw } = useLocalSearchParams<{ name: string }>();
  const name = decodeURIComponent(raw ?? '');
  const q = useQuery(() => api.genre(name), [name]);
  const [w, setW] = useState(0);
  const insets = useSafeAreaInsets();
  const small = w > 0 && w < 600;
  const coverS = small ? 64 : 96;
  const [busy, setBusy] = useState(false);
  const color = tileColor(q.data?.name ?? name);
  const albums = q.data?.albums ?? [];

  const play = async (shuffle: boolean) => {
    if (!albums.length) return;
    setBusy(true);
    try {
      const pick: Album[] = shuffle ? [...albums].sort(() => Math.random() - 0.5).slice(0, 8) : albums.slice(0, 6);
      const lists = await Promise.all(pick.map((a) => api.album(a.id).then((x) => x.tracks).catch(() => [] as Track[])));
      let tracks = lists.flat();
      if (shuffle) tracks = tracks.sort(() => Math.random() - 0.5);
      if (tracks.length) player.playList(tracks.slice(0, 120), 0);
    } finally {
      setBusy(false);
    }
  };

  const cols = w > 1100 ? 6 : w > 800 ? 5 : w > 560 ? 4 : 2;
  const card = w ? (w - 32 - 14 * (cols - 1)) / cols : 0;

  return (
    <Screen back bleed onRefresh={q.reload} refreshing={q.loading && Boolean(q.data)}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <LinearGradient colors={[color, color, `${color}00`]} locations={[0, 0.45, 1]} style={[s.banner, { paddingTop: insets.top + 64 }]}>
          <View style={[s.covers, { top: insets.top + 64, width: coverS * 2.2, height: coverS * 1.4 }]} pointerEvents="none">
            {albums.slice(0, 3).map((a, i) => (
              <Cover key={a.id} coverId={a.coverId} seed={a.id} size={coverS} rounded={8} style={[s.cover, { right: i * coverS * 0.45, top: i * 8, zIndex: 3 - i, transform: [{ rotate: `${(i - 1) * 6}deg` }] }]} />
            ))}
          </View>
          <T size={13} weight="semibold" color={`rgba(${colors.blekk},0.85)`}>Sjanger</T>
          <T weight="extrabold" size={small ? 34 : 38} numberOfLines={2} style={{ letterSpacing: -1.2, maxWidth: small ? '55%' : '62%' }}>{q.data?.name ?? name}</T>
          {q.data ? <T size={14} color={`rgba(${colors.blekk},0.85)`} style={{ marginTop: small ? 18 : 4 }}>{albums.length} album fra Navidrome, Jellyfin og Plex</T> : null}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
            <Button title="Spill" icon="play" onPress={() => play(false)} loading={busy} disabled={!albums.length} />
            <Button title="Tilfeldig" icon="shuffle" variant="secondary" onPress={() => play(true)} disabled={!albums.length || busy} />
          </View>
        </LinearGradient>

        {q.loading && !q.data ? <Loading /> : null}
        {q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : null}
        {card ? (
          <View style={s.grid}>
            {albums.map((a) => <AlbumCard key={a.id} album={a} size={card} />)}
          </View>
        ) : null}
        {q.data && !albums.length ? <T color={colors.textDim} style={{ padding: 16 }}>Ingen album i denne sjangeren.</T> : null}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  banner: { paddingHorizontal: 16, paddingTop: 22, paddingBottom: 26, minHeight: 190 },
  covers: { position: 'absolute', right: 26, top: 22, width: 200, height: 130 },
  cover: { position: 'absolute', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 8 } },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 16, paddingTop: 6 },
});
