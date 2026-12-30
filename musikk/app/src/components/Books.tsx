import { lagStil, useFarger } from '../tema';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../api';
import { bookCover, formatHours, openReader, playBook, progressText } from '../books';
import { go } from '../nav';
import { offline } from '../offline';
import { player, usePlayerValue } from '../player';
import { placeholderColor } from '../theme';
import type { AudioBook, BookProgress, EBook } from '../types';
import { Icon } from './Icon';
import { T } from './ui';

export const bookPath = (b: { id: string; kind: 'lydbok' | 'ebok' }) => (b.kind === 'lydbok' ? `/book/${encodeURIComponent(b.id)}` : `/ebook/${encodeURIComponent(b.id)}`);

/**
 * Omslaget til en bok. Lydbøker er kvadratiske, e-bøker står (2:3). Uten omslag tegnes et eget «bokomslag» med
 * tittel og forfatter på en farge fra tittelen, med en rygg langs venstre kant.
 */
export function BookCover({ b, width, rounded = 8 }: { b: { id: string; title: string; author?: string; hasCover: boolean; kind: 'lydbok' | 'ebok' }; width: number; rounded?: number }) {
  const s = useStil();
  const colors = useFarger();
  const [failed, setFailed] = useState(false);
  const height = b.kind === 'ebok' ? Math.round(width * 1.5) : width;
  const id = bookCover(b);
  const uri = id && !failed ? offline.localCover(id) ?? api.coverUrl(id, 600) : undefined;
  return (
    <View style={[s.cover, { width, height, borderRadius: rounded, backgroundColor: placeholderColor(b.title) }]}>
      {uri ? (
        <Image source={{ uri, cacheKey: api.imageKey(uri) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={uri} cachePolicy="memory-disk" onError={() => setFailed(true)} />
      ) : (
        <>
          <LinearGradient colors={[`rgba(${colors.blekk},0.10)`, 'rgba(0,0,0,0.35)']} style={StyleSheet.absoluteFill} />
          <View style={[s.spine, { width: Math.max(4, width * 0.05) }]} />
          <View style={{ flex: 1, padding: Math.max(8, width * 0.09), paddingLeft: Math.max(12, width * 0.14), justifyContent: 'space-between' }}>
            <T weight="extrabold" size={Math.max(11, Math.min(22, width / 7))} numberOfLines={4} style={{ letterSpacing: -0.3, lineHeight: Math.max(14, Math.min(26, width / 5.6)) }}>{b.title}</T>
            {b.author ? <T size={Math.max(9, Math.min(13, width / 12))} weight="semibold" color={`rgba(${colors.blekk},0.75)`} numberOfLines={2}>{b.author}</T> : null}
          </View>
        </>
      )}
      {b.kind === 'lydbok' ? (
        <View style={s.kindBadge}><Icon name="headphones" size={12} color="#fff" /></View>
      ) : null}
    </View>
  );
}

/** Tynn fremdriftslinje under omslaget. */
export function ProgressLine({ p, width }: { p?: BookProgress | null; width: number }) {
  const s = useStil();
  const colors = useFarger();
  if (!p || p.percent <= 0) return null;
  return (
    <View style={[s.line, { width }]}>
      <View style={[s.lineFill, { width: `${Math.max(3, p.completed ? 100 : p.percent * 100)}%`, backgroundColor: p.completed ? colors.teal : colors.accent }]} />
    </View>
  );
}

/** En bok i rutenettet: omslag, tittel og forfatter (eller hvor langt du har kommet). */
export function BookTile({ b, width, progress }: { b: AudioBook | EBook; width: number; progress?: BookProgress | null }) {
  const colors = useFarger();
  const sub = progress ? progressText(b as { durationSec?: number }, progress) : b.author ?? '';
  return (
    <Pressable onPress={() => go(bookPath(b))} style={({ pressed }) => [{ width }, pressed && { opacity: 0.75 }]} accessibilityRole="button" accessibilityLabel={`${b.title}${b.author ? ` av ${b.author}` : ''}`}>
      <BookCover b={b} width={width} />
      <ProgressLine p={progress} width={width} />
      <T weight="bold" size={13} numberOfLines={2} style={{ marginTop: 8, lineHeight: 17 }}>{b.title}</T>
      <T size={12} color={colors.textDim} numberOfLines={1}>{sub || (b.series ? `${b.series}${b.seriesIndex ? ` #${b.seriesIndex}` : ''}` : '')}</T>
    </Pressable>
  );
}

/** «Fortsett å lytte / lese»: omslag, tittel, kapittel eller prosent, og spill/les-knapp. */
export function ContinueBook({ b, p, width }: { b: AudioBook | EBook; p: BookProgress; width: number }) {
  const s = useStil();
  const colors = useFarger();
  const playingId = usePlayerValue((st) => st.queue[st.index]?.book?.id);
  const playing = usePlayerValue((st) => st.playing);
  const thisPlaying = b.kind === 'lydbok' && playingId === b.id;
  const act = () => {
    if (b.kind === 'ebok') return void openReader({ ...b, progress: p });
    if (thisPlaying) return player.toggle();
    void playBook(b.id);
  };
  const audio = b.kind === 'lydbok' ? (b as AudioBook) : null;
  const status = audio ? (audio.durationSec && p.positionSec != null ? `${formatHours(audio.durationSec - p.positionSec)} igjen` : '') : `${Math.round(p.percent * 100)} %`;
  return (
    <Pressable onPress={() => go(bookPath(b))} style={({ pressed }) => [s.cont, { width }, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={`${b.title}, ${status}`}>
      <BookCover b={b} width={b.kind === 'ebok' ? 72 : 96} rounded={8} />
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <T size={12} weight="semibold" color={colors.textDim} numberOfLines={1}>{b.kind === 'lydbok' ? 'Lydbok' : b.format.toUpperCase()}{b.author ? ` · ${b.author}` : ''}</T>
        <T weight="bold" size={16} numberOfLines={2} style={{ lineHeight: 20 }} color={thisPlaying ? colors.accent : colors.text}>{b.title}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
          <Pressable onPress={act} style={s.pill} accessibilityRole="button" accessibilityLabel={b.kind === 'ebok' ? 'Les videre' : thisPlaying && playing ? 'Pause' : 'Fortsett å lytte'}>
            <Icon name={b.kind === 'ebok' ? 'book' : thisPlaying && playing ? 'pause' : 'play'} size={14} color={colors.accent} />
            <View style={s.pillTrack}><View style={[s.pillFill, { width: `${Math.max(4, p.percent * 100)}%` }]} /></View>
            <T weight="bold" size={13} color={colors.accent}>{status || 'Fortsett'}</T>
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  cover: { overflow: 'hidden' },
  spine: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.28)' },
  kindBadge: { position: 'absolute', right: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.bg + 'B8', alignItems: 'center', justifyContent: 'center' },
  line: { height: 3, borderRadius: 2, backgroundColor: colors.surface3, overflow: 'hidden', marginTop: 6 },
  lineFill: { height: '100%' },
  cont: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: 'rgba(255,107,90,0.16)' },
  pillTrack: { width: 28, height: 4, borderRadius: 2, backgroundColor: `rgba(${colors.blekk},0.22)`, overflow: 'hidden' },
  pillFill: { height: '100%', backgroundColor: colors.accent },
}));
