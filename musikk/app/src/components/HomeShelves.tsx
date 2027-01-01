import { lagStil, useFarger } from '../tema';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { menuProps } from './media';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { Image } from 'expo-image';
import { api } from '../api';
import { useLibraryPage } from '../hooks';
import { go } from '../nav';
import { spillFraHjem } from '../hjemSpill';
import type { Artist, ChartSummary, Track } from '../types';
import { DiscSongRow } from './Download';
import { Dismissable } from './Dismissable';
import { Cover, SectionHeader, T, noteScroll, TapPressable } from './ui';

// Hyllene på Hjem som kommer utenfra: topplister og det som trender (YouTube Music),
// pluss artist-hyller fra det du hører mest på.

/** Topplister som kort (Spotify: omslag med fargestripe og navn, artister under). */
export function ChartsShelf({ size = 160 }: { size?: number }) {
  const s = useStil();
  const q = useLibraryPage('home:charts', () => api.charts());
  const charts = q.data?.charts ?? [];
  if (!charts.length) return null;
  return (
    <>
      <SectionHeader kicker="Fra YouTube Music, oppdateres ukentlig" title="Topplister" />
      <ScrollView onScroll={noteScroll} scrollEventThrottle={50} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
        {charts.map((c) => <ChartCard key={c.id} chart={c} size={size} />)}
      </ScrollView>
    </>
  );
}

function ChartCard({ chart, size }: { chart: ChartSummary; size: number }) {
  const s = useStil();
  const colors = useFarger();
  const half = size / 2;
  return (
    <TapPressable onPress={() => go(`/chart/${chart.id}`)} style={({ pressed }) => [{ width: size }, pressed && { transform: [{ scale: 0.97 }] }]} accessibilityRole="button" accessibilityLabel={chart.name}>
      <View style={{ width: size, height: size, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surface3, flexDirection: 'row', flexWrap: 'wrap' }}>
        {chart.covers.slice(0, 4).map((u, i) => (
          <Image key={i} source={{ uri: u }} style={{ width: half, height: half }} contentFit="cover" />
        ))}
        <View style={[s.label, { backgroundColor: chart.color }]}>
          <T weight="extrabold" size={14} color="#0B0B0C" numberOfLines={1}>{chart.name}</T>
        </View>
      </View>
      <T size={13} color={colors.textDim} numberOfLines={2} style={{ marginTop: 8, lineHeight: 18 }}>
        {chart.artists.join(', ')} og flere
      </T>
    </TapPressable>
  );
}

/** «Trender nå»: de øverste fra Trender i Norge, med nedlastingsknapp på det du ikke har. */
export function TrendingShelf() {
  const q = useLibraryPage('home:trender', () => api.chart('trender-norge'));
  const items = q.data?.items?.slice(0, 6) ?? [];
  if (!items.length) return null;
  const playable = items.filter((x) => x.have && x.track).map((x) => x.track!) as Track[];
  return (
    <>
      <SectionHeader kicker="Mest populært akkurat nå" title="Trender i Norge" action="Se alle" onAction={() => go('/chart/trender-norge')} />
      {items.map((x) => (
        <DiscSongRow
          key={x.url}
          item={x}
          subtitle={`${x.rank}. ${x.artist}`}
          onPlay={() => x.track && spillFraHjem(playable, Math.max(0, playable.findIndex((t) => t.id === x.track!.id)))}
        />
      ))}
    </>
  );
}

/** «Dine favorittartister»: runde bilder. */
export function ArtistShelf({ title, artists, size = 140 }: { title: string; artists: Artist[]; size?: number }) {
  const s = useStil();
  if (!artists.length) return null;
  return (
    <>
      <SectionHeader title={title} />
      <ScrollView onScroll={noteScroll} scrollEventThrottle={50} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>
        {artists.map((a) => (
          <TapPressable key={a.id} onPress={() => go(`/artist/${encodeURIComponent(a.id)}`)} style={{ width: size, alignItems: 'center' }} accessibilityRole="button" accessibilityLabel={a.name}>
            <Cover coverId={a.coverId} seed={a.id} size={size} rounded={size / 2} />
            <T weight="bold" size={14} numberOfLines={1} style={{ marginTop: 10, textAlign: 'center' }}>{a.name}</T>
          </TapPressable>
        ))}
      </ScrollView>
    </>
  );
}

