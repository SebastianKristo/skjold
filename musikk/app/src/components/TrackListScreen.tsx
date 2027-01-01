import { TextInput } from 'react-native';
import { lagStil, useFarger } from '../tema';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getItem, setItem } from '../storage';
import { WATCH, addToWatch, isOnWatch, removeFromWatch } from '../watch';
import { toast } from '../toast';
import { select, tap } from '../haptics';
import { shareItem } from '../share';
import { openAddToPlaylist } from '../addToPlaylist';
import { NATIVE_TABS } from '../nav';
import { valgBunn } from '../valgbunn';
import { useBottomInset, useMainWidth } from './Shell';
import { flytendeBredde } from './FlytendeFaner';
import { BackHandler, Platform } from 'react-native';
const HOVER_SELECT = Platform.OS === 'web';
import { Share, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { Image } from 'expo-image';
import { formatDuration } from '../hooks';
import { go } from '../nav';
import { player, usePlayer, useCurrentId, usePlayerValue } from '../player';
import { useSession } from '../sessions';
import type { Album, Playlist, Track } from '../types';
import { Backdrop } from './Backdrop';
import { Glass } from './Glass';
import { Icon } from './Icon';
import { showMenu } from './Menu';
import { Screen } from './Screen';
import { TrackRow } from './media';
import { Inn, SkjelettRader } from './Bevegelse';
import { OfflineButton } from './OfflineButton';
import type { CollectionKind } from '../offline';
import { Cover, ErrorView, SourceBadge, T } from './ui';

/** «2 t 8 min» / «41 min». */
export function longDuration(ms?: number) {
  if (!ms) return '';
  const min = Math.round(ms / 60000);
  const h = Math.floor(min / 60);
  return h ? `${h} t ${min % 60} min` : `${min} min`;
}

import { SORTS, sorteringsvalg, type SortKey } from '../spillelisteSortering';
export type { SortKey } from '../spillelisteSortering';

const coll = new Intl.Collator('nb', { sensitivity: 'base', numeric: true });
function sortTracks(list: Track[], key: SortKey): Track[] {
  if (key === 'custom') return list;
  if (key === 'recent') return [...list].reverse();
  const by = (f: (t: Track) => string) => [...list].sort((a, b) => coll.compare(f(a), f(b)));
  if (key === 'title') return by((t) => t.title);
  if (key === 'artist') return by((t) => `${t.artist}\u0000${t.album ?? ''}\u0000${String(t.track ?? 0).padStart(3, '0')}`);
  if (key === 'album') return by((t) => `${t.album ?? ''}\u0000${String(t.track ?? 0).padStart(3, '0')}`);
  return [...list].sort((a, b) => (b.durationMs ?? 0) - (a.durationMs ?? 0));
}

/**
 * Album, spillelister og favoritter, satt opp som i Spotify: fargen fra omslaget øverst, stort omslag
 * (fire omslag i rute for spillelister), tittel, eier, varighet, handlinger og en stor avspillingsknapp.
 */
export function TrackListScreen({
  velgVedStart = false, back = true, loading, error, onRetry, coverId, seed, kicker, title, subtitle, owner, ownerOnPress, ownerCoverId, sourceId, tracks: rawTracks, numbered, extra, footer, round, mosaic, year, offlineInfo, offlineNote, onPlay, sortable,
}: {
  back?: boolean;
  loading: boolean;
  error?: string;
  onRetry?: () => void;
  coverId?: string;
  seed: string;
  kicker: string;
  title?: string;
  subtitle?: string;
  /** Hvem spillelisten tilhører, eller artisten på albumet. */
  owner?: string;
  ownerOnPress?: () => void;
  /** Bilde av artisten ved navnet (ellers forbokstaven). */
  ownerCoverId?: string;
  sourceId?: string;
  velgVedStart?: boolean;
  tracks?: Track[];
  numbered?: boolean;
  extra?: ReactNode;
  /** Kalles når noe herfra begynner å spille (f.eks. for «Fortsett spillelisten»). */
  onPlay?: () => void;
  /** Under sanglisten (f.eks. foreslåtte sanger). */
  footer?: ReactNode;
  round?: boolean;
  /** Spillelister: fire omslag i rute. */
  mosaic?: boolean;
  year?: number;
  /** Album/spilleliste som kan lastes ned for offline-lytting. */
  offlineInfo?: { kind: CollectionKind; info: Album | Playlist };
  /** Vises når siden er lest fra telefonen fordi serveren ikke svarer. */
  offlineNote?: boolean;
  /** Spillelister og favoritter: velg rekkefølge (huskes per liste). */
  sortable?: boolean;
}) {
  const s = useStil();
  const colors = useFarger();
  // Sortering: huskes per liste på enheten.
  const sortStore = `sort.${seed}`;
  const [sortKey, setSortKey] = useState<SortKey>('custom');
  useEffect(() => {
    if (!sortable) return;
    let live = true;
    void getItem(sortStore).then((v) => { if (live && v && SORTS.some((x) => x.key === v)) setSortKey(v as SortKey); });
    return () => { live = false; };
  }, [sortable, sortStore]);
  const [filter, setFilter] = useState('');
  useEffect(() => setFilter(''), [sortStore]);
  const tracks = useMemo(() => {
    if (!rawTracks || !sortable) return rawTracks;
    const sorted = sortTracks(rawTracks, sortKey);
    const q = filter.trim().toLowerCase();
    return q ? sorted.filter(t => [t.title,t.artist,t.album].some(v => v?.toLowerCase().includes(q))) : sorted;
  }, [rawTracks, sortable, sortKey, filter]);
  const chooseSort = () => showMenu({
    title: 'Sorter etter',
    glassvalg: Platform.OS === 'ios',
    actions: sorteringsvalg(sortKey, Platform.OS === 'ios').map(({ key, ...valg }) => ({
      ...valg,
      onPress: () => { select(); setSortKey(key); void setItem(sortStore, key === 'custom' ? null : key); },
    })),
  });
  const mainW = useMainWidth();
  const insets = useSafeAreaInsets();
  const currentId = useCurrentId();
  const isPlaying = usePlayerValue((s) => s.visPause);
  const shuffleOn = usePlayerValue((s) => s.shuffle);
  const total = tracks?.reduce((sum, t) => sum + (t.durationMs ?? 0), 0);
  // iPad og brede vinduer (Apple Music): omslaget til venstre, tittel og knapper til høyre.
  const wide = mainW >= 700;
  // Bredden på hovedområdet (uten sidemenyen): omslaget vokser med den, 220–380 px.
  const coverSize = wide ? Math.round(Math.max(220, Math.min(mainW * 0.24, 380))) : Math.min(mainW * 0.62, 280);
  // Brede skjermer: en kolonne til i sanglista (albumet i spillelister, artisten på albumsider).
  const column = wide && mainW >= 980 ? (numbered ? 'artist' as const : 'album' as const) : undefined;
  const titleSize = wide ? Math.round(Math.max(30, Math.min(coverSize * 0.14, 48))) : 30;
  // Trykk på en av rutene i mosaikken: spill sangen med det coveret (og resten av lista etter den).
  const [iconFailed, setIconFailed] = useState(false);
  const playCover = (c: string) => {
    const i = tracks?.findIndex((t) => t.coverId === c) ?? -1;
    if (!tracks || i < 0) return;
    tap();
    onPlay?.();
    player.playList(tracks, i, { context: ctx });
  };
  // «Fortsett der du slapp»: lista husker sangen og stedet fra sist (vises når noe annet spilles nå).
  const ctx = seed ?? title ?? '';
  const session = useSession(ctx || undefined);
  const playingCtx = usePlayerValue((st) => st.context);
  const resumeIndex = session && tracks ? tracks.findIndex((t) => t.id === session.trackId) : -1;
  const showResume = Boolean(session && resumeIndex >= 0 && playingCtx !== ctx);
  const resume = () => {
    if (!tracks || !session || resumeIndex < 0) return;
    tap();
    onPlay?.();
    player.playList(tracks, resumeIndex, { context: ctx, startAt: session.positionSec });
  };
  const covers = mosaic ? [...new Set((tracks ?? []).map((t) => t.coverId).filter(Boolean))].slice(0, 4) as string[] : [];
  const playingHere = Boolean(currentId && tracks?.some((t) => t.id === currentId)) && isPlaying;
  // Velg sanger (huk av enkelte eller alle) for å legge dem i en spilleliste eller i køen.
  const [selecting, setSelecting] = useState(velgVedStart);
  // Radene toner inn bare når lista kommer første gang (ikke ved valg av sanger eller nye tegninger senere).
  const kom = useRef(0);
  if (tracks && !kom.current) kom.current = Date.now();
  const tonInn = Date.now() - kom.current < 800;
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const shellBottom = useBottomInset();
  const harSpor = usePlayerValue((x) => x.queue.length > 0);
  // Siste avkrysning fjernet: ut av valgmodus (linja nederst forsvinner også).
  const togglePick = (i: number) => (select(), setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); if (!n.size) setSelecting(false); return n; }));
  const allPicked = Boolean(tracks?.length) && picked.size === tracks!.length;
  const pickedTracks = () => (tracks ?? []).filter((_, i) => picked.has(i));
  const stopSelecting = useCallback(() => { setSelecting(false); setPicked(new Set()); }, []);
  // Valg følger radnummer. Ikke ta dem med til en annen liste eller et nytt filter.
  const forrigeListe = useRef(seed);
  useEffect(() => {
    if (forrigeListe.current !== seed) stopSelecting();
    forrigeListe.current = seed;
  }, [seed, stopSelecting]);
  const valgAktivt = selecting || picked.size > 0;
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android' || !valgAktivt) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      stopSelecting();
      return true;
    });
    return () => sub.remove();
  }, [valgAktivt, stopSelecting]));
  const startSelecting = () => { setSelecting(true); setPicked(new Set()); };

  const play = () => {
    if (!tracks?.length) return;
    if (playingHere) return player.toggle();
    (onPlay?.(), player.playList(tracks, 0, { context: ctx }));
  };
  const shuffle = async () => {
    if (!tracks?.length) return;
    if (!player.state.shuffle) await player.toggleShuffle();
    (onPlay?.(), player.playList(tracks, Math.floor(Math.random() * tracks.length), { context: ctx }));
  };
  const queueAll = (next: boolean) => { if (tracks) void player.addMany(tracks, next); };
  const share = () => title && shareItem({ kind: kicker === 'Sang' ? 'track' : kicker === 'Album' || year ? 'album' : 'playlist', title, artist: owner, coverId });
  const more = () =>
    showMenu({
      title: title ?? '',
      // Samme ark som sangmenyen på alle plattformer: omslag i hodet og de vanligste valgene som store fliser.
      ...({
        subtitle: [kicker, owner].filter(Boolean).join(' · ') || undefined,
        coverId: coverId ?? covers[0] ?? null,
        seed,
        quickStyle: 'tiles' as const,
        quick: [
          { text: 'Spill neste', icon: 'playNext' as const, onPress: () => queueAll(true) },
          { text: 'Legg i kø', icon: 'queue' as const, onPress: () => queueAll(false) },
          { text: 'Del', icon: 'share' as const, onPress: share },
        ],
      }),
      actions: [
        { text: 'Velg sanger', icon: 'check' as const, onPress: startSelecting },
        ...(WATCH && offlineInfo
          ? [isOnWatch(offlineInfo.info.id)
            ? { text: 'Fjern fra Apple Watch', icon: 'trash' as const, onPress: () => void removeFromWatch(offlineInfo.info.id) }
            : { text: 'Legg på Apple Watch', icon: 'download' as const, detail: 'Spill den på klokka uten iPhonen', onPress: () => void addToWatch({ kind: offlineInfo.kind, id: offlineInfo.info.id, name: 'title' in offlineInfo.info ? offlineInfo.info.title : offlineInfo.info.name, coverId: offlineInfo.info.coverId }).then(() => toast('Legges på klokka – overføringen skjer i bakgrunnen')) }]
          : []),
      ],
    });

  // Bare når noe er valgt: «Velg alle · 0 av N valgt» øverst i lista viser at du er i valgmodus.
  const androidValg = Platform.OS === 'android' && picked.size > 0;
  const smal = mainW < 355;
  const leggIKo = () => { tap(); void player.addMany(pickedTracks()); stopSelecting(); };
  const leggIListe = () => { const x = pickedTracks(); if (x.length) { openAddToPlaylist(x); stopSelecting(); } };
  const [valgHoyde, settValgHoyde] = useState(58);
  const bar = androidValg ? (
    <View pointerEvents="box-none" style={{ position: 'absolute', bottom: shellBottom + 8, left: insets.left, right: insets.right }}
      onLayout={(e) => settValgHoyde(e.nativeEvent.layout.height)}>
      <View style={s.m3Valg}>
        <Pressable onPress={stopSelecting} style={s.m3Lukk} accessibilityRole="button" accessibilityLabel="Avbryt valg">
          <Icon name="close" size={20} strokeWidth={2.6} />
        </Pressable>
        <T weight="bold" size={15} numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, marginLeft: 6 }}>{picked.size} valgt</T>
        <Pressable onPress={leggIKo} style={[s.m3Ko, smal && { width: 48 }]} accessibilityRole="button" accessibilityLabel="Legg i kø">
          <Icon name="queue" size={19} color={colors.lys ? colors.accent : '#FFCEC6'} />
          {!smal && <T weight="bold" size={14} color={colors.lys ? colors.accent : '#FFCEC6'}>Kø</T>}
        </Pressable>
        <Pressable onPress={leggIListe} style={[s.m3Liste, smal && { width: 109 }]} accessibilityRole="button" accessibilityLabel="Legg til i spilleliste">
          <Icon name="plus" size={18} color={colors.bgDeep} strokeWidth={2.6} />
          <T weight="bold" size={14} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }} color={colors.bgDeep}>Spilleliste</T>
        </Pressable>
      </View>
    </View>
  ) : picked.size ? (
    <View pointerEvents="box-none" style={[s.selectWrap, { bottom: NATIVE_TABS ? valgBunn({ innerst: insets.bottom, vindu: initialWindowMetrics?.insets.bottom ?? 34, harSpor, pad: Platform.OS === 'ios' && Platform.isPad }) : shellBottom + 12 }]}>
      <Glass radius={24} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(26,26,26,0.92)'} style={s.selectBar}>
        <Pressable onPress={stopSelecting} hitSlop={8} style={s.selectX} accessibilityRole="button" accessibilityLabel="Avbryt valg">
          <Icon name="close" size={17} />
        </Pressable>
        <T weight="bold" size={15} numberOfLines={1} style={{ flex: 1 }}>{picked.size} {picked.size === 1 ? 'sang' : 'sanger'}</T>
        <Pressable onPress={leggIKo} style={s.selectX} accessibilityRole="button" accessibilityLabel="Legg i kø">
          <Icon name="queue" size={18} />
        </Pressable>
        <Pressable onPress={leggIListe} style={[s.selectBtn, s.selectPrimary]} accessibilityRole="button">
          <Icon name="plus" size={17} color={colors.bgDeep} strokeWidth={2.6} />
          <T weight="bold" size={14} color={colors.bgDeep}>Spilleliste</T>
        </Pressable>
      </Glass>
    </View>
  ) : null;

  // Én rulleflate for hele siden, slik at bare synlige rader og omslag klargjøres.
  const virtual = Platform.OS !== 'web';
  const renderTrack = (t: Track, i: number) => !tracks ? null :
    HOVER_SELECT ? (
      // Web: boksen dukker opp når musa er over linja; første avkrysning starter valget.
      <TrackRow
        key={`${t.id}-${i}`}
        track={t}
        index={numbered ? t.track ?? i + 1 : undefined}
        showCover={!numbered} column={column}
        onPress={() => (onPlay?.(), player.playList(tracks, i, { context: ctx }))}
        select={{ checked: picked.has(i), active: selecting || picked.size > 0, onToggle: () => { setSelecting(true); togglePick(i); } }}
      />
    ) : selecting ? (
      <Pressable key={`${t.id}-${i}`} onPress={() => togglePick(i)} style={s.pickTrack} accessibilityRole="checkbox" accessibilityState={{ checked: picked.has(i) }} accessibilityLabel={t.title}>
        <View style={{ paddingLeft: 20 }}><Check on={picked.has(i)} /></View>
        <View style={{ flex: 1 }} pointerEvents="none">
          <TrackRow track={t} index={numbered ? t.track ?? i + 1 : undefined} showCover={!numbered} column={column} onPress={() => undefined} />
        </View>
      </Pressable>
    ) : i < 8 ? (
      <Inn key={`${t.id}-${i}`} i={i} av={!tonInn}>
        <TrackRow track={t} index={numbered ? t.track ?? i + 1 : undefined} showCover={!numbered} column={column} onPress={() => (onPlay?.(), player.playList(tracks, i, { context: ctx }))} onLongPress={() => { select(); setSelecting(true); setPicked(new Set([i])); }} />
      </Inn>
    ) : (
      <TrackRow key={`${t.id}-${i}`} track={t} index={numbered ? t.track ?? i + 1 : undefined} showCover={!numbered} column={column} onPress={() => (onPlay?.(), player.playList(tracks, i, { context: ctx }))} onLongPress={() => { select(); setSelecting(true); setPicked(new Set([i])); }} />
    );
  const summary = (
    <>
      {!filter && tracks && !tracks.length ? <T color={colors.textDim} style={{ padding: 16 }}>Ingen sanger her.</T> : null}
      {tracks?.length ? <T size={13} color={colors.textFaint} style={{ padding: 20 }}>{tracks.length} {tracks.length === 1 ? 'sang' : 'sanger'} · {formatDuration(total)}</T> : null}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
    <Screen<Track> back={back} bleed rows={virtual ? {
      data: tracks ?? [],
      keyExtractor: (t, i) => `${t.id}-${i}`,
      renderItem: ({ item, index }) => renderTrack(item, index),
      ListFooterComponent: <>{summary}{footer}</>,
    } : undefined} extraBottom={androidValg ? valgHoyde + 8 : picked.size && NATIVE_TABS ? 66 : 0}>
      <Backdrop coverId={coverId ?? covers[0]} seed={seed} height={insets.top + coverSize + 260} />
      <View style={{ paddingTop: insets.top + (back ? 64 : 4) }}>
        {/* Skjelett i formen til sanglista mens den lastes; radene toner inn når de kommer. */}
        {loading && !tracks ? <SkjelettRader omslag={!numbered} /> : null}
        {error ? <ErrorView message={error} onRetry={onRetry} /> : null}

        {title && wide ? (
          <View style={s.wideHead}>
            <View style={s.coverWrap}>
              {mosaic && covers.length >= 4 ? (
                <View style={{ width: coverSize, height: coverSize, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 8, overflow: 'hidden' }}>
                  {covers.map((c) => (
                    <Pressable key={c} onPress={() => playCover(c)} style={({ pressed }) => pressed && { opacity: 0.7 }} accessibilityRole="button" accessibilityLabel={`Spill ${tracks?.find((t) => t.coverId === c)?.title ?? ''}`}>
                      <Cover coverId={c} seed={c} size={coverSize / 2} rounded={0} />
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Cover priority="high" coverId={coverId ?? covers[0]} seed={seed} size={coverSize} rounded={round ? coverSize / 2 : 8} />
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0, height: coverSize, justifyContent: 'space-between' }}>
              <View style={{ flex: 1, justifyContent: 'center' }}>
                <T weight="extrabold" size={titleSize} numberOfLines={2} style={{ letterSpacing: -0.8 }}>{title}</T>
                {owner ? (
                  <Pressable onPress={ownerOnPress} disabled={!ownerOnPress} accessibilityRole={ownerOnPress ? 'link' : undefined}>
                    <T size={24} color={colors.accent} numberOfLines={1}>{owner}</T>
                  </Pressable>
                ) : null}
                <View style={[s.meta, { marginTop: 6 }]}>
                  <T size={14} weight="semibold" color={`rgba(${colors.blekk},0.6)`}>
                    {[kicker, year, tracks?.length && kicker !== 'Sang' ? (tracks.length === 1 ? '1 sang' : `${tracks.length} sanger`) : null, longDuration(total)].filter(Boolean).join(' · ')}
                  </T>
                  {sourceId ? <SourceBadge sourceId={sourceId} /> : null}
                </View>
                {subtitle ? <T size={14} color={`rgba(${colors.blekk},0.6)`} style={{ marginTop: 4 }} numberOfLines={2}>{subtitle}</T> : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Pressable onPress={shuffle} disabled={!tracks?.length} style={[s.roundBtn, shuffleOn && { backgroundColor: `rgba(${colors.blekk},0.9)` }]} accessibilityRole="button" accessibilityLabel="Spill i tilfeldig rekkefølge">
                  <Icon name="shuffle" size={22} color={shuffleOn ? colors.bgDeep : colors.text} />
                </Pressable>
                <Pressable onPress={play} disabled={!tracks?.length} style={({ pressed }) => [s.playWide, pressed && { transform: [{ scale: 0.97 }] }]} accessibilityRole="button" accessibilityLabel={playingHere ? 'Pause' : 'Spill av'}>
                  <Icon name={playingHere ? 'pause' : 'play'} size={22} color={colors.bgDeep} />
                  <T weight="bold" size={18} color={colors.bgDeep}>{playingHere ? 'Pause' : 'Spill av'}</T>
                </Pressable>
                <Pressable onPress={more} style={s.roundBtn} accessibilityRole="button" accessibilityLabel="Flere valg">
                  <Icon name="more" size={22} />
                </Pressable>
                <Pressable onPress={selecting ? stopSelecting : startSelecting} style={[s.roundBtn, { width: 'auto' as unknown as number, minWidth: 48, paddingHorizontal: 18 }, selecting && { backgroundColor: `rgba(${colors.blekk},0.9)` }]} accessibilityRole="button">
                  <T weight="bold" size={15} color={selecting ? colors.bgDeep : colors.text}>{selecting ? 'Ferdig' : 'Velg'}</T>
                </Pressable>
                {offlineInfo ? <OfflineButton kind={offlineInfo.kind} info={offlineInfo.info} tracks={rawTracks} /> : null}
              </View>
            </View>
          </View>
        ) : title ? (
          <View style={{ paddingHorizontal: 20 }}>
            <View style={[s.coverWrap, { alignSelf: 'center' }]}>
              {mosaic && covers.length >= 4 ? (
                <View style={{ width: coverSize, height: coverSize, flexDirection: 'row', flexWrap: 'wrap', borderRadius: 6, overflow: 'hidden' }}>
                  {covers.map((c) => (
                    <Pressable key={c} onPress={() => playCover(c)} style={({ pressed }) => pressed && { opacity: 0.7 }} accessibilityRole="button" accessibilityLabel={`Spill ${tracks?.find((t) => t.coverId === c)?.title ?? ''}`}>
                      <Cover coverId={c} seed={c} size={coverSize / 2} rounded={0} />
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Cover priority="high" coverId={coverId ?? covers[0]} seed={seed} size={coverSize} rounded={round ? coverSize / 2 : 8} />
              )}
            </View>

            <T weight="extrabold" size={30} numberOfLines={2} style={{ letterSpacing: -1, marginTop: 22 }}>{title}</T>
            {subtitle ? <T color={`rgba(${colors.blekk},0.7)`} style={{ marginTop: 4 }} numberOfLines={2}>{subtitle}</T> : null}

            {owner ? (
              <Pressable onPress={ownerOnPress} disabled={!ownerOnPress} style={s.owner} accessibilityRole={ownerOnPress ? 'link' : undefined}>
                {ownerCoverId ? (
                  <Cover priority="high" coverId={ownerCoverId} seed={owner} size={26} rounded={13} />
                ) : sourceId && !iconFailed && owner.toLowerCase() === sourceId.toLowerCase() ? (
                  <Image source={{ uri: api.sourceIconUrl(sourceId) }} style={s.sourceIcon} onError={() => setIconFailed(true)} />
                ) : (
                  <View style={s.avatar}><T size={10} weight="bold" color={colors.bgDeep}>{owner.slice(0, 1).toUpperCase()}</T></View>
                )}
                <T weight="bold" size={15}>{owner}</T>
              </Pressable>
            ) : null}

            <View style={s.meta}>
              <T size={13} color={`rgba(${colors.blekk},0.7)`}>
                {[kicker, year, tracks?.length && kicker !== 'Sang' ? (tracks.length === 1 ? '1 sang' : `${tracks.length} sanger`) : null, longDuration(total)].filter(Boolean).join(' · ')}
              </T>
              {sourceId ? <SourceBadge sourceId={sourceId} /> : null}
              {offlineNote ? <T size={12} weight="bold" color={colors.teal}>Frakoblet · fra telefonen</T> : null}
            </View>

            {/* Handlinger (Spotify): del og meny til venstre, tilfeldig og stor avspillingsknapp til høyre */}
            <View style={s.actions}>
              {offlineInfo ? <OfflineButton kind={offlineInfo.kind} info={offlineInfo.info} tracks={rawTracks} /> : null}
              <Pressable onPress={share} hitSlop={8} accessibilityRole="button" accessibilityLabel="Del"><Icon name="share" size={24} color={`rgba(${colors.blekk},0.8)`} /></Pressable>
              <Pressable onPress={more} hitSlop={8} accessibilityRole="button" accessibilityLabel="Flere valg"><Icon name="more" size={24} color={`rgba(${colors.blekk},0.8)`} /></Pressable>
              <View style={{ flex: 1 }} />
              <Pressable onPress={shuffle} hitSlop={8} disabled={!tracks?.length} accessibilityRole="button" accessibilityLabel="Spill i tilfeldig rekkefølge">
                <Icon name="shuffle" size={26} color={shuffleOn ? colors.accent : `rgba(${colors.blekk},0.85)`} />
              </Pressable>
              <Pressable onPress={play} disabled={!tracks?.length} style={({ pressed }) => [s.play, pressed && { transform: [{ scale: 0.94 }] }]} accessibilityRole="button" accessibilityLabel={playingHere ? 'Pause' : 'Spill av'}>
                <Icon name={playingHere ? 'pause' : 'play'} size={26} color={colors.bgDeep} />
              </Pressable>
            </View>
          </View>
        ) : null}

        {showResume && session ? (
          <Pressable onPress={resume} style={({ pressed }) => [s.resume, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`Fortsett med ${session.title}`}>
            <View style={s.resumeIcon}><Icon name="play" size={16} color={colors.bgDeep} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T weight="bold" size={15}>Fortsett der du slapp</T>
              <T size={13} color={colors.textDim} numberOfLines={1}>{session.title} · {formatDuration(session.positionSec * 1000)}</T>
            </View>
          </Pressable>
        ) : null}
        {extra}
        <View style={{ marginTop: 8 }}>
          {sortable && rawTracks && rawTracks.length > 1 && !valgAktivt ? (
            <View style={s.sortRow}>
              <TextInput placeholder="Søk i listen" accessibilityLabel="Søk i listen" autoCorrect={false}
                value={filter} onChangeText={setFilter} clearButtonMode="while-editing" placeholderTextColor={colors.textDim}
                style={{flex:1,minWidth:0,marginRight:8,paddingHorizontal:12,borderRadius:20,color:colors.text,backgroundColor:`rgba(${colors.blekk},0.08)`}} />
              {Platform.OS === 'ios' ? (
                <Glass interactive radius={19}>
                  <Pressable onPress={chooseSort} hitSlop={4} style={s.sortGlass} accessibilityRole="button"
                    accessibilityLabel={`Sorter etter, nå: ${SORTS.find(x => x.key === sortKey)?.text}`}>
                    <Icon name="sort" size={17} color={sortKey === 'custom' ? colors.text : colors.accent} />
                    <T weight="semibold" size={14}>{SORTS.find(x => x.key === sortKey)?.short}</T>
                    <Icon name="chevronDown" size={13} color={colors.textDim} />
                  </Pressable>
                </Glass>
              ) : (
                <Pressable onPress={chooseSort} hitSlop={6} style={({ pressed }) => [s.sortPill, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`Sorter etter, nå: ${SORTS.find((x) => x.key === sortKey)?.text}`}>
                  <Icon name="sort" size={15} color={sortKey === 'custom' ? colors.textDim : colors.accent} />
                  <T weight="semibold" size={13} color={sortKey === 'custom' ? colors.textDim : colors.text}>{SORTS.find((x) => x.key === sortKey)?.short}</T>
                  <Icon name="chevronDown" size={13} color={colors.textDim} />
                </Pressable>
              )}
            </View>
          ) : null}
          {/* Brede skjermer: overskrifter over kolonnene (som Spotify). */}
          {filter && !tracks?.length ? <T style={{padding:20}}>Ingen treff i listen</T> : null}
          {column && tracks?.length && !selecting ? (
            <View style={s.colHead}>
              <T size={12} weight="semibold" color={colors.textFaint} style={{ width: numbered ? 24 : 48, textAlign: numbered ? 'right' : 'left' }}>#</T>
              <T size={12} weight="semibold" color={colors.textFaint} style={{ flex: 1 }}>Tittel</T>
              <T size={12} weight="semibold" color={colors.textFaint} style={{ flex: 0.8, paddingHorizontal: 12 }}>{column === 'album' ? 'Album' : 'Artist'}</T>
              <T size={12} weight="semibold" color={colors.textFaint} style={{ minWidth: 48, textAlign: 'right' }}>Lengde</T>
              <View style={{ width: 32 }} />
            </View>
          ) : null}
          {selecting && tracks?.length ? (
            <Pressable onPress={() => setPicked(allPicked ? new Set() : new Set(tracks.map((_, i) => i)))} style={s.pickRow} accessibilityRole="checkbox" accessibilityState={{ checked: allPicked }}>
              <Check on={allPicked} />
              <T weight="bold" size={15}>{allPicked ? 'Fjern alle' : 'Velg alle'}</T>
              <T size={13} color={colors.textDim}>{picked.size} av {tracks.length} valgt</T>
            </Pressable>
          ) : null}
          {!virtual && tracks?.map(renderTrack)}
          {!virtual && summary}
        </View>
        {!virtual && footer}
      </View>
    </Screen>
    {bar}
    </View>
  );
}

function Check({ on }: { on: boolean }) {
  const s = useStil();
  const colors = useFarger();
  return (
    <View style={[s.check, on && s.checkOn]}>
      {on ? <Icon name="check" size={14} color={colors.bgDeep} strokeWidth={3.2} /> : null}
    </View>
  );
}

/** Albumside: artisten som «eier», år og nummererte spor. */
export function goArtist(artistId?: string) {
  return artistId ? () => go(`/artist/${encodeURIComponent(artistId)}`) : undefined;
}

const useStil = lagStil(colors => StyleSheet.create({
  coverWrap: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 14 }, elevation: 12 },
  owner: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  sourceIcon: { width: 26, height: 26, borderRadius: 7 },
  avatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 22, marginTop: 14 },
  play: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  wideHead: { flexDirection: 'row', gap: 32, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20, alignItems: 'flex-end' },
  roundBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: `rgba(${colors.blekk},0.12)`, alignItems: 'center', justifyContent: 'center' },
  playWide: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 34, borderRadius: 24, backgroundColor: colors.lys ? colors.text : '#FFFFFF' },
  resume: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 14, backgroundColor: `rgba(${colors.blekk},0.08)` },
  resumeIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 12 },
  pickTrack: { flexDirection: 'row', alignItems: 'center' },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: `rgba(${colors.blekk},0.55)`, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  colHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8, marginBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: `rgba(${colors.blekk},0.12)` },
  sortRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingBottom: 4 },
  sortGlass: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 38, paddingHorizontal: 14 },
  sortPill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: `rgba(${colors.blekk},0.08)` },
  m3Valg: { ...flytendeBredde, flexDirection: 'row', alignItems: 'center', gap: 3, padding: 5, borderRadius: 30, backgroundColor: colors.faneValgt + 'D9' },
  m3Lukk: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lys ? colors.faneValgt : '#4B302E' },
  m3Ko: { width: 74, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: colors.lys ? colors.faneValgt : '#663932', borderRadius: 24, borderTopRightRadius: 7, borderBottomRightRadius: 7 },
  m3Liste: { width: 126, height: 48, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.accent, borderRadius: 24, borderTopLeftRadius: 7, borderBottomLeftRadius: 7 },
  selectWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 12 },
  selectBar: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 6, alignSelf: 'stretch', maxWidth: 520, width: '100%' },
  selectX: { width: 40, height: 40, borderRadius: 20, backgroundColor: `rgba(${colors.blekk},0.1)`, alignItems: 'center', justifyContent: 'center' },
  selectBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: `rgba(${colors.blekk},0.12)` },
  selectPrimary: { backgroundColor: colors.accent },
}));
