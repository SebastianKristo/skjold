import { useFarger } from '../tema';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { useAudioPlayer } from 'expo-audio';
import { T } from '../components/ui';
import { Innganger, Bryter, Equalizer } from '../skjold/Lydkontroller';
import { Oppsettmeny, Innstillinger } from '../skjold/Oppsett';
import { Produktbilde } from '../skjold/Produktbilde';
import { eqProfil, type EqProfil } from '../skjold/logikk';
import { skjermvalg } from '../skjold/skjerm';
import { Seksjon, VolumLinje } from '../skjold/ui';

export function Rom({ justerer }: { justerer: (aktiv: boolean) => void }) {
  const colors = useFarger();
  const test = useAudioPlayer(require('../../assets/demo/3.m4a'));
  const [volum, settVolum] = useState(55);
  const [pa, settPa] = useState(true);
  const [demp, settDemp] = useState(false);
  const [rele, settRele] = useState(true);
  const [natt, settNatt] = useState(false);
  const [kilde, velg] = useState('radio');
  const [inngang, setKilde] = useState('radio');
  const [eq, settEq] = useState<Record<string, EqProfil>>({});
  const [settings, lagre] = useState({ vstart: 0, vmax: 0, dim: 1, wake: true });
  const panel = skjermvalg({ product: 's1', settings });
  const send = async (_sti: string, verdi: unknown) => {
    lagre(gammel => ({ ...gammel, ...(verdi as Partial<typeof settings>) }));
    return true;
  };
  return <>
    <Produktbilde produkt="s1" bredde={310} hoyde={130} />
    <Seksjon tittel="Stue" hoyre={<T size={13} color={colors.gold}>Skjold S1 · Demo</T>}>
      <T size={13} color={colors.textDim}>Simulert høyttaler. Stereotesten spilles på denne enheten. Lydprofilen endrer bare innstillingene i demoen.</T>
      <VolumLinje verdi={volum} onSlipp={settVolum} demping={{ aktiv: demp, bytt: () => settDemp(!demp) }} />
    </Seksjon>
    <Innganger kilder={['radio', 'airplay', 'bt', 'aux', 'aux2', 'usb', 'spotify']} kilde={kilde}
      velg={k => { velg(k); setKilde(k === 'airplay' ? 'air' : k === 'aux2' ? 'aux' : k === 'spotify' ? 'air' : k); }} />
    <Seksjon tittel="Brytere">
      <View>
        <Bryter ikon="power" tittel="Påslått" verdi={pa} sett={settPa} />
        <Bryter skille ikon="mute" tittel="Demp lyden" verdi={demp} sett={settDemp} />
        <Bryter skille ikon="speaker" tittel="Høyttalerrelé" verdi={rele} sett={settRele} />
        <Bryter skille ikon="moon" tittel="Nattmodus" verdi={natt} sett={settNatt} />
      </View>
    </Seksjon>
    <Equalizer justerer={justerer} lyd={{ profil: eqProfil({ eq }, inngang), kilde: inngang, setKilde,
      endre: p => settEq(gammel => ({ ...gammel, [inngang]: p })) }} test={async () => {
        if (!pa || demp || !rele || !volum) {
          Alert.alert('Ingen lyd', 'Slå på høyttaleren og reléet, fjern demping og skru opp volumet.');
          return;
        }
        test.volume = Math.min(volum, 100 - 10 * settings.vmax) / (natt ? 200 : 100);
        await test.seekTo(0);
        test.play();
      }} />
    <Oppsettmeny rader={[
      { navn: 'Lyd og kilder', info: 'Startvolum og maksvolum', ikon: 'waves',
        innhold: <Innstillinger tittel="Volum" felt={panel.lyd} send={send} /> },
      { navn: 'Skjerm og strøm', info: 'Visning og oppvåkning', ikon: 'moon',
        innhold: <><Innstillinger tittel="Skjerm" felt={panel.skjerm} send={send} />
          <Innstillinger tittel="Strøm" felt={panel.strom} send={send} /></> },
    ]} />
  </>;
}
