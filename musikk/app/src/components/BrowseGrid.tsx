import { useFarger } from '../tema';
import { useMemo, useRef } from 'react';
import { FlatList, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Trykk';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NATIVE_TABS, go } from '../nav';
import type { Album, Artist } from '../types';
import { AlphaIndex, letterOf } from './AlphaIndex';
import { Cover, ErrorView, Toppknapp, T } from './ui';
import { Inn, SkjelettRutenett } from './Bevegelse';

// Bibliotek → Artister / Album: hele biblioteket i et rutenett, A–Å, med bokstavlista til høyre.

type Common = { title: string; loading: boolean; error?: string | null; onRetry: () => void };
type Props = (Common & { kind: 'artist'; items: Artist[] | undefined }) | (Common & { kind: 'album'; items: Album[] | undefined });

export function BrowseGrid(p: Props) {
  const colors = useFarger();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<(Artist | Album)[]>>(null);
  const cols = Math.max(p.kind === 'artist' ? 3 : 2, Math.floor((width - 40) / (p.kind === 'artist' ? 150 : 190)));
  const pad = 16;
  const gap = 12;
  const tile = Math.floor((width - pad * 2 - 24 - gap * (cols - 1)) / cols);
  const labelH = p.kind === 'artist' ? 40 : 44;
  const rowH = tile + labelH + gap;
  const items = (p.items ?? []) as (Artist | Album)[];
  const kom = useRef(0);
  if (p.items && !kom.current) kom.current = Date.now();
  const tonInn = Date.now() - kom.current < 800;
  const nameOf = (x: Artist | Album) => ('name' in x ? x.name : x.title);
  const firstIndex = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach((x, i) => { const l = letterOf(nameOf(x)); if (!m.has(l)) m.set(l, i); });
    return m;
  }, [items]);
  const rows = useMemo(() => {
    const r: (Artist | Album)[][] = [];
    for (let i = 0; i < items.length; i += cols) r.push(items.slice(i, i + cols));
    return r;
  }, [items, cols]);

  // Hele skjermen: lista ruller bak en tynn toppstripe (tilbake + tittel) og bak fanelinja nederst.
  const headH = 52;
  const top = insets.top + headH;
  const header = (
    <View style={[gs.head, { paddingTop: insets.top, height: top }]} pointerEvents="box-none">
      <LinearGradient colors={[colors.bg + 'FA', colors.bg + 'D9', colors.bg + '00']} locations={[0, 0.7, 1]} style={[StyleSheet.absoluteFill, { bottom: -24 }]} pointerEvents="none" />
      <Toppknapp icon="back" label="Tilbake" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/library' as never))} />
      <T weight="extrabold" size={20} numberOfLines={1} style={{ flex: 1 }}>{p.title}</T>
    </View>
  );

  if ((p.loading && !p.items) || (p.error && !p.items)) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {NATIVE_TABS ? <Stack.Screen options={{ headerShown: false }} /> : null}
        <View style={{ paddingTop: top + 4, paddingLeft: pad, paddingRight: pad + 24 }}>{p.error ? <ErrorView message={p.error} onRetry={p.onRetry} /> : <SkjelettRutenett kolonner={cols} flis={tile} rund={p.kind === 'artist'} gap={gap} />}</View>
        {header}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {NATIVE_TABS ? <Stack.Screen options={{ headerShown: false }} /> : null}
      <FlatList
        ref={list}
        data={rows}
        keyExtractor={(r) => r.map((x) => x.id).join('|')}
        getItemLayout={(_d, i) => ({ length: rowH, offset: rowH * i, index: i })}
        initialNumToRender={8}
        windowSize={7}
        contentContainerStyle={{ paddingLeft: pad, paddingRight: pad + 24, paddingTop: top + 4, paddingBottom: NATIVE_TABS ? insets.bottom + 150 : 40 }}
        scrollIndicatorInsets={{ top, bottom: NATIVE_TABS ? insets.bottom + 120 : 0 }}
        contentInsetAdjustmentBehavior="never"
        renderItem={({ item: row, index }) => (
          // De første radene toner inn når rutenettet kommer (ikke når du ruller senere).
          <Inn i={index} av={index > 4 || !tonInn} style={{ flexDirection: 'row', gap, height: rowH }}>
            {row.map((x) => (
              <Pressable
                key={x.id}
                onPress={() => go(`/${p.kind}/${encodeURIComponent(x.id)}`)}
                style={({ pressed }) => [{ width: tile }, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={nameOf(x)}
              >
                <Cover coverId={x.coverId} seed={x.id} size={tile} rounded={p.kind === 'artist' ? tile / 2 : 8} />
                <View style={{ height: labelH, paddingTop: 6, alignItems: p.kind === 'artist' ? 'center' : 'flex-start' }}>
                  <T weight="bold" size={13} numberOfLines={1}>{nameOf(x)}</T>
                  <T size={12} color={colors.textDim} numberOfLines={1}>
                    {'name' in x ? (x.albumCount ? `${x.albumCount} album` : '') : x.artist}
                  </T>
                </View>
              </Pressable>
            ))}
          </Inn>
        )}
      />
      {header}
      <AlphaIndex
        letters={new Set(firstIndex.keys())}
        top={top}
        bottom={NATIVE_TABS ? insets.bottom + 130 : 16}
        onLetter={(l) => {
          const i = firstIndex.get(l);
          if (i !== undefined) list.current?.scrollToOffset({ offset: Math.floor(i / cols) * rowH + 4, animated: false });
        }}
      />
    </View>
  );
}


const gs = StyleSheet.create({
  head: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 },
});
