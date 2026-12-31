import { confirm } from '../../../src/components/Dialog';
import { toast } from '../../../src/store';
import { View } from 'react-native';
import { router } from 'expo-router';
import { seen } from '../../../src/actions';
import { useFoldLayout, useSidebarLayout } from '../../../src/components/layout';
import { Header, Page, Card, Row, Empty, Button, T, Kicker, IconButton } from '../../../src/components/ui';
import { offlineBytes } from '../../../src/core/offline';
import { formatBytes, formatDate } from '../../../src/core/format';
import { baseName, isInside, parentPath } from '../../../src/core/paths';
import { removeOffline, syncOffline, useOffline } from '../../../src/offline';
import { colors } from '../../../src/theme';

/** Det som er tilgjengelig offline, og synken som holder det oppdatert. */
export default function Offline() {
  const st = useOffline();
  const fold = useFoldLayout();
  const wide = useSidebarLayout(); // sidepanelet eller sidestolpen vises (bred iPad, nettbrett og web)
  const files = Object.values(st.files);
  const missing = files.filter((f) => !f.local).length;
  return (
    <View style={{ flex: 1 }}>
      <Header title="Offline" back={!wide || fold} right={<IconButton icon="refresh" label="Synk nå" onPress={() => void syncOffline()} disabled={st.syncing || !st.pins.length} />} />
      <Page>
        <Card style={{ padding: 16, gap: 6 }}>
          <Kicker>På denne enheten</Kicker>
          <T size={22} weight="semibold">{formatBytes(offlineBytes(st))}</T>
          <T size={13} color={colors.dim}>
            {files.length} {files.length === 1 ? 'fil' : 'filer'}{missing ? `, ${missing} venter på nedlasting` : ''}. {st.syncing ? 'Synker nå …' : st.cursor !== null ? 'Holdes oppdatert når appen er åpen.' : ''}
          </T>
          {st.error ? <T size={13} color={colors.danger}>{st.error}</T> : null}
        </Card>
        {st.pins.length ? (
          <Card style={{ marginTop: 16 }}>
            {st.pins.map((p, i) => {
              const inside = files.filter((f) => isInside(f.path, p));
              const single = inside.length === 1 && inside[0].path === p ? inside[0] : null;
              return (
                <Row
                  key={p}
                  icon={single ? 'file' : 'folder'}
                  title={baseName(p) || 'Min Drive'}
                  subtitle={`${parentPath(p) === '/' ? 'Min Drive' : parentPath(p).slice(1)} · ${single ? formatDate(single.mtime) : `${inside.length} filer`} · ${formatBytes(inside.reduce((n, f) => n + f.size, 0))}`}
                  onPress={() => {
                    if (single) { seen.set(single.id, { ...single, type: 'file', starred: false, shared: false, has_thumb: false }); router.push({ pathname: '/fil', params: { id: single.id } }); }
                    else router.push({ pathname: '/filer', params: { path: p } });
                  }}
                  right={<IconButton icon="close" label={`Fjern ${baseName(p)} fra offline`} size={18} color={colors.dim} onPress={async () => {
                    if (!await confirm('Fjern lokal kopi?', '«' + (baseName(p) || 'Min Drive') + '» blir fortsatt liggende på serveren.', { ok: 'Fjern fra offline', danger: true })) return;
                    try { await removeOffline(p); } catch { toast('Kunne ikke fjerne den lokale kopien.'); }
                  }} />}
                  last={i === st.pins.length - 1}
                />
              );
            })}
          </Card>
        ) : (
          <Empty icon="offline" title="Ingenting offline ennå" text="Trykk ⋯ på en fil eller mappe og velg «Tilgjengelig offline». Da kan du åpne den uten nett, og den oppdateres når noe endres.">
            <Button title="Gå til Min Drive" variant="secondary" onPress={() => router.navigate('/filer')} />
          </Empty>
        )}
      </Page>
    </View>
  );
}
