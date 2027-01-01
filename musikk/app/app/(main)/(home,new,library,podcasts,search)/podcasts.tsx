import { lagStil, useFarger } from '../../../src/tema';
import { useFocusEffect } from 'expo-router';
import { setWidgetEpisode } from '../../../src/widgets';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Platform, useWindowDimensions, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { go } from '../../../src/nav';
import { podcastPath } from '../../../src/components/Podcast';
import { Cover } from '../../../src/components/ui';
import { api } from '../../../src/api';
import { useDebounced, useIsWide, useLibraryPage, useSvar } from '../../../src/hooks';
import { Screen } from '../../../src/components/Screen';
import { SearchField } from '../../../src/components/SearchField';
import { Icon } from '../../../src/components/Icon';
import { ContinueCard, EpisodeCard, ShowCard } from '../../../src/components/Podcast';
import { AndroidTopBarVisible, useContentWidth } from '../../../src/components/Shell';
import { podkastKort } from '../../../src/brettLayout';
import { ErrorView, Loading, SectionHeader, T } from '../../../src/components/ui';
import { fonts } from '../../../src/theme';
import { usePodcastYear } from '../../../src/components/PodcastRecap';
import { RadioView } from '../../../src/components/Radio';

const android = Platform.OS === 'android';
const ipad = Platform.OS === 'ios' && Platform.isPad;

function SokKnapp({ label, onPress }: { label: string; onPress: () => void }) {
  const s = useStil();
  return (
    <Pressable style={s.sok} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      <Icon name="search" size={24} color="#371009" />
    </Pressable>
  );
}

