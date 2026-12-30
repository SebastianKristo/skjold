import { lagStil, useFarger } from '../../../../src/tema';
import { toast } from '../../../../src/toast';
import { AndroidTopBarVisible } from '../../../../src/components/Shell';
import { useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { useLibraryPage, useQuery } from '../../../../src/hooks';
import { offline } from '../../../../src/offline';
import { TrackListScreen } from '../../../../src/components/TrackListScreen';
import type { PlaylistWithTracks, Track } from '../../../../src/types';
import { player, useCurrentId } from '../../../../src/player';
import { Glass } from '../../../../src/components/Glass';
import { Icon } from '../../../../src/components/Icon';
import { Cover, T } from '../../../../src/components/ui';
import { go } from '../../../../src/nav';
import { playingFromPlaylist, useResume } from '../../../../src/resume';

export default function PlaylistScreen() {
  const s = useStil();
  const sideMeny = useContext(AndroidTopBarVisible);
  const { id, velg } = useLocalSearchParams<{ id: string; velg?: string }>();
  const q = useLibraryPage(`playlist:${id}`,
    () =>
      api.playlist(id).then(
        (p) => ({ ...p, fromPhone: false }),
        (err) => {
          const c = offline.collection('playlist', id);
          if (!c) throw err;
          return { id, sourceId: c.tracks[0]?.sourceId ?? '', name: c.name, coverId: c.coverId, trackCount: c.tracks.length, tracks: c.tracks, fromPhone: true } as PlaylistWithTracks & { fromPhone: boolean };
        },
      ),
  );
  const p = q.data;
  // Nedlastede spillelister holdes oppdatert: nye sanger lastes ned, fjernede slettes.
  useEffect(() => {
    if (!q.preview && p && !p.fromPhone) offline.syncCollection('playlist', p, p.tracks);
  }, [p, q.preview]);
  return (
    <TrackListScreen
      back={Platform.OS !== 'web' && !sideMeny}
      velgVedStart={velg === '1'}
      sortable
      loading={q.loading}
      error={q.error}
      onRetry={q.reload}
      coverId={p?.coverId}
      seed={id}
      kicker={p?.smart ? 'Smart spilleliste' : 'Spilleliste'}
      title={p?.name}
      owner={p ? p.sourceId[0]?.toUpperCase() + p.sourceId.slice(1) : undefined}
      mosaic
      sourceId={p?.sourceId || undefined}
      tracks={p?.tracks}
      offlineInfo={p ? { kind: 'playlist', info: p } : undefined}
      offlineNote={p?.fromPhone}
      onPlay={() => p && playingFromPlaylist(id, p.tracks)}
      extra={p ? (<>
        <ResumeCard id={id} tracks={p.tracks} />
        {!p.smart && !p.fromPhone ? (
          <Pressable onPress={() => go(`/search?addTo=${encodeURIComponent(id)}`)} style={({ pressed }) => [s.addSong, pressed && { opacity: 0.7 }]} accessibilityRole="button">
            <View style={s.addIcon}><Icon name="plus" size={26} /></View>
            <T weight="bold" size={16}>Legg til sanger</T>
          </Pressable>
        ) : null}
      </>) : null}
      footer={p && !p.smart && !p.fromPhone ? <Suggestions playlistId={id} onAdded={q.reload} /> : null}
    />
  );
}

/** «Fortsett spillelisten»: der du slapp sist (som i YouTube Music). */
function ResumeCard({ id, tracks }: { id: string; tracks: Track[] }) {
  const s = useStil();
  const colors = useFarger();
  const saved = useResume(id);
  const currentId = useCurrentId();
  const i = saved ? tracks.findIndex((t) => t.id === saved.trackId) : -1;
  // Ikke når du er i gang med spillelisten nå, og ikke om du var på første sang helt i starten.
  if (!saved || i < 0 || tracks.some((t) => t.id === currentId) || (i === 0 && saved.positionSec < 20)) return null;
  const resume = async () => {
    playingFromPlaylist(id, tracks);
    await player.playList(tracks, i);
    if (saved.positionSec > 5) setTimeout(() => player.seek(saved.positionSec), 600);
  };
  return (
    <View style={s.resume}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="extrabold" size={17}>Fortsett spillelisten</T>
        <T size={14} color={colors.textDim} numberOfLines={1}>{saved.title} · {saved.artist}</T>
      </View>
      <Pressable onPress={resume} style={({ pressed }) => [s.resumeBtn, pressed && { transform: [{ scale: 0.96 }] }]} accessibilityRole="button">
        <T weight="extrabold" size={15} color={colors.bgDeep}>Fortsett</T>
      </Pressable>
    </View>
  );
}

/** Foreslåtte sanger (som i Apple Music): trykk for å forhåndslytte, ⊕ for å legge til, ↻ for nye forslag. */
function Suggestions({ playlistId, onAdded }: { playlistId: string; onAdded: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const [round, setRound] = useState(0);
  const q = useQuery(() => api.playlistSuggestions(playlistId), [playlistId, round]);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const currentId = useCurrentId();
  const list = (q.data?.tracks ?? []).filter((t) => !added.has(t.id)).slice(0, 6);
  const add = async (t: Track) => {
    if (busy) return;
    setBusy(t.id);
    try {
      await api.changePlaylist(playlistId, t, true);
      setAdded((a) => new Set(a).add(t.id));
      onAdded();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (!q.loading && !list.length) return null;
  return (
    <Glass radius={20} style={s.card}>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <T weight="extrabold" size={20}>Foreslåtte sanger</T>
          <T size={14} color={colors.textDim}>Trykk for å lytte, ⊕ for å legge til</T>
        </View>
        <Pressable onPress={() => { setAdded(new Set()); setRound((r) => r + 1); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Nye forslag">
          <Icon name="refresh" size={24} />
        </Pressable>
      </View>
      {q.loading && !q.data ? <ActivityIndicator color={colors.text} style={{ padding: 16 }} /> : null}
      {list.map((t, i) => (
        <Pressable key={t.id} onPress={() => player.playList([t])} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`Lytt til ${t.title}`}>
          <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={50} rounded={5} />
          <View style={[s.text, i < list.length - 1 && s.divider]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T weight="semibold" size={16} numberOfLines={1} color={currentId === t.id ? colors.accent : colors.text}>{t.title}</T>
              <T size={14} color={colors.textDim} numberOfLines={1}>{t.artist}</T>
            </View>
            <Pressable onPress={() => add(t)} disabled={busy === t.id} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Legg ${t.title} i spillelisten`}>
              {busy === t.id ? <ActivityIndicator color={colors.text} /> : <Icon name="plusCircle" size={28} color={colors.textDim} strokeWidth={1.7} />}
            </Pressable>
          </View>
        </Pressable>
      ))}
    </Glass>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  resume: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 14, padding: 16, borderRadius: 14, backgroundColor: `rgba(${colors.blekk},0.07)` },
  resumeBtn: { height: 42, paddingHorizontal: 22, borderRadius: 21, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  addSong: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingTop: 14 },
  addIcon: { width: 56, height: 56, borderRadius: 6, backgroundColor: `rgba(${colors.blekk},0.1)`, alignItems: 'center', justifyContent: 'center' },
  card: { marginHorizontal: 16, marginTop: 8, marginBottom: 24, paddingHorizontal: 16, paddingVertical: 14 },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  text: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: `rgba(${colors.blekk},0.15)` },
}));
