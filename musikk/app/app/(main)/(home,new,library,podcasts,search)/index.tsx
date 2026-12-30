import { filterkant } from '../../../src/filterkant';
import { lagStil, useFarger } from '../../../src/tema';
import { albumRutenett, quickGrid } from '../../../src/brettLayout';
import { AndroidTopBarVisible, useContentWidth } from '../../../src/components/Shell';
import { go, goTab } from '../../../src/nav';
import { pickPlaylist } from '../../../src/pickPlaylist';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getItem, setItem } from '../../../src/storage';
import { showMenu } from '../../../src/components/Menu';
import { setWidgetRecent, setWidgetEpisode } from '../../../src/widgets';
import { Animated, Easing, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { api, ApiError } from '../../../src/api';
import { greeting, useIsWide, useLibraryPage, useQuery } from '../../../src/hooks';
import { Screen } from '../../../src/components/Screen';
import { markMonthlyRecapSeen, recapUrl, usePendingMonthlyRecap } from '../../../src/monthlyRecap';
import { Glass } from '../../../src/components/Glass';
import { AlbumCard, AlbumRow } from '../../../src/components/media';
import { Chip, Cover, ErrorView, IconButton, Loading, SectionHeader, T } from '../../../src/components/ui';
import type { Track } from '../../../src/types';
import { player, usePlayer, useCurrentId, usePlayerValue } from '../../../src/player';
import { menuProps } from '../../../src/components/media';
import { Icon } from '../../../src/components/Icon';
import { useSkjulte } from '../../../src/dismissed';
import { fyllRuter } from '../../../src/hurtigvalg';
import { inn, useReduceMotion } from '../../../src/motion';
import { ArtistShelf, ChartsShelf, MoreLikeHeader, Shelf, SongCard, TrendingShelf } from '../../../src/components/HomeShelves';
import { YUBAL_ENABLED } from '../../../src/features';
import { NowShelf } from '../../../src/components/NowShelf';
import { Hyller } from '../../../src/components/Hyllevern';
import { LokaleEnheter } from '../../../src/components/LokaleEnheter';
import { useUtenServer } from '../../../src/useUtenServer';
import { harHjem, lokaleLister, ryddLister } from '../../../src/utenServer';
import { OFFLINE_SUPPORTED, useOffline } from '../../../src/offline';
import { episodeMenu } from '../../../src/components/Podcast';
import { episodeTrack } from '../../../src/podcast';
import { oppstart } from '../../../src/oppstart';

type Filter = 'alt' | 'nye' | 'mest' | 'tilfeldig';

export default function Home() {
  const s = useStil();
  const colors = useFarger();
  const home = useLibraryPage('home', async () => {
    const svar = await api.home();
    if (!harHjem(svar)) throw new ApiError(502, 'Serveren ga et ufullstendig svar.');
    return svar;
  });
  const [filter, setFilter] = useState<Filter>('alt');
  const wide = useIsWide();
  const utenServer = useUtenServer(home);
  const pods = useQuery(async () => ryddLister(await api.podcasts().catch(() => null), ['inProgress', 'latest']), [api.serverUrl]);
  // «Akkurat nå»: lister etter vær og tid på døgnet (eldre servere uten dette: ingenting vises).
  const now = useQuery(async () => {
    const svar = ryddLister(await api.now().catch(() => null), ['lister']);
    return svar && { ...svar, lister: svar.lister.map((l) => ryddLister(l, ['tracks'])!) };
  }, [api.serverUrl]);
  useEffect(() => setWidgetEpisode(pods.data?.latest), [pods.data?.latest]);
  const newEps = [...(pods.data?.inProgress ?? []), ...(pods.data?.latest ?? []).filter((e) => !pods.data?.inProgress.some((x) => x.guid === e.guid))].slice(0, 12);
  const contentW = useContentWidth();
  const rail = useContext(AndroidTopBarVisible);
  const grid = quickGrid(contentW, Platform.OS === 'android', Platform.OS === 'android' ? rail : wide);
  const year = new Date().getFullYear();
  // Recap vises i desember og januar, som Spotify Wrapped.
  const month = new Date().getMonth();
  const recapYear = month === 0 ? year - 1 : year;
  const showRecap = month === 11 || month === 0;

  const d = useMemo(() => {
    const h = ryddLister(home.data, ['quickTracks', 'jumpBackIn', 'favoriteArtists', 'likedAlbums', 'forgotten', 'recentlyAdded', 'mostPlayed', 'random', 'playlists']);
    return h && { ...h, moreLike: h.moreLike?.artist && Array.isArray(h.moreLike.albums) ? h.moreLike : null };
  }, [home.data]);
  // Startbildet slippes når Hjem har noe å vise.
  const harNoe = Boolean(d || home.error || utenServer);
  useEffect(() => { if (harNoe) oppstart.meldKlar(); }, [harNoe]);
  // Det du spiller mest først, fylt opp med nylig lagt til og tilfeldige: 3 sider à 6 (som YT Music).
  const skjulte = useSkjulte();
  const quick = useMemo(() => fyllRuter(d?.quickTracks ?? [], [
    ...(d?.forgotten ?? []), ...(now.data?.lister.flatMap(l => l.tracks) ?? []),
  ], skjulte), [d, now.data, skjulte]);
  const loddrett = Platform.OS === 'ios' && Platform.isPad && filter !== 'alt';
  const [albumBredde, settAlbumBredde] = useState(0);
  const ruter = albumRutenett(albumBredde || contentW);
  const cardSize = wide ? 200 : 136;
  const me = api.user;
  const myName = me?.displayName || me?.username || '';
  const avatar = myName ? (
    <LinearGradient colors={['#FFC247', '#FF6B5A', '#9B5CF6']} style={s.avatar}>
      <T weight="extrabold" size={20} color="#0B0B0C">{myName.slice(0, 1).toUpperCase()}</T>
    </LinearGradient>
  ) : undefined;
  const albums = (list: typeof d extends undefined ? never : NonNullable<typeof d>['recentlyAdded']) =>
    list.map((a) => <AlbumCard key={a.id} album={a} size={loddrett ? ruter.size : cardSize} />);

  const monthly = usePendingMonthlyRecap();
  // Widgetene («Hør på nytt»): det du har hørt på sist.
  useEffect(() => {
    if (!d?.jumpBackIn?.length) return;
    setWidgetRecent(d.jumpBackIn.map((a) => ({ kind: 'album', id: a.id, title: a.title, subtitle: a.artist, cover: a.coverId ?? undefined })));
  }, [d?.jumpBackIn]);
  // «Din spilleliste» på Hjem: den du velger (husket), ellers den første.

  const lister = useLibraryPage('playlists', () => api.playlists());
  const lists = { ...lister, data: useMemo(() => ryddLister(lister.data, ['playlists']), [lister.data]) };
  const [listId, setListId] = useState<string | null>(null);
  useEffect(() => { getItem('klang.homePlaylist').then((v) => v && setListId(v)); }, []);
  const chosen = lists.data?.playlists.find((p) => p.id === listId) ?? lists.data?.playlists.find((p) => (p.trackCount ?? 0) > 0);
  const list = useQuery(() => (chosen ? api.playlist(chosen.id) : Promise.resolve(null)), [chosen?.id, api.serverUrl]);
  const myList = list.data?.tracks?.length ? list.data : null;
  const chooseList = () => pickPlaylist({
    title: 'Din spilleliste på Hjem',
    current: chosen?.id,
    onPick: (p) => { setListId(p.id); void setItem('klang.homePlaylist', p.id); },
  });
  // Spillelistene blant snarveiene: de du har valgt (trykk på ≡-merket for å bytte), ellers de tre første.
  const [quickIds, setQuickIds] = useState<string[] | null>(null);
  useEffect(() => { getItem('klang.quickPlaylists').then((v) => { try { if (v) setQuickIds(JSON.parse(v)); } catch { /* ugyldig */ } }); }, []);
  const allLists = lists.data?.playlists ?? [];
  const quickLists = quickIds
    ? [...quickIds.map((id) => allLists.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => Boolean(p)), ...allLists.filter((p) => !quickIds.includes(p.id))].slice(0, 3)
    : allLists.slice(0, 3);
  const swapQuick = (oldId: string) => pickPlaylist({
    title: 'Velg spilleliste',
    subtitle: 'Vises blant snarveiene på Hjem',
    current: oldId,
    onPick: (p) => {
      const cur = quickLists.map((x) => x.id);
      const next = cur.includes(p.id) ? cur.map((x) => (x === oldId ? p.id : x === p.id ? oldId : x)) : cur.map((x) => (x === oldId ? p.id : x));
      setQuickIds(next);
      void setItem('klang.quickPlaylists', JSON.stringify(next));
    },
  });
  // Snarveiene øverst: mest sanger, men også en spilleliste og et album innimellom.
  const quickExtras: QuickExtra[] = [
    ...quickLists.map((p) => ({ kind: 'playlist' as const, id: p.id, title: p.name, coverId: p.coverId })),
    ...(d?.jumpBackIn?.length ? d.jumpBackIn : d?.recentlyAdded ?? []).slice(0, 3).map((a) => ({ kind: 'album' as const, id: a.id, title: a.title, coverId: a.coverId })),
  ];
  const oppdater = () => { home.reload(); now.reload(); pods.reload(); lists.reload(); list.reload(); };
  if (utenServer) return (
    <Screen title={greeting()} brand omslagslys onRefresh={oppdater} refreshing={home.loading}>
      <LokalHjem grid={grid} wide={wide} size={cardSize} venter={home.loading} igjen={oppdater} />
    </Screen>
  );
  return (
    <Screen
      title={greeting()}
      onRefresh={oppdater}
      refreshing={home.loading && !home.preview && Boolean(d)}
      brand
      omslagslys
    >
      <Filterrad>
        <Chip stortTreff label="Alt" active={filter === 'alt'} onPress={() => setFilter('alt')} />
        {/* «Nytt» har ikke lenger egen fane på mobil (Skjold fikk plassen). Den åpnes herfra. */}
        <Chip stortTreff label="Nytt" onPress={() => go('/new')} />
        {showRecap ? (
          <Pressable style={s.treff} onPress={() => router.push(`/recap?year=${recapYear}`)} accessibilityRole="button">
            <LinearGradient colors={['#FFC247', '#FF7968', '#F45D8F', '#AC78F9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.recapChip}>
              <T size={13} weight="bold" color="#0B0B0C">Recap {recapYear}</T>
            </LinearGradient>
          </Pressable>
        ) : null}
        {monthly ? (
          <Pressable style={s.treff} onPress={() => { markMonthlyRecapSeen(monthly.year, monthly.month); router.push(recapUrl(monthly.year, monthly.month) as never); }} accessibilityRole="button">
            <LinearGradient colors={['#176E9C', '#245ACE', '#7322B9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.recapChip}>
              <T size={13} weight="bold" color="#fff">Recap {monthly.name}</T>
            </LinearGradient>
          </Pressable>
        ) : null}
        <Chip stortTreff label="Nylig lagt til" active={filter === 'nye'} onPress={() => setFilter('nye')} />
        <Chip stortTreff label="Mest spilt" active={filter === 'mest'} onPress={() => setFilter('mest')} />
        {YUBAL_ENABLED ? <Chip stortTreff label="YouTube Music" onPress={() => go('/yt-musikk')} /> : null}
        <Chip stortTreff label="Tilfeldig" active={filter === 'tilfeldig'} onPress={() => setFilter('tilfeldig')} />
      </Filterrad>

      {home.loading && !d ? <Loading /> : null}
      {home.error && !d ? <ErrorView message={home.error} onRetry={home.reload} /> : null}
      {home.error && d ? (
        <Pressable onPress={home.reload} style={s.gammelt} accessibilityRole="button">
          <T size={13} color={colors.textDim}>Viser forrige innhold. Trykk for å prøve igjen.</T>
        </Pressable>
      ) : null}

      <Hyller innhold={d}>
      {d && filter === 'alt' && quick.length ? (
        <QuickPages key={`${grid.columns}-${grid.rowsPer}`} tracks={quick} extras={quickExtras} onSwap={swapQuick} grid={grid} />
      ) : null}

      {d && filter === 'alt' ? <NowShelf data={now.data} wide={wide} size={cardSize} /> : null}

      {d && filter === 'alt' && myList ? (
        <Shelf wide={wide} kicker="Din spilleliste" title={myList.name} action="Bytt" onAction={chooseList}>
          {myList.tracks.slice(0, 20).map((t, i) => <SongCard key={`${t.id}-${i}`} track={t} size={cardSize} onPress={() => player.playList(myList.tracks, i)} />)}
          <Pressable onPress={() => go(`/playlist/${encodeURIComponent(myList.id)}`)} style={{ width: cardSize, height: cardSize, borderRadius: 12, backgroundColor: `rgba(${colors.blekk},0.07)`, alignItems: 'center', justifyContent: 'center', gap: 6 }} accessibilityRole="button">
            <Icon name="chevronRight" size={26} />
            <T size={13} weight="semibold">Hele lista</T>
          </Pressable>
        </Shelf>
      ) : null}

      {d && filter === 'alt' && d.jumpBackIn?.length ? (
        <Shelf wide={wide} title="Hør på nytt" kicker={myName || undefined} avatar={avatar}>{albums(d.jumpBackIn)}</Shelf>
      ) : null}
      {d && filter === 'alt' && d.forgotten?.length ? (
        <Shelf wide={wide} kicker="Lenge siden sist" title="Glemte favoritter" action="Spill alle" onAction={() => player.playList(d.forgotten!, 0)}>
          {d.forgotten.map((t, i) => <SongCard key={t.id} track={t} size={cardSize} onPress={() => player.playList(d.forgotten!, i)} />)}
        </Shelf>
      ) : null}
      {d && filter === 'alt' && newEps.length ? (
        <Shelf wide={wide} kicker="Podkaster" title="Nye episoder" action="Mer" onAction={() => goTab('podcasts')}>
          {newEps.map((e) => (
            <Pressable key={e.guid} onLongPress={() => episodeMenu(e)} onPress={() => player.playList([episodeTrack(e)], 0)} style={{ width: cardSize }} accessibilityRole="button" accessibilityLabel={`Spill ${e.title}`}>
              <Cover coverId={e.image} seed={e.feedUrl} size={cardSize} rounded={8} />
              {e.progress && !e.progress.completed && e.durationSec ? (
                <View style={s.epTrack}><View style={[s.epFill, { width: `${Math.min(100, (e.progress.positionSec / e.durationSec) * 100)}%` }]} /></View>
              ) : null}
              <T weight="semibold" size={13} numberOfLines={2} style={{ marginTop: 8 }}>{e.title}</T>
              <T size={12} color={colors.textDim} numberOfLines={1}>{e.show}</T>
            </Pressable>
          ))}
        </Shelf>
      ) : null}
      {d && filter === 'alt' && YUBAL_ENABLED ? <ChartsShelf size={cardSize + 20} /> : null}
      {d && filter === 'alt' && YUBAL_ENABLED ? <TrendingShelf /> : null}
      {d && filter === 'alt' ? <ArtistShelf title="Dine favorittartister" artists={d.favoriteArtists ?? []} size={cardSize} /> : null}
      {d && filter === 'alt' && d.moreLike ? (
        <>
          <MoreLikeHeader artist={d.moreLike.artist} />
          <AlbumRow albums={d.moreLike.albums} size={cardSize} />
        </>
      ) : null}
      {d && filter === 'alt' && d.likedAlbums?.length ? (
        <Shelf wide={wide} title="Album med sanger du liker">{albums(d.likedAlbums)}</Shelf>
      ) : null}
      {d && filter === 'alt' && d.playlists.length ? (
        <Shelf wide={wide} title="Dine spillelister" action="Mer" onAction={() => goTab('library')}>
            {d.playlists.slice(0, 12).map((p) => (
              <Pressable key={p.id} onPress={() => go(`/playlist/${encodeURIComponent(p.id)}`)} style={{ width: cardSize }} accessibilityRole="button">
                <Cover coverId={p.coverId} seed={p.id} size={cardSize} rounded={8} />
                <T weight="bold" size={13} numberOfLines={1} style={{ marginTop: 8 }}>{p.name}</T>
                <T size={12} color={colors.textDim} numberOfLines={1}>{p.trackCount ?? 0} sanger</T>
              </Pressable>
            ))}
        </Shelf>
      ) : null}
      {d && (filter === 'alt' || filter === 'nye') && d.recentlyAdded.length ? (
        <Shelf grid={loddrett ? { gap: ruter.gap, onWidth: settAlbumBredde } : undefined} wide={wide} kicker="Fra serverne dine" title="Nylig lagt til" action="Mer" onAction={() => goTab('library')}>{albums(d.recentlyAdded)}</Shelf>
      ) : null}
      {d && (filter === 'alt' || filter === 'mest') && d.mostPlayed.length ? (
        <Shelf grid={loddrett ? { gap: ruter.gap, onWidth: settAlbumBredde } : undefined} wide={wide} kicker="Siste 90 dager" title="Mest spilt">{albums(d.mostPlayed)}</Shelf>
      ) : null}
      {d && (filter === 'alt' || filter === 'tilfeldig') && d.random.length ? (
        <Shelf grid={loddrett ? { gap: ruter.gap, onWidth: settAlbumBredde } : undefined} wide={wide} kicker="Fra fellesskapet" title="Anbefalt i dag" action="Nye forslag" onAction={home.reload}>{albums(d.random)}</Shelf>
      ) : null}
      </Hyller>
      {d && !d.recentlyAdded.length && !d.random.length ? (
        <View style={{ padding: 24, gap: 12 }}>
          <T weight="bold" size={18}>Ingen musikk ennå</T>
          <T color={colors.textDim}>Legg til Navidrome, Jellyfin eller Plex under Kilder og innstillinger.</T>
          <Pressable onPress={() => go('/settings')} style={s.linkBtn} accessibilityRole="button">
            <T weight="bold" color={colors.bgDeep}>Legg til kilde</T>
          </Pressable>
        </View>
      ) : null}
    </Screen>
  );
}

function Filterrad({ children }: { children: React.ReactNode }) {
  const colors = useFarger();
  const s = useStil();
  const rad = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const rolig = useReduceMotion();
  const [bredde, settBredde] = useState(0);
  const [innhold, settInnhold] = useState(0);
  const [x, settX] = useState(0);
  const neste = filterkant(bredde, innhold, x);
  return (
    <View style={{ marginBottom: -4 }}>
      <ScrollView ref={rad} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}
        onLayout={e => settBredde(e.nativeEvent.layout.width)} onContentSizeChange={w => settInnhold(w)}
        onScroll={e => settX(e.nativeEvent.contentOffset.x)} scrollEventThrottle={32}>
        {children}
      </ScrollView>
      {neste != null && (
        <Pressable accessibilityRole="button" accessibilityLabel="Vis flere filtre" style={s.kant}
          onPress={() => rad.current?.scrollTo({ x: neste, animated: !rolig })}>
          {/* Egen flate i stedet for en toning til bakgrunnen: bakgrunnen har farge fra omslaget. */}
          <View style={s.pil}><Icon name="chevronRight" size={18} color={colors.text} /></View>
        </Pressable>
      )}
    </View>
  );
}

function LokalHjem({ grid, wide, size, venter, igjen }: {
  grid: ReturnType<typeof quickGrid>; wide: boolean; size: number; venter: boolean; igjen: () => void;
}) {
  const s = useStil();
  const colors = useFarger();
  const off = useOffline();
  const spor = off.tracks();
  const lister = lokaleLister(spor, off.egneSpillelister());
  return (
    <>
      <Filterrad>
        {OFFLINE_SUPPORTED && <Chip stortTreff label="Nedlastet" onPress={() => go('/downloads')} />}
        <Chip stortTreff label="Skjold" onPress={() => router.navigate('/skjold' as never)} />
        {YUBAL_ENABLED && <Chip stortTreff label="YouTube Music" onPress={() => go('/yt-musikk?lokal=1')} />}
      </Filterrad>
      <Pressable style={s.offline} accessibilityRole="button" disabled={venter} onPress={igjen}>
        <View style={{ flex: 1, gap: 4 }}>
          <T weight="bold">{venter ? 'Venter på serveren …' : 'Ingen kontakt med serveren'}</T>
          <T size={13} color={colors.textDim}>{venter ? 'Du kan bruke det som finnes lokalt.' : 'Prøver igjen automatisk.'}</T>
        </View>
        {!venter && <T weight="semibold" color={colors.teal}>Prøv igjen</T>}
      </Pressable>
      {spor.length > 0 && <QuickPages grid={grid} tracks={spor.slice(0, 27)} extras={[]} />}
      {lister.length > 0 && (
        <Shelf wide={wide} title="Nedlastede spillelister">
          {lister.map(p => (
            <Pressable key={p.id} onPress={() => go('/downloads?liste=' + encodeURIComponent(p.id))}
              style={{ width: size }} accessibilityRole="button">
              <Cover coverId={p.coverId ?? p.tracks[0]?.coverId} seed={p.id} size={size} rounded={8} />
              <T weight="bold" size={13} numberOfLines={2} style={{ marginTop: 8 }}>{p.name}</T>
              <T size={12} color={colors.textDim}>{p.tracks.length} av {p.trackIds.length} lastet ned</T>
            </Pressable>
          ))}
        </Shelf>
      )}
      {!spor.length && OFFLINE_SUPPORTED && <T color={colors.textDim} style={{ marginHorizontal: 16 }}>
        Ingen sanger er lastet ned på denne enheten.
      </T>}
      <LokaleEnheter />
    </>
  );
}

/** Snarveier i sider som man sveiper mellom, med prikker under. */
type QuickExtra = { kind: 'playlist' | 'album'; id: string; title: string; coverId?: string | null };

function QuickPages({ tracks, extras, grid, onSwap }: { tracks: Track[]; extras: QuickExtra[]; grid: ReturnType<typeof quickGrid>; onSwap?: (id: string) => void }) {
  const s = useStil();
  const [page, setPage] = useState(0);
  const { columns, rowsPer, gap, tile, pageWidth } = grid;
  const per = rowsPer * columns;
  const pages: (Track | QuickExtra)[][] = [];
  // Veksle mellom spilleliste og album blant sangene på hver side.
  const pl = extras.filter((x) => x.kind === 'playlist');
  const al = extras.filter((x) => x.kind === 'album');
  const mixed: (Track | QuickExtra)[][] = [];
  for (let i = 0, k = 0; i < tracks.length; k++) {
    const extra = k % 2 === 0 ? pl.shift() ?? al.shift() : al.shift() ?? pl.shift();
    const n = extra ? per - 1 : per;
    const page: (Track | QuickExtra)[] = tracks.slice(i, i + n);
    if (extra) page.splice(Math.min(k % 2 ? 4 : 2, page.length), 0, extra);
    mixed.push(page);
    i += n;
  }
  for (const p of mixed) pages.push(p);
  return (
    <View style={{ paddingTop: 16 }}>
      <ScrollView
        horizontal
        snapToInterval={pageWidth + 16}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 16 }}
        onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / (pageWidth + 16)))}
        scrollEventThrottle={32}
      >
        {pages.map((p, i) => (
          <View key={i} style={{ width: pageWidth, gap }}>
            {Array.from({ length: Math.ceil(p.length / columns) }, (_, ri) => (
              <View key={ri} style={{ flexDirection: 'row', gap }}>
                {p.slice(ri * columns, (ri + 1) * columns).map((t, plass) => ('kind' in t
                  ? <CollectionTile key={`${t.kind}-${t.id}`} item={t} size={tile} onSwap={t.kind === 'playlist' ? onSwap : undefined} />
                  : <QuickTile key={plass} track={t} size={tile} onPress={() => player.playList(tracks, Math.max(0, tracks.indexOf(t)))} />))}
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
      {pages.length > 1 ? (
        <View style={s.dots} accessibilityLabel={`Side ${page + 1} av ${pages.length}`}>
          {pages.map((_, i) => <View key={i} style={[s.dot, i === page && s.dotOn]} />)}
        </View>
      ) : null}
    </View>
  );
}

/** En spilleliste eller et album blant snarveiene: trykk åpner, med et lite merke i hjørnet. */
function CollectionTile({ item, size, onSwap }: { item: QuickExtra; size: number; onSwap?: (id: string) => void }) {
  const s = useStil();
  return (
    <Pressable
      onPress={() => go(`/${item.kind}/${encodeURIComponent(item.id)}`)}
      onLongPress={onSwap ? () => onSwap(item.id) : undefined}
      style={{ width: size, height: size, borderRadius: 10, overflow: 'hidden' }}
      accessibilityRole="button"
      accessibilityLabel={`${item.kind === 'playlist' ? 'Spilleliste' : 'Album'}: ${item.title}`}
    >
      <Cover coverId={item.coverId} seed={item.id} size={size} rounded={10} />
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.61)', 'rgba(0,0,0,0.83)']} locations={[0, 0.52, 1]} style={s.tileShade} pointerEvents="none" />
      {onSwap ? (
        // Trykk på ≡-merket (eller hold på flisen) for å velge hvilken spilleliste som vises her.
        <Pressable onPress={() => onSwap(item.id)} hitSlop={10} style={s.kindBadge} accessibilityRole="button" accessibilityLabel={`Bytt spilleliste (${item.title})`}>
          <Icon name="list" size={12} color="#fff" />
        </Pressable>
      ) : (
        <View style={s.kindBadge}><Icon name={item.kind === 'playlist' ? 'list' : 'disc'} size={12} color="#fff" /></View>
      )}
      <View style={s.tileLabel}>
        <T size={13} weight="bold" numberOfLines={2} color="#FAFAFA" style={s.tileText}>{item.title}</T>
      </View>
    </Pressable>
  );
}

/** En sang: trykk spiller den med en gang (resten av snarveiene følger i køen), hold for meny. */
type QuickTileProps = { track: Track; size: number; onPress: () => void };
function QuickTile(p: QuickTileProps) {
  const rolig = useReduceMotion();
  const v = useRef(new Animated.Value(1)).current;
  const forrige = useRef(p.track.id);
  useLayoutEffect(() => {
    if (forrige.current === p.track.id) return;
    forrige.current = p.track.id;
    v.setValue(0);
    inn(v).start();
  }, [p.track.id, v]);
  return (
    <View style={{ width: p.size, height: p.size, overflow: 'hidden', borderRadius: 10 }}>
      <Animated.View style={{ opacity: v, transform: rolig ? undefined : [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [p.size, 0] }) }] }}>
        <QuickTileInner key={p.track.id} {...p} />
      </Animated.View>
    </View>
  );
}

// Én animasjon styrer alle stolpene. Første og siste høyde er like i hver rad.
const bolgeHoyder = [
  [4, 7, 3, 6, 2, 5, 4],
  [8, 3, 9, 5, 10, 4, 8],
  [12, 7, 4, 11, 6, 9, 12],
  [6, 10, 5, 3, 9, 4, 6],
  [3, 5, 7, 4, 2, 6, 3],
];

function SpillerBolge() {
  const rolig = useReduceMotion();
  const fase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    fase.setValue(0);
    if (rolig) return;
    const puls = Animated.loop(Animated.timing(fase, {
      toValue: 6, duration: 1080, easing: Easing.linear,
      isInteraction: false, useNativeDriver: Platform.OS !== 'web',
    }));
    puls.start();
    return () => puls.stop();
  }, [fase, rolig]);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
      {bolgeHoyder.map((h, i) => (
        <Animated.View key={i} style={{
          width: 2, height: 12, borderRadius: 1, backgroundColor: '#FF6B5A',
          transform: [{ scaleY: fase.interpolate({
            inputRange: [0, 1, 2, 3, 4, 5, 6], outputRange: h.map(v => v / 12),
          }) }],
        }} />
      ))}
    </View>
  );
}

