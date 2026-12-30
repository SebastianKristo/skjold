import { lagStil, useFarger } from '../../../src/tema';
import { useState } from 'react';
import { useLibraryVersion } from '../../../src/libraryVersion';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../../../src/api';
import { useQuery } from '../../../src/hooks';
import { go } from '../../../src/nav';
import { Screen } from '../../../src/components/Screen';
import { AlbumRow, TrackRow } from '../../../src/components/media';
import { BrowseTile, tileColor } from '../../../src/components/BrowseTile';
import { player } from '../../../src/player';
import { DiscAlbumCard, DiscSongRow } from '../../../src/components/Download';
import { Cover, ErrorView, Loading, SectionHeader, T } from '../../../src/components/ui';
import type { Album, RemoteItem } from '../../../src/types';

// Nytt (som «Nytt» i Apple Music): store kort med det som nettopp kom inn i biblioteket,
// nye utgivelser fra artistene du hører på, og det Smart nedlasting har hentet til deg.

export default function NewScreen() {
  const colors = useFarger();
  const libVersion = useLibraryVersion();
  const q = useQuery(() => api.whatsNew(), [libVersion]);
  const [w, setW] = useState(0);
  const d = q.data;
  const featured = (d?.added ?? []).slice(0, 6);
  const rest = (d?.added ?? []).slice(6);
  const cardW = w ? Math.min(w - 48, w >= 900 ? (w - 32 - 2 * 20) / 2.3 : 620) : 0;
  const cols = w >= 1000 ? 3 : w >= 680 ? 2 : 1;
  const colW = w ? (w - 8 * (cols - 1)) / cols : 0;
  // Mobil: 8 sanger i hver liste (én kolonne), iPad/web: 4 rader i 2–3 kolonner.
  const rows = cols === 1 ? 8 : cols * 4;
  const picks = (d?.forYou ?? []).filter((p) => p.kind === 'song').slice(0, rows);

  return (
    <Screen title="Nytt" omslagslys onRefresh={q.reload} refreshing={q.loading && Boolean(d)}>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {q.loading && !d ? <Loading /> : null}
        {q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : null}

        {featured.length && cardW ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardW + 20} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: 16, gap: 20, paddingTop: 8 }}>
            {featured.map((a) => <Feature key={a.id} album={a} width={cardW} />)}
          </ScrollView>
        ) : null}

        {d?.fromArtists.length ? (
          <>
            <SectionHeader title="Nytt fra artistene dine" kicker="Utgitt i år og i fjor" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 16 }}>
              {d.fromArtists.map((x) => <DiscAlbumCard key={x.url} item={x} size={w >= 700 ? 190 : 150} />)}
            </ScrollView>
          </>
        ) : null}

        {picks.length && colW ? (
          <>
            <SectionHeader title="Hentet til deg" kicker={d?.profile.length ? `Fordi du hører på ${d.profile.slice(0, 3).map((p) => p.artist).join(', ')}` : 'Smart nedlasting'} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 }}>
              {picks.map((p) => {
                const item: RemoteItem = { kind: 'song', title: p.title, artist: p.artist, url: p.url, thumbnail: p.thumbnail, requested: true };
                return (
                  <View key={p.url} style={{ width: colW }}>
                    <DiscSongRow item={item} subtitle={`${p.artist} · ${p.reason}`} />
                  </View>
                );
              })}
            </View>
          </>
        ) : null}

        {(d?.charts ?? []).slice(0, 1).map((c) => (
          <SongGrid key={c.id} title={c.title} kicker="Fra YouTube Music" items={c.items.slice(0, rows)} cols={cols} colW={colW} onMore={() => go(`/chart/${c.id}`)} />
        ))}

        {(d?.because ?? []).map((b) => (
          <SongGrid key={b.title} title={b.title} kicker="Artister fans også liker" items={b.items.slice(0, rows)} cols={cols} colW={colW} />
        ))}

        {(d?.moreFrom ?? []).map((m) => (
          <View key={m.title}>
            <SectionHeader title={m.title} kicker="Fra biblioteket ditt" />
            <AlbumRow albums={m.albums} size={w >= 700 ? 190 : 150} />
          </View>
        ))}

        {d?.forgotten?.length && colW ? (
          <>
            <SectionHeader title="Glemte favoritter" kicker="Du hørte mye på disse før" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 }}>
              {d.forgotten.slice(0, rows).map((t, i, arr) => (
                <View key={t.id} style={{ width: colW }}>
                  <TrackRow track={t} onPress={() => player.playList(arr, i)} />
                </View>
              ))}
            </View>
          </>
        ) : null}

        {(d?.charts ?? []).slice(1).map((c) => (
          <SongGrid key={c.id} title={c.title} kicker="Fra YouTube Music" items={c.items.slice(0, rows)} cols={cols} colW={colW} onMore={() => go(`/chart/${c.id}`)} />
        ))}

        {d?.genres?.length && w ? (
          <>
            <SectionHeader title="Utforsk sjangre" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 16 }}>
              {d.genres.slice(0, w >= 700 ? 8 : 6).map((g) => {
                const gc = w > 880 ? 4 : w > 600 ? 3 : 2;
                const tw = (w - 32 - 14 * (gc - 1)) / gc;
                return <BrowseTile key={g.name} title={g.name} color={tileColor(g.name)} coverId={g.coverIds[0]} width={tw} height={Math.round(tw * 0.56)} onPress={() => go(`/genre/${encodeURIComponent(g.name)}`)} />;
              })}
            </View>
          </>
        ) : null}

        {d?.rediscover?.length ? (
          <>
            <SectionHeader title="Gjenoppdag" kicker="Tilfeldige album fra samlingen din" />
            <AlbumRow albums={d.rediscover} size={w >= 700 ? 190 : 150} />
          </>
        ) : null}

        {rest.length ? (
          <>
            <SectionHeader title="Nylig lagt til" />
            <AlbumRow albums={rest} size={w >= 700 ? 190 : 150} />
          </>
        ) : null}

        {d && !featured.length && !d.fromArtists.length && !picks.length ? (
          <T color={colors.textDim} style={{ padding: 20 }}>Ingenting nytt ennå. Legg til musikk på serverne, eller slå på Smart nedlasting i Innstillinger.</T>
        ) : null}
      </View>
    </Screen>
  );
}

