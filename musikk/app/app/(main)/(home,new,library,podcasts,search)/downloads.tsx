import { useFarger } from '../../../src/tema';
import { useLocalSearchParams } from 'expo-router';
import { lokaleLister } from '../../../src/utenServer';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { TrackListScreen } from '../../../src/components/TrackListScreen';
import { OfflineStorage, ProgressRing } from '../../../src/components/OfflineButton';
import { Chip, Cover, T } from '../../../src/components/ui';
import { go } from '../../../src/nav';
import { formatBytes, useOffline } from '../../../src/offline';

const filtre = [
  ['alle', 'Alle'], ['album', 'Album'], ['single', 'Enkeltsanger'], ['playlist', 'Spillelister'], ['smart', 'Smart utvalg'],
] as const;

/** Alt som ligger på telefonen: album og spillelister øverst, så alle nedlastede sanger. Virker uten nett. */
export default function Downloads() {
  const colors = useFarger();
  const off = useOffline();
  const { liste } = useLocalSearchParams<{ liste?: string }>();
  const [valg, filtrer] = useState<typeof filtre[number][0]>('alle');
  const [visLagring, settLagring] = useState(false);
  if (liste) {
    const valgt = lokaleLister(off.tracks(), off.egneSpillelister()).find(p => p.id === liste);
    return <TrackListScreen loading={false} seed={'nedlastet.' + liste} kicker="Nedlastet"
      title={valgt?.name ?? 'Spilleliste'} tracks={valgt?.tracks ?? []} mosaic
      subtitle={valgt ? 'Spilles uten nett' : 'Ingen nedlastede sanger'} />;
  }
  const smart = off.smartSpor();
  const filter = valg === 'smart' && !smart.length ? 'alle' : valg;
  const tracks = filter === 'smart' ? smart : off.tracks(filter === 'alle' ? undefined : filter);
  const cols = off.collections().filter(c => filter === 'alle' || c.kind === filter);
  const { aktiveSpor, venter } = off.nedlastinger();
  const u = off.usage();
  const extra = (
    <View style={{ gap: 12, paddingBottom: 8 }}>
      {aktiveSpor.length > 0 && (
        <View style={{ marginHorizontal: 16, padding: 14, gap: 12, borderRadius: 20, backgroundColor: colors.surface }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T weight="bold" size={17}>Laster ned nå</T>
            {venter > 0 && <T size={13} color={colors.textDim}>{venter} i kø</T>}
          </View>
          {aktiveSpor.map(({ track, verdi }) => (
            <View key={track.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Cover coverId={track.coverId} seed={track.id} size={44} rounded={8} />
              <View style={{ flex: 1 }}>
                <T numberOfLines={1} weight="bold" size={15}>{track.title}</T>
                <T numberOfLines={1} color={colors.textDim} size={13}>{track.artist}</T>
              </View>
              {verdi > 0 && <T size={13} color={colors.textDim}>{Math.round(verdi * 100)} %</T>}
              <ProgressRing value={verdi} size={26} />
            </View>
          ))}
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
        {filtre.map(([id, label]) => id === 'smart' && !smart.length ? null : (
          <Chip key={id} label={id === 'smart' ? label + ' · ' + smart.length : label} active={filter === id} onPress={() => filtrer(id)} />
        ))}
      </ScrollView>
      <Pressable onPress={() => settLagring(!visLagring)} accessibilityRole="button" accessibilityState={{ expanded: visLagring }}
        style={{ marginHorizontal: 16, minHeight: 44, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <T style={{ flex: 1 }} size={14} weight="semibold">{visLagring ? 'Skjul lagring og innstillinger' : 'Lagring og innstillinger'}</T>
        <T size={13} color={colors.textDim}>{formatBytes(u.bytes)} brukt</T>
      </Pressable>
      {visLagring && <OfflineStorage />}
      {u.failed ? (
        <Pressable onPress={() => off.retryFailed()} style={{ marginHorizontal: 16, alignSelf: 'flex-start', paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: colors.surface3, justifyContent: 'center' }} accessibilityRole="button">
          <T size={13} weight="bold">Prøv igjen</T>
        </Pressable>
      ) : null}
      {cols.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 14 }}>
          {cols.map((c) => {
            const st = off.collectionStatus(c.kind, c.id);
            const done = Boolean(st && st.done === st.total);
            return (
              <Pressable key={c.kind + c.id} onPress={() => go(`/${c.kind}/${encodeURIComponent(c.id)}`)} style={{ width: 128 }} accessibilityRole="button">
                <Cover coverId={c.coverId} seed={c.id} size={128} rounded={8} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                  <ProgressRing value={st?.progress ?? 0} size={14} done={done} />
                  <T weight="bold" size={13} numberOfLines={1} style={{ flex: 1 }}>{c.name}</T>
                </View>
                <T size={12} color={colors.textDim} numberOfLines={1}>{done ? formatBytes(off.collectionBytes(c.kind, c.id)) : `${st?.done} av ${st?.total}`} · {c.kind === 'album' ? 'Album' : 'Spilleliste'}</T>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
  return (
    <TrackListScreen
      loading={false}
      seed={filter === 'alle' ? 'nedlastet' : 'nedlastet.' + filter}
      kicker="På telefonen"
      title="Nedlastet"
      subtitle="Spilles uten nett"
      mosaic
      tracks={tracks}
      extra={extra}
    />
  );
}