/** Overskrift «Mer som …» med et lite artistbilde (Spotify). */
export function MoreLikeHeader({ artist }: { artist: Artist }) {
  const s = useStil();
  const colors = useFarger();
  return (
    <Pressable onPress={() => go(`/artist/${encodeURIComponent(artist.id)}`)} style={s.moreLike} accessibilityRole="link">
      <Cover coverId={artist.coverId} seed={artist.id} size={52} rounded={26} />
      <View>
        <T size={13} color={colors.textDim}>Mer som</T>
        <T weight="extrabold" size={22} style={{ letterSpacing: -0.5 }}>{artist.name}</T>
      </View>
    </Pressable>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  shelf: { paddingHorizontal: 16, gap: 14 },
  label: { position: 'absolute', left: 0, right: 0, bottom: 14, paddingVertical: 5, paddingHorizontal: 10, borderLeftWidth: 6, borderLeftColor: 'rgba(0,0,0,0.25)' },
  bigHead: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingBottom: 16 },
  more: { height: 38, paddingHorizontal: 18, borderRadius: 19, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.25)`, justifyContent: 'center' },
  arrow: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.25)`, alignItems: 'center', justifyContent: 'center' },
  playOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 8 },
  playDot: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  moreLike: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 26, paddingBottom: 10 },
}));

/**
 * Hylle med stor overskrift (YT Music på brede skjermer): valgfritt bilde og liten tekst over tittelen,
 * «Mer»-knapp og pilknapper som blar hyllen. På mobil blir den en vanlig hylle.
 */
export function Shelf({ title, kicker, avatar, action, onAction, wide, grid, children }: {
  grid?: { gap: number; onWidth: (width: number) => void };
  title: string;
  kicker?: string;
  avatar?: ReactNode;
  action?: string;
  onAction?: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  const s = useStil();
  const colors = useFarger();
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [x, setX] = useState(0);
  const [w, setW] = useState(0);
  const [contentW, setContentW] = useState(0);
  const page = (dir: 1 | -1) => ref.current?.scrollTo({ x: Math.max(0, x + dir * w * 0.85), animated: true });
  if (grid) {
    return (
      <View onLayout={e => grid.onWidth(e.nativeEvent.layout.width)}>
        <SectionHeader title={title} kicker={kicker} action={action} onAction={onAction} />
        <View style={{ paddingHorizontal: 16, flexDirection: 'row', flexWrap: 'wrap', gap: grid.gap }}>
          {children}
        </View>
      </View>
    );
  }
  if (!wide) {
    return (
      <>
        <SectionHeader title={title} kicker={kicker} action={action} onAction={onAction} />
        <ScrollView onScroll={noteScroll} scrollEventThrottle={50} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.shelf}>{children}</ScrollView>
      </>
    );
  }
  return (
    <View style={{ paddingTop: 40 }}>
      <View style={s.bigHead}>
        {avatar}
        <View style={{ flex: 1 }}>
          {kicker ? <T size={13} weight="semibold" color={colors.textDim} style={{ letterSpacing: 0.6 }}>{kicker.toUpperCase()}</T> : null}
          <T weight="extrabold" size={34} style={{ letterSpacing: -1 }}>{title}</T>
        </View>
        {action ? (
          <Pressable onPress={onAction} style={s.more} accessibilityRole="button"><T weight="bold" size={14}>{action}</T></Pressable>
        ) : null}
        <Pressable onPress={() => page(-1)} disabled={x <= 4} style={[s.arrow, x <= 4 && { opacity: 0.35 }]} accessibilityRole="button" accessibilityLabel="Forrige">
          <Icon name="back" size={18} />
        </Pressable>
        <Pressable onPress={() => page(1)} disabled={x + w >= contentW - 4} style={[s.arrow, x + w >= contentW - 4 && { opacity: 0.35 }]} accessibilityRole="button" accessibilityLabel="Neste">
          <Icon name="chevronRight" size={18} />
        </Pressable>
      </View>
      <ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[s.shelf, { paddingHorizontal: 16, gap: 20 }]}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onContentSizeChange={(cw) => setContentW(cw)}
        onScroll={(e) => { noteScroll(); setX(e.nativeEvent.contentOffset.x); }}
        scrollEventThrottle={32}
      >
        {children}
      </ScrollView>
    </View>
  );
}

/** En sang som kort (YT Music): omslag med avspillingsknapp ved pekeren, «Sang · artist» under. */
type SongCardProps = { track: Track; size: number; onPress: () => void };
export function SongCard(p: SongCardProps) {
  return <Dismissable track={p.track}><SongCardInner {...p} /></Dismissable>;
}

function SongCardInner({ track, size, onPress }: SongCardProps) {
  const s = useStil();
  const colors = useFarger();
  const [hover, setHover] = useState(false);
  return (
    <TapPressable onPress={onPress} {...menuProps(track)} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)} style={{ width: size }} accessibilityRole="button" accessibilityLabel={`Spill ${track.title}`}>
      <View>
        <Cover coverId={track.coverId} seed={track.albumId ?? track.id} size={size} rounded={8} />
        <View style={[s.playOverlay, { opacity: hover ? 1 : 0 }]}>
          <View style={s.playDot}><Icon name="play" size={22} color={colors.bgDeep} /></View>
        </View>
      </View>
      <T weight="semibold" size={14} numberOfLines={1} style={{ marginTop: 8 }}>{track.title}</T>
      <T size={12} color={colors.textDim} numberOfLines={1}>Sang · {track.artist}</T>
    </TapPressable>
  );
}
