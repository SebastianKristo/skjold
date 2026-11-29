import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../src/api';
import { useBackupStatus } from '../../src/backup/engine';
import { Wordmark } from '../../src/components/Brand';
import { Icon } from '../../src/components/Icon';
import { useSidebarLayout } from '../../src/components/layout';
import { Memories, MEMORIES_H } from '../../src/components/Memories';
import { PhotoGrid } from '../../src/components/PhotoGrid';
import { defaultActions, SelectionBar } from '../../src/components/SelectionBar';
import { Empty, ErrorView, IconButton, Loading, T } from '../../src/components/ui';
import { zoomGrid } from '../../src/grid';
import { useApiVersion, useIsWide } from '../../src/hooks';
import { select } from '../../src/store';
import { colors } from '../../src/theme';
import { useTimeline } from '../../src/timeline';

const HEAD_H = 60;

/** Bilder-fanen: tidslinjen med «Minner» øverst. */
export default function Photos() {
  const t = useTimeline();
  const insets = useSafeAreaInsets();
  const sidebar = useSidebarLayout();
  const wide = useIsWide();
  useApiVersion();
  const topPad = sidebar ? 6 : insets.top;
  const topH = topPad + HEAD_H + MEMORIES_H;

  const top = (
    <View>
      <View style={[s.head, { paddingTop: topPad, height: topPad + HEAD_H }]}>
        {wide ? <T weight="semibold" size={24} style={{ flex: 1, letterSpacing: -0.4 }}>Bilder</T> : <View style={{ flex: 1 }}><Wordmark size={17} /></View>}
        {Platform.OS !== 'web' ? <BackupBadge /> : null}
        {wide ? (
          <>
            <IconButton icon="zoomOut" label="Mindre bilder" onPress={() => zoomGrid('out')} />
            <IconButton icon="zoomIn" label="Større bilder" onPress={() => zoomGrid('in')} />
          </>
        ) : null}
        <IconButton icon="select" label="Velg bilder" onPress={() => select.start()} />
        {!wide ? (
          <Pressable onPress={() => router.navigate('/innstillinger' as never)} style={s.avatar} accessibilityRole="button" accessibilityLabel="Innstillinger og konto">
            <T size={13} weight="semibold" color={colors.bgDeep}>{(api.user?.name || api.user?.email || '?').slice(0, 1).toUpperCase()}</T>
          </Pressable>
        ) : null}
      </View>
      <Memories />
    </View>
  );

  if (t.loading) return <View style={{ flex: 1 }}>{top}<Loading /></View>;
  if (t.error && !t.buckets.length) return <View style={{ flex: 1 }}>{top}<ErrorView message={t.error} /></View>;

  return (
    <View style={{ flex: 1 }}>
      <PhotoGrid
        buckets={t.buckets}
        loadBucket={t.loadBucket}
        top={top}
        topHeight={topH}
        emptyView={
          <Empty icon="photos" title="Ingen bilder ennå" text="Slå på backup fra telefonen, legg til et bibliotek på serveren, eller hent bildene fra Immich under Administrasjon." />
        }
      />
      <SelectionBar actions={defaultActions(t.lookup)} />
    </View>
  );
}

/** Liten sky øverst som viser at backupen går. */
function BackupBadge() {
  const b = useBackupStatus();
  if (!b.enabled) return null;
  const running = b.state === 'running' || b.state === 'checking';
  return (
    <Pressable onPress={() => router.navigate('/backup' as never)} style={s.badge} accessibilityRole="button" accessibilityLabel={running ? 'Backup pågår' : 'Backup'}>
      <Icon name="backup" size={20} color={running ? colors.accent : b.remaining === 0 ? colors.ok : colors.dim} />
      {running && b.remaining ? <T size={11} mono color={colors.accent}>{b.remaining}</T> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 2 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 42, paddingHorizontal: 8 },
});
