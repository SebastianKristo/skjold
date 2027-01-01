import { lagStil, useFarger } from '../tema';
import { toast } from '../toast';
import { success } from '../haptics';
import { dismissTrack } from '../dismissed';
import { Dismissable } from './Dismissable';
import { Sveip } from './Bevegelse';
import { shareItem } from '../share';
import { go } from '../nav';
import { artistPath } from '../podcast';
import { Lenke } from './ArtistAlbum';
import type { GestureResponderEvent } from 'react-native';
import { openAddToPlaylist } from '../addToPlaylist';
import { useState } from 'react';
import { Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { api } from '../api';
import { OFFLINE_SUPPORTED, offline } from '../offline';
import { DownloadedMark } from './OfflineButton';
import { player, useCurrentId } from '../player';
import { ytDirekte } from '../ytDirekteValg';
import { colors } from '../theme';
import type { Album, Playlist, Track } from '../types';
import { formatDuration } from '../hooks';
import { Icon } from './Icon';
import { showMenu, type MenuAction } from './Menu';
import { Cover, Row, SourceBadge, T, noteScroll, TapPressable } from './ui';

export function AlbumCard({ album, size = 140, onOpen }: { album: Album; size?: number; onOpen?: () => void }) {
  const styles = useStiler();
  const colors = useFarger();
  const [hover, setHover] = useState(false);
  const playAlbum = () => api.album(album.id).then((a) => { if (a.tracks.length) player.playList(a.tracks, 0); }).catch(() => undefined);
  return (
    <TapPressable
      onPress={() => (onOpen?.(), go(`/album/${encodeURIComponent(album.id)}`))}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      accessibilityRole="button"
      accessibilityLabel={`${album.title} av ${album.artist}`}
      style={{ width: size }}
    >
      <View>
        <Cover coverId={album.coverId} seed={album.id} size={size} rounded={12} />
        {album.sourceId ? (
          <View style={{ position: 'absolute', top: 8, left: 8 }}>
            <SourceBadge sourceId={album.sourceId} />
          </View>
        ) : null}
        {hover ? (
          <Pressable onPress={playAlbum} style={styles.hoverPlay} accessibilityRole="button" accessibilityLabel={`Spill ${album.title}`}>
            <Icon name="play" size={22} color={colors.bgDeep} />
          </Pressable>
        ) : null}
      </View>
      <T weight="semibold" size={14} numberOfLines={1} style={{ marginTop: 8 }}>{album.title}</T>
      <T size={12} color={colors.textDim} numberOfLines={1}>{album.artist}</T>
    </TapPressable>
  );
}

export function AlbumRow({ albums, size = 140 }: { albums: Album[]; size?: number }) {
  return (
    <ScrollView onScroll={noteScroll} scrollEventThrottle={50} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 14 }}>
      {albums.map((a) => (
        <AlbumCard key={a.id} album={a} size={size} />
      ))}
    </ScrollView>
  );
}

export function PlaylistRow({ playlist }: { playlist: Playlist }) {
  const colors = useFarger();
  return (
    <Row onPress={() => go(`/playlist/${encodeURIComponent(playlist.id)}`)} accessibilityRole="button">
      <Cover coverId={playlist.coverId} seed={playlist.id} size={56} rounded={10} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" numberOfLines={1}>{playlist.name}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T size={13} color={colors.textDim} numberOfLines={1}>
            {playlist.smart ? 'Smart spilleliste' : 'Spilleliste'}
            {playlist.trackCount ? ` · ${playlist.trackCount} sanger` : ''}
          </T>
          <SourceBadge sourceId={playlist.sourceId} />
        </View>
      </View>
    </Row>
  );
}

/** Avkrysning i en sanglinje (web: vises når musa er over, som i YouTube Music). */
export interface RowSelect { checked: boolean; /** Noe er valgt: hele linja huker av/på, og boksene vises hele tiden. */ active: boolean; onToggle: () => void }

