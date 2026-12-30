import { useFarger } from '../tema';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { Chip, T } from '../components/ui';
import { kildeNavn } from './logikk';
import { Linje, Seksjon, useSkjoldStil, VolumLinje } from './ui';
import type { kildevalg } from './utstyr';

type Props = {
  valg: ReturnType<typeof kildevalg>;
  send: (sti: string, kropp: unknown) => Promise<boolean>;
};

export function Kildevalg({ valg: v, send }: Props) {
  const skjoldStil = useSkjoldStil();
  const colors = useFarger();
  const [apen, settApen] = useState(false);
  const bryter = (tittel: string, verdi: boolean | undefined, sti: string, under?: string) =>
    verdi !== undefined && <Linje tittel={tittel} under={under}>
      <Switch trackColor={{ true: colors.gold }} accessibilityLabel={tittel} value={verdi} onValueChange={on => void send(sti, { on })} />
    </Linje>;
  if (!v.nivaer.length && [v.automatisk, v.miks, v.paring, v.tale, v.demp, v.utgang].every(x => x === undefined)) return null;
  return <Seksjon tittel="Kilder og tale" hoyre={<Chip label={apen ? 'Skjul' : 'Vis valg'} onPress={() => settApen(!apen)} />}>
    {apen && <>
      {v.paring !== undefined && <Linje tittel="Bluetooth-paring" under={v.paring
        ? (v.sekunder ? 'Synlig i ca. ' + v.sekunder + ' sekunder til' : 'Synlig for nye enheter')
        : (v.tilkoblet ? 'Tilkoblet ' + v.tilkoblet : 'Gjør spilleren synlig for nye enheter')}>
        <Switch trackColor={{ true: colors.gold }} accessibilityLabel="Bluetooth-paring" value={v.paring}
          onValueChange={pairing => void send('/api/bt', { pairing })} />
      </Linje>}
      {bryter('Automatisk kildevalg', v.automatisk, '/api/auto_input', 'Bytt kilde når ny avspilling starter')}
      {bryter('Miks kilder', v.miks, '/api/mix', 'La flere kilder spille samtidig')}
      {v.nivaer.map(({ id, verdi }) => <View key={id}>
        <T size={14}>Nivå for {kildeNavn(id)}</T>
        <VolumLinje verdi={verdi} onSlipp={level => void send('/api/level', { source: id, level })} />
      </View>)}
      {bryter('Hodetelefonutgang', v.utgang, '/api/headphones')}
      {bryter('Demp høyttalerne med hodetelefoner', v.demp, '/api/hp_automute')}
      {bryter('Talemeldinger', v.tale, '/api/voice')}
      {v.tale && v.profiler.length > 0 && <View style={skjoldStil.rad}>
        {v.profiler.map(({ id, navn }) => <Chip key={id} label={navn} active={id === v.profil}
          onPress={() => void send('/api/voice', { profile: id })} />)}
      </View>}
    </>}
  </Seksjon>;
}
