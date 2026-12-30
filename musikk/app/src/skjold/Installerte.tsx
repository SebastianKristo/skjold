import { useState } from 'react';
import { Switch, TextInput, View } from 'react-native';
import { Button, Chip, T } from '../components/ui';
import { useQuery } from '../hooks';
import { toast } from '../toast';
import { enhet } from './enheter';
import { felter, importer, verdier, type Plugin } from './pluginvalg';
import { kanMaale, velgFil } from './romopptak';
import { Linje, Seksjon, useSkjoldStil } from './ui';

export function Installerte({ vert }: { vert: string }) {
  const q = useQuery(async () => {
    const d = await enhet.hent(vert, '/api/store') as { installed: Plugin[] };
    return d.installed.filter(p => p.id && p.navn);
  }, [vert]);
  if (!q.data?.length) return null;
  return <Seksjon tittel="Installerte tillegg">
    {q.data.map(p => <Innstillinger key={p.id} p={p} vert={vert} oppdater={q.reload} />)}
  </Seksjon>;
}

function Innstillinger({ p, vert, oppdater }: { p: Plugin; vert: string; oppdater: () => void }) {
  const skjoldStil = useSkjoldStil();
  const [utkast, sett] = useState<Record<string, unknown>>({});
  const [venter, vent] = useState(false);
  const [vis, aapne] = useState(false);
  const liste = felter(p);
  async function lagre(enabled?: boolean) {
    vent(true);
    try {
      const settings = enabled == null ? verdier(p, utkast) : { _enabled: enabled };
      await enhet.send(vert, '/api/store', { id:p.id, settings });
      if (enabled == null) { sett({}); aapne(false); }
      oppdater();
    } catch (e) { toast((e as Error).message); }
    finally { vent(false); }
  }
  return <>
    <Linje tittel={p.navn}>
      <Switch accessibilityLabel={p.navn} disabled={venter} value={p.enabled !== false} onValueChange={lagre} />
    </Linje>
    {!!liste.length && <Button title={vis ? 'Lukk innstillinger' : 'Tilpass ' + p.navn} variant="secondary" onPress={() => aapne(!vis)} />}
    {vis && <>
      {kanMaale && <Button title="Hent innstillinger fra JSON" variant="ghost" disabled={venter} onPress={async () => {
        vent(true);
        try {
          const fil = await velgFil(vert, true);
          if (fil !== undefined) sett(importer(p, fil));
        } catch (e) { toast((e as Error).message); }
        finally { vent(false); }
      }} />}
      {liste.map(([k, f]) => {
        const v = utkast[k] ?? p.settingsValues?.[k];
        const navn = f.navn || k;
        const endre = (ny: unknown) => sett(s => ({ ...s, [k]:ny }));
        return <View key={k} style={{ gap:6 }}>
          <T>{navn}{Object.hasOwn(utkast, k) ? ' · Endret' : ''}</T>
          {f.type === 'boolean' ? <Switch accessibilityLabel={navn} disabled={venter} value={v === true} onValueChange={endre} />
            : f.type === 'select' ? <View style={skjoldStil.rad}>{f.valg?.map(o =>
              <Chip key={o} label={o} active={v === o} onPress={() => !venter && endre(o)} />)}</View>
            : <TextInput style={skjoldStil.input} accessibilityLabel={navn} editable={!venter} value={String(v ?? '')}
              keyboardType={f.type === 'number' ? 'numbers-and-punctuation' : 'default'} onChangeText={endre} />}
        </View>;
      })}
      <Button title="Lagre endringer" disabled={venter || !Object.keys(utkast).length} onPress={() => void lagre()} />
      <Button variant="ghost" title="Forkast endringer" disabled={venter} onPress={() => sett({})} />
    </>}
  </>;
}
