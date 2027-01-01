import { useFarger } from '../../../src/tema';
import { toast } from '../../../src/toast';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { api } from '../../../src/api';
import { player } from '../../../src/player';
import { Screen } from '../../../src/components/Screen';
import { TrackRow } from '../../../src/components/media';
import { ErrorView, T } from '../../../src/components/ui';
import type { Track } from '../../../src/types';

// Historikk (som «Nylig spilt» i Apple Music og YT Music): alt du har spilt, nyeste først, delt opp i dager.

type Item = { playedAt: string; track: Track };

/** Sanger fra YouTube Music trenger strømadressen for å spilles igjen. */
const playable = (t: Track): Track => (t.id.startsWith('youtube:') && !t.url && !api.lokal ? { ...t, url: api.absolute(`/api/yt/stream/${t.id.slice(8)}`) } : t);

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86400_000);
  if (diff === 0) return 'I dag';
  if (diff === 1) return 'I går';
  if (diff < 7) return d.toLocaleDateString('nb-NO', { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase());
  return d.toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

export default function History() {
  const colors = useFarger();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const load = async (more = false) => {
    setLoading(true);
    setError('');
    try {
      const before = more ? items.at(-1)?.playedAt : undefined;
      const r = await api.history(before);
      setItems((x) => (more ? [...x, ...r.items] : r.items));
      setDone(r.items.length < 100);
    } catch (e) {
      setError((e as Error).message);
      if (more) toast((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, []);

  const tracks = items.map((x) => playable(x.track));
  let lastDay = '';
  return (
    <Screen title="Historikk" back onRefresh={() => load()} refreshing={false}>
      {error && !items.length ? <ErrorView message={error} onRetry={() => load()} /> : null}
      {!loading && !items.length && !error ? <T color={colors.textDim} style={{ padding: 20 }}>Ingenting spilt ennå. Det du hører på, dukker opp her.</T> : null}
      {items.map((x, i) => {
        const day = dayLabel(x.playedAt);
        const head = day !== lastDay;
        lastDay = day;
        return (
          <View key={`${x.playedAt}-${i}`}>
            {head ? <T weight="extrabold" size={20} style={{ paddingHorizontal: 16, paddingTop: i ? 22 : 8, paddingBottom: 6 }}>{day}</T> : null}
            <TrackRow track={tracks[i]} onPress={() => player.playList(tracks, i)} />
          </View>
        );
      })}
      {loading ? <ActivityIndicator style={{ padding: 20 }} color={colors.textDim} /> : null}
      {!loading && items.length && !done ? (
        <Pressable onPress={() => load(true)} style={{ alignSelf: 'center', margin: 16, paddingHorizontal: 20, height: 40, borderRadius: 20, justifyContent: 'center', backgroundColor: colors.surface2 }} accessibilityRole="button">
          <T weight="bold">Vis eldre</T>
        </Pressable>
      ) : null}
    </Screen>
  );
}
