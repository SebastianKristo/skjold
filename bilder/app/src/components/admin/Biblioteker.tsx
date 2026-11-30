import { useState } from 'react';
import { View } from 'react-native';
import { api } from '../../api';
import { tall } from '../../adminLogikk';
import { useQuery } from '../../hooks';
import { toast } from '../../store';
import { colors } from '../../theme';
import { confirm } from '../Dialog';
import { Button, Card, Empty, ErrorView, Field, IconButton, Loading, Row, T } from '../ui';
import { SeksjonHode, Under } from './deler';

/** Eksterne biblioteker: mapper på serveren som skannes (skrivebeskyttet). */
export function Biblioteker({ bred }: { bred: boolean }) {
  const q = useQuery(() => api.libraries(), []);
  const [path, setPath] = useState('');
  const [exclude, setExclude] = useState('**/@eaDir/**, **/.thumbnails/**');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const add = async () => {
    setBusy(true);
    try {
      await api.addLibrary({ path: path.trim(), exclude: exclude.split(',').map((x) => x.trim()).filter(Boolean) });
      setPath('');
      setOpen(false);
      toast('Biblioteket er lagt til. Skanningen starter.');
      q.reload();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const scan = async (id: string) => { try { await api.scanLibrary(id); toast('Skanner …'); } catch (e) { toast((e as Error).message); } };
  const scanAll = async () => {
    try { await Promise.all((q.data ?? []).map((l) => api.scanLibrary(l.id))); toast('Skanner alle bibliotekene …'); } catch (e) { toast((e as Error).message); }
  };
  const remove = async (id: string, p: string) => {
    if (!(await confirm(`Fjerne ${p}?`, 'Bildene fra mappen fjernes fra Skjold Bilder. Filene på disken røres ikke.', { ok: 'Fjern', danger: true }))) return;
    try { await api.deleteLibrary(id); q.reload(); } catch (e) { toast((e as Error).message); }
  };
  const har = Boolean(q.data?.length);

  const skjema = (
    <Card style={{ padding: 16, gap: 14 }}>
      <View style={{ flexDirection: bred ? 'row' : 'column', gap: 12 }}>
        <View style={{ flex: bred ? 1 : undefined }}><Field label="Mappe på serveren" icon="library" value={path} onChangeText={setPath} placeholder="/bilder/familie" autoCapitalize="none" autoCorrect={false} /></View>
        <View style={{ flex: bred ? 1 : undefined }}><Field label="Hopp over (kommaseparert)" value={exclude} onChangeText={setExclude} autoCapitalize="none" autoCorrect={false} /></View>
      </View>
      <T size={12} color={colors.dim}>Mappen må være montert i server-containeren.</T>
      <Button title="Legg til bibliotek" icon="plus" disabled={!path.trim().startsWith('/')} loading={busy} onPress={add} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );

  return (
    <View>
      <SeksjonHode
        tittel=""
        linje={har ? `${q.data!.length} ${q.data!.length === 1 ? 'mappe' : 'mapper'} på serveren · leses, men endres aldri` : 'Mapper på serveren som leses, men aldri endres'}
        hjelp="Et bibliotek er en mappe som er montert i server-containeren, for eksempel /bilder/familie. Skjold Bilder leser bildene der og lager miniatyrer, men flytter eller sletter aldri noe. Endringer plukkes opp ved neste skanning. Bildene teller ikke mot lagringsgrensen."
        handling={har ? <Button title="Skann alle" icon="refresh" small onPress={() => void scanAll()} /> : undefined}
      />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : !har ? (
        <>
          <Empty icon="library" title="Ingen biblioteker" text="Legg til en mappe som er montert i serveren. Den leses, men endres aldri." />
          {skjema}
        </>
      ) : (
        <>
          <Card>
            {q.data!.map((l, i) => (
              <Row
                key={l.id}
                icon="library"
                title={l.path}
                subtitle={[l.assetCount != null ? `${tall(l.assetCount)} filer` : null, l.exclude?.length ? `utenom ${l.exclude.join(', ')}` : null, l.scanCron ? `skanner ${l.scanCron}` : null].filter(Boolean).join('  ·  ')}
                last={i === q.data!.length - 1}
                right={
                  <View style={{ flexDirection: 'row' }}>
                    <IconButton icon="refresh" label="Skann nå" onPress={() => void scan(l.id)} />
                    <IconButton icon="trash" label="Fjern" color={colors.danger} onPress={() => void remove(l.id, l.path)} />
                  </View>
                }
              />
            ))}
          </Card>
          <Under tittel="Legg til" />
          {open ? skjema : <Button title="Ny mappe" icon="plus" variant="ghost" small onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start' }} />}
        </>
      )}
    </View>
  );
}
