import { lagStil, useFarger } from '../../../src/tema';
import { bibliotekRute } from '../../../src/brettLayout';
import { spillelisteMeny } from '../../../src/components/SpillelisteMeny';
import { flyttListe } from '../../../src/spillelisteValg';
import { getItem, setItem } from '../../../src/storage';
import { useContentWidth } from '../../../src/components/Shell';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../../../src/api';
import { YUBAL_ENABLED } from '../../../src/features';
import { useIsWide, useLibraryPage } from '../../../src/hooks';
import { go } from '../../../src/nav';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { Cover, ErrorView, Loading, T } from '../../../src/components/ui';
import { fonts, radius } from '../../../src/theme';
import { OFFLINE_SUPPORTED, useOffline } from '../../../src/offline';

const android = Platform.OS === 'android';

// Bibliotek som i Spotify og YT Music: filterbrikker, sortering, liste eller rutenett, Favoritter festet øverst.

type Kind = 'playlist' | 'album' | 'artist';
type Filter = Kind | null;
type Sort = 'nylige' | 'navn' | 'egen';
type Item = { kind: Kind; id: string; title: string; subtitle: string; coverId?: string; seed: string; order: number };

const LABEL: Record<Kind, string> = { playlist: 'Spilleliste', album: 'Album', artist: 'Artist' };

