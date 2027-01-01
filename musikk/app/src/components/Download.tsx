import { lagStil, useFarger } from '../tema';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { useState } from 'react';
import { api } from '../api';
import { Dismissable } from './Dismissable';
import { Image } from 'expo-image';
import { download, tappedNow, playFromYouTube, useDownloads } from '../downloads';
import { ytDirekte } from '../ytDirekteValg';
import { formatDuration } from '../hooks';
import { go } from '../nav';
import { player, usePlayer, useCurrentId } from '../player';
import type { DiscItem, RemoteItem } from '../types';
import { Icon } from './Icon';
import { Cover, T, TapPressable } from './ui';

/** Nedlastingsknappen: pil ned → snurrer → hake («i kø hos Yubal»). */
export function DownloadButton({ item, size = 36 }: { item: RemoteItem; size?: number }) {
  const colors = useFarger();
  const { stateOf } = useDownloads();
  const st = stateOf(item);
  // Allerede bestilt/lastet ned fra før: vis ingenting, raden ser ut som en vanlig sang.
  if (st === 'queued' && !tappedNow(item)) return null;
  const label = st === 'queued' ? `${item.title} er i kø hos Yubal` : st === 'error' ? `Prøv igjen å laste ned ${item.title}` : `Last ned ${item.title}`;
  return (
    <Pressable onPress={() => download(item)} disabled={st === 'busy' || st === 'queued'} hitSlop={8} accessibilityRole="button" accessibilityLabel={label}>
      {/* Vanlig sirkel (ikke Liquid Glass): mange glassknapper i en lang liste gjør rullingen hakkete på iOS. */}
      <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: st === 'idle' || st === 'error' ? 'rgba(255,107,90,0.32)' : `rgba(${colors.blekk},0.1)`, borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.18)` }}>
        <View>
          {st === 'busy' ? (
            <ActivityIndicator size="small" color={colors.text} />
          ) : (
            <Icon name={st === 'queued' ? 'history' : st === 'error' ? 'refresh' : 'download'} size={size * 0.5} color={st === 'queued' ? colors.textDim : st === 'error' ? colors.danger : colors.text} strokeWidth={2.4} />
          )}
        </View>
      </View>
    </Pressable>
  );
}

function Thumb({ item, size, round = 6 }: { item: RemoteItem | DiscItem; size: number; round?: number }) {
  const colors = useFarger();
  if ('track' in item && item.track) return <Cover coverId={item.track.coverId} seed={item.track.albumId ?? item.track.id} size={size} rounded={round} />;
  if (item.thumbnail) return <RemoteThumb url={item.thumbnail} size={size} round={round} />;
  return <View style={{ width: size, height: size, borderRadius: round, backgroundColor: colors.surface3 }} />;
}

/**
 * En sang fra YouTube Music-katalogen. Har du den, spilles din versjon; ellers vises nedlastingsknappen.
 */
type DiscSongRowProps = {
  item: DiscItem | RemoteItem; onPlay?: () => void; /** Spill (også sanger du ikke har) i en større kø, f.eks. en YouTube-spilleliste. */ onPlayAny?: () => void; subtitle?: string;
  /** Hold inne for å velge sanger (f.eks. bare noen av sangene i et album du vil laste ned). */
  onLongPress?: () => void;
  /** I valgmodus: trykk velger/fjerner sangen i stedet for å spille den. */
  picked?: boolean; onPick?: () => void;
};
export function DiscSongRow(p: DiscSongRowProps) {
  if (p.onPick) return <DiscSongRowInner {...p} />;
  return <Dismissable track={p.item}><DiscSongRowInner {...p} /></Dismissable>;
}

function DiscSongRowInner({ item, onPlay, onPlayAny, subtitle, onLongPress, picked, onPick }: DiscSongRowProps) {
  const s = useStil();
  const colors = useFarger();
  const have = 'have' in item && item.have && item.track;
  const currentId = useCurrentId();
  const ytId = item.url.match(/[?&]v=([\w-]{11})/)?.[1];
  const current = have ? currentId === (item as DiscItem).track!.id : Boolean(ytId) && currentId === `youtube:${ytId}`;
  return (
    <TapPressable
      onPress={onPick ?? onPlayAny ?? (have ? (onPlay ?? (() => player.playList([(item as DiscItem).track!]))) : () => playFromYouTube(item))}
      // Fingeren på en YouTube-sang: begynn å slå opp lyden med en gang, så den starter idet du slipper.
      onPressIn={(!have || api.lokal) && ytId && !onPick ? () => { api.ytWarm([ytId]); void ytDirekte.finn(`youtube:${ytId}`); } : undefined}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [s.row, pressed && { backgroundColor: `rgba(${colors.blekk},0.05)` }]}
      accessibilityRole="button"
      accessibilityLabel={have ? `Spill ${item.title}` : `Spill ${item.title} fra YouTube Music`}
    >
      {onPick ? (
        <View style={[s.check, picked && s.checkOn]}>
          {picked ? <Icon name="check" size={14} color={colors.bgDeep} strokeWidth={3.2} /> : null}
        </View>
      ) : null}
      <View style={{ opacity: have ? 1 : 0.85 }}>
        <Thumb item={item} size={48} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" numberOfLines={1} color={current ? colors.accent : colors.text}>{item.title}</T>
        <T size={13} color={colors.textFaint} numberOfLines={1}>
          {subtitle ?? item.artist}
          {item.durationMs ? ` · ${formatDuration(item.durationMs)}` : ''}
          {have ? '' : ' · YouTube Music'}
        </T>
      </View>
      {have || onPick ? null : <DownloadButton item={item} />}
    </TapPressable>
  );
}

/** Et album fra katalogen: ditt album åpnes, et du mangler får nedlastingsknapp oppå omslaget. */
export function DiscAlbumCard({ item, size = 140 }: { item: DiscItem | RemoteItem; size?: number }) {
  const s = useStil();
  const colors = useFarger();
  const have = 'have' in item && item.have;
  const localId = have ? (item as DiscItem).localId : undefined;
  const track = have ? (item as DiscItem).track : undefined;
  const queued = useDownloads().stateOf(item) === 'queued';
  // Trykk åpner albumet (ditt eget, ellers YouTube Music-siden der du kan spille og laste ned);
  // nedlasting er bare på knappen.
  const list = item.url.match(/[?&]list=([\w-]+)/)?.[1];
  const open = () => {
    if (localId) go(`/album/${encodeURIComponent(localId)}`);
    else if (track) player.playList([track]);
    else if (list) go(`/ytplaylist/${encodeURIComponent(list)}`);
    else void playFromYouTube(item);
  };
  return (
    <TapPressable onPress={open} accessibilityRole="button" accessibilityLabel={item.title} style={{ width: size }}>
      <View>
        <View>
          <Thumb item={item} size={size} round={12} />
        </View>
        {have ? null : <View style={s.badge}><DownloadButton item={item} size={34} /></View>}
      </View>
      <T size={13} weight="semibold" numberOfLines={1} style={{ marginTop: 8 }}>{item.title}</T>
      <T size={12} color={colors.textFaint} numberOfLines={1}>{[item.year, !have && queued ? 'Lastes ned' : null].filter(Boolean).join(' · ') || ' '}</T>
    </TapPressable>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 64 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: `rgba(${colors.blekk},0.55)`, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  badge: { position: 'absolute', right: 6, bottom: 6 },
  have: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.ok, alignItems: 'center', justifyContent: 'center' },
}));

/** Bilde fra YouTube Music: via serveren (riktig størrelse, husket), og direkte hvis det feiler. */
function RemoteThumb({ url, size, round }: { url: string; size: number; round: number }) {
  const colors = useFarger();
  const [direct, setDirect] = useState(false);
  return (
    <Image
      source={direct ? { uri: url } : { uri: api.imageUrl(url, size * 2), cacheKey: api.imageKey(api.imageUrl(url, size * 2)) }}
      style={{ width: size, height: size, borderRadius: round, backgroundColor: colors.surface3 }}
      cachePolicy="memory-disk"
      onError={() => setDirect(true)}
    />
  );
}
