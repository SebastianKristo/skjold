import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../../../src/api';
import { confirm } from '../../../../src/components/Dialog';
import { Button, Card, Empty, ErrorView, Field, Header, IconButton, Kicker, Loading, Page, Row, T } from '../../../../src/components/ui';
import { count } from '../../../../src/format';
import { useQuery } from '../../../../src/hooks';
import { toast } from '../../../../src/store';
import { colors } from '../../../../src/theme';

/** Eksterne biblioteker: mapper på serveren som skannes (skrivebeskyttet). */
export default function Libraries() {
  const q = useQuery(() => api.libraries(), []);
  const [path, setPath] = useState('');
  const [exclude, setExclude] = useState('**/@eaDir/**, **/.thumbnails/**');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    try {
      await api.addLibrary({ path: path.trim(), exclude: exclude.split(',').map((x) => x.trim()).filter(Boolean) });
      setPath('');
      toast('Biblioteket er lagt til. Skanningen starter.');
      q.reload();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const scan = async (id: string) => { try { await api.scanLibrary(id); toast('Skanner …'); } catch (e) { toast((e as Error).message); } };
  const remove = async (id: string, p: string) => {
    if (!(await confirm(`Fjerne ${p}?`, 'Bildene fra mappen fjernes fra Skjold Bilder. Filene på disken røres ikke.', { ok: 'Fjern', danger: true }))) return;
    try { await api.deleteLibrary(id); q.reload(); } catch (e) { toast((e as Error).message); }
  };

  return (
    <View style={{ flex: 1 }}>
      <Header back title="Biblioteker" />
      <Page maxWidth={760}>
        {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !q.data?.length ? (
          <Empty icon="library" title="Ingen biblioteker" text="Legg til en mappe som er montert i serveren (f.eks. /bilder/familie). Den leses, men endres aldri." />
        ) : (
          <Card>
            {q.data.map((l, i) => (
              <Row
                key={l.id}
                icon="library"
                title={l.path}
                subtitle={[l.assetCount != null ? `${count(l.assetCount)} filer` : null, l.exclude?.length ? `utenom ${l.exclude.join(', ')}` : null, l.scanCron ? `skanner ${l.scanCron}` : null].filter(Boolean).join('  ·  ')}
                last={i === q.data!.length - 1}
                right={
                  <View style={{ flexDirection: 'row' }}>
                    <IconButton icon="refresh" label="Skann nå" onPress={() => scan(l.id)} />
                    <IconButton icon="trash" label="Fjern" color={colors.danger} onPress={() => remove(l.id, l.path)} />
                  </View>
                }
              />
            ))}
          </Card>
        )}
        <Kicker style={{ marginTop: 24, marginBottom: 10, marginLeft: 4 }}>Legg til</Kicker>
        <Card style={{ padding: 16, gap: 14 }}>
          <Field label="Mappe på serveren" icon="library" value={path} onChangeText={setPath} placeholder="/bilder/familie" autoCapitalize="none" autoCorrect={false} />
          <Field label="Hopp over (kommaseparert)" value={exclude} onChangeText={setExclude} autoCapitalize="none" autoCorrect={false} />
          <T size={12} color={colors.dim}>Mappen må være montert i server-containeren. Endringer plukkes opp ved neste skanning.</T>
          <Button title="Legg til bibliotek" icon="plus" disabled={!path.trim().startsWith('/')} loading={busy} onPress={add} style={{ alignSelf: 'flex-start' }} />
        </Card>
      </Page>
    </View>
  );
}
