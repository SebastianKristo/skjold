import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../src/api';
import { Icon } from '../../src/components/Icon';
import { useBottomInset, useSidebarLayout } from '../../src/components/layout';
import { memoryTitle } from '../../src/components/Memories';
import { bucketsFrom, PhotoGrid } from '../../src/components/PhotoGrid';
import { defaultActions, SelectionBar } from '../../src/components/SelectionBar';
import { CoverTile, PersonCircle } from '../../src/components/Tiles';
import { Chip, Empty, ErrorView, Header, Loading, Section, T } from '../../src/components/ui';
import { count } from '../../src/format';
import { useDebounced, useQuery } from '../../src/hooks';
import { filtersFromParams, hasSearch, openSearch, paramsFromFilters, SEARCH_TYPES } from '../../src/search';
import { colors, fonts, WIDE } from '../../src/theme';
import type { SearchFilters } from '../../src/types';

/**
 * Utforsk: personer, steder, minner, ting og stikkord. Søket står i adressen (/utforsk?q=…&st=…), så
 * søkepanelet, filterbrikkene og søkefeltet her viser det samme. Brikkene åpner søkepanelet.
 */
export default function Explore() {
  const params = useLocalSearchParams<Record<string, string>>();
  const fromUrl = useMemo(() => filtersFromParams(params), [JSON.stringify(params)]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState(fromUrl.q ?? '');
  useEffect(() => setQ(fromUrl.q ?? ''), [fromUrl.q]);
  const ex = useQuery(() => api.explore(), []);
  const mem = useQuery(() => api.memories(), []);
  const { width } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const bottom = useBottomInset();
  const contentW = Math.min(sidebar ? width - 318 : width, 1100) - 32;

  const dq = useDebounced(q.trim(), 350);
  const filters: SearchFilters = { ...fromUrl, q: dq || undefined };
  const key = JSON.stringify(paramsFromFilters(filters));
  const searching = hasSearch(filters);
  const results = useQuery(() => api.search(filters), [key], searching);
  const buckets = useMemo(() => bucketsFrom(results.data ?? []), [results.data]);
  const lookup = (id: string) => results.data?.find((a) => a.id === id);

  // Brikkene viser hva som er valgt, og åpner panelet. Krysset fjerner filteret.
  const set = (patch: Partial<SearchFilters>) => router.setParams({ ...Object.fromEntries(Object.keys(params).map((k) => [k, undefined])), ...paramsFromFilters({ ...filters, ...patch }) } as never);
  const open = () => openSearch(filters);
  const people = (filters.person ?? '').split(',').filter(Boolean);
  const personName = (id: string) => ex.data?.people.find((p) => p.id === id)?.name || 'Uten navn';
  const typeLabel = SEARCH_TYPES.find((t) => t.value === (filters.searchType ?? 'smart'))!.label;
  const dateLabel = filters.from || filters.to ? `${filters.from ?? '…'} – ${filters.to ?? '…'}` : null;
  const extra = [filters.favorite && 'favoritter', filters.archived && 'med arkivet'].filter(Boolean).join(', ');

  const searchBar = (
    <View style={{ paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
      <View style={s.search}>
        <Icon name="search" size={19} color={colors.dim} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={filters.searchType === 'filename' ? 'Søk i filnavn' : filters.searchType === 'description' ? 'Søk i beskrivelser' : filters.searchType === 'path' ? 'Søk i stier og mapper' : 'Søk i bildene dine: «hund på stranden», steder, ting …'}
          placeholderTextColor={colors.faint}
          keyboardAppearance="dark"
          returnKeyType="search"
          onSubmitEditing={() => set({ q: q.trim() || undefined })}
          style={s.input}
          accessibilityLabel="Søk i bildene dine"
        />
        {q ? <Pressable onPress={() => { setQ(''); set({ q: undefined }); }} hitSlop={8} accessibilityLabel="Tøm søket"><Icon name="close" size={17} color={colors.dim} /></Pressable> : null}
        <Pressable onPress={open} hitSlop={8} style={s.filterBtn} accessibilityRole="button" accessibilityLabel="Åpne søkepanelet">
          <Icon name="sliders" size={18} color={colors.accent} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip icon="search" label={`Søketype: ${typeLabel}`} active={(filters.searchType ?? 'smart') !== 'smart'} onPress={open} onClear={() => set({ searchType: 'smart' })} />
        <Chip icon="people" label={people.length ? people.map(personName).join(' og ') : 'Personer'} active={people.length > 0} onPress={open} onClear={() => set({ person: undefined })} />
        <Chip icon="calendar" label={dateLabel ?? 'Dato'} active={Boolean(dateLabel)} onPress={open} onClear={() => set({ from: undefined, to: undefined })} />
        <Chip icon="pin" label={filters.place ?? 'Steder'} active={Boolean(filters.place)} onPress={open} onClear={() => set({ place: undefined })} />
        <Chip icon="image" label={filters.type === 'video' ? 'Videoer' : filters.type === 'image' ? 'Bilder' : 'Medier'} active={Boolean(filters.type)} onPress={open} onClear={() => set({ type: '' })} />
        <Chip icon="sliders" label={extra ? `Flere filtre: ${extra}` : 'Flere filtre'} active={Boolean(extra)} onPress={open} onClear={() => set({ favorite: false, archived: false })} />
      </ScrollView>
    </View>
  );

  const placeW = width >= WIDE ? 210 : Math.min(160, (contentW - 12) / 2.2);
  const memW = width >= WIDE ? 168 : 132;
  // Søkefeltet står fast øverst i begge visningene, så det ikke mister fokus når du begynner å skrive.
  return (
    <View style={{ flex: 1 }}>
      <View style={{ maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <Header title="Utforsk" />
        {searchBar}
      </View>
      {searching ? (
        <View style={{ flex: 1 }}>
          <T size={12.5} mono color={colors.dim} style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            {results.loading ? 'Søker …' : `${count(results.data?.length ?? 0)} treff`}
          </T>
          <PhotoGrid
            buckets={buckets}
            groupByDay={false}
            emptyView={results.loading ? <Loading /> : results.error ? <ErrorView message={results.error} /> : <Empty icon="search" title="Ingen treff" text="Prøv andre ord, en annen søketype, eller fjern et filter." />}
          />
          <SelectionBar actions={defaultActions(lookup)} />
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
          <View style={{ maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
            {ex.loading && !ex.data ? <Loading /> : ex.error ? <ErrorView message={ex.error} onRetry={ex.reload} /> : (
              <View style={{ paddingHorizontal: 16 }}>
                {ex.data?.people.length ? (
                  <Section title="Personer" action="Se alle" onAction={() => router.navigate('/personer' as never)}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                      {ex.data.people.slice(0, 20).map((p) => (
                        <PersonCircle key={p.id} person={p} size={width >= WIDE ? 92 : 76} onPress={() => router.navigate(`/personer/${encodeURIComponent(p.id)}` as never)} />
                      ))}
                    </ScrollView>
                  </Section>
                ) : null}
                {ex.data?.places.length ? (
                  <Section title="Steder" action="Se på kartet" onAction={() => router.navigate('/kart' as never)}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                      {ex.data.places.map((p) => (
                        <CoverTile key={p.city} cover={p.cover} title={p.city} subtitle={[p.country, `${count(p.count)} bilder`].filter(Boolean).join(' · ')} width={placeW} height={placeW * 0.72} icon="pin" onPress={() => router.navigate(`/sted/${encodeURIComponent(p.city)}` as never)} />
                      ))}
                    </ScrollView>
                  </Section>
                ) : null}
                {mem.data?.length ? (
                  <Section title="Minner" action="Til tidslinjen" onAction={() => router.navigate('/' as never)}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                      {mem.data.map((m, i) => (
                        <CoverTile key={`${m.title}-${i}`} cover={m.assets[0]?.id} title={memoryTitle(m)} subtitle={`${count(m.assets.length)} bilder`} width={memW} height={memW * 1.34} onPress={() => router.push(`/minne/${i}` as never)} />
                      ))}
                    </ScrollView>
                  </Section>
                ) : null}
                {ex.data?.things.length ? (
                  <Section title="Ting">
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                      {ex.data.things.map((t) => (
                        <CoverTile key={t.label} cover={t.cover} title={t.label} subtitle={`${count(t.count)} bilder`} width={width >= WIDE ? 168 : 140} icon="tag" onPress={() => router.navigate(`/ting/${encodeURIComponent(t.label)}` as never)} />
                      ))}
                    </ScrollView>
                  </Section>
                ) : null}
                {ex.data?.tags.length ? (
                  <Section title="Stikkord">
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {ex.data.tags.map((t) => (
                        <Pressable key={t.label} onPress={() => router.navigate(`/ting/${encodeURIComponent(t.label)}` as never)} style={s.tag} accessibilityRole="link">
                          <T size={13} color={colors.accent}>#{t.label}</T>
                          {t.count ? <T size={11} mono color={colors.faint}>{t.count}</T> : null}
                        </Pressable>
                      ))}
                    </View>
                  </Section>
                ) : null}
                {ex.data && !ex.data.people.length && !ex.data.places.length && !ex.data.things.length ? (
                  <Empty icon="compass" title="Ingenting å utforske ennå" text="Når serveren har gått gjennom bildene, dukker personer, steder og ting opp her." />
                ) : null}
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingLeft: 14, paddingRight: 6, borderRadius: 24, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 15, outlineStyle: 'none' } as never,
  filterBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(224,112,90,0.4)', backgroundColor: colors.card },
});
