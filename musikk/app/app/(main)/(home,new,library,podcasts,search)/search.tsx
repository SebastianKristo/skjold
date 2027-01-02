import { delForslag } from '../../../src/forslagsliste';
import { bildeKilde } from '../../../src/bildeKilde';
import { artistSok } from '../../../src/artistSok';
import { useArtistforsmak } from '../../../src/useArtistforsmak';
import { SisteSanger } from '../../../src/components/SisteSanger';
import { lagStil, useFarger } from '../../../src/tema';
import { bekreft } from '../../../src/prov';
import { useContentWidth } from '../../../src/components/Shell';
import { BrowseTile, tileColor } from '../../../src/components/BrowseTile';
import { TapPressable } from '../../../src/components/ui';
import { flettSpor } from '../../../src/musikkvalg';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Keyboard, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { api } from '../../../src/api';
import { useLibraryVersion } from '../../../src/libraryVersion';
import { toast } from '../../../src/toast';
import { bibliotekLager, useDebounced, useIsWide, useLibraryPage, useQuery, useSvar } from '../../../src/hooks';
import { player } from '../../../src/player';
import { NATIVE_TABS, go, goTab } from '../../../src/nav';
import { openAddToPlaylist } from '../../../src/addToPlaylist';
import { typedQuery, syncRecent, clearRecent, forgetItem, forgetQuery, rememberItem, rememberQuery, useRecentSearches, type RecentItem } from '../../../src/recentSearches';
import { Glass } from '../../../src/components/Glass';
import { SearchField } from '../../../src/components/SearchField';
import { Topptreff, type Sang } from '../../../src/components/YtForside';
import { playFromYouTube } from '../../../src/downloads';
import { sok } from '../../../src/sok';
import { Hurtigsok, useYtForslag } from '../../../src/components/Hurtigsok';
import { KAN_YT_DIREKTE } from '../../../src/ytDirekteValg';
import { useForhaand } from '../../../src/useForhaand';
import { YUBAL_ENABLED } from '../../../src/features';
import { Screen } from '../../../src/components/Screen';
import { AlbumCard, TrackRow } from '../../../src/components/media';
import { ShowCard } from '../../../src/components/Podcast';
import { DiscAlbumCard, DiscSongRow } from '../../../src/components/Download';
import { Icon, type IconName } from '../../../src/components/Icon';
import { LinearGradient } from 'expo-linear-gradient';
import { Chip, Cover, Loading, SectionHeader, T } from '../../../src/components/ui';
import { fonts, radius } from '../../../src/theme';
import type { SearchResponse, ArtistDiscography, DiscItem, Track } from '../../../src/types';

// Søk i alle kildene samtidig. Med Yubal på viser søket også det du ikke har (fra YouTube Music)
// med en nedlastingsknapp, og søker du på en artist får du hele katalogen deres.

type Scope = 'alt' | 'bibliotek' | 'podkaster';

