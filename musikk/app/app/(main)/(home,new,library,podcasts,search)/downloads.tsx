import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { TrackListScreen } from '../../../src/components/TrackListScreen';
import { OfflineStorage, ProgressRing } from '../../../src/components/OfflineButton';
import { Chip, Cover, T } from '../../../src/components/ui';
import { go } from '../../../src/nav';
import { colors } from '../../../src/theme';
import { formatBytes, useOffline } from '../../../src/offline';

/** Alt som ligger på telefonen: album og spillelister øverst, så alle nedlastede sanger. Virker uten nett. */
export default function Downloads() {
  const off = useOffline();
  const [bareSmart, filtrer] = useState(false);
  const smart = off.smartSpor();
  const tracks = bareSmart && smart.length ? smart : off.tracks();
  const cols = off.collections();
  const u = off.usage();
  const extra = (
    <View style={{ gap: 12, paddingBottom: 8 }}>
      <OfflineStorage />
      {smart.length > 0 && <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: 16 }}>
        <Chip label="Alle" active={!bareSmart} onPress={() => filtrer(false)} />
        <Chip label={'Smart utvalg · ' + smart.length} active={bareSmart} onPress={() => filtrer(true)} />
      </View>}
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
                <T size={12} color={colors.textDim} numberOfLines={1}>{formatBytes(off.collectionBytes(c.kind, c.id))} · {c.kind === 'album' ? 'Album' : 'Spilleliste'}</T>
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
      seed="nedlastet"
      kicker="På telefonen"
      title="Nedlastet"
      subtitle="Spilles uten nett"
      mosaic
      tracks={tracks}
      extra={extra}
    />
  );
}