type TrackRowProps = { utgivelsesår?: number; track: Track; onPress: () => void; showCover?: boolean; index?: number; select?: RowSelect; /** Erstatter sangmenyen ved langt trykk (f.eks. start valg i en spilleliste). */ onLongPress?: () => void; /** Brede skjermer: albumet (spillelister) eller artisten (albumsider) i egen kolonne mellom tittelen og lengden. */ column?: 'album' | 'artist' };

// Sveip på en sang (iPhone, iPad, Android): mot høyre = spill neste, mot venstre = legg i kø.
const SPILL_NESTE = { ikon: 'playNext', tekst: 'Neste', farge: colors.gold } as const;
const LEGG_I_KØ = { ikon: 'queue', tekst: 'Kø', farge: colors.teal } as const;

export function TrackRow(p: TrackRowProps) {
  const t = p.track;
  return (
    <Dismissable track={t}>
      <Sveip
        av={Boolean(p.select?.active) || Boolean(t.radio)}
        hoyre={{ ...SPILL_NESTE, gjør: () => { void player.playNext(t); toast(`«${t.title}» spilles som neste`); } }}
        venstre={{ ...LEGG_I_KØ, gjør: () => { void player.addToQueue(t); toast(`«${t.title}» er lagt i køen`); } }}
      >
        <TrackRowInner {...p} />
      </Sveip>
    </Dismissable>
  );
}

/** Gå til en side uten at klikket også spiller sangen (linja rundt er selv en knapp). */
const lenkeTil = (sti: string) => (e: GestureResponderEvent) => { (e as unknown as { stopPropagation?: () => void })?.stopPropagation?.(); go(sti); };