/** Sanger i kolonner (Apple Music «Populære låter»): det du ikke har spilles fra YouTube Music. */
function SongGrid({ title, kicker, items, cols, colW, onMore }: { title: string; kicker?: string; items: RemoteItem[]; cols: number; colW: number; onMore?: () => void }) {
  if (!items.length || !colW) return null;
  return (
    <>
      <SectionHeader title={title} kicker={kicker} action={onMore ? 'Vis alle' : undefined} onAction={onMore} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 }}>
        {items.map((it) => (
          <View key={it.url} style={{ width: colW }}>
            <DiscSongRow item={it} />
          </View>
        ))}
      </View>
    </>
  );
}

/** Stort kort: kicker og tittel over, omslaget fylt ut med sin egen uskarpe bakgrunn under. */
function Feature({ album, width }: { album: Album; width: number }) {
  const s = useStil();
  const colors = useFarger();
  const h = Math.round(width * 0.62);
  const uri = album.coverId ? api.coverUrl(album.coverId, 600) : undefined;
  const days = album.addedAt ? Math.floor((Date.now() - Date.parse(album.addedAt)) / 86400_000) : null;
  const kicker = days === null ? 'NYTT I BIBLIOTEKET' : days < 1 ? 'LAGT TIL I DAG' : days < 2 ? 'LAGT TIL I GÅR' : days < 8 ? `LAGT TIL FOR ${days} DAGER SIDEN` : 'NYTT I BIBLIOTEKET';
  return (
    <Pressable onPress={() => go(`/album/${encodeURIComponent(album.id)}`)} style={({ pressed }) => [{ width }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${album.title} av ${album.artist}`}>
      <T size={12} weight="bold" color={colors.textDim} style={{ letterSpacing: 0.6 }}>{kicker}</T>
      <T weight="bold" size={22} numberOfLines={1} style={{ marginTop: 2 }}>{album.title}</T>
      <T size={20} color={colors.textDim} numberOfLines={1}>{album.artist}</T>
      <View style={[s.card, { height: h, marginTop: 12 }]}>
        {uri ? <Image source={{ uri }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.4 }] }]} blurRadius={40} contentFit="cover" /> : null}
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)']} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', right: 20, top: 20, bottom: 20, justifyContent: 'center' }}>
          <Cover coverId={album.coverId} seed={album.id} size={h - 40} rounded={8} style={s.shadow} />
        </View>
        <View style={{ position: 'absolute', left: 18, bottom: 16, right: h + 10 }}>
          {album.year ? <T size={14} weight="semibold" color={`rgba(${colors.blekk},0.85)`}>{album.year}</T> : null}
          {album.genre ? <T size={14} color={`rgba(${colors.blekk},0.75)`} numberOfLines={1}>{album.genre}</T> : null}
        </View>
      </View>
    </Pressable>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  card: { borderRadius: 16, overflow: 'hidden', backgroundColor: colors.surface2, borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.12)` },
  shadow: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 10 } },
}));
