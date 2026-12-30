import { lagStil, useFarger } from '../../../../src/tema';
import { prov } from '../../../../src/prov';
import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../../src/api';
import { bookCover, bookTracks, chapterAt, clock, formatHours, playBook } from '../../../../src/books';
import { Backdrop } from '../../../../src/components/Backdrop';
import { BookCover } from '../../../../src/components/Books';
import { Icon } from '../../../../src/components/Icon';
import { showMenu } from '../../../../src/components/Menu';
import { Screen } from '../../../../src/components/Screen';
import { ErrorView, Loading, T } from '../../../../src/components/ui';
import { useQuery } from '../../../../src/hooks';
import { OFFLINE_SUPPORTED, offline, useOffline } from '../../../../src/offline';
import { player, usePlayerValue } from '../../../../src/player';
import { toast } from '../../../../src/toast';

/** Én lydbok: omslag, forfatter og oppleser, Spill/Fortsett, nedlasting og kapitlene. */
export default function AudioBookScreen() {
  const s = useStil();
  const colors = useFarger();
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookId = decodeURIComponent(id);
  const q = useQuery(() => api.audiobook(bookId), [bookId]);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [more, setMore] = useState(false);
  useOffline();
  const b = q.data;
  const playingThis = usePlayerValue((st) => st.queue[st.index]?.book?.id === bookId);
  const playing = usePlayerValue((st) => st.playing);
  const pos = usePlayerValue((st) => { const t = st.queue[st.index]; return t?.book?.id === bookId ? t.book.startSec + Math.floor(st.positionSec) : null; });
  const size = Math.min(width * 0.56, 240);

  const p = b?.progress;
  const at = pos ?? (p && !p.completed ? p.positionSec ?? 0 : 0);
  const current = b ? chapterAt(b.chapters, at) : null;
  const tracks = b ? bookTracks(b) : [];
  const dl = tracks.map((t) => offline.trackStatus(t.id));
  const downloaded = tracks.length > 0 && dl.every((x) => x === 'done');
  const downloading = dl.some((x) => x === 'downloading');

  const main = () => {
    if (!b) return;
    if (playingThis) return player.toggle();
    void playBook(b.id).catch((err) => toast((err as Error).message));
  };
  const menu = () => {
    if (!b) return;
    showMenu({
      title: b.title,
      subtitle: b.author,
      coverId: bookCover(b),
      actions: [
        { text: 'Spill fra starten', icon: 'play', onPress: () => void prov(playBook(b.id, 0)) },
        p?.completed
          ? { text: 'Marker som ikke hørt', icon: 'refresh', onPress: () => void prov(api.clearBookProgress(b.id).then(q.reload)) }
          : { text: 'Marker som ferdig', icon: 'check', onPress: () => void prov(api.bookProgress(b.id, { positionSec: b.durationSec, durationSec: b.durationSec, completed: true }).then(q.reload)) },
        ...(OFFLINE_SUPPORTED && downloaded ? [{ text: 'Fjern nedlasting', icon: 'trash' as const, destructive: true, onPress: () => tracks.forEach((t) => offline.removeTrack(t.id)) }] : []),
      ],
    });
  };

  const facts = b ? [
    formatHours(b.durationSec),
    b.chapters.length > 1 ? `${b.chapters.length} kapitler` : null,
    b.year ? String(b.year) : null,
    b.language ? b.language.toUpperCase() : null,
    b.source === 'audiobookshelf' ? 'Audiobookshelf' : null,
  ].filter(Boolean).join(' · ') : '';

  return (
    <Screen back bleed onRefresh={q.reload} refreshing={false}>
      <Backdrop coverId={b ? bookCover(b) : undefined} seed={bookId} height={insets.top + size + 280} />
      <View style={{ paddingTop: insets.top + 64, paddingHorizontal: 16, gap: 14 }}>
        {q.loading && !b ? <Loading /> : null}
        {q.error && !b ? <ErrorView message={q.error} onRetry={q.reload} /> : null}
        {b ? (
          <>
            <View style={{ alignItems: 'center' }}>
              <BookCover b={b} width={size} rounded={14} />
            </View>
            <View style={{ gap: 4 }}>
              {b.series ? <T size={12} weight="semibold" color={colors.gold} style={{ letterSpacing: 0.5 }}>{b.series.toUpperCase()}{b.seriesIndex ? ` · BOK ${b.seriesIndex}` : ''}</T> : null}
              <T weight="extrabold" size={28} style={{ letterSpacing: -0.6 }}>{b.title}</T>
              {b.author ? <T weight="semibold" color={`rgba(${colors.blekk},0.8)`}>{b.author}</T> : null}
              {b.narrator ? <T size={13} color={`rgba(${colors.blekk},0.65)`}>Lest av {b.narrator}</T> : null}
              <T size={12} color={`rgba(${colors.blekk},0.55)`}>{facts}</T>
            </View>

            {p && !p.completed && p.positionSec ? (
              <View style={{ gap: 6 }}>
                <View style={s.track}><View style={[s.fill, { width: `${Math.max(2, p.percent * 100)}%` }]} /></View>
                <T size={12} color={colors.textDim}>{formatHours(b.durationSec - (pos ?? p.positionSec))} igjen{current ? ` · ${current.chapter.title}` : ''}</T>
              </View>
            ) : p?.completed ? <T size={13} color={colors.teal} weight="semibold">Ferdig hørt</T> : null}

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Pressable onPress={main} style={s.playWide} accessibilityRole="button" accessibilityLabel={playingThis && playing ? 'Pause' : p && !p.completed && p.positionSec ? 'Fortsett å lytte' : 'Spill av'}>
                <Icon name={playingThis && playing ? 'pause' : 'play'} size={20} color={colors.bgDeep} />
                <T weight="bold" color={colors.bgDeep}>{playingThis && playing ? 'Pause' : p && !p.completed && p.positionSec ? 'Fortsett' : 'Spill av'}</T>
              </Pressable>
              {OFFLINE_SUPPORTED ? (
                <Pressable
                  onPress={() => { if (!downloaded && !downloading) { offline.saveTracks(tracks); toast('Laster ned lydboka …'); } }}
                  style={[s.round, downloaded && { borderColor: colors.teal }]}
                  accessibilityRole="button"
                  accessibilityLabel={downloaded ? 'Lastet ned' : downloading ? 'Laster ned' : 'Last ned for å lytte uten nett'}
                >
                  <Icon name={downloaded ? 'check' : 'download'} size={20} color={downloaded ? colors.teal : downloading ? colors.gold : colors.text} />
                </Pressable>
              ) : null}
              <Pressable onPress={menu} style={s.round} accessibilityRole="button" accessibilityLabel="Flere valg">
                <Icon name="more" size={20} />
              </Pressable>
            </View>

            {b.description ? (
              <Pressable onPress={() => setMore((v) => !v)} accessibilityRole="button">
                <T size={14} color={colors.textDim} numberOfLines={more ? undefined : 4} style={{ lineHeight: 20 }}>{b.description}</T>
                {!more ? <T size={13} weight="bold" style={{ marginTop: 4 }}>Mer</T> : null}
              </Pressable>
            ) : null}

            <T weight="extrabold" size={20} style={{ marginTop: 8 }}>Kapitler</T>
          </>
        ) : null}
      </View>
      {b ? (
        <View style={{ marginTop: 4 }}>
          {b.chapters.map((c, i) => {
            const on = current?.index === i && (playingThis || Boolean(p && !p.completed && p.positionSec));
            return (
              <Pressable
                key={`${i}-${c.startSec}`}
                onPress={() => (playingThis ? player.seekBook(c.startSec) : void playBook(b.id, c.startSec))}
                style={({ pressed }) => [s.chapter, pressed && { backgroundColor: `rgba(${colors.blekk},0.05)` }]}
                accessibilityRole="button"
                accessibilityLabel={`Kapittel ${i + 1}: ${c.title}`}
              >
                <T size={13} color={on ? colors.accent : colors.textFaint} style={{ width: 28, fontVariant: ['tabular-nums'] }}>{i + 1}</T>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T weight={on ? 'bold' : 'semibold'} numberOfLines={1} color={on ? colors.accent : colors.text}>{c.title || `Kapittel ${i + 1}`}</T>
                  <T size={12} color={colors.textDim}>{clock(c.startSec)}</T>
                </View>
                <T size={12} color={colors.textFaint} style={{ fontVariant: ['tabular-nums'] }}>{clock(Math.max(0, c.endSec - c.startSec))}</T>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  playWide: { flex: 1, height: 50, borderRadius: 25, backgroundColor: colors.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  round: { width: 50, height: 50, borderRadius: 25, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.3)`, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: `rgba(${colors.blekk},0.18)`, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent },
  chapter: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
}));
