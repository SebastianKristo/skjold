import { lagStil, useFarger } from '../../../src/tema';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../src/api';
import { SORTS, groupKey, sortBooks, type BookSort } from '../../../src/books';
import { BookTile, ContinueBook } from '../../../src/components/Books';
import { Screen } from '../../../src/components/Screen';
import { Button, Chip, ErrorView, Loading, SectionHeader, T } from '../../../src/components/ui';
import { ingenBoker } from '../../../src/ingenBoker';
import { useIsWide, useLibraryPage } from '../../../src/hooks';
import { toast } from '../../../src/toast';
import type { AudioBook, EBook } from '../../../src/types';

type Tab = 'lyd' | 'les';

/** Bøker: lydbøker og e-bøker, med «Fortsett å lytte/lese» øverst og hele biblioteket under. */
export default function Books() {
  const s = useStil();
  const colors = useFarger();
  const params = useLocalSearchParams<{ fane?: string }>();
  const [tab, setTab] = useState<Tab>(params.fane === 'les' ? 'les' : 'lyd');
  const [sort, setSort] = useState<BookSort>('nylig');
  const q = useLibraryPage('books', () => api.books());
  const wide = useIsWide();
  const { width } = useWindowDimensions();
  const [gw, setGw] = useState(0);
  const d = q.data;
  const progress = d?.progress ?? {};

  const list: (AudioBook | EBook)[] = tab === 'lyd' ? d?.audiobooks ?? [] : d?.ebooks ?? [];
  const sorted = useMemo(() => sortBooks(list, sort, progress), [list, sort, progress]);
  const going = useMemo(
    () => list.filter((b) => progress[b.id] && !progress[b.id]!.completed && progress[b.id]!.percent > 0)
      .sort((a, b) => progress[b.id]!.updatedAt.localeCompare(progress[a.id]!.updatedAt)).slice(0, 12),
    [list, progress],
  );

  // Rutenett som fyller bredden: flere kolonner på brede skjermer.
  const cols = gw > 1200 ? 7 : gw > 1000 ? 6 : gw > 760 ? 5 : gw > 540 ? 4 : tab === 'lyd' ? 2 : 3;
  const cell = gw ? Math.floor((gw - 32 - 16 * (cols - 1)) / cols) : 140;
  const contW = Math.round(Math.min(wide ? 420 : width - 56, 460));
  const configured = d ? (tab === 'lyd' ? d.configured.audio : d.configured.ebook) || d.configured.audiobookshelf : true;

  // Overskrifter per forfatter/serie når lista er sortert slik.
  const groups: { key: string | null; items: (AudioBook | EBook)[] }[] = [];
  for (const b of sorted) {
    const k = groupKey(b, sort);
    const last = groups[groups.length - 1];
    if (last && last.key === k) last.items.push(b);
    else groups.push({ key: k, items: [b] });
  }

  const rescan = async () => {
    toast('Leter etter nye bøker …');
    try {
      const r = await api.scanBooks();
      toast(`${r.audiobooks} lydbøker og ${r.ebooks} e-bøker${r.errors.length ? ` · ${r.errors.length} feil` : ''}`);
      q.reload();
    } catch (err) {
      toast((err as Error).message);
    }
  };

  return (
    <Screen
      title="Bøker"
      onRefresh={q.reload}
      refreshing={q.loading && !q.preview && Boolean(d)}
      items={api.isAdmin ? [{ label: 'Let etter nye bøker', icon: 'refresh', sf: 'arrow.clockwise', onPress: () => void rescan() }] : undefined}
    >
      <View style={s.tabs}>
        <Chip label="Lydbøker" active={tab === 'lyd'} onPress={() => setTab('lyd')} />
        <Chip label="E-bøker" active={tab === 'les'} onPress={() => setTab('les')} />
      </View>

      {q.loading && !d ? <Loading /> : null}
      {q.error && !d ? <ErrorView message={q.error} onRetry={q.reload} /> : null}
      {d?.error ? <T size={13} color={colors.gold} style={{ paddingHorizontal: 16, paddingBottom: 8 }}>Audiobookshelf: {d.error}</T> : null}

      {d && !configured ? (
        <View style={s.empty}>
          <T weight="bold" size={17}>{tab === 'lyd' ? 'Ingen lydbøker ennå' : 'Ingen e-bøker ennå'}</T>
          <T color={colors.textDim} style={{ lineHeight: 21 }}>
            {api.isAdmin ? ingenBoker(tab, Boolean(d.skjoldOs)) : 'Admin har ikke lagt inn noen bøker på serveren ennå.'}
          </T>
          {api.isAdmin ? <Button title="Koble til Audiobookshelf" variant="secondary" onPress={() => router.push('/settings?pane=boker')} style={{ alignSelf: 'flex-start', marginTop: 6 }} /> : null}
        </View>
      ) : null}
      {d && configured && !list.length && !q.loading ? (
        <T color={colors.textDim} style={{ padding: 16, lineHeight: 21 }}>{d.scanning ? 'Leter etter bøker … Dra ned for å oppdatere om litt.' : 'Fant ingen bøker i mappa.'}</T>
      ) : null}

      {going.length ? (
        <>
          <SectionHeader title={tab === 'lyd' ? 'Fortsett å lytte' : 'Fortsett å lese'} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={contW + 20} decelerationRate="fast" contentContainerStyle={s.row}>
            {going.map((b) => <ContinueBook key={b.id} b={b} p={progress[b.id]!} width={contW} />)}
          </ScrollView>
        </>
      ) : null}

      {list.length ? (
        <>
          <SectionHeader title={tab === 'lyd' ? 'Alle lydbøker' : 'Alle e-bøker'} kicker={`${list.length} ${list.length === 1 ? 'bok' : 'bøker'}`} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[s.row, { gap: 8, paddingBottom: 4 }]}>
            {SORTS.map((o) => <Chip key={o.id} label={o.label} active={sort === o.id} onPress={() => setSort(o.id)} />)}
          </ScrollView>
        </>
      ) : null}
      <View onLayout={(e) => setGw(e.nativeEvent.layout.width)}>
        {gw ? groups.map((g, i) => (
          <View key={`${g.key ?? 'alle'}-${i}`}>
            {g.key ? <T weight="bold" size={15} color={colors.textDim} style={s.group}>{g.key}</T> : null}
            <View style={s.grid}>
              {g.items.map((b) => <BookTile key={b.id} b={b} width={cell} progress={progress[b.id]} />)}
            </View>
          </View>
        )) : null}
      </View>
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  row: { paddingHorizontal: 16, gap: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingHorizontal: 16, paddingTop: 12 },
  group: { paddingHorizontal: 16, paddingTop: 18 },
  empty: { margin: 16, padding: 18, gap: 8, borderRadius: 16, backgroundColor: colors.surface2, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
}));
