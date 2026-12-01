import { useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { Side } from '../../src/komponenter';
import { Filer, Søkefelt, useVisning, Verktøykapsel } from '../../src/hjem';
import { deltMedMeg, åpne } from '../../src/kontor';
import { useHent } from '../../src/hooks';
import { Feil, Laster, T } from '../../src/ui';
import { colors } from '../../src/theme';

/** Delt: det andre har delt med deg, som sider eller liste (samme visning som Nylige). */
export default function Delt() {
  const d = useHent(deltMedMeg);
  const [visning, setVisning] = useVisning();
  const [søker, setSøker] = useState(false);
  const [søk, setSøk] = useState('');
  const [feil, setFeil] = useState('');
  const filer = (d.data ?? []).filter((f) => !søk || f.name.toLowerCase().includes(søk.toLowerCase()));
  return (
    <Side
      tittel={<T size={28} weight="bold" style={{ letterSpacing: -0.8 }}>Delt</T>}
      høyre={<Verktøykapsel knapper={[
        { ikon: visning === 'rutenett' ? 'liste' : 'rutenett', etikett: visning === 'rutenett' ? 'Vis som liste' : 'Vis som sider', onPress: () => setVisning(visning === 'rutenett' ? 'liste' : 'rutenett') },
        { ikon: 'søk', etikett: 'Søk', aktiv: søker, onPress: () => { setSøker(!søker); setSøk(''); } },
      ]} />}
      oppdater={<RefreshControl refreshing={false} onRefresh={() => void d.last()} tintColor={colors.accent} />}>
      <T size={13.5} color={colors.dim} style={{ marginTop: 4, marginBottom: 18 }}>Det andre har delt med deg i Skjold Drive.</T>
      <Feil tekst={feil || d.feil} />
      {søker ? <Søkefelt verdi={søk} onEndre={setSøk} /> : null}
      {d.laster && !d.data ? <View style={{ height: 200 }}><Laster /></View> : (
        <Filer filer={filer} visning={visning} dato={(f) => f.shared_at ?? f.mtime} under={(f) => `${f.owner?.name ?? 'Noen'} delte dette`}
          onÅpne={(f) => { setFeil(''); void åpne(f).catch((e: Error) => setFeil(e.message)); }}
          tom={søk ? `Ingen treff på «${søk}».` : 'Ingen har delt noe med deg ennå.'} />
      )}
    </Side>
  );
}