function Segment({ value, onChange }: { value: 'podkaster' | 'radio'; onChange: (v: 'podkaster' | 'radio') => void }) {
  const s = useStil();
  const colors = useFarger();
  const [bredde, setBredde] = useState(0);
  const posisjon = useRef(new Animated.Value(value === 'radio' ? 1 : 0)).current;
  useEffect(() => {
    if (!android) return;
    const flytt = Animated.spring(posisjon, {
      toValue: value === 'radio' ? 1 : 0, damping: 22, stiffness: 260, useNativeDriver: true,
    });
    flytt.start();
    return () => flytt.stop();
  }, [value, posisjon]);

  return (
    <View style={[s.segment, ipad && s.padSegment, android && s.androidSegment]} accessibilityRole="tablist">
      {android && (
        <Animated.View pointerEvents="none" style={[s.markor, { transform: [{ translateX:
          posisjon.interpolate({ inputRange: [0, 1], outputRange: [0, bredde] }) }] }]} />
      )}
      {(['podkaster', 'radio'] as const).map((v) => {
        const aktiv = value === v;
        const farge = android ? (colors.lys ? (aktiv ? colors.accent : colors.textDim) : (aktiv ? '#FFB4AA' : '#C5BEC0')) : (aktiv ? colors.bg : colors.text);
        return (
          <Pressable key={v} onPress={() => onChange(v)}
            onLayout={android && v === 'podkaster' ? e => setBredde(e.nativeEvent.layout.width) : undefined}
            style={[s.segValg, android ? s.androidValg : aktiv && s.segAktiv]}
            accessibilityRole="tab" accessibilityState={{ selected: aktiv }}>
            {android && <Icon name={v === 'podkaster' ? 'mic' : 'radio'} size={19} color={farge} />}
            <T size={14} weight={android && aktiv ? 'bold' : 'semibold'} color={farge}>{v === 'podkaster' ? 'Podkaster' : 'Radio'}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Podkaster: det du følger, fortsett å lytte, nye episoder, søk og topplisten i Norge. */
export default function Podcasts() {
  const s = useStil();
  const colors = useFarger();
  const wide = useIsWide();
  const rail = useContext(AndroidTopBarVisible);
  const innhold = useContentWidth();
  const { width } = useWindowDimensions();
  const { cardW, contW, size } = podkastKort(rail ? innhold : width, rail, wide, ipad);
  const mine = useLibraryPage('podcasts', () => api.podcasts());
  const top = useLibraryPage('podcasts:no', () => api.podcastTop('no'));
  const world = useLibraryPage('podcasts:us', () => api.podcastTop('us'));
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  // Søket ligger bak forstørrelsesglasset øverst, både for podkaster og radio.
  const [searching, setSearching] = useState(false);
  const dq = useDebounced(q.trim(), 250);
  const found = useSvar(dq, () => (dq ? api.podcastSearch(dq) : Promise.resolve({ shows: [] })));
  // Fulgte du en podkast på siden den har, skal den stå her når du kommer tilbake.
  const { reload: lastMine } = mine;
  const forste = useRef(true);
  useFocusEffect(useCallback(() => { if (forste.current) forste.current = false; else lastMine(); }, [lastMine]));
  const d = mine.data;
  useEffect(() => setWidgetEpisode(d?.latest), [d?.latest]);
  const year = usePodcastYear(d?.recap);
  // Søketreff i et rutenett som fyller hele bredden.
  const [gw, setGw] = useState(0);
  const cols = gw > 1100 ? 6 : gw > 800 ? 5 : gw > 560 ? 4 : 2;
  const cell = gw ? (gw - 32 - 16 * (cols - 1)) / cols : size;
  const [del, setDel] = useState<'podkaster' | 'radio'>('podkaster');

  const radioInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const sok = () => setSearching(v => !v || Boolean(q));
  if (del === 'radio') {
    return (
      <Screen title={android || ipad ? 'Media' : 'Radio'}
        actions={android ? <SokKnapp label="Søk etter radiokanaler" onPress={() => radioInput.current?.focus()} /> : undefined}
        items={android ? undefined : [{ label: 'Søk etter radiokanaler', icon: 'search', sf: 'magnifyingglass', onPress: () => radioInput.current?.focus() }]}>
        <Segment value={del} onChange={setDel} />
        <RadioView inputRef={radioInput} />
      </Screen>
    );
  }

  return (
    <Screen
      title="Media"
      onRefresh={() => { mine.reload(); top.reload(); world.reload(); }}
      refreshing={mine.loading && !mine.preview && Boolean(d)}
      actions={android ? <SokKnapp label="Søk etter podkaster" onPress={sok} /> : undefined}
      items={android ? undefined : [{ label: 'Søk etter podkaster', icon: 'search', sf: 'magnifyingglass', onPress: sok }]}
    >
      <Segment value={del} onChange={setDel} />
      {searching || q ? <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 }}>
        <SearchField
          value={q}
          onChangeText={setQ}
          placeholder="Podkaster eller RSS-adresse"
          autoCapitalize="none"
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onSubmit={() => setFocused(false)}
          autoFocus={searching && !q}
          onCancel={() => { setQ(''); setFocused(false); setSearching(false); Keyboard.dismiss(); }}
        />
      </View> : null}

      {/* Forslag rett under feltet mens du skriver */}
      {focused && q.trim() && found.data?.shows.length ? (
        <View style={s.suggest}>
          {found.data.shows.slice(0, 6).map((sh, i) => (
            <Pressable
              key={sh.feedUrl}
              onPress={() => { Keyboard.dismiss(); setFocused(false); go(podcastPath(sh.feedUrl)); }}
              style={({ pressed }) => [s.sugRow, i > 0 && s.sugDivider, pressed && { backgroundColor: `rgba(${colors.blekk},0.06)` }]}
              accessibilityRole="button"
              accessibilityLabel={sh.title}
            >
              <Cover coverId={sh.image} seed={sh.feedUrl} size={40} rounded={6} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="semibold" numberOfLines={1}>{sh.title}</T>
                <T size={12} color={colors.textDim} numberOfLines={1}>{[sh.author, sh.feedUrl.startsWith('podme:') ? 'Podme' : null].filter(Boolean).join(' · ')}</T>
              </View>
              <Icon name="chevronRight" size={16} color={colors.textFaint} />
            </Pressable>
          ))}
        </View>
      ) : focused && q.trim() && found.loading ? (
        <View style={s.suggest}><T size={13} color={colors.textDim} style={{ padding: 12 }}>Søker …</T></View>
      ) : null}

      {dq ? (
        <>
          <SectionHeader title={`Treff for «${dq}»`} />
          {found.loading && !found.data ? <Loading /> : null}
          {found.error ? <ErrorView message={found.error} onRetry={found.reload} /> : null}
          <View style={[s.grid, { gap: 16 }]} onLayout={(e) => setGw(e.nativeEvent.layout.width)}>
            {gw ? found.data?.shows.map((sh) => <ShowCard key={sh.feedUrl} show={sh} size={cell} />) : null}
          </View>
          {found.data && !found.data.shows.length && !found.loading ? <T color={colors.textDim} style={{ padding: 16 }}>Fant ingen podkaster.</T> : null}
        </>
      ) : (
        <>
          {mine.loading && !d ? <Loading /> : null}
          {d?.podmeShared && !d.shows.some((show) => show.feedUrl.startsWith('podme:')) ? (
            <T size={14} color={colors.textDim} style={{ padding: 16 }}>Du har tilgang til Podme. Søk etter en podkast og trykk på Følg for å få nye episoder her.</T>
          ) : null}
          {d?.podmeError ? (
            <View style={s.warn}>
              <T size={13} weight="bold" color={colors.gold}>Fikk ikke hentet podkastene fra Podme</T>
              <T size={13} color={colors.textDim}>{d.podmeError}. Sjekk innloggingen under Innstillinger → Podme.</T>
            </View>
          ) : null}
          {d?.latest.length ? (
            <>
              <SectionHeader title="Nye episoder" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={cardW + (ipad ? 20 : 14)} decelerationRate="fast" contentContainerStyle={[s.row, ipad && { gap: 20 }]}>
                {d.latest.slice(0, 15).map((e) => <EpisodeCard key={e.guid} e={e} width={cardW} compact={ipad} />)}
              </ScrollView>
            </>
          ) : null}
          {!year?.bottom && year?.element}
          {d?.inProgress.length ? (
            <>
              <SectionHeader title="Fortsett å spille" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={contW + 20} decelerationRate="fast" contentContainerStyle={[s.row, { gap: 20 }]}>
                {d.inProgress.map((e) => <ContinueCard key={e.guid} e={e} width={contW} />)}
              </ScrollView>
            </>
          ) : null}
          {d?.shows.length ? (
            <>
              <SectionHeader title="Podkastene dine" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
                {d.shows.map((sh) => <ShowCard key={sh.feedUrl} show={sh} size={size} />)}
              </ScrollView>
            </>
          ) : null}
          {d && !d.shows.length ? (
            <T color={colors.textDim} style={{ paddingHorizontal: 16, paddingTop: 8, lineHeight: 21 }}>
              Du følger ingen podkaster ennå. Søk med forstørrelsesglasset øverst, eller ta en titt på det som er populært i Norge.
            </T>
          ) : null}
          {top.data?.shows.length ? (
            <>
              <SectionHeader kicker="Apple Podcasts · akkurat nå" title="Topp i Norge" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
                {top.data.shows.map((sh, i) => (
                  <View key={sh.feedUrl}>
                    <ShowCard show={sh} size={size} />
                    <T size={28} weight="extrabold" color={`rgba(${colors.blekk},0.9)`} style={s.rank}>{i + 1}</T>
                  </View>
                ))}
              </ScrollView>
            </>
          ) : null}
          {world.data?.shows.length ? (
            <>
              <SectionHeader kicker="Apple Podcasts · på engelsk" title="Topp internasjonalt" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
                {world.data.shows.map((sh, i) => (
                  <View key={sh.feedUrl}>
                    <ShowCard show={sh} size={size} />
                    <T size={28} weight="extrabold" color={`rgba(${colors.blekk},0.9)`} style={s.rank}>{i + 1}</T>
                  </View>
                ))}
              </ScrollView>
            </>
          ) : null}
          {year?.bottom && year.element}
        </>
      )}
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  sok: { width: 48, height: 48, marginRight: 8, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  padSegment: { alignSelf: 'flex-start', width: 300, maxWidth: '90%', marginTop: 6, marginBottom: 0 },
  androidSegment: { backgroundColor: colors.lys ? colors.surface : '#232122', borderRadius: 25 },
  androidValg: { height: 44, flexDirection: 'row', gap: 7, borderRadius: 22 },
  markor: { position: 'absolute', top: 3, left: 3, right: '50%', height: 44, borderRadius: 22, backgroundColor: colors.lys ? colors.faneValgt : '#59332F' },
  segment: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 10, padding: 3, borderRadius: 20, backgroundColor: colors.surface2 },
  segValg: { flex: 1, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  segAktiv: { backgroundColor: colors.text },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginBottom: 8, height: 46, paddingHorizontal: 14, borderRadius: 23, backgroundColor: colors.surface },
  clear: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.textDim, alignItems: 'center', justifyContent: 'center' },
  suggest: { marginHorizontal: 16, marginBottom: 10, borderRadius: 16, backgroundColor: colors.surface, overflow: 'hidden' },
  sugRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8 },
  sugDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: `rgba(${colors.blekk},0.1)` },
  input: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, height: '100%' },
  row: { paddingHorizontal: 16, gap: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16 },
  warn: { marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 12, gap: 2, backgroundColor: 'rgba(255,194,71,0.10)', borderWidth: 1, borderColor: 'rgba(255,194,71,0.3)' },
  rank: { position: 'absolute', left: 8, top: 4, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 6 },
}));