function QuickTileInner({ track, size, onPress }: QuickTileProps) {
  const s = useStil();
  const colors = useFarger();
  const current = useCurrentId() === track.id;
  const playing = usePlayerValue((s) => current && s.playing);
  return (
    <Pressable
      onPress={onPress}
      {...menuProps(track)}
      style={{ width: size, height: size, borderRadius: 10, overflow: 'hidden' }}
      accessibilityRole="button"
      accessibilityLabel={`${playing ? 'Spiller nå' : 'Spill'} ${track.title} av ${track.artist}`}
    >
      <Cover coverId={track.coverId} seed={track.albumId ?? track.id} size={size} rounded={10} />
      {/* Bare tekst over en mørk toning nederst, så navnet er lesbart på alle omslag */}
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.61)', 'rgba(0,0,0,0.83)']} locations={[0, 0.52, 1]} style={s.tileShade} pointerEvents="none" />
      <View style={s.tileLabel}>
        {playing ? <SpillerBolge /> : null}
        <T size={13} weight="bold" numberOfLines={2} color={current ? '#FF6B5A' : '#FAFAFA'} style={s.tileText}>{track.title}</T>
      </View>
    </Pressable>
  );
}


const useStil = lagStil(colors => StyleSheet.create({
  kindBadge: { position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  epTrack: { height: 3, marginTop: 6, borderRadius: 2, backgroundColor: colors.surface3, overflow: 'hidden' },
  epFill: { height: '100%', backgroundColor: colors.accent },
  gammelt: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 12, margin: 16, padding: 16, borderRadius: 14, backgroundColor: 'rgba(61,214,198,0.12)', borderWidth: 1, borderColor: 'rgba(61,214,198,0.35)' },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  tileShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '76%' },
  tileLabel: { position: 'absolute', left: 10, right: 10, bottom: 9, flexDirection: 'row', alignItems: 'center', gap: 5 },
  tileText: { flex: 1, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: 12 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: `rgba(${colors.blekk},0.25)` },
  dotOn: { width: 18, backgroundColor: colors.text },
  chips: { paddingHorizontal: 16, gap: 8, paddingTop: 4, alignItems: 'center' },
  treff: { minHeight: 44, justifyContent: 'center' },
  pil: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface2, borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.16)` },
  kant: { position: 'absolute', right: 0, top: 4, bottom: 0, width: 44, justifyContent: 'center', alignItems: 'flex-end', paddingRight: 5 },
  recapChip: { height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center' },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 18 },
  tile: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 56, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.surface2 },
  linkBtn: { alignSelf: 'flex-start', backgroundColor: colors.accent, borderRadius: 20, paddingHorizontal: 18, height: 40, justifyContent: 'center' },
}));