export default function Search() {
  const s = useStil();
  const colors = useFarger();
  const [q, setQ] = useState('');
  // Web og Mac: søkefeltet ligger i toppen (Shell) og sender teksten hit som ?q=.
  const wideScreen = useIsWide();
  const topBar = wideScreen && !NATIVE_TABS;
  const iphone = Platform.OS === 'ios' && !Platform.isPad;
  const mobil = iphone || Platform.OS === 'android';
  const inNav = false;
  const params = useLocalSearchParams<{ q?: string; addTo?: string }>();
  // «Legg til sanger» fra en spilleliste: trykk på en sang for å legge den i lista.
  const addTo = params.addTo;
  const target = useQuery(() => (addTo ? api.playlist(addTo) : Promise.resolve(null)), [addTo]);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const addSong = (t: Track) => {
    if (!addTo || addedIds.has(t.id)) return; // to trykk skal ikke gi sangen to ganger
    setAddedIds((x) => new Set(x).add(t.id));
    api.changePlaylist(addTo, t, true).then(() => toast(`Lagt til i ${target.data?.name ?? 'spillelisten'}`)).catch((e: Error) => { toast(e.message); setAddedIds((x) => { const n = new Set(x); n.delete(t.id); return n; }); });
  };
  useEffect(() => {
    if (topBar || params.q !== undefined) setQ(params.q ?? '');
  }, [params.q, topBar]);
  // Søk-fanen går rett til søket (felt og nylige søk), uten forsiden med kategorier.
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => {
    const refresh = () => { void syncRecent(); };
    refresh();
    const state = AppState.addEventListener('change', next => { if (next === 'active') refresh(); });
    if (typeof window !== 'undefined') window.addEventListener?.('focus', refresh);
    return () => {
      state.remove();
      if (typeof window !== 'undefined') window.removeEventListener?.('focus', refresh);
    };
  }, []));
  const [scope, setScope] = useState<Scope>('alt');
  const contentW = useContentWidth();
  // Podkastkort: to per rad på telefon, flere når det er plass (ikke større kort).
  const podCols = Math.max(2, Math.floor((contentW - 32 + 14) / 274));
  const podSize = (contentW - 32 - 14 * (podCols - 1)) / podCols;
  const query = q.trim();
  const remote = YUBAL_ENABLED && scope === 'alt';
  const active = topBar ? q.length > 0 : focused || q.length > 0;
  const libVersion = useLibraryVersion();
  const musikk = query.length > 0 && scope !== 'podkaster';
  const { eier } = bibliotekLager(libVersion);
  const katalog = useLibraryPage(JSON.stringify(['sok:artister', libVersion]), () => api.browseArtists(),
    scope !== 'podkaster' && !api.demo && !api.utenServer && api.loggedIn);
  const finn = useMemo(() => artistSok(katalog.data?.artists ?? []), [katalog.data]);
  const raske = musikk ? finn(query) : [];
  // Ikke start et gammelt søk når teksten endres før tidsuret går ut.
  const lokal = useDebounced(query, 75);
  const ekstern = useDebounced(query, 350);
  const klar = ekstern === query && query.length > 1;
  const nokkel = JSON.stringify([eier, libVersion, scope, query]);
  const res = useSvar(nokkel, () => sok(query, false), [], musikk && lokal === query, false);
  const ekstra = useSvar(nokkel, () => sok(query, true), [], remote && klar, false);
  const pods = useSvar(nokkel, () => api.podcastSearch(query), [], klar && scope !== 'bibliotek', false);
  const shows = scope === 'bibliotek' ? [] : pods.data?.shows ?? [];
  // Det utvidede søket kan finne egne sanger det raske ikke fant (skrivefeil). Behold dem bak de første treffene.
  const svar = ekstra.data && res.data ? { ...ekstra.data, tracks: flettSpor(res.data.tracks, ekstra.data.tracks) } : ekstra.data ?? res.data;
  const d: SearchResponse | undefined = svar ?? (raske.length
    ? { artists: raske, albums: [], tracks: [], remote: [], warnings: [] }
    : undefined);
  useArtistforsmak(query.length >= 3 ? d?.artists[0]?.id : undefined, 180, true);
  const utvidet = remote && query.length > 1;
  const venter = musikk && ((!svar && !res.error) || (utvidet && !ekstra.data && !ekstra.error));
  const artist = remote ? d?.artist : null;
  // Forslag for hver bokstav, rett fra YouTube Music. De vises til du har valgt et søk.
  const [valgtSok, setValgtSok] = useState('');
  const forslag = useYtForslag(query, KAN_YT_DIREKTE && remote && !addTo && !api.demo && valgtSok !== query);
  useFocusEffect(useCallback(() => {
    if (!topBar || Platform.OS !== 'web' || !query) return;
    const treff = svar?.artists ?? (musikk ? finn(query) : []);
    return delForslag(query, [
      ...treff.slice(0, 6).map(a => a.name),
      ...(svar?.tracks ?? []).slice(0, 6).map(t => t.title),
      ...(svar?.albums ?? []).slice(0, 6).map(a => a.title),
      ...(pods.data?.shows ?? []).slice(0, 6).map(p => p.title),
    ]);
  }, [topBar, query, svar, musikk, finn, pods.data]));

  const empty = d && !d.tracks.length && !d.albums.length && !d.artists.length && !d.remote.length && !artist && !shows.length && !(remote && d.playlists?.length) && !pods.loading && !res.loading && !venter && (scope === 'bibliotek' || query.length < 2 || klar);
  const remoteSongs = remote ? (d?.remote ?? []).filter((r) => r.kind === 'song') : [];
  // Sanger som allerede vises under artisten, skal ikke vises to ganger.
  const shown = new Set(artist?.songs.map((x) => x.track?.id).filter(Boolean));
  const tracks = (d?.tracks ?? []).filter((t) => !shown.has(t.id));
  useForhaand([...(artist?.songs ?? []), ...remoteSongs], remote && !addTo);
  const remoteAlbums = remote ? (d?.remote ?? []).filter((r) => r.kind === 'album') : [];

  /** Husk både det du åpnet og hva du søkte på. */
  const opened = (it: RecentItem) => {
    rememberItem(it);
    rememberQuery(q);
  };
  const spillEgen = (i: number) => {
    const t = tracks[i]!;
    opened({ kind: 'song', id: t.id, title: t.title, subtitle: t.artist, coverId: t.coverId, seed: t.albumId ?? t.id, track: t });
    // Uten server fyller radioen køen etter sangen. Ellers ville køen vært andre utgaver av det samme.
    if (api.lokal) return void player.playList([t], 0);
    player.playList(tracks, i);
  };
  // Beste treff som stort kort. Har du sangen selv, er det din egen kopi som vises.
  const egenTopp = !artist && !addTo && tracks[0];
  const topp: Sang | undefined = artist || addTo ? undefined : egenTopp
    ? { kind: 'song', title: egenTopp.title, artist: egenTopp.artist, url: egenTopp.id, have: true, track: egenTopp }
    : remoteSongs[0];
  const fieldEl = (
    <SearchField
      value={q}
      onChangeText={text => { setQ(text); typedQuery(text); }}
      autoFocus
      onFocus={() => { setFocused(true); void syncRecent(); }}
      onSubmit={() => { rememberQuery(q); setValgtSok(q.trim()); }}
      placeholder={mobil ? 'Skriv for å søke' : 'Hva vil du høre på?'}
      onRecognize={() => router.push('/recognize')}
      onBack={mobil ? () => {
        Keyboard.dismiss();
        if (router.canGoBack()) router.back();
        else goTab('home');
      } : undefined}
      ring={!mobil}
      height={iphone || inNav ? 44 : 52}
    />
  );

  return (
    <Screen
      omslagslys
      title={active ? undefined : 'Søk'}
      hideHeader={active}
      headerField={active && inNav ? fieldEl : undefined}
      pinned={active && NATIVE_TABS ? <View style={[s.activeBar, { paddingTop: 0 }]}><View style={{ flex: 1 }}>{fieldEl}</View></View> : undefined}
      items={active
        ? undefined
        : YUBAL_ENABLED ? [{ label: 'Nedlastinger', icon: 'download', sf: 'arrow.down.circle', onPress: () => go('/yubal') }] : undefined}
    >
      {topBar ? null : active && NATIVE_TABS ? null : active && !inNav ? (
        <View style={[s.activeBar, NATIVE_TABS && wideScreen && { paddingTop: 70 }]}>
          <View style={{ flex: 1 }}>{fieldEl}</View>
        </View>
      ) : active ? null : (
        <Pressable onPress={() => setFocused(true)} style={({ pressed }) => [s.bigFieldWrap, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="search" accessibilityLabel="Hva vil du høre på?">
          {/* Glassfelt med en tynn stripe i Klang-fargene rundt */}
          <LinearGradient colors={['#FFC247', '#FF6B5A', '#E8457C', '#9B5CF6']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.bigFieldRing}>
            <Glass radius={26} style={s.bigField}>
              <View><Icon name="search" size={22} color={colors.accent} strokeWidth={2.4} /></View>
              <T weight="bold" size={17} color={colors.textDim}>Hva vil du høre på?</T>
            </Glass>
          </LinearGradient>
        </Pressable>
      )}

      {addTo ? (
        <View style={s.addBanner}>
          <Icon name="plusCircle" size={20} color={colors.accent} />
          <T size={14} weight="semibold" style={{ flex: 1 }} numberOfLines={1}>Trykk på sanger for å legge dem i {target.data?.name ?? 'spillelisten'}</T>
          <Pressable onPress={() => router.back()} hitSlop={8} accessibilityRole="button"><T size={14} weight="bold" color={colors.accent}>Ferdig</T></Pressable>
        </View>
      ) : null}
      {!q.trim() ? <Recent leggTil={addTo ? addSong : undefined} onPick={(text) => {
        setQ(text);
        rememberQuery(text);
        if (topBar) router.setParams({ q: text });
      }} /> : null}
      {!active ? <Browse /> : null}

      {active && query && YUBAL_ENABLED && !api.lokal ? (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 }}>
          <Chip label="Alt" active={scope === 'alt'} onPress={() => setScope('alt')} />
          <Chip label="Bare det jeg har" active={scope === 'bibliotek'} onPress={() => setScope('bibliotek')} />
          <Chip label="Podkaster" active={scope === 'podkaster'} onPress={() => setScope('podkaster')} />
        </View>
      ) : null}
      {active && query && d && api.utenServer && !api.lokal && scope !== 'podkaster' ? (
        <T size={13} color={colors.textDim} style={{ paddingHorizontal: 16, paddingTop: 14, lineHeight: 19 }}>Serveren svarer ikke. Du ser det du har lastet ned{YUBAL_ENABLED && remote ? ', og sanger rett fra YouTube Music' : ''}.</T>
      ) : null}
      {active && query && forslag && valgtSok !== query ? (
        <Hurtigsok
          forslag={forslag}
          tekst={q}
          velgSok={(tekst) => { Keyboard.dismiss(); setQ(tekst); rememberQuery(tekst); setValgtSok(tekst.trim()); }}
          fyll={(tekst) => { setQ(`${tekst} `); typedQuery(`${tekst} `); }}
          velg={(t) => {
            rememberQuery(t.slag === 'sang' ? `${t.tittel} ${t.artist}` : t.tittel);
            if (t.slag === 'sang') return void playFromYouTube({ kind: 'song', title: t.tittel, artist: t.artist, url: `https://music.youtube.com/watch?v=${t.id}`, thumbnail: t.bilde });
            // Har du artisten selv, åpnes artistsiden. Ellers vises artisten med sanger og album i søket.
            const egen = t.slag === 'artist' ? finn(t.tittel).find((a) => a.name.toLocaleLowerCase('nb') === t.tittel.toLocaleLowerCase('nb')) : undefined;
            if (egen) return go(`/artist/${encodeURIComponent(egen.id)}`);
            const tekst = t.slag === 'artist' ? t.tittel : `${t.tittel} ${t.artist}`.trim();
            Keyboard.dismiss(); setQ(tekst); setValgtSok(tekst);
          }}
        />
      ) : null}
      {active && query && (res.loading || venter) && !d ? <Loading /> : null}
      {active && query && !d && res.error && (!utvidet || ekstra.error) ? <T color={colors.danger} style={{ padding: 16 }}>{res.error}</T> : null}

      {active && query && scope !== 'podkaster' && artist ? <ArtistSection artist={artist} opened={opened} /> : null}

      {active && query && scope === 'podkaster' ? (
        <>
          {pods.loading && !pods.data ? <Loading /> : null}
          {klar && pods.error ? <T color={colors.danger} style={{ padding: 16 }}>{pods.error}</T> : null}
          <View style={s.podGrid}>
            {shows.map((sh) => <ShowCard key={sh.feedUrl} show={sh} size={podSize} />)}
          </View>
          {pods.data && !shows.length ? <T color={colors.textDim} style={{ padding: 16 }}>Fant ingen podkaster.</T> : null}
        </>
      ) : null}

      {active && query && d && scope !== 'podkaster' ? (
        <>
          {!artist && d.artists.length ? (
            <View style={s.pills}>
              {d.artists.slice(0, 6).map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => {
                    opened({ kind: 'artist', id: a.id, title: a.name, subtitle: 'Artist', coverId: a.coverId, seed: a.id });
                    go(`/artist/${encodeURIComponent(a.id)}`);
                  }}
                  style={s.artistPill}
                  accessibilityRole="button"
                >
                  <T size={13} weight="semibold">{a.name}</T>
                </Pressable>
              ))}
            </View>
          ) : null}

          {topp ? <Topptreff sang={topp} onPress={egenTopp ? () => spillEgen(0) : api.utenServer ? () => void playFromYouTube(topp) : undefined} /> : null}
          {tracks.length + remoteSongs.length > (topp ? 1 : 0) ? <SectionHeader title="Sanger" kicker={artist ? 'Andre treff' : undefined} /> : null}
          {tracks.slice(0, 10).map((t, i) => (i === 0 && egenTopp ? null :
            <TrackRow
              key={t.id}
              track={t}
              onPress={() => (addTo ? addSong(t) : spillEgen(i))}
              select={addTo ? { checked: addedIds.has(t.id), active: true, onToggle: () => addSong(t) } : undefined}
            />
          ))}
          {(topp && !egenTopp ? remoteSongs.slice(1) : remoteSongs).map((r) => <DiscSongRow key={r.url} item={r} onPlayAny={api.utenServer && !('have' in r && r.have) ? () => void playFromYouTube(r) : undefined} />)}

          {d.albums.length || remoteAlbums.length ? <SectionHeader title="Album" /> : null}
          {d.albums.length || remoteAlbums.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
              {d.albums.map((a) => (
                <AlbumCard key={a.id} album={a} onOpen={() => opened({ kind: 'album', id: a.id, title: a.title, subtitle: a.artist, coverId: a.coverId, seed: a.id })} />
              ))}
              {remoteAlbums.map((r) => <DiscAlbumCard key={r.url} item={r} />)}
            </ScrollView>
          ) : null}

          {/* Offentlige spillelister fra YouTube Music, som i YT Music-appen. */}
          {remote && d.playlists?.length ? (
            <>
              <SectionHeader kicker="Fra YouTube Music" title="Spillelister" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
                {d.playlists.map((p) => (
                  <TapPressable key={p.id} onPress={() => {
                    opened({ kind: 'ytplaylist', id: p.id, title: p.title, subtitle: p.owner });
                    go(`/ytplaylist/${encodeURIComponent(p.id)}`);
                  }} style={{ width: 150 }} accessibilityRole="button" accessibilityLabel={`Spilleliste ${p.title}`}>
                    {p.thumbnail ? <Image source={bildeKilde(p.thumbnail, 300)} cachePolicy="memory-disk" style={{ width: 150, height: 150, borderRadius: 12, backgroundColor: colors.surface3 }} /> : <View style={{ width: 150, height: 150, borderRadius: 12, backgroundColor: colors.surface3 }} />}
                    <T size={13} weight="semibold" numberOfLines={2} style={{ marginTop: 8 }}>{p.title}</T>
                    <T size={12} color={colors.textFaint} numberOfLines={1}>{p.owner}</T>
                  </TapPressable>
                ))}
              </ScrollView>
            </>
          ) : null}

          {shows.length ? (
            <>
              <SectionHeader title="Podkaster" action="Se alle" onAction={() => setScope('podkaster')} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
                {shows.slice(0, 10).map((sh) => <ShowCard key={sh.feedUrl} show={sh} size={140} />)}
              </ScrollView>
            </>
          ) : null}

          {empty ? <T color={colors.textDim} style={{ padding: 16 }}>Ingen treff.</T> : null}
        </>
      ) : null}
    </Screen>
  );
}