export default function Library() {
  const s = useStil();
  const colors = useFarger();
  const off = useOffline();
  const dl = OFFLINE_SUPPORTED ? off.usage() : null;
  // Mobil: bare spillelistene som standard; album og artister via filtrene (som i Spotify).
  const wideLib = useIsWide() || (Platform.OS === 'ios' && Platform.isPad);
  const [filter, setFilter] = useState<Filter>(wideLib ? null : 'playlist');
  const [sort, setSort] = useState<Sort>('nylige');
  const [grid, setGrid] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const lists = useLibraryPage('playlists', () => api.playlists());
  // Standardvisningen på Android trenger bare spillelistene.
  const needAlbums = !android || filter !== 'playlist';
  const albums = useLibraryPage('albums:200', () => api.albums(200), needAlbums);
  const home = useLibraryPage('home', () => api.home(), needAlbums && (!android || filter !== 'artist'));
  const user = useSyncExternalStore((cb) => api.subscribe(cb), () => api.user);
  const wide = useIsWide();

  const nøkkel = 'bibliotek.rekkefolge.' + user?.id + '.' + encodeURIComponent(api.serverUrl).replace(/[^a-z0-9.-]/gi, '_');
  const [orden, settOrden] = useState<string[]>([]);
  useEffect(() => {
    let aktiv = true;
    settOrden([]);
    setSort('nylige');
    void getItem(nøkkel).then(data => {
      if (!aktiv || !data) return;
      const ids = JSON.parse(data);
      if (Array.isArray(ids) && ids.every(id => typeof id === 'string')) {
        settOrden(ids);
        setSort('egen');
      }
    }).catch(() => {});
    return () => { aktiv = false; };
  }, [nøkkel]);
  const ranger = new Map(orden.map((id, i) => [id, i]));
  const items = useMemo(() => {
    const out: Item[] = [];
    // «Nylige»: det du spiller mest først, så spillelister, så nylig lagt til.
    const played = new Map((home.data?.mostPlayed ?? []).map((a, i) => [a.id, i]));
    (lists.data?.playlists ?? []).forEach((p, i) =>
      out.push({ kind: 'playlist', id: p.id, title: p.name, subtitle: `${p.trackCount ?? 0} sanger`, coverId: p.coverId, seed: p.id, order: 100 + i }),
    );
    (albums.data?.albums ?? []).forEach((a, i) =>
      out.push({ kind: 'album', id: a.id, title: a.title, subtitle: a.artist, coverId: a.coverId, seed: a.id, order: played.has(a.id) ? played.get(a.id)! : 1000 + i }),
    );
    // Artister ut fra albumene.
    const seen = new Set<string>();
    (albums.data?.albums ?? []).forEach((a, i) => {
      const key = a.artistId ?? a.artist;
      if (!a.artistId || seen.has(key)) return;
      seen.add(key);
      out.push({ kind: 'artist', id: a.artistId, title: a.artist, subtitle: 'Artist', coverId: a.coverId, seed: key, order: 2000 + i });
    });
    return out;
  }, [lists.data, albums.data, home.data]);

  const plass = (x: Item) => x.kind === 'playlist' ? (ranger.get(x.id) ?? orden.length + x.order) : orden.length + 10000 + x.order;
  const shown = items
    .filter((x) => !filter || x.kind === filter)
    .sort((a, b) => (sort === 'navn' ? a.title.localeCompare(b.title, 'nb') : sort === 'egen' ? plass(a) - plass(b) : a.order - b.order));

  const spillelister = new Map(lists.data?.playlists.map(p => [p.id, p]));
  const hold = (x: Item) => {
    const liste = x.kind === 'playlist' && spillelister.get(x.id);
    if (!liste) return undefined;
    return () => {
      const lister = shown.filter(t => t.kind === 'playlist').map(t => spillelister.get(t.id)!);
      spillelisteMeny(liste, lister, i => {
        const ny = flyttListe(lister.map(l => l.id), x.id, i);
        settOrden(ny);
        setSort('egen');
        void setItem(nøkkel, JSON.stringify(ny)).catch(() => setError('Kunne ikke lagre rekkefølgen på enheten.'));
      });
    };
  };
  const sortNavn = sort === 'egen' ? 'Egen rekkefølge' : sort === 'nylige' ? 'Nylige' : 'A–Å';

  const create = async (given?: string) => {
    const n = (given ?? name).trim();
    if (!n) return;
    setError('');
    try {
      const r = await api.createPlaylist(n);
      setName('');
      setCreating(false);
      lists.reload();
      go(`/playlist/${encodeURIComponent(r.playlist.id)}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const open = (x: Item) => go(`/${x.kind}/${encodeURIComponent(x.id)}`);
  // Flere kolonner på store skjermer i stedet for større ruter.
  const contentW = useContentWidth();
  const [målt, mål] = useState(0);
  const cell = bibliotekRute(målt || contentW, wide);
  const loading = (lists.loading && !lists.data) || (needAlbums && albums.loading && !albums.data);
  const initials = (user?.displayName || user?.username || '?').slice(0, 1).toUpperCase();

  return (
    <Screen
      title="Bibliotek" groupActions
      onRefresh={() => (lists.reload(), albums.reload())}
      items={[
        { label: 'Bla gjennom', icon: 'grid', sf: 'square.grid.2x2', onPress: () => go('/browse') },
        { label: 'Lyttermerker', icon: 'star', sf: 'star.fill', onPress: () => go('/merker') },
        { label: 'Historikk', icon: 'history', sf: 'clock.arrow.circlepath', onPress: () => go('/history') },
        { label: 'Importer og synkroniser', icon: 'playlist', sf: 'arrow.triangle.2.circlepath', onPress: () => go('/listeimport') },
        // iPhone/iPad: systemets navnedialog (feltet havner ikke under navigasjonslinja eller tastaturet).
        { label: 'Ny spilleliste', icon: 'plus', sf: 'plus', onPress: () => (Platform.OS === 'ios'
          ? Alert.prompt('Ny spilleliste', 'Gi spillelisten et navn.', [{ text: 'Avbryt', style: 'cancel' }, { text: 'Lag', onPress: (v?: string) => void create(v ?? '') }], 'plain-text')
          : setCreating((v) => !v)) },
      ]}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        {filter ? (
          <Pressable onPress={() => setFilter(null)} style={[s.chip, s.clear]} accessibilityRole="button" accessibilityLabel="Fjern filter">
            <Icon name="close" size={16} />
          </Pressable>
        ) : null}
        {(['playlist', 'album', 'artist'] as Kind[])
          .filter((k) => wideLib ? !filter || filter === k : true)
          .map((k) => (
            <Pressable key={k} onPress={() => setFilter(filter === k ? null : k)} style={[s.chip, filter === k && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: filter === k }}>
              {android && filter === k && <Icon name="check" size={17} color={colors.bgDeep} />}
              <T weight="bold" size={android ? 13 : 14} color={filter === k ? colors.bgDeep : colors.text}>{{ playlist: 'Spillelister', album: 'Album', artist: 'Artister' }[k]}</T>
            </Pressable>
          ))}
        {!filter ? (
          <Pressable onPress={() => go('/browse')} style={s.chip} accessibilityRole="button">
            <T weight="bold" size={14}>Bla gjennom</T>
          </Pressable>
        ) : null}
        {!filter && YUBAL_ENABLED ? (
          <Pressable onPress={() => go('/yubal')} style={s.chip} accessibilityRole="button">
            <T weight="bold" size={14}>Nedlastinger</T>
          </Pressable>
        ) : null}
      </ScrollView>

      {creating ? (
        <View style={s.newRow}>
          <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={name} onChangeText={setName} autoFocus placeholder="Navn på ny spilleliste" placeholderTextColor={colors.textFaint} style={s.input} onSubmitEditing={() => void create()} returnKeyType="done" accessibilityLabel="Navn på ny spilleliste" />
          <Pressable onPress={() => void create()} style={s.make} accessibilityRole="button"><T weight="bold" color={colors.bgDeep}>Lag</T></Pressable>
        </View>
      ) : null}
      {error ? <T color={colors.danger} style={{ paddingHorizontal: 16, paddingTop: 8 }}>{error}</T> : null}

      <View style={s.bar}>
        <Pressable onPress={() => setSort((x) => (x === 'nylige' ? 'navn' : x === 'navn' && orden.length ? 'egen' : 'nylige'))} style={s.sort} accessibilityRole="button" accessibilityLabel={`Sortert etter ${sortNavn}`}>
          <Icon name="sort" size={18} />
          <T weight="bold" size={14}>{sortNavn}</T>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => setGrid((g) => !g)} hitSlop={8} accessibilityRole="button" accessibilityLabel={grid ? 'Vis som liste' : 'Vis som rutenett'}>
          <Icon name={grid ? 'list' : 'grid'} size={22} />
        </Pressable>
      </View>

      {loading ? <Loading /> : null}
      {needAlbums && albums.error && !albums.data && !lists.error ? <ErrorView message={albums.error} onRetry={albums.reload} /> : null}
      {lists.error && !dl?.count ? <ErrorView message={lists.error} onRetry={lists.reload} /> : null}
      {lists.error && dl?.count ? <T color={colors.textDim} style={{ paddingHorizontal: 16, paddingBottom: 8 }}>Frakoblet – det du har lastet ned kan fortsatt spilles.</T> : null}

      {grid ? (
        <View onLayout={e => mål(e.nativeEvent.layout.width)} style={[s.grid, { gap: 12 }]}>
          {!filter || filter === 'playlist' ? (
            <Pressable onPress={() => go('/favorites')} style={{ width: cell }} accessibilityRole="button">
              <FavCover size={cell} />
              <T weight="bold" size={13} numberOfLines={1} style={{ marginTop: 6 }}>Favoritter</T>
              <T size={12} color={colors.textDim} numberOfLines={1}>Festet</T>
            </Pressable>
          ) : null}
          {!filter ? (
            <Pressable onPress={() => go('/history')} style={{ width: cell }} accessibilityRole="button">
              <View style={{ width: cell, height: cell, borderRadius: 8, backgroundColor: colors.lys ? colors.surface2 : '#2C2638', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="history" size={28} color={colors.gold} />
              </View>
              <View style={{ marginTop: 6 }}>
                <T weight="bold" size={13} numberOfLines={1}>Historikk</T>
                <T size={12} numberOfLines={1} color={colors.textDim}>Det du har spilt</T>
              </View>
            </Pressable>
          ) : null}
          {!filter ? (
            <Pressable onPress={() => go('/merker')} style={{ width: cell }} accessibilityRole="button">
              <View style={{ width: cell, height: cell, borderRadius: 8, backgroundColor: colors.lys ? colors.surface2 : '#3B2918', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="star" size={28} color={colors.gold} />
              </View>
              <View style={{ marginTop: 6 }}>
                <T weight="bold" size={13} numberOfLines={1}>Lyttermerker</T>
                <T size={12} numberOfLines={1} color={colors.textDim}>Dine musikalske milepæler</T>
              </View>
            </Pressable>
          ) : null}
          {!filter ? (
            <Pressable onPress={() => go('/books')} style={{ width: cell }} accessibilityRole="button">
              <BooksTile size={cell} />
              <T weight="bold" size={13} numberOfLines={1} style={{ marginTop: 6 }}>Bøker</T>
              <T size={12} color={colors.textDim} numberOfLines={1}>Lydbøker og e-bøker</T>
            </Pressable>
          ) : null}
          {dl && (dl.count || dl.pending) && (!filter || filter === 'playlist') ? (
            <Pressable onPress={() => go('/downloads')} style={{ width: cell }} accessibilityRole="button">
              <DlCover size={cell} />
              <T weight="bold" size={13} numberOfLines={1} style={{ marginTop: 6 }}>Nedlastet</T>
              <T size={12} color={colors.textDim} numberOfLines={1}>{dl.count} sanger</T>
            </Pressable>
          ) : null}
          {shown.map((x, i) => (
            <Pressable key={x.kind + x.id} onPress={() => open(x)} onLongPress={hold(x)} style={{ width: cell }} accessibilityRole="button">
              <Cover priority={android && i < 12 ? 'high' : undefined} coverId={x.coverId} seed={x.seed} size={cell} rounded={x.kind === 'artist' ? cell / 2 : 6} />
              <T weight="bold" size={13} numberOfLines={1} style={{ marginTop: 6, textAlign: x.kind === 'artist' ? 'center' : 'left' }}>{x.title}</T>
              <T size={12} color={colors.textDim} numberOfLines={1} style={{ textAlign: x.kind === 'artist' ? 'center' : 'left' }}>{LABEL[x.kind]}</T>
            </Pressable>
          ))}
        </View>
      ) : (
        <View>
          {!filter || filter === 'playlist' ? (
            <Pressable onPress={() => go('/favorites')} style={({ pressed }) => [s.row, pressed && s.pressed]} accessibilityRole="button">
              <FavCover size={64} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="bold" size={16}>Favoritter</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="pin" size={13} color={colors.accent} />
                  <T size={13} color={colors.textDim}>Spilleliste · {user?.displayName || user?.username || initials}</T>
                </View>
              </View>
            </Pressable>
          ) : null}
          {!filter ? (
            <Pressable onPress={() => go('/books')} style={({ pressed }) => [s.row, pressed && s.pressed]} accessibilityRole="button">
              <BooksTile size={64} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="bold" size={16}>Bøker</T>
                <T size={13} color={colors.textDim}>Lydbøker og e-bøker</T>
              </View>
            </Pressable>
          ) : null}
          {dl && (dl.count || dl.pending) && (!filter || filter === 'playlist') ? (
            <Pressable onPress={() => go('/downloads')} style={({ pressed }) => [s.row, pressed && s.pressed]} accessibilityRole="button">
              <DlCover size={64} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="bold" size={16}>Nedlastet</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="pin" size={13} color={colors.teal} />
                  <T size={13} color={colors.textDim}>{dl.pending ? `Laster ned ${dl.pending} …` : `${dl.count} sanger på telefonen`}</T>
                </View>
              </View>
            </Pressable>
          ) : null}
          {shown.map((x, i) => (
            <Pressable key={x.kind + x.id} onPress={() => open(x)} onLongPress={hold(x)} style={({ pressed }) => [s.row, pressed && s.pressed]} accessibilityRole="button" accessibilityLabel={`${LABEL[x.kind]}: ${x.title}`}>
              <Cover priority={android && i < 12 ? 'high' : undefined} coverId={x.coverId} seed={x.seed} size={64} rounded={x.kind === 'artist' ? 32 : 4} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="bold" size={16} numberOfLines={1}>{x.title}</T>
                <T size={13} color={colors.textDim} numberOfLines={1}>{x.kind === 'artist' ? 'Artist' : `${LABEL[x.kind]} · ${x.subtitle}`}</T>
              </View>
            </Pressable>
          ))}
          {!loading && !shown.length && !(needAlbums && albums.error) ? <T color={colors.textDim} style={{ padding: 20 }}>Ingenting her ennå.</T> : null}
        </View>
      )}
    </Screen>
  );
}

function BooksTile({ size }: { size: number }) {
  return (
    <LinearGradient colors={['#B85A2E', '#FFC247']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: size, height: size, borderRadius: 4, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="book" size={size * 0.42} color="#fff" />
    </LinearGradient>
  );
}

function DlCover({ size }: { size: number }) {
  return (
    <LinearGradient colors={['#0E3B3A', '#1F8C84', '#3DD6C6']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: size, height: size, borderRadius: 4, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="download" size={size * 0.4} color="#fff" />
    </LinearGradient>
  );
}

function FavCover({ size }: { size: number }) {
  return (
    <LinearGradient colors={['#5B3FF6', '#9B5CF6', '#7FD8C8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: 4, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="star" size={size * 0.38} color="#fff" />
    </LinearGradient>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  chips: { paddingHorizontal: 16, gap: android ? 6 : 8, paddingTop: 8 },
  chip: android ? { minHeight: 44, paddingHorizontal: 12, borderRadius: 24, backgroundColor: colors.lys ? colors.surface2 : '#2b292a', flexDirection: 'row', alignItems: 'center', gap: 5 } : { height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.surface2, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.1)`, justifyContent: 'center' },
  chipOn: { ...(android && { borderRadius: 14 }), backgroundColor: colors.accent, borderColor: colors.accent },
  clear: { width: android ? 44 : 36, justifyContent: 'center', paddingHorizontal: 0, alignItems: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 32 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 7 },
  pressed: { backgroundColor: `rgba(${colors.blekk},0.04)` },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingTop: 8 },
  newRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 14 },
  input: { flex: 1, height: android ? 50 : 44, borderRadius: android ? 26 : radius.sm, backgroundColor: android ? '#2b292a' : colors.surface2, color: colors.text, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 16 },
  make: { height: android ? 50 : 44, paddingHorizontal: 18, borderRadius: android ? 17 : radius.sm, backgroundColor: colors.accent, justifyContent: 'center' },
}));
