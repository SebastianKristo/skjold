import { lagStil, useFarger } from '../../../../src/tema';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../../src/api';
import { bookCover, openReader } from '../../../../src/books';
import { Backdrop } from '../../../../src/components/Backdrop';
import { BookCover } from '../../../../src/components/Books';
import { Icon } from '../../../../src/components/Icon';
import { Screen } from '../../../../src/components/Screen';
import { ErrorView, Loading, T } from '../../../../src/components/ui';
import { useQuery } from '../../../../src/hooks';
import { formatBytes } from '../../../../src/offline';

const FORMAT: Record<string, string> = { epub: 'EPUB', pdf: 'PDF', cbz: 'Tegneserie (CBZ)' };

/** Én e-bok: omslag, forfatter, serie, Les/Fortsett å lese og nedlasting av fila. */
export default function EBookScreen() {
  const s = useStil();
  const colors = useFarger();
  const { id } = useLocalSearchParams<{ id: string }>();
  const bookId = decodeURIComponent(id);
  const q = useQuery(() => api.ebook(bookId), [bookId]);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [more, setMore] = useState(false);
  const b = q.data;
  const p = b?.progress;
  const w = Math.min(width * 0.46, 200);
  const started = Boolean(p && !p.completed && p.percent > 0);

  const download = () => {
    if (!b) return;
    const url = api.ebookFileUrl(b.id, true);
    if (Platform.OS === 'web') window.open(url, '_blank');
    else void Linking.openURL(url);
  };
  const toggleDone = () => {
    if (!b) return;
    (p?.completed ? api.clearBookProgress(b.id) : api.bookProgress(b.id, { percent: 1, completed: true })).then(q.reload).catch(() => undefined);
  };

  return (
    <Screen back bleed onRefresh={q.reload} refreshing={false}>
      <Backdrop coverId={b ? bookCover(b) : undefined} seed={bookId} height={insets.top + w * 1.5 + 220} />
      <View style={{ paddingTop: insets.top + 64, paddingHorizontal: 16, gap: 14 }}>
        {q.loading && !b ? <Loading /> : null}
        {q.error && !b ? <ErrorView message={q.error} onRetry={q.reload} /> : null}
        {b ? (
          <>
            <View style={{ alignItems: 'center' }}>
              <BookCover b={b} width={w} rounded={10} />
            </View>
            <View style={{ gap: 4 }}>
              {b.series ? <T size={12} weight="semibold" color={colors.gold} style={{ letterSpacing: 0.5 }}>{b.series.toUpperCase()}{b.seriesIndex ? ` · BOK ${b.seriesIndex}` : ''}</T> : null}
              <T weight="extrabold" size={28} style={{ letterSpacing: -0.6 }}>{b.title}</T>
              {b.author ? <T weight="semibold" color={`rgba(${colors.blekk},0.8)`}>{b.author}</T> : null}
              <T size={12} color={`rgba(${colors.blekk},0.55)`}>
                {[FORMAT[b.format], b.pageCount ? `${b.pageCount} sider` : null, b.language?.toUpperCase(), b.sizeBytes ? formatBytes(b.sizeBytes) : null, b.source === 'audiobookshelf' ? 'Audiobookshelf' : null].filter(Boolean).join(' · ')}
              </T>
            </View>

            {started ? (
              <View style={{ gap: 6 }}>
                <View style={s.track}><View style={[s.fill, { width: `${Math.max(2, p!.percent * 100)}%` }]} /></View>
                <T size={12} color={colors.textDim}>{Math.round(p!.percent * 100)} % lest</T>
              </View>
            ) : p?.completed ? <T size={13} color={colors.teal} weight="semibold">Ferdig lest</T> : null}

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Pressable onPress={() => void openReader(b)} style={s.primary} accessibilityRole="button" accessibilityLabel={started ? 'Fortsett å lese' : 'Les'}>
                <Icon name="book" size={20} color={colors.bgDeep} />
                <T weight="bold" color={colors.bgDeep}>{started ? 'Fortsett å lese' : b.format === 'pdf' ? 'Åpne' : 'Les'}</T>
              </Pressable>
              <Pressable onPress={download} style={s.round} accessibilityRole="button" accessibilityLabel="Last ned fila">
                <Icon name="download" size={20} />
              </Pressable>
              <Pressable onPress={toggleDone} style={[s.round, p?.completed && { borderColor: colors.teal }]} accessibilityRole="button" accessibilityLabel={p?.completed ? 'Marker som ikke lest' : 'Marker som lest'}>
                <Icon name="check" size={20} color={p?.completed ? colors.teal : colors.text} />
              </Pressable>
            </View>

            {b.description ? (
              <Pressable onPress={() => setMore((v) => !v)} accessibilityRole="button">
                <T size={14} color={colors.textDim} numberOfLines={more ? undefined : 6} style={{ lineHeight: 20 }}>{b.description}</T>
                {!more ? <T size={13} weight="bold" style={{ marginTop: 4 }}>Mer</T> : null}
              </Pressable>
            ) : null}
            {b.format === 'pdf' ? <T size={12} color={colors.textFaint} style={{ lineHeight: 18 }}>PDF åpnes i nettleseren{Platform.OS === 'android' ? ' eller en PDF-app' : ''}. Plassen i PDF-er huskes ikke.</T> : null}
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  primary: { flex: 1, height: 50, borderRadius: 25, backgroundColor: colors.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  round: { width: 50, height: 50, borderRadius: 25, borderWidth: 1, borderColor: `rgba(${colors.blekk},0.3)`, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: `rgba(${colors.blekk},0.18)`, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent },
}));