/** Vis søkeord og åpne treff før snarveier og sjangre. */
function Recent({ onPick, leggTil }: { onPick: (text: string) => void; leggTil?: (t: Track) => void }) {
  const s = useStil();
  const colors = useFarger();
  const history = useRecentSearches();
  const items = history.items.filter(it => YUBAL_ENABLED || it.kind !== 'ytplaylist');
  const [expanded, setExpanded] = useState(false);
  const queries = history.queries;
  const open = (it: RecentItem) => {
    if (leggTil && it.kind === 'song' && it.track) return leggTil(it.track);
    rememberItem(it);
    if (it.kind === 'song' && it.track) player.playList([it.track]);
    else go(`/${it.kind}/${encodeURIComponent(it.id)}`);
  };
  const kind = { album: 'Album', artist: 'Artist', song: 'Sang', playlist: 'Spilleliste', ytplaylist: 'Spilleliste' } as const;
  if (!items.length && !queries.length) {
    return <T color={colors.textDim} style={{ padding: 20, lineHeight: 21 }}>Det du søker etter og åpner, dukker opp her.</T>;
  }
  return (
    <View style={{ paddingTop: 10 }}>
      <View style={s.recentHead}>
        <T weight="extrabold" size={20} style={{ flex: 1 }}>Nylige søk</T>
        <Pressable onPress={() => bekreft({ title: 'Tøm søkehistorikken?', subtitle: 'Den tømmes på alle enhetene dine.', text: 'Tøm', onPress: clearRecent })} hitSlop={8} accessibilityRole="button" accessibilityLabel="Tøm søkehistorikken">
          <T size={13} weight="semibold" color={colors.textDim}>Tøm</T>
        </Pressable>
      </View>
      {queries.length ? (
        <View style={{ paddingBottom: 12 }}>
          {(expanded ? queries : queries.slice(0, 4)).map((text) => (
            <Pressable key={text} onPress={() => onPick(text)} onLongPress={() => forgetQuery(text)} style={({ pressed }) => [s.queryRow, pressed && { backgroundColor: `rgba(${colors.blekk},0.04)` }]} accessibilityRole="button" accessibilityHint="Hold for å fjerne">
              <Icon name="history" size={22} color={colors.textDim} />
              <T size={16} weight="semibold" numberOfLines={1} style={{ flex: 1 }}>{text}</T>
              <Pressable onPress={e => { e.stopPropagation(); forgetQuery(text); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Fjern «${text}»`}>
                <Icon name="close" size={20} color={colors.textDim} />
              </Pressable>
            </Pressable>
          ))}
        </View>
      ) : null}
      {items.length ? (
        <>
          <View style={s.recentHead}><T weight="bold" size={18}>Tidligere treff</T></View>
          {(expanded ? items : items.slice(0, 4)).map((it) => (
            <Pressable key={it.kind + it.id} onPress={() => open(it)} style={({ pressed }) => [s.recentRow, pressed && { backgroundColor: `rgba(${colors.blekk},0.04)` }]} accessibilityRole="button">
              <Cover coverId={it.coverId} seed={it.seed ?? it.id} size={56} rounded={it.kind === 'artist' ? 28 : 4} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="bold" size={16} numberOfLines={1}>{it.title}</T>
                <T size={13} color={colors.textDim} numberOfLines={1}>{[kind[it.kind], it.kind === 'artist' ? null : it.subtitle].filter(Boolean).join(' · ')}</T>
              </View>
              {it.kind === 'song' && it.track ? (
                <Pressable onPress={() => openAddToPlaylist(it.track!)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Legg ${it.title} i en spilleliste`}>
                  <Icon name="plusCircle" size={26} color={colors.textDim} strokeWidth={1.7} />
                </Pressable>
              ) : null}
              <Pressable onPress={e => { e.stopPropagation(); forgetItem(it); }} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Fjern ${it.title}`}>
                <Icon name="close" size={22} color={colors.textDim} />
              </Pressable>
            </Pressable>
          ))}
        </>
      ) : null}
      {queries.length > 4 || items.length > 4 ? (
        <View style={{ alignSelf: 'flex-start', margin: 16 }}>
          <Chip label={expanded ? 'Vis færre' : 'Vis hele historikken'} onPress={() => setExpanded(!expanded)} />
        </View>
      ) : null}
    </View>
  );
}

/** Bla gjennom (Apple Music): store fargefliser — snarveier først, så sjangrene i biblioteket. */
function Browse() {
  const s = useStil();
  const home = useLibraryPage('home', () => api.home());
  const genres = useQuery(() => api.genres(), []);
  const [w, setW] = useState(0);
  const d = home.data;
  const year = new Date().getMonth() === 0 ? new Date().getFullYear() - 1 : new Date().getFullYear();
  const randomMix = async () => {
    const albums = [...(d?.random ?? []), ...(d?.recentlyAdded ?? [])].sort(() => Math.random() - 0.5).slice(0, 4);
    const lists = await Promise.all(albums.map((a) => api.album(a.id).then((x) => x.tracks).catch(() => [] as Track[])));
    const all = lists.flat().sort(() => Math.random() - 0.5);
    if (all.length) player.playList(all, 0);
  };
  const shortcuts: { title: string; icon: IconName; color: string; onPress: () => void }[] = [
    { title: 'Favoritter', icon: 'star', color: '#E5334B', onPress: () => go('/favorites') },
    { title: 'Tilfeldig miks', icon: 'shuffle', color: '#D9653F', onPress: randomMix },
    { title: 'Podkaster', icon: 'mic', color: '#2F9E96', onPress: () => goTab('podcasts') },
    { title: `Recap ${year}`, icon: 'sparkle', color: '#8A74D3', onPress: () => router.push(`/recap?year=${year}`) },
  ];
  // Yubal-nedlastinger bare når det gir et partall fliser.
  if (YUBAL_ENABLED && shortcuts.length % 2) shortcuts.push({ title: 'Nedlastinger', icon: 'download', color: '#C78A45', onPress: () => go('/yubal') });
  // To kolonner på telefon, flere på brede skjermer.
  const cols = w > 880 ? 4 : w > 600 ? 3 : 2;
  const gap = 14;
  const tw = w ? (w - 32 - gap * (cols - 1)) / cols : 0;
  const th = Math.round(tw * 0.56);
  const list = genres.data?.genres ?? [];
  return (
    <View style={{ paddingTop: 18 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {tw ? (
        <>
          <View style={s.grid}>
            {shortcuts.map((t) => <BrowseTile key={t.title} title={t.title} icon={t.icon} color={t.color} width={tw} height={th} onPress={t.onPress} />)}
          </View>
          {list.length ? (
            <>
              <T weight="extrabold" size={22} style={{ paddingHorizontal: 16, paddingTop: 26, paddingBottom: 12, letterSpacing: -0.5 }}>Sjangre</T>
              <View style={s.grid}>
                {list.map((g) => (
                  <BrowseTile key={g.name} title={g.name} color={tileColor(g.name)} coverId={g.coverIds[0]} width={tw} height={th} onPress={() => go(`/genre/${encodeURIComponent(g.name)}`)} />
                ))}
              </View>
            </>
          ) : genres.loading ? <Loading /> : null}
        </>
      ) : null}
    </View>
  );
}

/** Artisten du søkte på: populære sanger, album og singler, med det du mangler markert. */
function ArtistSection({ artist, opened }: { artist: ArtistDiscography; opened: (item: RecentItem) => void }) {
  const s = useStil();
  const colors = useFarger();
  const openArtist = () => {
    if (!artist.localId) return;
    opened({ kind: 'artist', id: artist.localId, title: artist.name });
    go(`/artist/${encodeURIComponent(artist.localId)}`);
  };
  const [allSongs, setAllSongs] = useState(false);
  const owned = (list: DiscItem[]) => list.filter((x) => x.have).length;
  const total = artist.albums.length + artist.singles.length;
  const ownedTotal = owned(artist.albums) + owned(artist.singles);
  const playable = artist.songs.filter((x) => x.have && x.track).map((x) => x.track!) as Track[];
  const songs = allSongs ? artist.songs : artist.songs.slice(0, 6);

  return (
    <View>
      {/* Trykk på bildet eller navnet for å åpne artisten */}
      <Pressable
        onPress={openArtist}
        disabled={!artist.localId}
        style={({ pressed }) => [s.artistHead, pressed && { opacity: 0.8 }]}
        accessibilityRole={artist.localId ? 'link' : undefined}
        accessibilityLabel={`Åpne ${artist.name}`}
      >
        {artist.thumbnail ? <Image source={bildeKilde(artist.thumbnail, 400)} cachePolicy="memory-disk" style={s.artistImg} /> : <View style={[s.artistImg, { backgroundColor: colors.surface3 }]} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={12} color={colors.textDim}>Artist</T>
          <T weight="extrabold" size={24} numberOfLines={2} style={{ letterSpacing: -0.6 }}>{artist.name}</T>
          <T size={13} color={colors.textDim}>
            {total ? `Du har ${ownedTotal} av ${total} utgivelser` : 'Ingen utgivelser funnet'}
          </T>
        </View>
      </Pressable>
      <View style={s.pills}>
        {playable.length ? (
          <Pressable onPress={() => player.playList(playable)} style={[s.artistPill, { backgroundColor: colors.accent }]} accessibilityRole="button">
            <T size={13} weight="bold" color={colors.bgDeep}>Spill det du har</T>
          </Pressable>
        ) : null}
        {artist.localId ? (
          <Pressable onPress={openArtist} style={s.artistPill} accessibilityRole="button">
            <T size={13} weight="semibold">Åpne i biblioteket</T>
          </Pressable>
        ) : null}
      </View>

      <SisteSanger artist={artist.name} katalog={artist} />
      {artist.songs.length ? <SectionHeader title="Populære sanger" kicker={`${owned(artist.songs)} av ${artist.songs.length} i biblioteket`} /> : null}
      {songs.map((x) => (
        <DiscSongRow key={x.url} item={x} subtitle={x.track?.album ?? x.artist} onPlay={() => {
          const t = x.track;
          if (!t) return;
          opened({ kind: 'song', id: t.id, title: t.title, subtitle: t.artist, coverId: t.coverId, track: t });
          player.playList(playable, Math.max(0, playable.findIndex(song => song.id === t.id)));
        }} />
      ))}
      {artist.songs.length > 6 ? (
        <Pressable onPress={() => setAllSongs((v) => !v)} style={{ paddingHorizontal: 16, paddingVertical: 10 }} accessibilityRole="button">
          <T color={colors.accent} weight="semibold">{allSongs ? 'Vis færre' : `Vis alle ${artist.songs.length}`}</T>
        </Pressable>
      ) : null}

      {artist.albums.length ? <SectionHeader title="Album" kicker={`${owned(artist.albums)} av ${artist.albums.length} i biblioteket`} /> : null}
      {artist.albums.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
          {artist.albums.map((a) => <DiscAlbumCard key={a.url} item={a} />)}
        </ScrollView>
      ) : null}

      {artist.singles.length ? <SectionHeader title="Singler og EP-er" /> : null}
      {artist.singles.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
          {artist.singles.map((a) => <DiscAlbumCard key={a.url} item={a} size={120} />)}
        </ScrollView>
      ) : null}
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  addBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, backgroundColor: `rgba(${colors.blekk},0.07)` },
  bigFieldWrap: { marginHorizontal: 16, marginTop: 8 },
  bigFieldRing: { borderRadius: 28, padding: 1.5 },
  bigField: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 52, paddingHorizontal: 18, backgroundColor: colors.bg },
  tile: { height: 104, borderRadius: 16, padding: 14, overflow: 'hidden', justifyContent: 'flex-start' },
  ring: { position: 'absolute', borderWidth: 1.5, borderColor: '#fff' },
  tileDot: { position: 'absolute', right: 12, bottom: 12, width: 44, height: 44, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  activeBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 8 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, borderRadius: 24, backgroundColor: colors.surface2, paddingHorizontal: 16 },
  input: { flex: 1, color: colors.text, fontFamily: fonts.semibold, fontSize: 17, height: '100%' },
  cancel: { height: 44, paddingHorizontal: 16, justifyContent: 'center' },
  recentHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 8 },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 7 },
  queryRow: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 20, height: 52 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 16 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingTop: 14 },
  artistPill: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.surface2, justifyContent: 'center' },
  artistHead: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingTop: 20 },
  artistImg: { width: 92, height: 92, borderRadius: 46 },
  podGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 16, paddingTop: 8 },
  shelf: { paddingHorizontal: 16, gap: 14 },
}));