function TrackRowInner({ track, utgivelsesår, onPress, showCover = true, index, select, onLongPress, column }: TrackRowProps) {
  const mstyles = useMstylesStil();
  const colors = useFarger();
  const current = useCurrentId() === track.id;
  const [hover, setHover] = useState(false);
  const showBox = Boolean(select && (hover || select.active || select.checked));
  return (
    <Row
      onPress={select?.active ? select.onToggle : onPress}
      onPressIn={!select?.active && track.id.startsWith('youtube:') ? () => void ytDirekte.finn(track.id) : undefined}
      {...menuProps(track)}
      {...(onLongPress ? { onLongPress } : null)}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      accessibilityRole="button"
      accessibilityLabel={`Spill ${track.title}`}
      style={[{ minHeight: 62 }, select?.checked && { backgroundColor: `rgba(${colors.blekk},0.06)` }]}
    >
      {showCover ? (
        <Cover coverId={track.coverId} seed={track.albumId ?? track.id} size={48} rounded={8} />
      ) : (
        <T size={14} color={current ? colors.accent : colors.textFaint} style={{ width: 24, textAlign: 'right' }}>{index ?? track.track ?? ''}</T>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" numberOfLines={1} color={current ? colors.accent : colors.text}>{track.title}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <DownloadedMark trackId={track.id} />
          {track.quality?.lossless ? <T size={10} weight="bold" color={colors.gold}>FLAC</T> : null}
          <T size={13} color={colors.textDim} numberOfLines={1} style={{ flexShrink: 1 }}>
            {utgivelsesår ? `${utgivelsesår} · ` : null}
            {/* Telefon: hele linja spiller sangen, også artistnavnet. Web: artisten er en egen lenke. */}
            {column === 'artist' || Platform.OS !== 'web' ? track.artist : <Lenke onPress={artistPath(track) ? lenkeTil(artistPath(track)!) : undefined} etikett={`${track.artist}, gå til artisten`}>{track.artist}</Lenke>}
          </T>
          <SourceBadge sourceId={track.sourceId} />
        </View>
      </View>
      {column === 'album' ? (
        // Albumet og artisten i kolonnene er lenker i teksten (strek under ved hover, som i YouTube Music), ikke hele
        // kolonnen: et klikk ved siden av navnet spiller sangen som resten av linja.
        <View style={mstyles.col}>
          <T size={13} color={colors.textDim} numberOfLines={1}>
            <Lenke onPress={track.albumId ? lenkeTil(`/album/${encodeURIComponent(track.albumId)}`) : undefined} etikett={`${track.album ?? ''}, gå til albumet`}>{track.album ?? ''}</Lenke>
          </T>
        </View>
      ) : column === 'artist' ? (
        <View style={mstyles.col}>
          <T size={13} color={colors.textDim} numberOfLines={1}>
            <Lenke onPress={artistPath(track) ? lenkeTil(artistPath(track)!) : undefined} etikett={`${track.artist}, gå til artisten`}>{track.artist}</Lenke>
          </T>
        </View>
      ) : null}
      {showBox ? (
        <View
          // Web: klikket fanges her og stoppes, så linja ikke spiller sangen i stedet.
          {...({
            onClick: (e: { stopPropagation: () => void }) => { e.stopPropagation(); select!.onToggle(); },
            onPointerDown: (e: { stopPropagation: () => void }) => e.stopPropagation(),
          } as object)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: select!.checked }}
          accessibilityLabel={`Velg ${track.title}`}
          style={[mstyles.box, column && { marginLeft: 20 }, select!.checked && mstyles.boxOn, { cursor: 'pointer' } as object]}
        >
          {select!.checked ? <Icon name="check" size={14} color={colors.bgDeep} strokeWidth={3.2} /> : null}
        </View>
      ) : (
        <T size={12} color={colors.textFaint} style={{ minWidth: column ? 48 : 34, textAlign: 'right' }}>{formatDuration(track.durationMs)}</T>
      )}
      <Pressable onPress={() => trackMenu(track)} accessibilityRole="button" accessibilityLabel={`Valg for ${track.title}`} hitSlop={8} style={{ padding: 6 }}>
        <Icon name="more" size={20} color={colors.textDim} />
      </Pressable>
    </Row>
  );
}

/** Sovetimeren: valgene, og hva som står i menyen når den er på. */
export function sleepMenu() {
  const cur = player.state.sleepAt;
  const set = (v: number | 'track' | 'chapter' | null) => () => player.setSleepTimer(v);
  showMenu({
    title: 'Sovetimer',
    subtitle: cur ? 'Musikken stopper av seg selv' : 'Stopp musikken etter en stund',
    actions: [
      ...[15, 30, 45, 60, 90].map((m) => ({ text: m < 60 ? `${m} minutter` : m === 60 ? '1 time' : '1,5 time', icon: 'moon' as const, onPress: set(m) })),
      player.current?.book ? { text: 'Slutten av kapitlet', icon: 'next' as const, onPress: set('chapter') } : { text: 'Slutten av sangen', icon: 'next' as const, onPress: set('track') },
      ...(cur ? [{ text: 'Slå av sovetimer', icon: 'close' as const, destructive: true, onPress: set(null) }] : []),
    ],
  });
}

function sleepDetail() {
  const at = player.state.sleepAt;
  if (at === 'track') return 'Stopper etter denne sangen';
  if (at === 'chapter') return 'Stopper etter dette kapitlet';
  if (typeof at === 'number') return `${Math.max(1, Math.round((at - Date.now()) / 60000))} min igjen`;
  return undefined;
}

/** Start miks: sangen, så sanger som ligner (fra kilden, ellers samme artist og sjanger). */
async function startMix(t: Track) {
  const r = await api.mix(t).catch(() => ({ tracks: [] as Track[] }));
  player.playList([t, ...r.tracks], 0);
}

/** Hold inne (telefon/iPad) eller høyreklikk (web/Mac) for sangmenyen. */
export function menuProps(t: Track, naviger?: (path: string) => void) {
  const open = () => trackMenu(t, { naviger });
  return {
    onLongPress: open,
    ...(Platform.OS === 'web' ? { onContextMenu: (e: { preventDefault: () => void }) => { e.preventDefault(); open(); } } : {}),
  } as { onLongPress: () => void };
}

/** Handlingsmeny for en sang: fliser for det vanligste, liste for resten (Apple Music × Spotify × YT Music). */
export function trackMenu(t: Track, opts: { kontroller?: MenuAction[]; naviger?: (path: string) => void } = {}) {
  const nav = opts.naviger ?? go;
  const podcast = Boolean(t.podcast);
  const share = () => shareItem(t.podcast ? { kind: 'episode', title: t.title, artist: t.artist, image: t.coverId } : { kind: 'track', title: t.title, artist: t.artist, coverId: t.coverId });
  const quick: MenuAction[] = [
    { text: 'Spill neste', icon: 'playNext', onPress: () => player.playNext(t) },
    podcast
      ? { text: 'Legg i kø', icon: 'queue', onPress: () => player.addToQueue(t) }
      : { text: 'Legg i spilleliste', icon: 'plusCircle', onPress: () => openAddToPlaylist(t) },
    { text: 'Del', icon: 'share', onPress: share },
  ];
  const actions: MenuAction[] = [...(opts.kontroller ?? [])];
  if (!podcast) {
    actions.push({ text: 'Legg i kø', icon: 'queue', onPress: () => player.addToQueue(t) });
    actions.push({ text: 'Start miks', icon: 'radio', detail: 'Sanger som ligner', onPress: () => void startMix(t) });
  }
  if (OFFLINE_SUPPORTED) {
    const st = offline.trackStatus(t.id);
    if (offline.automatisk(t.id)) actions.push({
      text: 'Behold på telefonen', icon: 'pin', detail: 'Behold sangen når det smarte utvalget endres',
      onPress: () => { offline.saveTracks([t]); toast('Lagret på telefonen'); },
    });
    actions.push(
      st === 'done'
        ? { text: 'Fjern nedlasting', icon: 'trash', onPress: () => offline.removeTrack(t.id) }
        : { text: st === 'downloading' ? 'Laster ned …' : 'Last ned', icon: 'download', onPress: () => offline.saveTracks([t]) },
    );
  }
  if (t.albumId) actions.push({ text: 'Gå til album', icon: 'disc', detail: t.album, onPress: () => nav(`/album/${encodeURIComponent(t.albumId!)}`) });
  if (t.podcast) actions.push({ text: 'Gå til podkasten', icon: 'mic', detail: t.artist, onPress: () => nav(artistPath(t)!) });
  else if (t.artistId) actions.push({ text: 'Gå til artist', icon: 'person', detail: t.artist, onPress: () => nav(`/artist/${encodeURIComponent(t.artistId!)}`) });
  if (!podcast && !api.lokal) {
    actions.push({
      text: 'Ikke interessert', icon: 'close', detail: 'Ikke foreslå denne sangen',
      onPress: () => {
        dismissTrack(t);
        api.dislike(t).then(() => toast('Ok, vi foreslår ikke denne sangen igjen')).catch((e: Error) => toast(e.message));
        // Spilles den nå (f.eks. i en miks): hopp videre.
        if (player.state.queue[player.state.index]?.id === t.id) player.next();
      },
    });
  }
  const sleep = sleepDetail();
  actions.push({ text: 'Sovetimer', icon: 'moon', detail: sleep, active: Boolean(sleep), keepOpen: true, onPress: sleepMenu });

  showMenu({
    title: t.title,
    subtitle: [t.artist, t.album].filter(Boolean).join(' · '),
    coverId: t.coverId ?? null,
    seed: t.albumId ?? t.id,
    headerAction: podcast
      ? undefined
      : {
          icon: 'star',
          label: t.starred ? 'Fjern fra favoritter' : 'Legg til i favoritter',
          active: t.starred,
          onPress: () => {
            const on = !t.starred;
            success();
            api.star(t, on).then(() => player.setStarred(t.id, on)).catch((e: Error) => { t.starred = !on; toast(e.message); });
            t.starred = on;
            trackMenu(t, opts); // oppdater stjerna i menyen
          },
        },
    quick,
    quickStyle: 'tiles',
    actions,
  });
}

const useStiler = lagStil(colors => StyleSheet.create({
  hoverPlay: {
    position: 'absolute', right: 8, bottom: 8, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent,
    alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8,
  },
}));

const useMstylesStil = lagStil(colors => StyleSheet.create({
  box: { width: 22, height: 22, marginHorizontal: 6, borderRadius: 4, borderWidth: 2, borderColor: `rgba(${colors.blekk},0.6)`, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  // Kolonnen på brede skjermer: litt smalere enn tittelen, så lengden står nær.
  col: { flex: 0.8, minWidth: 0, paddingHorizontal: 12 },
}));
