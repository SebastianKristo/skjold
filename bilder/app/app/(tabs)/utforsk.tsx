import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../src/api';
import { choose } from '../../src/components/Dialog';
import { Icon } from '../../src/components/Icon';
import { useBottomInset, useSidebarLayout } from '../../src/components/layout';
import { bucketsFrom, PhotoGrid } from '../../src/components/PhotoGrid';
import { defaultActions, SelectionBar } from '../../src/components/SelectionBar';
import { CoverTile, PersonCircle } from '../../src/components/Tiles';
import { Chip, Empty, ErrorView, Header, Loading, Section, T } from '../../src/components/ui';
import { count } from '../../src/format';
import { useDebounced, useQuery } from '../../src/hooks';
import { colors, fonts, WIDE } from '../../src/theme';
import type { AssetType, SearchFilters } from '../../src/types';

const YEAR = new Date().getFullYear();
const DATES: { value: string; label: string; from?: string; to?: string }[] = [
  { value: '30d', label: 'Siste 30 dager', from: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10) },
  { value: 'iaar', label: 'I år', from: `${YEAR}-01-01` },
  ...Array.from({ length: 6 }, (_, i) => ({ value: String(YEAR - 1 - i), label: String(YEAR - 1 - i), from: `${YEAR - 1 - i}-01-01`, to: `${YEAR - 1 - i}-12-31` })),
];

/** Utforsk: personer, steder, ting og stikkord, og smart søk med filtre for person, sted, dato og type. */
export default function Explore() {
  const params = useLocalSearchParams<{ q?: string }>();
  const [q, setQ] = useState(params.q ?? '');
  const [person, setPerson] = useState<{ id: string; name: string } | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [type, setType] = useState<AssetType | ''>('');
  const ex = useQuery(() => api.explore(), []);
  const { width } = useWindowDimensions();
  const sidebar = useSidebarLayout();
  const bottom = useBottomInset();
  const contentW = Math.min(sidebar ? width - 262 : width, 1100) - 32;

  const dq = useDebounced(q.trim(), 350);
  const d = DATES.find((x) => x.value === date);
  const filters: SearchFilters = { q: dq || undefined, person: person?.id, place: place ?? undefined, from: d?.from, to: d?.to, type: type || undefined };
  const searching = Boolean(dq || person || place || date || type);
  const results = useQuery(() => api.search(filters), [dq, person?.id, place, date, type], searching);
  const buckets = useMemo(() => bucketsFrom(results.data ?? []), [results.data]);
  const lookup = (id: string) => results.data?.find((a) => a.id === id);

  const pickPerson = async () => {
    const people = ex.data?.people ?? [];
    const v = await choose('Person', people.map((p) => ({ value: p.id, label: p.name || 'Uten navn', icon: 'person' as const, subtitle: `${count(p.count)} bilder` })));
    if (v) setPerson({ id: v, name: people.find((p) => p.id === v)?.name || 'Uten navn' });
  };
  const pickPlace = async () => {
    const v = await choose('Sted', (ex.data?.places ?? []).map((p) => ({ value: p.city, label: p.city, icon: 'pin' as const, subtitle: [p.country, `${count(p.count)} bilder`].filter(Boolean).join(' · ') })));
    if (v) setPlace(v);
  };
  const pickDate = async () => {
    const v = await choose('Dato', DATES.map((x) => ({ value: x.value, label: x.label, icon: 'calendar' as const })));
    if (v) setDate(v);
  };
  const pickType = async () => {
    const v = await choose('Type', [{ value: 'image', label: 'Bilder', icon: 'image' }, { value: 'video', label: 'Videoer', icon: 'video' }]);
    if (v) setType(v as AssetType);
  };

  const searchBar = (
    <View style={{ paddingHorizontal: 16, gap: 10, paddingBottom: 6 }}>
      <View style={s.search}>
        <Icon name="search" size={19} color={colors.dim} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Søk: «hund på stranden», steder, ting …"
          placeholderTextColor={colors.faint}
          keyboardAppearance="dark"
          returnKeyType="search"
          style={s.input}
          accessibilityLabel="Smart søk"
        />
        {q ? <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityLabel="Tøm søket"><Icon name="close" size={17} color={colors.dim} /></Pressable> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip icon="person" label={person ? person.name : 'Person'} active={Boolean(person)} onPress={pickPerson} onClear={() => setPerson(null)} />
        <Chip icon="pin" label={place ?? 'Sted'} active={Boolean(place)} onPress={pickPlace} onClear={() => setPlace(null)} />
        <Chip icon="calendar" label={d?.label ?? 'Dato'} active={Boolean(date)} onPress={pickDate} onClear={() => setDate(null)} />
        <Chip icon="image" label={type === 'video' ? 'Videoer' : type === 'image' ? 'Bilder' : 'Type'} active={Boolean(type)} onPress={pickType} onClear={() => setType('')} />
      </ScrollView>
    </View>
  );

  const tileW = width >= WIDE ? 168 : Math.min(150, (contentW - 12) / 2.3);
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
            emptyView={results.loading ? <Loading /> : results.error ? <ErrorView message={results.error} /> : <Empty icon="search" title="Ingen treff" text="Prøv andre ord, eller fjern et filter." />}
          />
          <SelectionBar actions={defaultActions(lookup)} />
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
          <View style={{ maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
            {ex.loading && !ex.data ? <Loading /> : ex.error ? <ErrorView message={ex.error} onRetry={ex.reload} /> : (
              <View style={{ paddingHorizontal: 16 }}>
                {ex.data?.people.length ? (
                  <Section title="Personer" action="Vis alle" onAction={() => router.navigate('/personer' as never)}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      {ex.data.people.slice(0, 20).map((p) => (
                        <PersonCircle key={p.id} person={p} onPress={() => router.navigate(`/personer/${encodeURIComponent(p.id)}` as never)} />
                      ))}
                    </ScrollView>
                  </Section>
                ) : null}
                {ex.data?.places.length ? (
                  <Section title="Steder" action="Kart" onAction={() => router.navigate('/kart' as never)}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                      {ex.data.places.map((p) => (
                        <CoverTile key={p.city} cover={p.cover} title={p.city} subtitle={`${count(p.count)} bilder`} width={tileW} icon="pin" onPress={() => router.navigate(`/sted/${encodeURIComponent(p.city)}` as never)} />
                      ))}
                    </ScrollView>
                  </Section>
                ) : null}
                {ex.data?.things.length ? (
                  <Section title="Ting">
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                      {ex.data.things.map((t) => (
                        <CoverTile key={t.label} cover={t.cover} title={t.label} subtitle={`${count(t.count)} bilder`} width={tileW} icon="tag" onPress={() => router.navigate(`/ting/${encodeURIComponent(t.label)}` as never)} />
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
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14, borderRadius: 24, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 15, outlineStyle: 'none' } as never,
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(224,112,90,0.4)', backgroundColor: colors.card },
});
