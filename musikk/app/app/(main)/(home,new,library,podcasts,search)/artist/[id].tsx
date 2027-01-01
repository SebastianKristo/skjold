import { bildeKilde } from '../../../../src/bildeKilde';
import { lagStil, useFarger } from '../../../../src/tema';
import { useWebPath } from '../../../../src/webPath';
import { artistLager } from '../../../../src/artistLager';
import { artistPublikum } from '../../../../src/artistTall';
import { useState } from 'react';
import { useLibraryVersion } from '../../../../src/libraryVersion';
import { shareItem } from '../../../../src/share';
import { Platform, ScrollView, Share, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { go } from '../../../../src/nav';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../../src/api';
import { SisteSanger } from '../../../../src/components/SisteSanger';
import { nyesteAlbum } from '../../../../src/sisteSanger';
import { bibliotekLager, useLibraryPage, useSvar } from '../../../../src/hooks';
import { player } from '../../../../src/player';
import { Screen } from '../../../../src/components/Screen';
import { ArtistForlengelse, Backdrop } from '../../../../src/components/Backdrop';
import { AlbumCard } from '../../../../src/components/media';
import { DiscAlbumCard, DiscSongRow } from '../../../../src/components/Download';
import { Icon } from '../../../../src/components/Icon';
import { Cover, ErrorView, Loading, T, noteScroll } from '../../../../src/components/ui';
import type { Album, Track } from '../../../../src/types';

// Artistside som i YT Music: stort artistbilde som glir over i svart, navnet nederst i bildet,
// «Bland» og stor avspillingsknapp, så Populære sanger, Album og Singler. Det du mangler har nedlastingsknapp.

export default function ArtistScreen() {
  const s = useStil();
  const colors = useFarger();
  const { id } = useLocalSearchParams<{ id: string }>();
  const libVersion = useLibraryVersion();
  const { cache } = bibliotekLager(libVersion);
  const lager = artistLager.forBibliotek(api, libVersion);
  const lagret = lager.les(id);
  const full = useSvar(JSON.stringify([id, libVersion]), () => lager.hent(id, () => api.artist(id)), [], true, false);
  const quick = useLibraryPage(JSON.stringify(['artist:kort', id]), () => api.artist(id, true), !lagret && !full.data);
  const a = full.data ?? lagret ?? quick.data;
  useWebPath(a?.webPath);
  const oppdater = () => { lager.glem(id); full.reload(); };
  const similar = useLibraryPage(JSON.stringify(['similar', a?.id, a?.name]), () => api.similarArtists(a!.id, a!.name), !!a);
  const venter = !lagret && !full.data && full.loading;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // iPad og brede vinduer (Apple Music): artistbildet over hele toppen, navnet og knappene midt på.
  const wide = width >= 700;
  const [allSongs, setAllSongs] = useState(false);
  const [busy, setBusy] = useState(false);
  const disc = a?.discography;
  const nye = nyesteAlbum(a?.albums ?? []);
  const siste = useLibraryPage(JSON.stringify(['latest', id, libVersion, nye.map(x => [x.id, x.year])]), async () => {
    const lister = await Promise.all(nye.map(async al => {
      // Samme nøkkel og svar som albumsiden. Gjenbruk spor som allerede er hentet.
      const key = JSON.stringify(['album', undefined, al.id]);
      const album = cache.les<{ tracks: Track[] }>(key) ?? await cache.hent(key,
        async () => ({ ...await api.album(al.id), fromPhone: false }), api.serverUrl).catch(() => null);
      return (album?.tracks ?? []).map(t => ({ ...t, year: t.year || al.year }));
    }));
    return lister.flat();
  }, nye.length > 0);
  const publikum = artistPublikum(disc?.audience);
  const bilde = { image: disc?.thumbnail, coverId: a?.coverId ?? a?.albums[0]?.coverId };
  // Som Apple Music: bildet tar omtrent halve skjermen på iPad/Mac (ikke hele), mer på mobil.
  const heroH = wide ? Math.round(Math.min(height * 0.58, width * 0.62, 640)) : Math.min(width * 1.05, 560) + insets.top;

  // Album i biblioteket som ikke fantes i YouTube Music-katalogen, vises også.
  const matched = new Set(disc?.albums.concat(disc.singles).map((x) => x.localId).filter(Boolean));
  const extraLocal = (a?.albums ?? []).filter((al) => !matched.has(al.id));
  const songs = disc?.songs ?? [];
  const myCount = (title: string) => a?.listening?.tracks[title.toLowerCase()] ?? 0;
  const playable = songs.filter((x) => x.have && x.track).map((x) => x.track!);
  const owned = disc ? disc.albums.concat(disc.singles).filter((x) => x.have).length : a?.albums.length ?? 0;
  const total = disc ? disc.albums.length + disc.singles.length : a?.albums.length ?? 0;

  /** Alt du har av artisten: sangene fra alle albumene i biblioteket. */
  const allTracks = async (): Promise<Track[]> => {
    const lists = await Promise.all((a?.albums ?? []).map((al: Album) => api.album(al.id).then((x) => x.tracks).catch(() => [] as Track[])));
    const flat = lists.flat();
    return flat.length ? flat : playable;
  };
  const playAll = async (shuffle: boolean) => {
    setBusy(true);
    try {
      const list = await allTracks();
      if (!list.length) return;
      if (shuffle !== player.state.shuffle) await player.toggleShuffle();
      player.playList(list, shuffle ? Math.floor(Math.random() * list.length) : 0);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen back bleed onRefresh={oppdater} refreshing={!!full.data && full.loading}
      refreshBackground={a && Platform.OS === 'ios' ? <ArtistForlengelse {...bilde} height={heroH} /> : null}
      items={a ? [{ label: 'Del', icon: 'share', sf: 'square.and.arrow.up', onPress: () => shareItem({ kind: 'artist', title: a.name }) }] : undefined}>
      {a ? <Backdrop {...bilde} seed={a.id} height={heroH} sharp /> : null}
      <View style={{ height: heroH - (wide ? 200 : 150) }} />
      {!a && (full.loading || quick.loading) ? <Loading /> : null}
      {!a && full.error && !quick.loading ? <ErrorView message={full.error} onRetry={oppdater} /> : null}

      {a && wide ? (
        <View style={{ alignItems: 'center', paddingHorizontal: 32 }}>
          <T weight="extrabold" size={(disc?.name ?? a.name).length > 16 ? 44 : 64} numberOfLines={2} adjustsFontSizeToFit style={{ letterSpacing: 3, textTransform: 'uppercase', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 18 }}>{disc?.name ?? a.name}</T>
          <T size={15} weight="semibold" color={`rgba(${colors.blekk},0.8)`} style={{ marginTop: 6, textAlign: 'center' }}>
            {[publikum, disc ? `Du har ${owned} av ${total} utgivelser` : `${a.albums.length} album i biblioteket`, a.listening?.plays ? `${a.listening.plays} avspillinger av deg` : null].filter(Boolean).join(' · ')}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 26, marginTop: 20 }}>
            <Pressable onPress={() => playAll(true)} disabled={busy} style={s.roundGlass} accessibilityRole="button" accessibilityLabel="Bland">
              <Icon name="shuffle" size={24} />
            </Pressable>
            <Pressable onPress={() => playAll(false)} disabled={busy} style={({ pressed }) => [s.bigPlay, pressed && { transform: [{ scale: 0.95 }] }]} accessibilityRole="button" accessibilityLabel={`Spill ${a.name}`}>
              <Icon name="play" size={40} color="#0B0B0C" />
            </Pressable>
            <Pressable onPress={() => shareItem({ kind: 'artist', title: a.name })} style={s.roundGlass} accessibilityRole="button" accessibilityLabel="Del">
              <Icon name="share" size={22} />
            </Pressable>
          </View>
        </View>
      ) : a ? (
        <View style={{ paddingHorizontal: 20 }}>
          <T weight="extrabold" size={44} numberOfLines={2} style={{ letterSpacing: -1.6, lineHeight: 48 }}>{disc?.name ?? a.name}</T>
          {publikum ? <T size={15} weight="semibold" color={`rgba(${colors.blekk},0.85)`} style={{ marginTop: 6 }}>{publikum}</T> : null}
          <T size={14} color={`rgba(${colors.blekk},0.65)`} style={{ marginTop: 3 }}>
            {disc ? `Du har ${owned} av ${total} utgivelser` : `${a.albums.length} album i biblioteket`}
          </T>
          {a.listening?.plays ? (
            <View style={s.mine}>
              <Icon name="history" size={14} color={colors.accent} />
              <T size={13} weight="semibold" color={colors.text}>
                Du har spilt artisten {a.listening.plays} {a.listening.plays === 1 ? 'gang' : 'ganger'} · {listenTime(a.listening.minutes)}
              </T>
            </View>
          ) : null}
          <View style={s.actions}>
            <Pressable onPress={() => playAll(true)} disabled={busy} style={s.shuffle} accessibilityRole="button">
              <Icon name="shuffle" size={18} color={colors.bgDeep} />
              <T weight="bold" size={15} color={colors.bgDeep}>Bland</T>
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => playAll(false)} disabled={busy} style={({ pressed }) => [s.play, pressed && { transform: [{ scale: 0.94 }] }]} accessibilityRole="button" accessibilityLabel={`Spill ${a.name}`}>
              <Icon name="play" size={30} color={colors.bgDeep} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {a ? <SisteSanger artist={a.name} spor={siste.data} katalog={disc} /> : null}
      {a && venter ? (
        <View accessible accessibilityLabel="Henter sanger og utgivelser">
          <View style={s.head}><T weight="extrabold" size={24} style={{ height: 34 }}>Populære sanger</T></View>
          {[0, 1, 2, 3, 4].map(i => (
            <View key={i} style={{ height: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 }}>
              <View style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: colors.surface2 }} />
              <View style={{ flex: 1, gap: 8 }}>
                <View style={{ height: 13, width: i % 2 ? '52%' : '70%', borderRadius: 7, backgroundColor: colors.surface2 }} />
                <View style={{ height: 10, width: '38%', borderRadius: 5, backgroundColor: colors.surface2 }} />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {songs.length ? (
        <>
          <View style={s.head}>
            <T weight="extrabold" size={24} style={{ flex: 1, letterSpacing: -0.6 }}>Populære sanger</T>
            {playable.length ? (
              <Pressable onPress={() => player.playList(playable)} style={s.outline} accessibilityRole="button">
                <T weight="bold" size={13}>Spill alle</T>
              </Pressable>
            ) : null}
          </View>
          {(allSongs ? songs : songs.slice(0, 5)).map((x) => (
            <DiscSongRow
              key={x.url}
              item={x}
              subtitle={[x.plays, myCount(x.title) ? `${myCount(x.title)} av deg` : null].filter(Boolean).join(' · ') || (x.track?.album ?? x.artist)}
              onPlay={() => x.track && player.playList(playable, Math.max(0, playable.findIndex((t) => t.id === x.track!.id)))}
            />
          ))}
          {songs.length > 5 ? (
            <Pressable onPress={() => setAllSongs((v) => !v)} style={{ paddingHorizontal: 20, paddingVertical: 10 }} accessibilityRole="button">
              <T color={colors.accent} weight="semibold">{allSongs ? 'Vis færre' : `Vis alle ${songs.length}`}</T>
            </Pressable>
          ) : null}
        </>
      ) : null}

      {disc?.albums.length || extraLocal.length ? (
        <>
          <View style={s.head}>
            <T weight="extrabold" size={24} style={{ flex: 1, letterSpacing: -0.6 }}>Album</T>
            {disc ? <T size={13} color={colors.textDim}>{disc.albums.filter((x) => x.have).length} av {disc.albums.length}</T> : null}
          </View>
          <ScrollView onScroll={noteScroll} scrollEventThrottle={50} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
            {disc?.albums.map((x) => <DiscAlbumCard key={x.url} item={x} size={168} />)}
            {extraLocal.map((al) => <AlbumCard key={al.id} album={al} size={168} />)}
          </ScrollView>
        </>
      ) : null}

      {disc?.singles.length ? (
        <>
          <View style={s.head}>
            <T weight="extrabold" size={24} style={{ flex: 1, letterSpacing: -0.6 }}>Singler og EP-er</T>
          </View>
          <ScrollView onScroll={noteScroll} scrollEventThrottle={50} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
            {disc.singles.map((x) => <DiscAlbumCard key={x.url} item={x} size={150} />)}
          </ScrollView>
        </>
      ) : null}

      {a && !venter && !disc && !a.albums.length ? <T color={colors.textDim} style={{ padding: 20 }}>Ingen album i biblioteket.</T> : null}

      {!venter && similar.data?.artists.length ? (
        <>
          <View style={s.head}>
            <T weight="extrabold" size={24} style={{ flex: 1, letterSpacing: -0.6 }}>Lignende artister</T>
          </View>
          <ScrollView onScroll={noteScroll} scrollEventThrottle={50} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
            {similar.data.artists.map((x) => (
              <Pressable
                key={x.name}
                onPress={() => go(x.id ? `/artist/${encodeURIComponent(x.id)}` : `/artist-name?name=${encodeURIComponent(x.name)}`)}
                style={({ pressed }) => [{ width: 124, alignItems: 'center' }, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={x.name}
              >
                {x.coverId ? <Cover coverId={x.coverId} seed={x.name} size={124} rounded={62} /> : x.thumbnail ? <Image source={bildeKilde(x.thumbnail, 300)} style={{ width: 124, height: 124, borderRadius: 62 }} cachePolicy="memory-disk" /> : <Cover seed={x.name} size={124} rounded={62} />}
                <T weight="bold" size={14} numberOfLines={1} style={{ marginTop: 8, textAlign: 'center' }}>{x.name}</T>
              </Pressable>
            ))}
          </ScrollView>
        </>
      ) : null}
    </Screen>
  );
}

function listenTime(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h} t ${min % 60} min`;
}

const useStil = lagStil(colors => StyleSheet.create({
  roundGlass: { width: 56, height: 56, borderRadius: 28, backgroundColor: `rgba(${colors.blekk},0.16)`, alignItems: 'center', justifyContent: 'center' },
  bigPlay: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,107,90,0.16)' },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 20 },
  shuffle: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 22, borderRadius: 24, backgroundColor: colors.text },
  play: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 30, paddingBottom: 10 },
  outline: { height: 34, paddingHorizontal: 16, borderRadius: 17, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.35)`, justifyContent: 'center' },
  shelf: { paddingHorizontal: 20, gap: 16 },
}));
